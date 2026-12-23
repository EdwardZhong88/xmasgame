/**
 * Chạy trọn một lượt trên bản production, nối Firebase Emulator (Auth và Firestore).
 * Chỉ dùng tên và email giả. Cách bật emulator và server nằm trong README.
 */
import { randomUUID } from 'node:crypto'

const base = process.env.BASE ?? 'http://localhost:3200'
const eventId = process.env.EVENT_ID ?? 'noel-emulator'
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'
const MC = 'mc@athena.studio'
const people = Array.from({ length: 18 }, (_, i) => ({
  displayName: `Người thử ${String(i + 1).padStart(2, '0')}`,
  email: `thu${String(i + 1).padStart(2, '0')}@athena.studio`,
}))

/** Token do Auth Emulator cấp, cùng dạng với đăng nhập Google thật. */
async function tokenOf(email, extra = {}) {
  const google = JSON.stringify({ sub: `g-${email}`, email, email_verified: true, ...extra })
  const res = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=x`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postBody: `id_token=${encodeURIComponent(google)}&providerId=google.com`,
        requestUri: 'http://localhost',
        returnSecureToken: true,
      }),
    },
  )
  return (await res.json()).idToken
}

async function call(token, method, path, body) {
  const res = await fetch(`${base}/api/events/${eventId}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': randomUUID(),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  return { status: res.status, body: await res.json() }
}

let failed = 0
function check(name, ok, detail = '') {
  if (!ok) failed++
  console.log(`${ok ? 'ĐẠT ' : 'HỎNG'} ${name}${detail ? ` (${detail})` : ''}`)
}

const mc = await tokenOf(MC)
check('MC tạo sự kiện', (await call(mc, 'GET', '/state')).status === 200)
for (const [name, email] of [
  ['Gmail cá nhân bị chặn', 'ai-do@gmail.com'],
  ['miền phụ bị chặn', 'ai-do@hcm.athena.studio'],
  ['email công ty ngoài danh sách bị chặn', 'nguoila@athena.studio'],
])
  check(name, (await call(await tokenOf(email), 'GET', '/state')).status === 403)

check('nhập 18 người', (await call(mc, 'POST', '/admin/import', { rows: people, dryRun: false })).status === 200)
const { members } = (await call(mc, 'GET', '/admin/roster')).body
await call(mc, 'POST', '/admin/present', { ids: members.map((m) => m.id), present: true })
const revision = async () => (await call(mc, 'GET', '/state?view=stage')).body.revision
for (const step of ['draw', 'open'])
  check(step, (await call(mc, 'POST', `/admin/${step}`, { expectedRevision: await revision() })).status === 200)

const tokens = await Promise.all(people.map((p) => tokenOf(p.email)))
let started = Date.now()
const states = await Promise.all(tokens.map((t) => call(t, 'GET', '/state')))
check('18 người đăng nhập cùng lúc', states.every((s) => s.body.questions?.length === 5), `${Date.now() - started} ms`)

const questionVersion = states[0].body.questionVersion
started = Date.now()
const sent = await Promise.all(
  tokens.map((t, i) =>
    call(t, 'POST', '/me/submit', {
      questionVersion,
      answers: Object.fromEntries([0, 1, 2, 3, 4].map((q) => [`Q${q + 1}`, 'ABCD'[(i + q * i) % 4]])),
    }),
  ),
)
check('18 người nộp cùng lúc', sent.every((s) => s.status === 200), `${Date.now() - started} ms`)
check('ghép 9 cặp', (await call(mc, 'POST', '/admin/match', { expectedRevision: await revision() })).status === 200)
const hidden = JSON.stringify((await call(mc, 'GET', '/state?view=stage')).body)
check('chưa mở thì không lộ tên ai', !hidden.includes('Người thử'))
for (let i = 1; i <= 9; i++) {
  const res = await call(mc, 'POST', '/admin/reveal', { expectedIndex: i })
  if (res.status !== 200) check(`mở cặp ${i}`, false, String(res.status))
}
const end = (await call(tokens[0], 'GET', '/state')).body
check('đủ 9 cặp, 18 người khác nhau', new Set(end.reveals?.flatMap((r) => [r.left.id, r.right.id])).size === 18)
console.log(failed ? `\n${failed} mục hỏng` : '\nTất cả đều đạt')
process.exit(failed ? 1 : 0)
