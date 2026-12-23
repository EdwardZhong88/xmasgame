import type { ErrorDto } from '../domain/dto.ts'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly retryable: boolean
  readonly details: unknown

  constructor(status: number, error: ErrorDto) {
    super(error.message)
    this.name = 'ApiError'
    this.status = status
    this.code = error.code
    this.retryable = error.retryable
    this.details = error.details
  }
}

const offline = () =>
  new ApiError(0, {
    code: 'OFFLINE',
    message: 'Chưa kết nối được. Bấm thử lại nhé.',
    retryable: true,
  })

export const messageOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : 'Có lỗi lạ xảy ra. Bạn tải lại trang nhé.'

type GetToken = (refresh: boolean) => Promise<string>

const REQUEST_TIMEOUT_MS = 6000
const RETRY_DELAYS_MS = [700, 1800]

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export const newKey = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

export class ApiClient {
  readonly eventId: string
  private readonly getToken: GetToken

  constructor(eventId: string, getToken: GetToken) {
    this.eventId = eventId
    this.getToken = getToken
  }

  get<T>(path: string): Promise<T> {
    return this.json<T>('GET', path)
  }

  /** Lưu hoặc sửa thông thường, không tự gửi lại. */
  send<T>(method: 'PUT' | 'PATCH' | 'DELETE' | 'POST', path: string, body?: unknown): Promise<T> {
    return this.json<T>(method, path, body, newKey())
  }

  /**
   * Lệnh đổi trạng thái. Mất mạng giữa chừng thì gửi lại đúng Idempotency-Key cũ,
   * nên server không bao giờ thực hiện hai lần.
   */
  async command<T>(path: string, body: unknown, key = newKey()): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.json<T>('POST', path, body, key)
      } catch (error) {
        const delay = RETRY_DELAYS_MS[attempt]
        if (!(error instanceof ApiError) || !error.retryable || delay === undefined) throw error
        await wait(delay)
      }
    }
  }

  async upload<T>(method: 'PUT' | 'POST', path: string, file: Blob, type?: string): Promise<T> {
    const res = await this.fetch(method, path, {
      body: file,
      headers: { 'Content-Type': type ?? file.type },
      timeout: 30_000,
    })
    return (await res.json()) as T
  }

  async photo(id: string, rev: number): Promise<Blob> {
    const res = await this.fetch('GET', `/photos/${id}?v=${rev}`, { timeout: 15_000 })
    return res.blob()
  }

  private async json<T>(method: string, path: string, body?: unknown, key?: string): Promise<T> {
    const res = await this.fetch(method, path, {
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
    })
    return (await res.json().catch(() => {
      throw offline()
    })) as T
  }

  private async fetch(
    method: string,
    path: string,
    init: { body?: BodyInit; headers?: Record<string, string>; timeout?: number },
  ): Promise<Response> {
    for (const refresh of [false, true]) {
      const token = await this.getToken(refresh).catch(() => {
        throw offline()
      })
      const res = await fetch(`/api/events/${this.eventId}${path}`, {
        method,
        cache: 'no-store',
        signal: AbortSignal.timeout(init.timeout ?? REQUEST_TIMEOUT_MS),
        headers: { ...init.headers, Authorization: `Bearer ${token}` },
        ...(init.body === undefined ? {} : { body: init.body }),
      }).catch(() => {
        throw offline()
      })
      if (res.ok) return res
      // Token hết hạn sau một giờ: xin token mới một lần rồi gửi lại.
      if (res.status === 401 && !refresh) continue
      const payload = (await res.json().catch(() => null)) as { error?: ErrorDto } | null
      throw new ApiError(
        res.status,
        payload?.error ?? {
          code: 'UNAVAILABLE',
          message: 'Chưa kết nối được. Bấm thử lại nhé.',
          retryable: res.status >= 500,
        },
      )
    }
    throw offline()
  }
}
