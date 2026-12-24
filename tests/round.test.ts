import { describe, expect, it } from 'vitest'
import type { CommandDto, RosterDto } from '../lib/domain/dto.ts'
import { paths, type AuditDoc, type ResultDoc } from '../lib/server/docs.ts'
import { createWorld, MC, player, secondServer, type World } from './helpers/world.ts'

const resultOf = (world: World) =>
  world.ctx.store.get<ResultDoc>(paths(world.ctx.config.eventId).result)

describe('bốc người và mở lượt', () => {
  it('A04: dưới 4 người thì chặn, 17 và 18 lấy hết, 21 còn 3 dự bị không trùng', async () => {
    const short = createWorld()
    await short.invite(3)
    const blocked = await short.command('/admin/draw')
    expect(blocked.status).toBe(422)
    expect(blocked.body).toMatchObject({ error: { code: 'NOT_ENOUGH_PLAYERS' } })
    expect((await short.command('/admin/open')).status).toBe(422)

    for (const [n, reserves] of [
      [17, 0],
      [18, 0],
      [21, 3],
    ] as const) {
      const seats = Math.min(n, 18)
      const world = createWorld()
      await world.invite(n)
      expect((await world.command('/admin/draw')).status).toBe(200)
      const { selectedIds, reserveIds, members } = await world.roster()
      expect(selectedIds).toHaveLength(seats)
      expect(reserveIds).toHaveLength(reserves)
      expect(new Set([...selectedIds, ...reserveIds]).size).toBe(n)
      const bodies = Object.groupBy(
        members.filter((m) => m.status === 'selected'),
        (m) => m.bodyKey,
      )
      expect(Object.values(bodies).every((g) => (g?.length ?? 0) <= 3)).toBe(true)
      expect(members.filter((m) => m.slot).map((m) => m.slot).sort((a, b) => Number(a) - Number(b))).toEqual(
        Array.from({ length: seats }, (_, i) => i + 1),
      )
    }
  })

  it('đổi người có mặt sau khi bốc thì phải bốc lại', async () => {
    const world = createWorld()
    await world.invite(20)
    await world.command('/admin/draw')
    const before = await world.roster()
    const someone = before.reserveIds[0]
    await world.call('PATCH', `/admin/members/${someone}`, { body: { present: false } })
    const after = await world.roster()
    expect(after.selectedIds).toEqual([])
    expect(after.members.every((m) => m.status === 'invited' && m.slot === null)).toBe(true)
    const open = await world.command('/admin/open')
    expect(open.status).toBe(422)
    expect(open.body).toMatchObject({ error: { code: 'DRAW_FIRST' } })
  })

  it('sửa tên không làm mất kết quả bốc, nhưng trùng tên thì không bốc và không mở được', async () => {
    const world = createWorld()
    await world.invite(18)
    await world.command('/admin/draw')
    const { members } = await world.roster()
    await world.call('PATCH', `/admin/members/${members[0]?.id}`, {
      body: { displayName: ` ${members[1]?.name.toUpperCase()} ` },
    })
    expect((await world.roster()).selectedIds).toHaveLength(18)
    for (const step of ['/admin/open', '/admin/draw']) {
      const res = await world.command(step)
      expect(res.status).toBe(409)
      expect(res.body).toMatchObject({ error: { code: 'DUPLICATE_NAMES' } })
    }
  })

  it('MC giữ revision cũ nhận 409, gửi lại cùng Idempotency-Key nhận kết quả cũ', async () => {
    const world = createWorld()
    await world.invite(18)
    const { revision } = await world.state()
    const body = { expectedRevision: revision }
    const first = await world.call<CommandDto>('POST', '/admin/draw', { body, key: 'boc-lan-0001' })
    const retry = await world.call<CommandDto>('POST', '/admin/draw', { body, key: 'boc-lan-0001' })
    expect(retry.status).toBe(200)
    expect(retry.body).toEqual(first.body)

    const stale = await world.call('POST', '/admin/draw', { body, key: 'boc-lan-0002' })
    expect(stale.status).toBe(409)
    expect(stale.body).toMatchObject({ error: { code: 'STATE_CHANGED' } })

    const reused = await world.call('POST', '/admin/draw', {
      body: { expectedRevision: revision + 1 },
      key: 'boc-lan-0001',
    })
    expect(reused.status).toBe(409)
    expect(reused.body).toMatchObject({ error: { code: 'KEY_REUSED' } })
  })

  it('không sửa, xóa hay nhập thêm được sau khi đã mở lượt', async () => {
    const world = createWorld()
    await world.openRound()
    const { members } = await world.roster()
    const { revision } = await world.state()
    const id = members[0]?.id
    const calls = await Promise.all([
      world.call('PATCH', `/admin/members/${id}`, { body: { displayName: 'Khác' } }),
      world.call('DELETE', `/admin/members/${id}`, { body: { expectedRevision: revision } }),
      world.call('POST', '/admin/present', { body: { ids: [id], present: false } }),
      world.call('POST', '/admin/import', {
        body: { rows: [{ displayName: 'Mới', email: 'moi@athena.studio' }], dryRun: false },
      }),
    ])
    expect(calls.map((c) => c.status)).toEqual([409, 409, 409, 409])
  })

  it('hết dự bị thì thêm người mới đúng miền, còn dự bị thì phải xác nhận', async () => {
    const world = createWorld()
    await world.openRound(19)
    const before = await world.roster()
    const outgoingId = before.selectedIds[0]
    const newMember = { displayName: 'Người mới', email: 'moi@athena.studio' }
    const blocked = await world.command('/admin/replace', { outgoingId, newMember })
    expect(blocked.body).toMatchObject({ error: { code: 'RESERVES_LEFT' } })

    const wrong = await world.command('/admin/replace', {
      outgoingId,
      newMember: { ...newMember, email: 'moi@gmail.com' },
      reservesGone: true,
    })
    expect(wrong.status).toBe(422)

    const ok = await world.command('/admin/replace', { outgoingId, newMember, reservesGone: true })
    expect(ok.status).toBe(200)
    const after = await world.roster()
    expect(after.selectedIds).toHaveLength(18)
    expect(after.members.find((m) => m.email === newMember.email)?.status).toBe('selected')
    expect((await world.submit(newMember.email, 'ABCDA')).status).toBe(200)

    // Người đang chơi không thể được thêm lần nữa vào suất khác.
    const dup = await world.command('/admin/replace', {
      outgoingId: after.selectedIds[1],
      newMember: { displayName: 'Nhân đôi', email: newMember.email },
      reservesGone: true,
    })
    expect(dup.body).toMatchObject({ error: { code: 'ALREADY_PLAYING' } })
  })
})

describe('ghép và mở hộp', () => {
  it('A10: thiếu bài hoặc có bài ngoài danh sách thì không tạo kết quả', async () => {
    const world = createWorld()
    await world.openRound()
    const emails = await world.selected()
    for (const e of emails.slice(1)) await world.submit(e, 'AAAAA')
    const early = await world.command('/admin/match')
    expect(early.status).toBe(409)
    expect(early.body).toMatchObject({ error: { code: 'NOT_READY' } })

    await world.submit(emails[0] ?? '', 'AAAAA')
    const path = paths(world.ctx.config.eventId)
    await world.ctx.store.add(path.collection('submissions'), 'nguoi-la', {
      answers: 'AAAAA',
      questionVersion: 'noel-2026-v1',
      submittedAt: new Date(),
      requestId: 'x',
    })
    const stray = await world.command('/admin/match')
    expect(stray.status).toBe(422)
    expect(await resultOf(world)).toBeNull()
    expect((await world.state()).state).toBe('READY')
  })

  it('A11 qua API: tất cả trùng thì tổng 45, câu trả lời không lộ cặp hay số cách', async () => {
    const world = createWorld()
    await world.openRound()
    for (const e of await world.selected()) await world.submit(e, 'AAAAA')
    const res = await world.command('/admin/match')
    expect(res.body).toEqual({ state: 'MATCHED', revision: expect.any(Number), pairCount: 9 })
    expect(await resultOf(world)).toMatchObject({ score: 45, ways: 34_459_425, algorithm: 'v2' })
  })

  it('A12 qua API: cặp 0 điểm dùng câu dẫn dự phòng', async () => {
    const world = createWorld()
    await world.matched((i) => (i === 0 ? 'BBBBB' : 'AAAAA'))
    for (let i = 1; i <= 9; i++) expect((await world.reveal(i)).status).toBe(200)
    const { reveals } = await world.state()
    const zero = reveals.filter((r) => r.sharedChoice === null)
    expect(zero).toHaveLength(1)
    expect(zero[0]?.mcLine).toContain('trùng gu lần đầu')
    expect(zero[0]?.perfect).toBe(false)
    expect(reveals.filter((r) => r.perfect)).toHaveLength(8)
  })

  it('A15: hai MC cùng bấm ghép chỉ lưu một kết quả', async () => {
    const world = createWorld()
    await world.openRound()
    for (const e of await world.selected()) await world.submit(e, 'ABCDA')
    const { revision } = await world.state()
    const other = secondServer(world)
    const body = { expectedRevision: revision }
    const replies = await Promise.all([
      world.call('POST', '/admin/match', { body }),
      other.call('POST', '/admin/match', { body, as: 'mc2@athena.studio' }),
    ])
    expect(replies.map((r) => r.status)).toEqual([200, 200])
    const saved = await resultOf(world)
    const later = await world.call('POST', '/admin/match', { body })
    expect(later.status).toBe(200)
    expect(await resultOf(world)).toEqual(saved)
  })

  it('A15: hai MC cùng mở hộp 4 thì chỉ hộp 4 được mở', async () => {
    const world = createWorld()
    await world.matched((i) => 'ABCD'[i % 4]?.repeat(5) ?? 'AAAAA')
    for (let i = 1; i <= 3; i++) await world.reveal(i)
    const replies = await Promise.all([
      world.reveal(4),
      new Promise<Awaited<ReturnType<World['reveal']>>>((resolve) => {
        void secondServer(world).reveal(4, { as: 'mc2@athena.studio' }).then(resolve)
      }),
    ])
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409])
    const first = await world.state()
    expect(first.revealedCount).toBe(4)
    expect((await world.reveal(6)).status).toBe(409)

    const again = await secondServer(world).state()
    expect(again.reveals).toEqual(first.reveals)
  })

  it('A17: tải lại sau hộp 6, phát lại không đổi số đếm, lần kế tiếp mở hộp 7', async () => {
    const world = createWorld()
    await world.matched()
    for (let i = 1; i <= 6; i++) await world.reveal(i)
    const stage = await secondServer(world).state(MC, 'stage')
    expect(stage).toMatchObject({ revealedCount: 6, stageIndex: 6, state: 'REVEALING' })
    expect(stage.reveals.at(-1)?.index).toBe(6)

    const replay = await world.call('POST', '/admin/stage', { body: { mode: 'replay', index: 2 } })
    expect(replay.status).toBe(200)
    const after = await world.state(MC, 'stage')
    expect(after).toMatchObject({ revealedCount: 6, stageMode: 'replay', stageIndex: 2, replaySeq: 1 })
    expect(after.reveals).toEqual(stage.reveals)

    expect((await world.call('POST', '/admin/stage', { body: { mode: 'replay', index: 7 } })).status).toBe(422)
    expect((await world.call('POST', '/admin/stage', { body: { mode: 'grid' } })).status).toBe(422)
    expect((await world.reveal(7)).status).toBe(200)
    expect(await world.state(MC, 'stage')).toMatchObject({ stageMode: 'current', stageIndex: 7 })
  })

  it('A19: mở đủ 9 cặp, xem lưới, đóng, không có hộp 10', async () => {
    const world = createWorld({ now: () => new Date('2026-12-24T13:00:00Z') })
    const emails = await world.matched((i) => 'ABCD'[i % 4]?.repeat(5) ?? 'AAAAA')
    for (let i = 1; i <= 9; i++) await world.reveal(i)
    const done = await world.state()
    expect(done.state).toBe('FINISHED')
    expect(new Set(done.reveals.flatMap((r) => [r.left.id, r.right.id])).size).toBe(18)
    expect((await world.reveal(10)).status).toBe(409)
    expect((await world.call('POST', '/admin/stage', { body: { mode: 'grid' } })).status).toBe(200)
    expect((await world.state(emails[0])).stageMode).toBe('grid')

    expect((await world.command('/admin/close')).status).toBe(422)
    expect((await world.command('/admin/close', { confirm: true })).status).toBe(200)

    const closed = await world.state(emails[0])
    expect(closed).toMatchObject({ state: 'CLOSED', me: null, reveals: [], submittedCount: null })
    const roster: RosterDto = await world.roster()
    expect(roster.purgeAt).toBe('2026-12-31T13:00:00.000Z')
    expect((await world.reveal(9)).status).toBe(409)
    expect((await world.call('POST', '/admin/stage', { body: { mode: 'grid' } })).status).toBe(409)
  })

  it('không đóng được khi chưa mở hết, không có đường nào ghép lại', async () => {
    const world = createWorld()
    await world.matched()
    await world.reveal(1)
    const before = await resultOf(world)
    expect((await world.command('/admin/close', { confirm: true })).status).toBe(409)
    expect((await world.command('/admin/draw')).status).toBe(409)
    expect((await world.command('/admin/open')).status).toBe(409)
    expect((await world.command('/admin/match')).body).toMatchObject({ state: 'REVEALING' })
    expect(await resultOf(world)).toEqual(before)
  })

  it('nhật ký ghi thao tác và lệnh bị từ chối, không ghi đáp án hay email', async () => {
    const world = createWorld()
    await world.matched(() => 'ABCDA')
    await world.reveal(5)
    const rows = await world.ctx.store.list<AuditDoc>(
      paths(world.ctx.config.eventId).collection('audit'),
    )
    const actions = rows.map((r) => `${r.data.action}:${r.data.outcome}`)
    for (const expected of ['import:ok', 'draw:ok', 'open:ok', 'match:ok', 'reveal:rejected:STATE_CHANGED'])
      expect(actions).toContain(expected)
    expect(JSON.stringify(rows)).not.toMatch(/ABCDA|player0|Bearer/)
    expect(rows.find((r) => r.data.action === 'open')?.data).toMatchObject({
      beforeState: 'DRAFT',
      afterState: 'OPEN',
    })
  })
})

describe('chạy nhiều server', () => {
  it('client gửi since thì không bao giờ nhận dữ liệu cũ hơn', async () => {
    const world = createWorld()
    await world.matched()
    const other = secondServer(world)
    await other.call('GET', '/state', { as: player(1) })
    await world.reveal(1)
    const { revision } = await world.state()
    const res = await other.call<{ revision: number }>('GET', `/state?since=${revision}`, { as: MC })
    expect(res.body.revision).toBe(revision)
  })
})
