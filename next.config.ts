import type { NextConfig } from 'next'

/**
 * Chế độ diễn tập được chốt lúc build bằng `npm run demo`, không phải lúc chạy.
 * - File có đuôi .demo.ts(x) chỉ được Next nhận ra ở bản demo.
 * - BUILD_MODE được thay thẳng vào mã, nên nhánh demo bị loại khỏi bản production.
 */
const demo = process.env.GIFT_MATCH_DEMO === '1'

const config: NextConfig = {
  distDir: demo ? '.next-demo' : '.next',
  pageExtensions: demo ? ['demo.tsx', 'demo.ts', 'tsx', 'ts'] : ['tsx', 'ts'],
  env: { BUILD_MODE: demo ? 'demo' : 'production' },
  serverExternalPackages: ['firebase-admin', 'sharp'],
  poweredByHeader: false,
  reactStrictMode: true,
  agentRules: false,
  devIndicators: false,
  images: {
    localPatterns: [{ pathname: '/bodies/**', search: '' }],
    deviceSizes: [640, 1080],
    imageSizes: [96, 192, 384],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Cửa sổ đăng nhập Google cần giữ liên lạc với trang đã mở nó.
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ]
  },
}

export default config
