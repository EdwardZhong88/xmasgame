import { isCompanyEmail, parseEmailList } from '../domain/email.ts'

export interface AppConfig {
  mode: 'demo' | 'production'
  eventId: string
  eventTitle: string
  /** Địa chỉ công khai của app, dùng để tạo QR. Không lấy từ header của request. */
  appOrigin: string
  adminEmails: readonly string[]
  storageBucket: string | null
  firebase: { apiKey: string; authDomain: string; projectId: string }
}

export type ConfigResult =
  | { ok: true; config: AppConfig }
  | { ok: false; missing: string[]; problems: string[] }

type Env = Record<string, string | undefined>

const DEFAULT_TITLE = 'Quà này của ai?'

export function isLocalOrigin(origin: string): boolean {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
}

/** Đọc cấu hình thật. Thiếu thì trả danh sách tên biến còn thiếu, không bao giờ lùi về demo. */
export function readConfig(env: Env): ConfigResult {
  const missing: string[] = []
  const problems: string[] = []
  const need = (name: string): string => {
    const value = env[name]?.trim()
    if (!value) missing.push(name)
    return value ?? ''
  }

  const firebase = {
    apiKey: need('NEXT_PUBLIC_FIREBASE_API_KEY'),
    authDomain: need('NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN'),
    projectId: need('NEXT_PUBLIC_FIREBASE_PROJECT_ID'),
  }
  const adminEmails = parseEmailList(need('ADMIN_EMAILS'))
  const eventId = need('EVENT_ID')

  // Trên Vercel có thể bỏ trống APP_ORIGIN: dùng tên miền production do Vercel cấp.
  const vercelHost = env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
  const rawOrigin = env.APP_ORIGIN?.trim() || (vercelHost ? `https://${vercelHost}` : '')
  if (!rawOrigin) missing.push('APP_ORIGIN')
  const appOrigin = rawOrigin.replace(/\/+$/, '')

  // Vercel không có Application Default Credentials nên bắt buộc có secret này.
  if (env.VERCEL && !env.FIREBASE_SERVICE_ACCOUNT?.trim()) missing.push('FIREBASE_SERVICE_ACCOUNT')

  if (eventId && !/^[a-z0-9][a-z0-9-]{2,59}$/.test(eventId))
    problems.push('EVENT_ID chỉ gồm chữ thường, số và dấu gạch ngang, từ 3 đến 60 ký tự.')
  if (appOrigin && !/^https:\/\/[^/\s]+$/.test(appOrigin) && !isLocalOrigin(appOrigin))
    problems.push('APP_ORIGIN phải bắt đầu bằng https:// và không có đường dẫn phía sau.')
  if (adminEmails.some((email) => !isCompanyEmail(email)))
    problems.push('ADMIN_EMAILS chỉ nhận email @athena.studio.')

  // Emulator chấp nhận token không chữ ký, nên chỉ được phép khi chạy trên máy cá nhân.
  const usesEmulator = Boolean(env.FIREBASE_AUTH_EMULATOR_HOST || env.FIRESTORE_EMULATOR_HOST)
  if (usesEmulator && (env.VERCEL || !isLocalOrigin(appOrigin)))
    problems.push('Đang bật Firebase Emulator trên bản triển khai. Hãy xóa các biến *_EMULATOR_HOST.')

  if (missing.length || problems.length) return { ok: false, missing, problems }
  return {
    ok: true,
    config: {
      mode: 'production',
      eventId,
      eventTitle: env.EVENT_TITLE?.trim() || DEFAULT_TITLE,
      appOrigin,
      adminEmails,
      storageBucket: env.FIREBASE_STORAGE_BUCKET?.trim() || null,
      firebase,
    },
  }
}
