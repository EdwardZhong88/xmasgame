/**
 * Dựng lại 6 thân nhân vật vào public/bodies: `npm run art`
 * - *.png là bản app dùng. Muốn thay bằng ảnh ChatGPT chỉ cần chép đè đúng tên file.
 * - fallback/*.svg là bản dự phòng khi PNG bị thiếu hoặc hỏng.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { BODIES, bodySvg } from './bodies.mjs'
import { PROPS } from './stage.mjs'

const out = fileURLToPath(new URL('../public/bodies/', import.meta.url))
const stage = fileURLToPath(new URL('../public/stage/', import.meta.url))
mkdirSync(`${out}fallback`, { recursive: true })
mkdirSync(stage, { recursive: true })

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
)
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } })
for (const key of Object.keys(BODIES)) {
  const svg = bodySvg(key)
  writeFileSync(`${out}fallback/${key}.svg`, svg)
  await page.setContent(`<style>body{margin:0}</style>${svg}`)
  const raw = await page.screenshot({ omitBackground: true })
  const png = await sharp(raw).png({ palette: true, quality: 92, effort: 8, dither: 0.6 }).toBuffer()
  writeFileSync(`${out}${key}.png`, png)
  console.log(`${key}.png ${Math.round(png.length / 1024)} KB`)
}

/** Đạo cụ sân khấu dùng thẳng bản WebP đã thu nhỏ. */
const SIZES = { tree: 1024, stocking: 256 }
for (const [name, svg] of Object.entries(PROPS)) {
  await page.setContent(`<style>body{margin:0}</style>${svg}`)
  const raw = await page.screenshot({ omitBackground: true })
  const size = SIZES[name] ?? 720
  const webp = await sharp(raw).resize(size, size).webp({ quality: 82, alphaQuality: 90 }).toBuffer()
  writeFileSync(`${stage}${name}.webp`, webp)
  console.log(`${name}.webp ${Math.round(webp.length / 1024)} KB`)
}
await browser.close()
