import { describe, expect, it } from 'vitest'
import { CAPTIONS } from '../lib/content/captions.ts'
import { paths, type ResultDoc } from '../lib/server/docs.ts'
import { MemoryStore } from '../lib/store/memory.ts'
import { createWorld, MC, type World } from './helpers/world.ts'
import { solidPng } from './helpers/images.ts'

async function addPhotos(world: World): Promise<void> {
  const bytes = new Uint8Array(await solidPng(60, 60))
  for (const m of (await world.roster()).members)
    await world.call('PUT', `/admin/members/${m.id}/photo`, { raw: bytes })
}

/** Lượt chơi 18 người có ảnh, đã ghép xong, chưa mở hộp nào. */
async function matchedWithPhotos(world: World): Promise<string[]> {
  await world.openRound()
  await addPhotos(world)
  const emails = await world.selected()
  for (const [i, e] of emails.entries()) await world.submit(e, 'ABCD'[i % 4]?.repeat(5) ?? 'AAAAA')
  await world.command('/admin/match')
  return emails
}

describe('A16: không lộ kết quả trước khi mở', () => {
  it('mọi câu trả lời API trước và sau cặp 3 chỉ chứa cặp đã mở', async () => {
    const world = createWorld()
    const emails = await matchedWithPhotos(world)
    const result = await world.ctx.store.get<ResultDoc>(paths(world.ctx.config.eventId).result)
    const pairs = result?.pairs ?? []

    for (const opened of [0, 3]) {
      while ((await world.state()).revealedCount !== opened)
        await world.reveal(((await world.state()).revealedCount ?? 0) + 1)

      for (const view of ['player', 'stage'] as const) {
        const viewers = view === 'stage' ? [MC] : [MC, emails[0] ?? '', emails[7] ?? '']
        for (const viewer of viewers) {
          const { text, body } = await world.call<{ me: { id: string } | null }>(
            'GET',
            `/state?view=${view}`,
            { as: viewer },
          )
          for (const [i, pair] of pairs.entries()) {
            if (i < opened) continue
            const others = [pair.left, pair.right].filter((id) => id !== body.me?.id)
            for (const id of others) expect(text, `cặp ${i + 1}`).not.toContain(id)
          }
          const hidden = Object.values(CAPTIONS).filter((c) => text.includes(c))
          expect(hidden.length).toBeLessThanOrEqual(opened)
          expect(text).not.toMatch(/@athena\.studio|ABCDA|"score"|"ways"|answers/)
        }
      }
    }
  })

  it('ảnh: người chơi xem được ảnh mình và cặp đã mở, ảnh khác trả 404', async () => {
    const world = createWorld()
    const emails = await matchedWithPhotos(world)
    const { members } = await world.roster()
    const result = await world.ctx.store.get<ResultDoc>(paths(world.ctx.config.eventId).result)
    const photoOf = (id: string | undefined) => members.find((m) => m.id === id)?.photo?.id ?? ''
    const get = (as: string, photo: string) => world.call('GET', `/photos/${photo}`, { as })

    const viewer = members.find((m) => m.email === emails[0])
    const first = result?.pairs[0]
    const hidden = result?.pairs.slice(1).find((p) => p.left !== viewer?.id && p.right !== viewer?.id)
    const me = viewer?.email ?? ''

    expect((await get(me, photoOf(viewer?.id))).status).toBe(200)
    expect((await get(me, photoOf(hidden?.left))).status).toBe(404)
    const outsider = first && ![first.left, first.right].includes(viewer?.id ?? '')
    if (outsider) expect((await get(me, photoOf(first.left))).status).toBe(404)

    await world.reveal(1)
    const seen = await get(me, photoOf(first?.left))
    expect(seen.status).toBe(200)
    expect(seen.headers.get('cache-control')).toBe('private, no-store')
    expect(seen.headers.get('content-type')).toBe('image/webp')
    expect((await get(me, photoOf(hidden?.right))).status).toBe(404)
    expect((await get(MC, photoOf(hidden?.right))).status).toBe(200)
  })

  it('A19: sau khi đóng, đường dẫn ảnh cũ không đọc được, kể cả MC', async () => {
    const world = createWorld()
    const emails = await matchedWithPhotos(world)
    for (let i = 1; i <= 9; i++) await world.reveal(i)
    const photo = (await world.state(emails[0])).reveals[0]?.left.photo?.id ?? ''
    expect((await world.call('GET', `/photos/${photo}`, { as: emails[0] ?? '' })).status).toBe(200)
    await world.command('/admin/close', { confirm: true })
    for (const as of [emails[0] ?? '', MC])
      expect((await world.call('GET', `/photos/${photo}`, { as })).status).toBe(404)
    const admin = await world.state()
    expect(admin.reveals).toHaveLength(9)
    expect(JSON.stringify(admin.reveals)).not.toContain(photo)
  })
})

describe('chi phí Firestore', () => {
  it('20 máy hỏi trạng thái trong 2 giây chỉ tốn vài lượt đọc', async () => {
    const store = new MemoryStore()
    const world = createWorld({ store })
    const emails = await world.matched()
    for (let i = 1; i <= 4; i++) await world.reveal(i)
    for (const e of emails) await world.call('GET', '/state', { as: e })

    store.reads = 0
    for (let round = 0; round < 2; round++) {
      await Promise.all(emails.map((e) => world.call('GET', '/state', { as: e })))
      await world.call('GET', '/state?view=stage')
      await world.call('GET', '/admin/roster')
      await new Promise((r) => setTimeout(r, 950))
    }
    expect(store.reads).toBeLessThanOrEqual(3)
  })
})
