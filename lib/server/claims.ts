import { isCompanyEmail, normalizeEmail } from '../domain/email.ts'
import { AppError } from './errors.ts'

/** Phần cần kiểm tra trong ID token đã được Firebase Admin SDK xác minh chữ ký. */
export interface IdClaims {
  uid: string
  email?: string | undefined
  email_verified?: boolean | undefined
  firebase?: { sign_in_provider?: string | undefined } | undefined
}

/**
 * Chỉ nhận đăng nhập Google, email đã xác minh, đúng miền @athena.studio.
 * Việc email có trong danh sách sự kiện hay không được kiểm tra ở bước sau.
 */
export function checkClaims(claims: IdClaims): { uid: string; email: string } {
  if (claims.firebase?.sign_in_provider !== 'google.com')
    throw new AppError(403, 'GOOGLE_ONLY', 'Bạn đăng nhập bằng Google giúp mình nhé.')
  const email = normalizeEmail(claims.email ?? '')
  if (claims.email_verified !== true || !isCompanyEmail(email))
    throw new AppError(
      403,
      'WRONG_ACCOUNT',
      'Tài khoản này không phải email @athena.studio. Bạn đổi sang email công ty nhé.',
    )
  return { uid: claims.uid, email }
}
