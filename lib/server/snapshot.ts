import type { DocStore } from '../store/types.ts'
import { paths, type EventDoc, type MemberDoc, type RevealDoc, type RoundDoc } from './docs.ts'

/** Hai mươi máy hỏi trạng thái mỗi 2 giây chỉ tốn khoảng một lượt đọc mỗi giây. */
const EVENT_TTL_MS = 900

export type Members = ReadonlyMap<string, MemberDoc>

/**
 * Bản chụp dữ liệu chung trong bộ nhớ của server, xác thực lại bằng `revision`.
 * Mọi thay đổi lên danh sách người chơi đều tăng revision trong cùng giao dịch, nên chỉ cần
 * đọc document sự kiện là biết phần còn lại có còn đúng hay không. Nhờ vậy số lượt đọc
 * Firestore đủ thấp cho gói miễn phí.
 */
export class Snapshot {
  private readonly store: DocStore
  private readonly path: ReturnType<typeof paths>
  private cached: { doc: EventDoc | null; at: number } | null = null
  private loading: Promise<EventDoc | null> | null = null
  private generation = 0
  private memberCache: { key: string; value: Promise<Members> } | null = null
  private revealCache = { round: '', items: new Map<number, RevealDoc>() }
  private roundCache: { round: string; doc: RoundDoc } | null = null

  constructor(store: DocStore, eventId: string) {
    this.store = store
    this.path = paths(eventId)
  }

  /** `since` là revision client đã biết: không bao giờ trả dữ liệu cũ hơn mốc đó. */
  async event(options: { since?: number; fresh?: boolean } = {}): Promise<EventDoc | null> {
    const enough = (doc: EventDoc | null) =>
      options.since === undefined || (doc?.revision ?? -1) >= options.since
    if (!options.fresh) {
      const hit = this.cached
      if (hit && Date.now() - hit.at < EVENT_TTL_MS && enough(hit.doc)) return hit.doc
      if (this.loading) {
        const doc = await this.loading
        if (enough(doc)) return doc
      }
    }
    return this.load()
  }

  /** Gọi sau mỗi lần ghi để lần đọc kế tiếp thấy ngay thay đổi. */
  invalidate(): void {
    this.generation++
    this.cached = null
    this.loading = null
  }

  members(event: EventDoc): Promise<Members> {
    const key = `${roundKey(event)}:${event.revision}`
    if (this.memberCache?.key !== key) {
      const value = this.store
        .list<MemberDoc>(this.path.collection('members'))
        .then((rows) => new Map(rows.map((r) => [r.id, r.data])))
      this.memberCache = { key, value }
      value.catch(() => {
        if (this.memberCache?.value === value) this.memberCache = null
      })
    }
    return this.memberCache.value
  }

  /** Chỉ đọc các cặp có số thứ tự không vượt quá số đã mở. Mỗi cặp là bất biến sau khi ghi. */
  async reveals(event: EventDoc): Promise<RevealDoc[]> {
    const round = roundKey(event)
    if (this.revealCache.round !== round) this.revealCache = { round, items: new Map() }
    const { items } = this.revealCache
    const indexes = Array.from({ length: event.revealedCount }, (_, i) => i + 1)
    const absent = indexes.filter((i) => !items.has(i))
    const docs = await this.store.getMany<RevealDoc>(absent.map((i) => this.path.reveal(i)))
    docs.forEach((doc, i) => {
      if (doc) items.set(absent[i] as number, doc)
    })
    return indexes.flatMap((i) => items.get(i) ?? [])
  }

  async round(event: EventDoc): Promise<RoundDoc | null> {
    const round = roundKey(event)
    if (this.roundCache?.round !== round) {
      const doc = await this.store.get<RoundDoc>(this.path.round)
      if (!doc) return null
      this.roundCache = { round, doc }
    }
    return this.roundCache.doc
  }

  private load(): Promise<EventDoc | null> {
    const generation = this.generation
    const job = this.store.get<EventDoc>(this.path.event).then((doc) => {
      if (generation === this.generation) this.cached = { doc, at: Date.now() }
      return doc
    })
    this.loading = job
    const clear = () => {
      if (this.loading === job) this.loading = null
    }
    job.then(clear, clear)
    return job
  }
}

function roundKey(event: EventDoc): string {
  return event.createdAt.toISOString()
}
