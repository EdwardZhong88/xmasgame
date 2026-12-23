import { ApiError } from './api.ts'

/** Mọi dữ liệu đồng bộ đều có mốc lượt chơi và revision để so cũ mới. */
interface Versioned {
  round: string
  revision: number
}

export interface PollState<T> {
  data: T | null
  /** Lỗi cần người dùng xử lý: hết phiên, không có trong danh sách, chưa cấu hình. */
  error: ApiError | null
  /** Quá 6 giây không có bản cập nhật nào. */
  stale: boolean
  lastSyncAt: number | null
}

const STALE_AFTER_MS = 6000
const BACKOFF_MS = [2000, 4000, 8000]
const BLOCKED_RETRY_MS = 15_000
const CHANNEL = 'gift-match'

/** Báo các tab khác trên cùng máy lấy bản mới ngay. Chỉ gửi số revision, không gửi dữ liệu. */
export function announce(revision: number): void {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(CHANNEL)
  channel.postMessage(revision)
  channel.close()
}

/**
 * Hỏi trạng thái định kỳ. Dừng khi tab ẩn, lấy ngay khi quay lại, bỏ câu trả lời cũ về muộn,
 * lỗi mạng thì giữ nguyên khung hình và thử lại sau 2, 4 rồi 8 giây.
 */
export class Poller<T extends Versioned> {
  private state: PollState<T> = { data: null, error: null, stale: false, lastSyncAt: null }
  private readonly listeners = new Set<() => void>()
  private readonly load: (since: number | undefined) => Promise<T>
  private readonly intervalOf: (data: T) => number
  private timer: ReturnType<typeof setTimeout> | undefined
  private staleTimer: ReturnType<typeof setTimeout> | undefined
  private channel: BroadcastChannel | null = null
  private since: number | undefined
  private sent = 0
  private applied = 0
  private failures = 0
  private running = false

  constructor(load: (since: number | undefined) => Promise<T>, intervalOf: (data: T) => number) {
    this.load = load
    this.intervalOf = intervalOf
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    if (this.listeners.size === 1) this.start()
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) this.stop()
    }
  }

  readonly getSnapshot = (): PollState<T> => this.state

  /** Lấy bản mới ngay. `since` là revision vừa nhận từ một lệnh, server không được trả cũ hơn. */
  readonly refresh = (since?: number): Promise<void> => {
    if (since !== undefined) this.since = Math.max(since, this.since ?? 0)
    return this.tick()
  }

  private start(): void {
    this.running = true
    document.addEventListener('visibilitychange', this.onVisible)
    window.addEventListener('online', this.onOnline)
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(CHANNEL)
      this.channel.onmessage = (event: MessageEvent<number>) => void this.refresh(event.data)
    }
    this.armStale()
    void this.tick()
  }

  private stop(): void {
    this.running = false
    clearTimeout(this.timer)
    clearTimeout(this.staleTimer)
    document.removeEventListener('visibilitychange', this.onVisible)
    window.removeEventListener('online', this.onOnline)
    this.channel?.close()
    this.channel = null
  }

  private readonly onVisible = () => {
    if (document.hidden) {
      clearTimeout(this.timer)
      clearTimeout(this.staleTimer)
    } else {
      this.armStale()
      void this.tick()
    }
  }

  private readonly onOnline = () => void this.tick()

  private async tick(): Promise<void> {
    clearTimeout(this.timer)
    if (!this.running || document.hidden) return
    const order = ++this.sent
    try {
      const data = await this.load(this.since)
      if (!this.running || order < this.applied) return
      this.applied = order
      this.failures = 0
      this.accept(data)
      if (order === this.sent) this.schedule(this.intervalOf(data))
    } catch (error) {
      if (!this.running || order < this.sent) return
      this.fail(error)
    }
  }

  private accept(data: T): void {
    const current = this.state.data
    // Mốc lượt là thời điểm ISO nên so chuỗi là so thời gian. Lượt cũ về muộn cũng bị bỏ qua.
    const older =
      current !== null &&
      (data.round < current.round ||
        (data.round === current.round && data.revision < current.revision))
    if (current && data.round > current.round) this.since = data.revision
    else this.since = Math.max(data.revision, this.since ?? 0)
    this.armStale()
    this.set({
      data: older ? current : data,
      error: null,
      stale: false,
      lastSyncAt: Date.now(),
    })
  }

  private fail(error: unknown): void {
    const blocked = error instanceof ApiError && !error.retryable ? error : null
    if (blocked) {
      clearTimeout(this.staleTimer)
      this.set({ ...this.state, error: blocked, stale: false })
      this.schedule(BLOCKED_RETRY_MS)
      return
    }
    this.schedule(BACKOFF_MS[Math.min(this.failures, BACKOFF_MS.length - 1)] ?? 8000)
    this.failures++
  }

  private schedule(ms: number): void {
    clearTimeout(this.timer)
    if (this.running && !document.hidden) this.timer = setTimeout(() => void this.tick(), ms)
  }

  private armStale(): void {
    clearTimeout(this.staleTimer)
    this.staleTimer = setTimeout(() => {
      if (this.running && !document.hidden) this.set({ ...this.state, stale: true })
    }, STALE_AFTER_MS)
  }

  private set(next: PollState<T>): void {
    this.state = next
    for (const listener of this.listeners) listener()
  }
}
