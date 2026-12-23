import type { DraftDto } from '../domain/dto.ts'
import { ApiError, messageOf, type ApiClient } from './api.ts'

type Answers = DraftDto['answers']

export interface DraftState {
  ready: boolean
  answers: Answers
  lastQuestion: number
  sync: 'saved' | 'saving' | 'offline'
  /** Lời nhắn khi bản nháp vừa được thay bằng bản mới hơn từ tab khác. */
  notice: string | null
}

const BACKOFF_MS = [2000, 4000, 8000]

/**
 * Lưu nháp theo hàng đợi: mỗi lúc chỉ một request, thay đổi dồn vào lần gửi kế tiếp.
 * Mất mạng thì giữ trong bộ nhớ của tab, có mạng lại thì gửi tiếp.
 */
export class DraftSync {
  private state: DraftState = {
    ready: false,
    answers: {},
    lastQuestion: 0,
    sync: 'saved',
    notice: null,
  }
  private readonly api: ApiClient
  private readonly listeners = new Set<() => void>()
  private revision = 0
  private dirty = false
  private working: Promise<void> | null = null
  private failures = 0
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(api: ApiClient) {
    this.api = api
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    if (this.listeners.size === 1) {
      window.addEventListener('online', this.retry)
      window.addEventListener('beforeunload', this.guard)
      if (!this.state.ready) void this.restore()
    }
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) {
        window.removeEventListener('online', this.retry)
        window.removeEventListener('beforeunload', this.guard)
        clearTimeout(this.timer)
      }
    }
  }

  readonly getSnapshot = (): DraftState => this.state

  change(answers: Answers, lastQuestion: number): void {
    this.dirty = true
    this.set({ answers, lastQuestion, notice: null })
    void this.flush().catch(() => undefined)
  }

  /** Chờ mọi thay đổi lên tới server. Gọi trước khi nộp. */
  async flush(): Promise<void> {
    while (this.dirty || this.working) {
      this.working ??= this.push().finally(() => {
        this.working = null
      })
      await this.working
    }
  }

  private async restore(): Promise<void> {
    try {
      this.adopt(await this.api.get<DraftDto>('/me/draft'), null)
    } catch {
      this.timer = setTimeout(() => void this.restore(), this.nextDelay())
      this.set({ sync: 'offline' })
    }
  }

  private async push(): Promise<void> {
    clearTimeout(this.timer)
    const { answers, lastQuestion } = this.state
    this.dirty = false
    this.set({ sync: 'saving' })
    try {
      const saved = await this.api.send<DraftDto>('PUT', '/me/draft', {
        answers,
        lastQuestion,
        draftRevision: this.revision,
      })
      this.revision = saved.revision
      this.failures = 0
      if (!this.dirty) this.set({ sync: 'saved' })
    } catch (error) {
      if (error instanceof ApiError && error.code === 'DRAFT_CONFLICT') {
        this.dirty = false
        this.adopt(error.details as DraftDto, error.message)
        return
      }
      if (error instanceof ApiError && error.retryable) {
        this.dirty = true
        this.set({ sync: 'offline' })
        this.timer = setTimeout(this.retry, this.nextDelay())
      } else {
        this.set({ sync: 'saved', notice: messageOf(error) })
      }
      throw error
    }
  }

  private adopt(draft: DraftDto, notice: string | null): void {
    this.revision = draft.revision
    this.failures = 0
    this.set({
      ready: true,
      answers: draft.answers,
      lastQuestion: draft.lastQuestion,
      sync: 'saved',
      notice,
    })
  }

  private readonly retry = () => {
    if (!this.state.ready) void this.restore()
    else if (this.dirty) void this.flush().catch(() => undefined)
  }

  private readonly guard = (event: BeforeUnloadEvent) => {
    if (this.dirty || this.working) event.preventDefault()
  }

  private nextDelay(): number {
    return BACKOFF_MS[Math.min(this.failures++, BACKOFF_MS.length - 1)] ?? 8000
  }

  private set(patch: Partial<DraftState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }
}
