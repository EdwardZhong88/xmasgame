import {
  StoreBusyError,
  type Blob,
  type BlobStore,
  type DocStore,
  type Row,
  type Tx,
} from './types.ts'

interface Entry {
  version: number
  data: Record<string, unknown>
}

const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/'))
const idOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/** Nhường lượt cho request khác, để các giao dịch trong demo và test thật sự chen nhau. */
const yieldTurn = () => new Promise<void>((resolve) => setImmediate(resolve))

const MAX_ATTEMPTS = 60

/**
 * Kho trong bộ nhớ cho demo và test. Giao dịch dùng khóa lạc quan: ghi nhận phiên bản
 * lúc đọc, so lại lúc ghi, có thay đổi thì chạy lại từ đầu như Firestore.
 */
export class MemoryStore implements DocStore {
  readonly kind = 'memory'
  private docs = new Map<string, Entry>()
  private collections = new Map<string, number>()
  private clock = 0
  /** Đếm số document đã đọc, để test ước lượng chi phí Firestore. */
  reads = 0

  async get<T>(path: string): Promise<T | null> {
    await yieldTurn()
    return this.read<T>(path)
  }

  async getMany<T>(paths: readonly string[]): Promise<(T | null)[]> {
    await yieldTurn()
    return paths.map((p) => this.read<T>(p))
  }

  async list<T>(collection: string): Promise<Row<T>[]> {
    await yieldTurn()
    return this.rows<T>(collection)
  }

  async transaction<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const seen = new Map<string, number>()
      const listed = new Map<string, number>()
      const checks: (() => void)[] = []
      const writes: (() => void)[] = []

      const beforeRead = () => {
        if (writes.length) throw new Error('Giao dịch phải đọc hết trước khi ghi')
      }
      const note = (path: string) => seen.set(path, this.docs.get(path)?.version ?? 0)
      const mustExist = (path: string, expected: boolean) => () => {
        if (this.docs.has(path) === expected) return
        if (expected) throw new Error(`NOT_FOUND ${path}`)
        throw new StoreBusyError(`ALREADY_EXISTS ${path}`)
      }

      const tx: Tx = {
        get: async <R>(path: string) => {
          beforeRead()
          await yieldTurn()
          note(path)
          return this.read<R>(path)
        },
        getMany: async <R>(paths: readonly string[]) => {
          beforeRead()
          await yieldTurn()
          return paths.map((p) => {
            note(p)
            return this.read<R>(p)
          })
        },
        list: async <R>(collection: string) => {
          beforeRead()
          await yieldTurn()
          listed.set(collection, this.collections.get(collection) ?? 0)
          return this.rows<R>(collection)
        },
        create: (path, data) => {
          checks.push(mustExist(path, false))
          writes.push(() => this.put(path, data))
        },
        set: (path, data) => {
          writes.push(() => this.put(path, data))
        },
        update: (path, patch) => {
          checks.push(mustExist(path, true))
          writes.push(() => this.put(path, { ...this.docs.get(path)?.data, ...patch }))
        },
        delete: (path) => {
          writes.push(() => this.remove(path))
        },
      }

      const result = await run(tx)
      await yieldTurn()

      const stale =
        [...seen].some(([p, v]) => (this.docs.get(p)?.version ?? 0) !== v) ||
        [...listed].some(([c, v]) => (this.collections.get(c) ?? 0) !== v)
      if (stale) continue

      for (const check of checks) check()
      for (const write of writes) write()
      return result
    }
    throw new StoreBusyError()
  }

  async add(collection: string, id: string, data: object): Promise<void> {
    this.put(`${collection}/${id}`, data)
  }

  async deleteCollection(collection: string): Promise<number> {
    const ids = this.rows(collection).map((r) => r.id)
    for (const id of ids) this.remove(`${collection}/${id}`)
    return ids.length
  }

  clear(): void {
    this.docs.clear()
    this.collections.clear()
  }

  private read<T>(path: string): T | null {
    this.reads++
    const entry = this.docs.get(path)
    return entry ? (structuredClone(entry.data) as T) : null
  }

  private rows<T>(collection: string): Row<T>[] {
    const out: Row<T>[] = []
    for (const [path, entry] of this.docs) {
      if (parentOf(path) === collection)
        out.push({ id: idOf(path), data: structuredClone(entry.data) as T })
    }
    this.reads += out.length
    return out.sort((a, b) => (a.id < b.id ? -1 : 1))
  }

  private put(path: string, data: object): void {
    this.docs.set(path, {
      version: ++this.clock,
      data: structuredClone(data) as Record<string, unknown>,
    })
    this.collections.set(parentOf(path), this.clock)
  }

  private remove(path: string): void {
    if (this.docs.delete(path)) this.collections.set(parentOf(path), ++this.clock)
  }
}

export class MemoryBlobStore implements BlobStore {
  readonly kind = 'memory'
  private blobs = new Map<string, Blob>()

  async put(path: string, blob: Blob): Promise<void> {
    this.blobs.set(path, { bytes: blob.bytes.slice(), contentType: blob.contentType })
  }

  async get(path: string): Promise<Blob | null> {
    await yieldTurn()
    return this.blobs.get(path) ?? null
  }

  async delete(path: string): Promise<void> {
    this.blobs.delete(path)
  }

  async deletePrefix(prefix: string): Promise<number> {
    const keys = [...this.blobs.keys()].filter((k) => k.startsWith(prefix))
    for (const key of keys) this.blobs.delete(key)
    return keys.length
  }

  async count(prefix: string): Promise<number> {
    return [...this.blobs.keys()].filter((k) => k.startsWith(prefix)).length
  }

  clear(): void {
    this.blobs.clear()
  }
}
