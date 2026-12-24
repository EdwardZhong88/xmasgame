import { describe, expect, it } from 'vitest'
import { callNames, circleLine } from '../lib/domain/names.ts'
import { createWorld, MC, type World } from './helpers/world.ts'
import { solidPng } from './helpers/images.ts'

/** Danh sách 18 người, xóa một người rồi chơi với 17. */
async function removeOne(world: World): Promise<string> {
  await world.invite(18)
  const target = (await world.roster()).members[4]
  const { revision } = await world.state()
  const res = await world.call('DELETE', `/admin/members/${target?.id}`, {
    body: { expectedRevision: revision },
  })
  expect(res.status).toBe(200)
  return target?.email ?? ''
}

describe('bỏ một người, còn 17', () => {
  it('chơi trọn lượt với 7 cặp và một nhóm ba', async () => {
    const world = createWorld()
    const removed = await removeOne(world)
    const { members } = await world.roster()
    const bytes = new Uint8Array(await solidPng(40, 40))
    for (const m of members) await world.call('PUT', `/admin/members/${m.id}/photo`, { raw: bytes })
    for (const step of ['/admin/draw', '/admin/open'])
      expect((await world.command(step)).status, step).toBe(200)
    expect((await world.state()).playerCount).toBe(17)
    expect((await world.call('GET', '/state', { as: removed })).status).toBe(403)

    const emails = await world.selected()
    for (const [i, e] of emails.entries()) {
      if (i === 16) expect((await world.state()).state).toBe('OPEN')
      expect((await world.submit(e, 'ABCD'[i % 4]?.repeat(5) ?? 'AAAAA')).status).toBe(200)
    }
    expect(await world.state()).toMatchObject({ state: 'READY', submittedCount: 17 })
    expect((await world.command('/admin/match')).body).toMatchObject({ pairCount: 8 })

    for (let i = 1; i <= 8; i++) {
      expect((await world.state()).state).toBe(i === 1 ? 'MATCHED' : 'REVEALING')
      expect((await world.reveal(i)).status).toBe(200)
    }
    const { state, reveals } = await world.state()
    expect(state).toBe('FINISHED')
    expect((await world.reveal(9)).status).toBe(409)

    const trios = reveals.filter((r) => r.third)
    expect(trios).toHaveLength(1)
    expect(trios[0]?.mcLine).toContain('Nhóm ba duy nhất')
    const ids = reveals.flatMap((r) => [r.left.id, r.right.id, ...(r.third ? [r.third.id] : [])])
    expect(new Set(ids).size).toBe(17)

    // Người chơi xem được ảnh của cả ba người trong nhóm ba sau khi mở.
    const photo = await world.call('GET', `/photos/${trios[0]?.third?.photo?.id}`, {
      as: emails[0] ?? '',
    })
    expect(photo.status).toBe(200)
    expect((await world.call('POST', '/admin/stage', { body: { mode: 'grid' } })).status).toBe(200)
    expect((await world.command('/admin/close', { confirm: true })).status).toBe(200)
  })

  it('trước khi mở hộp có nhóm ba thì không lộ ai', async () => {
    const world = createWorld()
    await removeOne(world)
    for (const step of ['/admin/draw', '/admin/open', '/admin/match']) {
      if (step === '/admin/match')
        for (const e of await world.selected()) await world.submit(e, 'ABCDA')
      expect((await world.command(step)).status, step).toBe(200)
    }
    const { text } = await world.call('GET', '/state?view=stage', { as: MC })
    expect(text).not.toMatch(/Bạn \d\d|third|Nhóm ba/)
  })

  it('đọc tên theo vòng tròn, trùng tên gọi thì thêm chữ đệm', () => {
    expect(callNames(['Trần Anh Vũ', 'Lê Xuân Vũ', 'Phan Bảo Ngân'])).toEqual([
      'Anh Vũ',
      'Xuân Vũ',
      'Ngân',
    ])
    expect(circleLine(['Mít', 'Bơ', 'Cam'])).toBe('Mít tặng Bơ, Bơ tặng Cam, Cam tặng Mít.')
  })
})
