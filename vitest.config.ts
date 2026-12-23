import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  resolve: {
    alias: [
      // Gói này chỉ chặn import nhầm sang trình duyệt lúc build, test chạy trên Node nên bỏ qua.
      { find: 'server-only', replacement: at('./tests/helpers/empty.ts') },
      { find: /^@\//, replacement: at('./') },
    ],
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30_000,
  },
})
