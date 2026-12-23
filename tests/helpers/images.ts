import sharp from 'sharp'

/** Ảnh tổng hợp cho test, không dùng ảnh người thật. */
export function solidPng(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 4, background: { r: 200, g: 60, b: 80, alpha: 0.6 } },
  })
    .png()
    .toBuffer()
}

/** JPEG ngang, gắn cờ EXIF “xoay 90 độ” và vị trí chụp giả. */
export function rotatedJpeg(): Promise<Buffer> {
  return sharp({
    create: { width: 400, height: 200, channels: 3, background: { r: 10, g: 120, b: 90 } },
  })
    .withExif({ IFD0: { Copyright: 'bi-mat', Make: 'MayAnhTest' } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer()
}
