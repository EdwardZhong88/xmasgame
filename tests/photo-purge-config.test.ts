import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { normalizePhoto, sniffFormat } from '../lib/server/photo-service.ts'
import { readConfig } from '../lib/server/config.ts'
import { dueEvents, purgeEvent } from '../lib/server/purge-service.ts'
import { createWorld, MC } from './helpers/world.ts'
import { rotatedJpeg, solidPng } from './helpers/images.ts'

describe('ảnh đầu', () => {
  it('xoay theo EXIF, thu về tối đa 768, giữ nền trong suốt và bỏ metadata', async () => {
    const jpeg = await normalizePhoto(await rotatedJpeg())
    const meta = await sharp(jpeg.bytes).metadata()
    expect([meta.width, meta.height]).toEqual([200, 400])
    expect(meta.exif).toBeUndefined()
    expect(meta.orientation).toBeUndefined()

    const png = await normalizePhoto(await solidPng(1600, 1200))
    const after = await sharp(png.bytes).metadata()
    expect([after.width, after.height, after.hasAlpha]).toEqual([768, 576, true])
    expect(png.contentType).toBe('image/webp')
  })

  it('từ chối SVG, file giả đuôi, ảnh hỏng, ảnh quá 20 megapixel', async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')
    expect(sniffFormat(svg)).toBeNull()
    const broken = (await solidPng(300, 300)).subarray(0, 200)
    const huge = await sharp({
      create: { width: 5000, height: 4100, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer()
    for (const bytes of [svg, new Uint8Array(0), broken, huge])
      await expect(normalizePhoto(bytes)).rejects.toMatchObject({ status: 422, code: 'BAD_PHOTO' })
  })

  it('thay ảnh tạo ID mới và xóa ảnh cũ, khóa sau khi đã ghép', async () => {
    const world = createWorld()
    await world.invite(1)
    const id = (await world.roster()).members[0]?.id
    const raw = new Uint8Array(await solidPng(80, 80))
    const put = () =>
      world.call<{ photo: { id: string; rev: number } }>('PUT', `/admin/members/${id}/photo`, { raw })
    const first = await put()
    const second = await put()
    expect(second.body.photo.rev).toBe(2)
    expect(second.body.photo.id).not.toBe(first.body.photo.id)
    expect((await world.call('GET', `/photos/${first.body.photo.id}`)).status).toBe(404)
    expect(await world.ctx.blobs.count('events/noel-test/photos/')).toBe(1)
    await world.call('DELETE', `/admin/members/${id}/photo`)
    expect(await world.ctx.blobs.count('events/noel-test/photos/')).toBe(0)

    const done = createWorld()
    await done.matched()
    const locked = (await done.roster()).members[0]?.id
    expect((await done.call('PUT', `/admin/members/${locked}/photo`, { raw })).status).toBe(409)
    expect(await done.ctx.blobs.count('events/noel-test/photos/')).toBe(0)
  })
})

describe('xóa dữ liệu sau 7 ngày', () => {
  it('chưa đóng, chưa tới hạn hoặc dry-run thì không xóa; tới hạn thì sạch', async () => {
    const closedAt = new Date('2026-12-24T14:00:00Z')
    const world = createWorld({ now: () => closedAt })
    const { store, blobs } = world.ctx
    const purge = (now: string, dryRun = false) =>
      purgeEvent(store, blobs, 'noel-test', { dryRun, now: new Date(now) })

    const emails = await world.matched()
    expect((await purge('2027-02-01T00:00:00Z')).status).toBe('not-closed')
    for (let i = 1; i <= 9; i++) await world.reveal(i)
    await world.command('/admin/close', { confirm: true })

    expect((await purge('2026-12-30T00:00:00Z')).status).toBe('not-due')
    expect(await dueEvents(store, new Date('2026-12-30T00:00:00Z'))).toEqual([])
    const dry = await purge('2027-01-01T00:00:00Z', true)
    expect(dry).toMatchObject({ status: 'dry-run', counts: { members: 18, submissions: 18, reveals: 9 } })
    expect((await world.roster()).members).toHaveLength(18)

    expect(await dueEvents(store, new Date('2027-01-01T00:00:00Z'))).toEqual(['noel-test'])
    expect(await purge('2027-01-01T00:00:00Z')).toMatchObject({ status: 'purged', remaining: 0 })
    for (const name of ['members', 'emailIndex', 'submissions', 'drafts', 'private', 'reveals', 'audit'])
      expect(await store.list(`events/noel-test/${name}`), name).toHaveLength(0)
    expect((await purge('2027-01-01T00:00:00Z')).status).toBe('already-purged')

    const later = await world.state(emails[0])
    expect(later).toMatchObject({ state: 'CLOSED', me: null, reveals: [] })
    expect((await world.state(MC)).reveals).toEqual([])
  })
})

describe('A20: cấu hình', () => {
  const full = {
    NEXT_PUBLIC_FIREBASE_API_KEY: 'key',
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'x.firebaseapp.com',
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'x',
    ADMIN_EMAILS: 'MC@athena.studio',
    EVENT_ID: 'noel-2026',
    APP_ORIGIN: 'https://qua.example.com/',
  }

  it('thiếu biến nào báo đúng tên biến đó, không lùi về demo', () => {
    expect(readConfig({})).toEqual({
      ok: false,
      missing: [
        'NEXT_PUBLIC_FIREBASE_API_KEY',
        'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
        'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
        'ADMIN_EMAILS',
        'EVENT_ID',
        'APP_ORIGIN',
      ],
      problems: [],
    })
    const ok = readConfig(full)
    expect(ok).toMatchObject({
      ok: true,
      config: { mode: 'production', appOrigin: 'https://qua.example.com', adminEmails: ['mc@athena.studio'] },
    })
  })

  it('trên Vercel bắt buộc có service account, tự lấy tên miền production', () => {
    const { APP_ORIGIN: _origin, ...rest } = full
    void _origin
    const vercel = { ...rest, VERCEL: '1', VERCEL_PROJECT_PRODUCTION_URL: 'qua-noel.vercel.app' }
    expect(readConfig(vercel)).toMatchObject({ ok: false, missing: ['FIREBASE_SERVICE_ACCOUNT'] })
    expect(readConfig({ ...vercel, FIREBASE_SERVICE_ACCOUNT: '{}' })).toMatchObject({
      ok: true,
      config: { appOrigin: 'https://qua-noel.vercel.app' },
    })
  })

  it('từ chối emulator trên bản triển khai, admin ngoài miền và origin sai', () => {
    const bad = [
      { ...full, FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099' },
      { ...full, ADMIN_EMAILS: 'mc@gmail.com' },
      { ...full, APP_ORIGIN: 'http://qua.example.com' },
      { ...full, EVENT_ID: 'Noel 2026' },
    ]
    for (const env of bad) {
      const result = readConfig(env)
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.problems).toHaveLength(1)
    }
  })
})
