export class AppError extends Error {
  readonly status: number
  readonly code: string
  readonly retryable: boolean
  readonly details: unknown

  constructor(
    status: number,
    code: string,
    message: string,
    options: { retryable?: boolean; details?: unknown } = {},
  ) {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.code = code
    this.retryable = options.retryable ?? false
    this.details = options.details
  }
}

export const unauthenticated = () =>
  new AppError(401, 'UNAUTHENTICATED', 'Phiên đăng nhập đã hết. Bạn đăng nhập lại nhé.')

export const notInvited = () =>
  new AppError(
    403,
    'NOT_INVITED',
    'Email này chưa có trong danh sách. Bạn nhờ MC kiểm tra nhé.',
  )

export const forbidden = (message = 'Chỉ MC dùng được chức năng này.') =>
  new AppError(403, 'FORBIDDEN', message)

export const notFound = (message = 'Không tìm thấy nội dung này.') =>
  new AppError(404, 'NOT_FOUND', message)

export const stateChanged = () =>
  new AppError(409, 'STATE_CHANGED', 'Trạng thái vừa thay đổi. Đang tải lại…')

export const conflict = (code: string, message: string, details?: unknown) =>
  new AppError(409, code, message, { details })

export const invalid = (code: string, message: string, details?: unknown) =>
  new AppError(422, code, message, { details })

export const unavailable = () =>
  new AppError(503, 'UNAVAILABLE', 'Chưa kết nối được. Bấm thử lại nhé.', { retryable: true })
