import { describe, expect, it } from 'vitest'
import type { StateDto } from '../lib/domain/dto.ts'
import { paths } from '../lib/server/docs.ts'
import { createWorld, MC, player, secondServer, toAnswers, type World } from './helpers/world.ts'
import { solidPng } from './helpers/images.ts'

const count = async (world: World, name: 'submissions' | 'drafts' | 'reveals' | 'private' | 'rounds') =>
  (await world.ctx.store.list(paths(world.ctx.config.eventId).collection(name))).length

const reset = (world: World) => world.command('/admin/reset', { confirm: true })

describe('chơi lại từ đầu', () => {
  it('xóa bài nộp và kết quả, giữ danh sách, ảnh và dấu có mặt', async () => {
    const world = createWorld()
    await world.openRound(19)
    const photo = (await world.roster()).members[0]?.id
    await world.call('PUT', `/admin/members/${photo}/photo`, {
      raw: new Uint8Array(await solidPng(60, 60)),
    })
    const emails = await world.selected()
    await world.call('PUT', '/me/draft', {
      as: emails[0] ?? '',
      body: { answers: toAnswers('AB'), lastQuestion: 2, draftRevision: 0 },
    })
    for (const e of emails) await world.submit(e, 'AAAAA')
    await world.command('/admin/match')
    for (let i = 1; i <= 4; i++) await world.reveal(i)
    const before = await world.state()

    expect((await world.command('/admin/reset')).status).toBe(422)
    expect((await reset(world)).status).toBe(200)

    for (const name of ['submissions', 'drafts', 'reveals', 'private', 'rounds'] as const)
      expect(await count(world, name), name).toBe(0)
    const state = await world.state()
    expect(state).toMatchObject({
      state: 'DRAFT',
      submittedCount: 0,
      revealedCount: 0,
      reveals: [],
      stageIndex: 0,
    })
    expect(state.round > before.round).toBe(true)
    expect(state.revision).toBeGreaterThan(before.revision)
    const roster = await world.roster()
    expect(roster).toMatchObject({ presentCount: 19, selectedIds: [], reserveIds: [] })
    expect(roster.members.every((m) => m.status === 'invited' && !m.submitted && !m.absent)).toBe(true)
    expect(roster.members.filter((m) => m.photo)).toHaveLength(1)
    expect((await world.state(emails[0])).me?.status).toBe('invited')
  })

  it('chơi lại trọn lượt mới, kể cả sau khi đã đóng, không dính cặp cũ', async () => {
    const world = createWorld()
    const other = secondServer(world)
    await world.matched((i) => 'ABCD'[i % 4]?.repeat(5) ?? 'AAAAA')
    for (let i = 1; i <= 9; i++) await world.reveal(i)
    const old = (await other.state()).reveals.map((r) => `${r.left.id}-${r.right.id}`)
    await world.command('/admin/close', { confirm: true })
    expect((await reset(world)).status).toBe(200)

    for (const step of ['/admin/draw', '/admin/open'])
      expect((await world.command(step)).status, step).toBe(200)
    // Đáp án khác hẳn lượt trước, nên bộ nhớ đệm cũ mà còn sót thì lộ ngay.
    const emails = await world.selected()
    for (const [i, e] of emails.entries())
      expect((await world.submit(e, 'DCBA'[Math.floor(i / 5)]?.repeat(5) ?? 'AAAAA')).status).toBe(200)
    expect((await world.command('/admin/match')).status).toBe(200)
    for (let i = 1; i <= 9; i++) expect((await world.reveal(i)).status).toBe(200)
    const fresh = await other.state()
    expect(fresh.reveals).toEqual((await world.state()).reveals)
    expect(new Set(fresh.reveals.flatMap((r) => [r.left.id, r.right.id])).size).toBe(18)
    expect(fresh.reveals.map((r) => `${r.left.id}-${r.right.id}`)).not.toEqual(old)
  })

  it('chỉ MC làm được, bấm hai lần chỉ tính một, người đang nộp dở bị từ chối gọn', async () => {
    const world = createWorld()
    await world.openRound()
    const [a = ''] = await world.selected()
    const { revision } = await world.state()
    const body = { expectedRevision: revision, confirm: true }
    expect((await world.call('POST', '/admin/reset', { as: player(3), body })).status).toBe(403)

    const [first, again, late] = await Promise.all([
      world.call('POST', '/admin/reset', { body, key: 'choi-lai-0001' }),
      world.call('POST', '/admin/reset', { body, key: 'choi-lai-0001' }),
      secondServer(world).submit(a, 'ABCDA'),
    ])
    const state: StateDto = await world.state(MC)
    if (first?.status === 200) {
      expect(again?.status).toBe(200)
      expect(late?.status).not.toBe(200)
      expect(state).toMatchObject({ state: 'DRAFT', submittedCount: 0 })
    } else {
      // Bài kịp vào trước thì revision đã đổi, lệnh chơi lại phải được MC bấm lại.
      expect(late?.status).toBe(200)
      expect(state).toMatchObject({ state: 'OPEN', submittedCount: 1 })
    }
    expect(await count(world, 'submissions')).toBe(state.submittedCount)
  })

  it('còn ở bước chuẩn bị thì không có gì để chơi lại', async () => {
    const world = createWorld()
    await world.invite(18)
    expect((await reset(world)).status).toBe(409)
  })
})
