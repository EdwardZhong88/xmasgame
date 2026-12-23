/**
 * Interface lưu trữ chung cho demo và production.
 * Toàn bộ luật chơi viết trên interface này nên bản diễn tập và bản thật chạy cùng một logic.
 * Đường dẫn document giống hệt Firestore: "events/{id}/members/{id}".
 */

export type Fields = Record<string, unknown>

export interface Row<T> {
  id: string
  data: T
}

/** Giao dịch theo quy ước Firestore: đọc hết rồi mới ghi. */
export interface Tx {
  get<T>(path: string): Promise<T | null>
  getMany<T>(paths: readonly string[]): Promise<(T | null)[]>
  list<T>(collection: string): Promise<Row<T>[]>
  /** Lỗi nếu document đã tồn tại. */
  create(path: string, data: object): void
  set(path: string, data: object): void
  /** Chỉ ghi các trường trong patch. Lỗi nếu document chưa tồn tại. */
  update(path: string, patch: object): void
  delete(path: string): void
}

export interface DocStore {
  readonly kind: 'memory' | 'firestore'
  get<T>(path: string): Promise<T | null>
  getMany<T>(paths: readonly string[]): Promise<(T | null)[]>
  list<T>(collection: string): Promise<Row<T>[]>
  transaction<T>(run: (tx: Tx) => Promise<T>): Promise<T>
  /** Ghi đơn lẻ ngoài giao dịch, chỉ dùng cho nhật ký. */
  add(collection: string, id: string, data: object): Promise<void>
  /** Xóa toàn bộ document trong một collection, trả số document đã xóa. */
  deleteCollection(collection: string): Promise<number>
}

export interface Blob {
  bytes: Uint8Array
  contentType: string
}

/** Kho ảnh riêng tư. Không có URL công khai, mọi lượt đọc đi qua API đã xác thực. */
export interface BlobStore {
  readonly kind: 'memory' | 'firestore' | 'cloud-storage'
  put(path: string, blob: Blob): Promise<void>
  get(path: string): Promise<Blob | null>
  delete(path: string): Promise<void>
  /** Xóa mọi ảnh dưới một tiền tố, trả số ảnh đã xóa. */
  deletePrefix(prefix: string): Promise<number>
  count(prefix: string): Promise<number>
}

/** Báo tranh chấp ghi, client có thể thử lại nguyên request. */
export class StoreBusyError extends Error {
  constructor(message = 'STORE_BUSY') {
    super(message)
    this.name = 'StoreBusyError'
  }
}
