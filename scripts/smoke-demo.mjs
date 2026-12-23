/** Chạy trọn một lượt trên bản diễn tập bằng trình duyệt thật và chụp lại từng màn hình. */
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const base = process.env.BASE ?? 'http://localhost:3100'
const out = process.env.SHOTS ?? 'test-results/shots'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const problems = []
const open = async (path, viewport, persona) => {
  const context = await browser.newContext({ viewport, deviceScaleFactor: viewport.width < 500 ? 2 : 1 })
  if (persona) await context.addInitScript((p) => sessionStorage.setItem('gift-match:persona', p), persona)
  const page = await context.newPage()
  page.on('pageerror', (e) => problems.push(`${path}: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && problems.push(`${path}: ${m.text()}`))
  await page.goto(base + path)
  return page
}
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` })
const PHONE = { width: 360, height: 740 }

const post = (action, body = {}) => fetch(`${base}/api/demo/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
await post('reset')

const welcome = await open('/', PHONE)
await welcome.getByRole('button', { name: 'Đăng nhập với Google' }).waitFor()
await welcome.waitForTimeout(700)
await shot(welcome, '01-chao')

const admin = await open('/admin', { width: 1360, height: 860 })
await admin.getByRole('button', { name: 'Bốc 18 người' }).click()
await admin.getByRole('button', { name: 'Mở trả lời' }).waitFor()
await shot(admin, '02-mc-chuan-bi')

const { players } = await fetch(`${base}/api/demo/personas`).then((r) => r.json())
const chosen = players.find((p) => p.status === 'selected')
const phone = await open('/', PHONE, chosen.email)
await phone.getByRole('button', { name: 'Đúng mình rồi!' }).waitFor()
await phone.waitForTimeout(500)
await shot(phone, '03-xac-nhan')
await phone.getByRole('button', { name: 'Đúng mình rồi!' }).click()
await admin.getByRole('button', { name: 'Mở trả lời' }).click()
const stage = await open('/stage', { width: 1920, height: 1080 })
await phone.getByRole('button', { name: 'Chơi thôi!' }).click({ timeout: 15000 })
for (let i = 0; i < 5; i++) {
  await phone.getByRole('radio').nth(i % 4).click()
  await phone.waitForTimeout(700)
  if (i === 1) await shot(phone, '04-cau-hoi')
  await phone.getByRole('button', { name: i < 4 ? 'Câu tiếp' : 'Xem lại 5 câu' }).click()
}
await phone.waitForTimeout(300)
await shot(phone, '05-chot-don')
await phone.getByRole('button', { name: 'Gửi 5 đáp án' }).click()
await phone.getByText('Quà đã lên xe tuần lộc!').waitFor()
await stage.waitForTimeout(2600)
await shot(stage, '06-tv-cay-thong')
await admin.waitForTimeout(2200)
await shot(admin, '07-mc-dang-tra-loi')
await post('fill')
await phone.waitForTimeout(2600)
await shot(phone, '08-da-gui')
await admin.getByRole('button', { name: 'Ghép 9 cặp' }).click({ timeout: 10000 })
await admin.getByRole('button', { name: 'Chốt, ghép luôn' }).click()
await stage.getByLabel('9 hộp quà chưa mở').waitFor({ timeout: 10000 })
await stage.waitForTimeout(600)
await shot(stage, '09-tv-9-hop')
for (let i = 1; i <= 9; i++) {
  await admin.getByRole('button', { name: i === 1 ? 'Mở cặp 1' : `Mở cặp tiếp theo (${i})` }).click({ timeout: 10000 })
  await stage.getByText(`Cặp 0${i}/09`).waitFor({ timeout: 10000 })
  if (i === 1) { await stage.waitForTimeout(3600); await shot(stage, '10-tv-cap-1'); await shot(admin, '11-mc-mo-hop') }
}
await stage.waitForTimeout(500)
await admin.getByRole('button', { name: 'Xem đủ 9 cặp' }).click({ timeout: 10000 })
await stage.getByLabel('Kết quả 9 cặp').waitFor({ timeout: 10000 })
await stage.waitForTimeout(600)
await shot(stage, '12-tv-luoi')
await phone.waitForTimeout(2800)
await phone.screenshot({ path: `${out}/13-ket-qua.png`, fullPage: true })
console.log(problems.length ? problems : 'Không có lỗi trình duyệt')
await browser.close()
