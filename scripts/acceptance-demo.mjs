/**
 * Nghiệm thu bằng trình duyệt trên bản diễn tập: A05, A06, A16, A17, A18, A19.
 * Bật bản diễn tập trước, rồi: BASE=http://localhost:3000 node scripts/acceptance-demo.mjs
 */
import { chromium } from '@playwright/test'

const base = process.env.BASE ?? 'http://localhost:3000'
const event = `${base}/api/events/dien-tap`
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
)
let failed = 0
const check = (id, name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ĐẠT ' : 'HỎNG'} ${id} ${name}${detail ? ` (${detail})` : ''}`)
}
const PHONE = { width: 360, height: 740 }

const demo = (action, body = {}) =>
  fetch(`${base}/api/demo/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((r) => r.json())
const personas = () => fetch(`${base}/api/demo/personas`).then((r) => r.json())
await demo('reset')
const { mc } = await personas()
const as = (email) => ({ Authorization: `Bearer demo:${email}` })
const state = (view = 'stage', who = mc) =>
  fetch(`${event}/state?view=${view}`, { headers: as(who) }).then((r) => r.json())
const command = async (path, body = {}) => {
  const { revision } = await state()
  const res = await fetch(`${event}/admin/${path}`, {
    method: 'POST',
    headers: { ...as(mc), 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ expectedRevision: revision, ...body }),
  })
  if (!res.ok) throw new Error(`${path} ${res.status} ${await res.text()}`)
}

/** Mở trang trong vai một người và ghi lại mọi câu trả lời API trình duyệt nhận được. */
async function open(path, email, viewport, extra = {}) {
  const context = await browser.newContext({ viewport, ...extra })
  await context.addInitScript((p) => {
    sessionStorage.setItem('gift-match:persona', p)
    sessionStorage.setItem('gift-match:confirmed', p)
  }, email)
  const page = await context.newPage()
  const received = []
  page.on('response', async (r) => {
    if (r.url().includes('/api/events/')) received.push(await r.text().catch(() => ''))
  })
  await page.goto(base + path)
  return { page, received }
}
const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)

await command('draw')
await command('open')
const players = (await personas()).players.filter((p) => p.status === 'selected')
const [me, other] = players

const a = await open('/', me.email, PHONE)
const b = await open('/', other.email, PHONE)
const seen = []
for (const { page } of [a, b]) {
  await page.getByRole('button', { name: 'Chơi thôi!' }).click()
  seen.push(await page.locator('.options').innerText())
}
check('A05', 'hai điện thoại thấy cùng câu hỏi và cùng thứ tự A–D', seen[0] === seen[1])

const sizes = await a.page.evaluate(() => {
  const option = document.querySelector('.option')
  const foot = document.querySelector('.quiz-foot').getBoundingClientRect()
  document.querySelector('.option:last-child').scrollIntoView({ block: 'nearest' })
  return {
    font: getComputedStyle(option).fontSize,
    height: option.getBoundingClientRect().height,
    visible: foot.height < innerHeight / 2,
  }
})
check('A18', 'chữ lựa chọn 17px, nút cao trên 48px, thanh dưới không che hết', sizes.font === '17px' && sizes.height >= 48 && sizes.visible)
check('A18', 'trang câu hỏi 360px không tràn ngang', !(await overflow(a.page)))

for (let i = 0; i < 3; i++) {
  await a.page.getByRole('radio').nth(1).click()
  await a.page.getByText('Đã lưu').waitFor()
  await a.page.getByRole('button', { name: 'Câu tiếp' }).click()
}
await a.page.getByText('Đã lưu').waitFor()
await a.page.reload()
await a.page.getByText('Câu 4/5').waitFor()
check('A06', 'tải lại trang sau câu 3 vẫn ở đúng câu 4', true)
for (let i = 0; i < 2; i++) {
  await a.page.getByRole('radio').nth(1).click()
  await a.page.getByRole('button', { name: i ? 'Xem lại 5 câu' : 'Câu tiếp' }).click()
}
await a.page.getByRole('button', { name: 'Sửa câu 1' }).click()
await a.page.getByRole('radio').nth(3).click()
const edited = (await a.page.getByRole('radio').nth(3).innerText()).trim()
for (let i = 0; i < 5; i++)
  await a.page.getByRole('button', { name: i < 4 ? 'Câu tiếp' : 'Xem lại 5 câu' }).click()
check('A06', 'trang chốt đơn hiện bản sửa cuối', (await a.page.locator('.order-a').first().innerText()).trim() === edited)
await a.page.getByRole('button', { name: 'Gửi 5 đáp án' }).dblclick()
await a.page.getByText('Quà đã lên xe tuần lộc!').waitFor()
check('A08', 'chạm hai lần vào nút gửi chỉ tính một bài', (await state()).submittedCount === 1)

await demo('fill')
await command('match')
const names = players.map((p) => p.name)
const tv = await open('/stage', mc, { width: 1920, height: 1080 })
await tv.page.getByLabel('9 hộp quà chưa mở').waitFor()
await a.page.waitForTimeout(2500)
/** Tên người ở cặp chưa mở không được nằm trong DOM hay trong dữ liệu trình duyệt đã nhận. */
async function leaks({ page, received }, allowed) {
  const text = (await page.content()) + received.slice(-6).join('')
  return names.filter((n) => !allowed.includes(n) && new RegExp(`[">]${n}[<"]`).test(text))
}
check('A16', 'trước khi mở, màn hình lớn không chứa tên ai', (await leaks(tv, [])).length === 0)
check('A16', 'trước khi mở, điện thoại chỉ biết tên mình', (await leaks(a, [me.name])).length === 0)

const reveal = async (i) => {
  await command('reveal', { expectedIndex: i })
  await tv.page.getByText(`Cặp 0${i}/09`).waitFor()
}
for (let i = 1; i <= 3; i++) await reveal(i)
await a.page.waitForTimeout(2500)
const opened = (await state()).reveals.flatMap((r) => [r.left.name, r.right.name])
tv.received.splice(0, Math.max(0, tv.received.length - 1))
a.received.splice(0, Math.max(0, a.received.length - 1))
check('A16', 'sau cặp 3 không lộ cặp 4–9 trên màn hình lớn', (await leaks(tv, opened)).length === 0)
check('A16', 'sau cặp 3 không lộ cặp 4–9 trên điện thoại', (await leaks(a, [me.name, ...opened])).length === 0)
check('A16', 'màn hình lớn không có email', !(await tv.page.content()).includes('@athena.studio'))

for (let i = 4; i <= 6; i++) await reveal(i)
await tv.page.reload()
await tv.page.getByText('Cặp 06/09').waitFor()
check('A17', 'tải lại màn hình lớn sau hộp 6 vẫn ở cặp 6, không diễn lại', (await tv.page.locator('.pair').getAttribute('data-play')) === 'false')
await command('stage', { mode: 'replay', index: 6 })
await tv.page.locator('.pair[data-play="true"]').waitFor()
check('A17', 'phát lại chạy hiệu ứng, số hộp giữ 6', (await state()).revealedCount === 6)
await reveal(7)
check('A17', 'lần tiếp theo mở hộp 7', (await state()).revealedCount === 7)

const calm = await open('/stage', mc, { width: 1920, height: 1080 }, { reducedMotion: 'reduce' })
await calm.page.locator('.head').first().waitFor()
check('A18', 'bật giảm chuyển động thì đầu không lắc', (await calm.page.locator('.head').first().evaluate((e) => getComputedStyle(e).animationName)) === 'none')
await reveal(8)
await reveal(9)
await tv.page.waitForTimeout(400)
const size = await tv.page.locator('.pair-names').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
check('A18', 'cỡ tên trên TV 1080p từ 56px', size >= 56, `${Math.round(size)}px`)
await command('stage', { mode: 'grid' })
await tv.page.getByLabel('Kết quả 9 cặp').waitFor()
const grid = await tv.page.locator('.grid9').innerText()
check('A19', 'lưới có đủ 18 tên', names.every((n) => grid.includes(n)))
await a.page.waitForTimeout(2500)
check('A19', 'điện thoại đánh dấu “Cặp của bạn”', (await a.page.getByText('Cặp của bạn').count()) === 1)
check('A18', 'lưới trên điện thoại không tràn ngang', !(await overflow(a.page)))
await command('close', { confirm: true })
await a.page.getByText('Cảm ơn bạn đã chơi!').waitFor()
check('A19', 'đóng xong điện thoại chỉ còn lời cảm ơn', (await leaks({ page: a.page, received: [] }, [])).length === 0)

console.log(failed ? `\n${failed} mục hỏng` : '\nTất cả đều đạt')
await browser.close()
process.exit(failed ? 1 : 0)
