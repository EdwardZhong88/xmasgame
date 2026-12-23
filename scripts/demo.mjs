/** Bản diễn tập: npm run demo. Dữ liệu giả, không cần Google. */
import { spawnSync, spawn } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'

const team = process.argv.includes('--team')
const port = process.env.PORT ?? '3000'
const lan = Object.values(networkInterfaces()).flat().find((n) => n?.family === 'IPv4' && !n.internal)?.address
// Danh sách thật chỉ mở cho chính máy này, vì bản diễn tập không có đăng nhập.
const host = team ? '127.0.0.1' : '0.0.0.0'
const origin = team || !lan ? `http://localhost:${port}` : `http://${lan}:${port}`
const env = {
  ...process.env,
  GIFT_MATCH_DEMO: '1',
  APP_ORIGIN: process.env.APP_ORIGIN ?? origin,
  ...(team ? { DEMO_ROSTER_DIR: 'private/event', DEMO_ADMIN_EMAILS: process.env.DEMO_ADMIN_EMAILS ?? '' } : {}),
}
if (team && !existsSync('private/event/roster.csv')) {
  console.error('Chưa có private/event/roster.csv.')
  process.exit(1)
}

const next = join('node_modules', 'next', 'dist', 'bin', 'next')
const newest = (dir) =>
  Math.max(0, ...readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((f) => f.isFile())
    .map((f) => statSync(join(f.parentPath, f.name)).mtimeMs))
const stamp = '.next-demo/BUILD_ID'
const sources = ['app', 'components', 'lib', 'styles', 'public']
if (!existsSync(stamp) || statSync(stamp).mtimeMs < Math.max(...sources.map(newest))) {
  console.log('Đang dựng bản diễn tập, lần đầu mất khoảng một phút…')
  const built = spawnSync(process.execPath, [next, 'build'], { env, stdio: 'inherit' })
  if (built.status !== 0) process.exit(built.status ?? 1)
}
console.log(`\nDIỄN TẬP đã sẵn sàng:
  MC            http://localhost:${port}/admin
  Màn hình lớn  http://localhost:${port}/stage
  Người chơi    ${env.APP_ORIGIN}\n`)
spawn(process.execPath, [next, 'start', '-p', port, '-H', host], { env, stdio: 'inherit' })
