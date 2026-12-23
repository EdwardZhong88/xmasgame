import type { ErrorDto } from '../domain/dto.ts'
import { StoreBusyError } from '../store/types.ts'
import { authenticate } from './access.ts'
import { auditRejection } from './commands.ts'
import { getContext, type AppContext, type Principal } from './context.ts'
import { AppError, forbidden, invalid, notFound, unavailable } from './errors.ts'

export interface Call {
  ctx: AppContext
  req: Request
  principal: Principal
  params: Record<string, string>
  query: URLSearchParams
  /** Idempotency-Key, bắt buộc với các lệnh đổi trạng thái. */
  key: () => string
  json: () => Promise<Record<string, unknown>>
}

interface Options {
  admin?: boolean
  /** Tên lệnh MC, để ghi nhật ký khi bị từ chối. */
  audit?: string
}

type RouteHandler = (
  req: Request,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>

const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
}

const JSON_LIMIT = 256 * 1024

/** Vỏ chung của mọi API: đúng sự kiện, đúng danh tính, đúng quyền, rồi mới tới nghiệp vụ. */
export function api(
  handler: (call: Call) => Promise<Response | object>,
  options: Options = {},
): RouteHandler {
  return async (req, { params }) => {
    let ctx: AppContext | null = null
    let principal: Principal | null = null
    try {
      if (process.env.BUILD_MODE === 'demo') assertLocalHost(req)
      ctx = await getContext()
      const values = await params
      if (values.eventId !== ctx.config.eventId) throw notFound('Không tìm thấy sự kiện này.')
      principal = await authenticate(ctx, req)
      if (options.admin && !principal.isAdmin) throw forbidden()
      const result = await handler({
        ctx,
        req,
        principal,
        params: values,
        query: new URL(req.url).searchParams,
        key: () => readKey(req),
        json: () => readJson(req),
      })
      return result instanceof Response ? result : Response.json(result, { headers: PRIVATE_HEADERS })
    } catch (error) {
      if (ctx && principal?.isAdmin && options.audit)
        await auditRejection(ctx, principal, options.audit, error)
      return toErrorResponse(error)
    }
  }
}

/** Bản diễn tập không có đăng nhập thật, nên chỉ trả lời máy này và mạng nội bộ. */
export function assertLocalHost(req: Request): void {
  const host = (req.headers.get('host') ?? '').replace(/:\d+$/, '')
  const local =
    /^(localhost|127(\.\d{1,3}){3}|\[::1\]|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})$/
  if (!local.test(host)) throw notFound()
}

export function toErrorResponse(error: unknown): Response {
  const known =
    error instanceof AppError ? error : error instanceof StoreBusyError ? unavailable() : null
  // Lỗi lạ chỉ ghi ở server. Trình duyệt nhận câu chung, không kèm chi tiết nội bộ.
  if (!known) console.error('[gift-match]', error)
  const shown = known ?? unavailable()
  const body: { error: ErrorDto } = {
    error: {
      code: shown.code,
      message: shown.message,
      retryable: shown.retryable,
      ...(shown.details === undefined ? {} : { details: shown.details }),
    },
  }
  return Response.json(body, { status: shown.status, headers: PRIVATE_HEADERS })
}

function readKey(req: Request): string {
  const key = req.headers.get('idempotency-key') ?? ''
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(key))
    throw invalid('MISSING_KEY', 'Thiếu mã thao tác. Bạn tải lại trang rồi thử lại nhé.')
  return key
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = new TextDecoder().decode(await readBytes(req, JSON_LIMIT))
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value === 'object' && value !== null && !Array.isArray(value))
      return value as Record<string, unknown>
  } catch {
    // rơi xuống lỗi chung bên dưới
  }
  throw invalid('BAD_JSON', 'Dữ liệu gửi lên không hợp lệ.')
}

/** Đọc body có giới hạn, dừng ngay khi vượt mức thay vì nạp hết vào bộ nhớ. */
export async function readBytes(req: Request, limit: number): Promise<Uint8Array> {
  const tooLarge = () => new AppError(413, 'TOO_LARGE', 'File gửi lên quá lớn.')
  if (Number(req.headers.get('content-length') ?? 0) > limit) throw tooLarge()
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = req.body?.getReader()
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      throw tooLarge()
    }
    chunks.push(value)
  }
  const out = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

export function requireInt(body: Record<string, unknown>, field: string): number {
  const value = body[field]
  if (typeof value !== 'number' || !Number.isInteger(value))
    throw invalid('BAD_INPUT', `Thiếu hoặc sai trường ${field}.`)
  return value
}

export function sinceParam(query: URLSearchParams): number | undefined {
  const value = Number(query.get('since') ?? NaN)
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined
}
