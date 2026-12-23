/**
 * Trình duyệt nhúng trong app chat. Google chặn đăng nhập ở những nơi này,
 * mà quét QR bằng Zalo lại mở đúng trình duyệt nhúng, nên cần nhắc người chơi đổi.
 */
const IN_APP: [RegExp, string][] = [
  [/Zalo/i, 'Zalo'],
  [/FB_IAB|FBAN|FBAV|Messenger/i, 'Facebook'],
  [/Instagram/i, 'Instagram'],
  [/Line\//i, 'LINE'],
  [/MicroMessenger/i, 'WeChat'],
  [/TikTok|musical_ly|Bytedance/i, 'TikTok'],
]

export function inAppBrowser(userAgent: string): string | null {
  return IN_APP.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null
}
