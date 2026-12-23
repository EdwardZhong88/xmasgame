import type { Bucket } from '@google-cloud/storage'
import type {
  DocumentData,
  DocumentSnapshot,
  Firestore,
  Transaction,
} from 'firebase-admin/firestore'
import {
  StoreBusyError,
  type Blob,
  type BlobStore,
  type DocStore,
  type Row,
  type Tx,
} from './types.ts'

const MAX_ATTEMPTS = 12
const QUEUE_LIMIT_MS = 5000

/** Đổi Timestamp của Firestore thành Date để phần nghiệp vụ không phụ thuộc SDK. */
function plain(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value
  if (value instanceof Date || value instanceof Uint8Array) return value
  if ('toDate' in value && typeof value.toDate === 'function') return value.toDate()
  if (Array.isArray(value)) return value.map(plain)
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]))
}

function read<T>(snap: DocumentSnapshot): T | null {
  return snap.exists ? (plain(snap.data()) as T) : null
}

/** gRPC: 6 ALREADY_EXISTS, 8 RESOURCE_EXHAUSTED, 10 ABORTED, 14 UNAVAILABLE, 4 DEADLINE_EXCEEDED. */
const RETRYABLE = new Set([4, 6, 8, 10, 14])

function translate(error: unknown): never {
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code === 'number' && RETRYABLE.has(code)) {
    throw new StoreBusyError(`FIRESTORE_${code}`)
  }
  throw error
}

export class FirestoreStore implements DocStore {
  readonly kind = 'firestore'
  private readonly db: Firestore
  /** Xếp hàng giao dịch trong cùng một tiến trình để 18 người gửi một lúc không giẫm nhau. */
  private queue: Promise<unknown> = Promise.resolve()

  constructor(db: Firestore) {
    this.db = db
  }

  async get<T>(path: string): Promise<T | null> {
    return read<T>(await this.db.doc(path).get().catch(translate))
  }

  async getMany<T>(paths: readonly string[]): Promise<(T | null)[]> {
    if (paths.length === 0) return []
    const snaps = await this.db.getAll(...paths.map((p) => this.db.doc(p))).catch(translate)
    return snaps.map((s) => read<T>(s))
  }

  async list<T>(collection: string): Promise<Row<T>[]> {
    const snap = await this.db.collection(collection).get().catch(translate)
    return snap.docs.map((d) => ({ id: d.id, data: plain(d.data()) as T }))
  }

  transaction<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
    const job = this.queue.then(() =>
      this.db
        .runTransaction((t) => run(this.wrap(t)), { maxAttempts: MAX_ATTEMPTS })
        .catch(translate),
    )
    // Một giao dịch bị treo không được chặn cả phòng: quá 5 giây thì cho lượt sau chạy.
    const done = job.then(
      () => undefined,
      () => undefined,
    )
    this.queue = Promise.race([done, new Promise((next) => setTimeout(next, QUEUE_LIMIT_MS))])
    return job
  }

  async add(collection: string, id: string, data: object): Promise<void> {
    await this.db.collection(collection).doc(id).set(data as DocumentData)
  }

  async deleteCollection(collection: string): Promise<number> {
    let total = 0
    for (;;) {
      const snap = await this.db.collection(collection).limit(300).get()
      if (snap.empty) return total
      const batch = this.db.batch()
      for (const doc of snap.docs) batch.delete(doc.ref)
      await batch.commit()
      total += snap.size
    }
  }

  private wrap(t: Transaction): Tx {
    const ref = (path: string) => this.db.doc(path)
    return {
      get: async <R>(path: string) => read<R>(await t.get(ref(path))),
      getMany: async <R>(paths: readonly string[]) =>
        paths.length ? (await t.getAll(...paths.map(ref))).map((s) => read<R>(s)) : [],
      list: async <R>(collection: string) =>
        (await t.get(this.db.collection(collection))).docs.map((d) => ({
          id: d.id,
          data: plain(d.data()) as R,
        })),
      create: (path, data) => void t.create(ref(path), data as DocumentData),
      set: (path, data) => void t.set(ref(path), data as DocumentData),
      update: (path, patch) => void t.update(ref(path), patch as DocumentData),
      delete: (path) => void t.delete(ref(path)),
    }
  }
}

/** Dùng khi có cấu hình FIREBASE_STORAGE_BUCKET. Bucket phải để riêng tư. */
export class CloudStorageBlobs implements BlobStore {
  readonly kind = 'cloud-storage'
  private readonly bucket: Bucket

  constructor(bucket: Bucket) {
    this.bucket = bucket
  }

  async put(path: string, blob: Blob): Promise<void> {
    await this.bucket.file(path).save(Buffer.from(blob.bytes), {
      resumable: false,
      contentType: blob.contentType,
      metadata: { cacheControl: 'private, no-store' },
    })
  }

  async get(path: string): Promise<Blob | null> {
    const file = this.bucket.file(path)
    const [exists] = await file.exists()
    if (!exists) return null
    const [bytes] = await file.download()
    const [meta] = await file.getMetadata()
    return { bytes, contentType: meta.contentType ?? 'image/webp' }
  }

  async delete(path: string): Promise<void> {
    await this.bucket.file(path).delete({ ignoreNotFound: true })
  }

  async deletePrefix(prefix: string): Promise<number> {
    const [files] = await this.bucket.getFiles({ prefix })
    for (const file of files) await file.delete({ ignoreNotFound: true })
    return files.length
  }

  async count(prefix: string): Promise<number> {
    const [files] = await this.bucket.getFiles({ prefix })
    return files.length
  }
}

/**
 * Lưu ảnh ngay trong Firestore khi chưa có Cloud Storage. Ảnh đã nén dưới 900 KB nên vừa
 * giới hạn 1 MiB mỗi document. Nhờ vậy chạy được trên gói Firebase miễn phí.
 * Đường dẫn "events/{id}/photos/{photoId}" cũng chính là đường dẫn document.
 */
export class FirestoreBlobs implements BlobStore {
  readonly kind = 'firestore'
  private readonly db: Firestore

  constructor(db: Firestore) {
    this.db = db
  }

  async put(path: string, blob: Blob): Promise<void> {
    await this.db.doc(path).set({
      contentType: blob.contentType,
      bytes: Buffer.from(blob.bytes),
    })
  }

  async get(path: string): Promise<Blob | null> {
    const data = (await this.db.doc(path).get()).data()
    if (!data) return null
    return { bytes: new Uint8Array(data.bytes as Buffer), contentType: String(data.contentType) }
  }

  async delete(path: string): Promise<void> {
    await this.db.doc(path).delete()
  }

  async deletePrefix(prefix: string): Promise<number> {
    const refs = await this.db.collection(prefix.replace(/\/$/, '')).listDocuments()
    for (const ref of refs) await ref.delete()
    return refs.length
  }

  async count(prefix: string): Promise<number> {
    const snap = await this.db.collection(prefix.replace(/\/$/, '')).count().get()
    return snap.data().count
  }
}
