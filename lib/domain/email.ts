import { EMAIL_DOMAIN } from './constants.ts'

const LOCAL_PART = /^[a-z0-9._%+'-]{1,64}$/

/** Chỉ bỏ khoảng trắng hai đầu và đổi chữ thường. Giữ nguyên dấu chấm và phần +. */
export function normalizeEmail(raw: string): string {
  return raw.replace(/^[\s\u200b\ufeff]+|[\s\u200b\ufeff]+$/g, '').toLowerCase()
}

/** Đúng một dấu @ và miền bằng chính xác athena.studio, không nhận miền phụ hay miền giả đuôi. */
export function isCompanyEmail(email: string): boolean {
  const parts = email.split('@')
  if (parts.length !== 2) return false
  const [local, domain] = parts as [string, string]
  return domain === EMAIL_DOMAIN && LOCAL_PART.test(local)
}

export function parseEmailList(raw: string | undefined): string[] {
  return [...new Set((raw ?? '').split(/[,;\s]+/).map(normalizeEmail).filter(Boolean))]
}
