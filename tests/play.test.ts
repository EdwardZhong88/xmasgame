import { describe, expect, it } from 'vitest'
import type { DraftDto } from '../lib/domain/dto.ts'
import { paths, type DraftDoc, type SubmissionDoc } from '../lib/server/docs.ts'
import { createWorld, secondServer, toAnswers, type World } from './helpers/world.ts'

const saveDraft = (world: World, as: string, text: string, draftRevision: number, last = text.length) =>
  world.call<DraftDto>('PUT', '/me/draft', {
    as,
    body: { answers: toAnswers(text), lastQuestion: Math.max(1, last), draftRevision },
  })

const submissions = (world: World) =>
  world.ctx.store.list<SubmissionDoc>(paths(world.ctx.config.eventId).collection('submissions'))

describe('trả lời câu hỏi', () => {
  it('A05: mọi người nhận cùng 5 câu, cùng thứ tự, không kèm lời dẫn', async () => {
    const world = createWorld()
    await world.openRound()
    const [a, b] = await world.selected()
    const one = await world.state(a)
    const two = await world.state(b)
    expect(one.questions).toEqual(two.questions)
    expect(one.questions?.map((q) => q.id)).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'Q5'])
    expect(one.questions?.every((q) => q.options.map((o) => o.id).join('') === 'ABCD')).toBe(true)
    expect(JSON.stringify(one)).not.toContain('Hai điều phối viên')
  })

  it('A06: thoát sau câu 3 rồi quay lại thấy đúng nháp, sửa câu 1 được giữ', async () => {
    const world = createWorld()
    await world.openRound()
    const [me = ''] = await world.selected()
    expect((await saveDraft(world, me, 'ABC', 0)).body.revision).toBe(1)

    const restored = await world.call<DraftDto>('GET', '/me/draft', { as: me })
    expect(restored.body).toEqual({ answers: toAnswers('ABC'), lastQuestion: 3, revision: 1 })

    const edited = await saveDraft(world, me, 'DBC', 1, 1)
    expect(edited.body.answers).toEqual(toAnswers('DBC'))
    const again = await world.call<DraftDto>('GET', '/me/draft', { as: me })
    expect(again.body.answers).toEqual(toAnswers('DBC'))
  })

  it('hai tab cùng sửa nháp: tab cầm bản cũ nhận 409 kèm bản mới nhất', async () => {
    const world = createWorld()
    await world.openRound()
    const [me = ''] = await world.selected()
    await saveDraft(world, me, 'A', 0)
    await saveDraft(world, me, 'AB', 1)
    const stale = await saveDraft(world, me, 'C', 1)
    expect(stale.status).toBe(409)
    expect(stale.body).toMatchObject({
      error: { code: 'DRAFT_CONFLICT', details: { answers: toAnswers('AB'), revision: 2 } },
    })
  })

  it('A07: thiếu câu, thừa câu 6, ký tự E hoặc sai phiên bản đều bị từ chối', async () => {
    const world = createWorld()
    await world.openRound()
    const [me = ''] = await world.selected()
    const missing = await world.submit(me, 'ABCD')
    expect(missing.status).toBe(422)
    expect(missing.body).toMatchObject({ error: { details: { missing: ['Q5'] } } })
    expect((await world.submit(me, 'ABCDAA')).status).toBe(422)
    expect((await world.submit(me, 'ABCDE')).status).toBe(422)
    expect((await world.submit(me, 'ABCDA', { version: 'ban-cu' })).status).toBe(422)
    expect((await world.state()).submittedCount).toBe(0)
  })

  it('A08: chạm hai lần, hai tab và thử lại sau timeout chỉ tính một bài', async () => {
    const world = createWorld()
    await world.openRound()
    const other = secondServer(world)
    const [me = ''] = await world.selected()
    const results = await Promise.all([
      world.submit(me, 'ABCDA', { key: 'lan-nop-0001' }),
      world.submit(me, 'ABCDA', { key: 'lan-nop-0001' }),
      other.submit(me, 'ABCDA', { key: 'tab-khac-0002' }),
    ])
    expect(results.map((r) => r.status)).toEqual([200, 200, 200])
    expect(new Set(results.map((r) => r.text)).size).toBe(1)
    expect((await world.state()).submittedCount).toBe(1)
    expect(await submissions(world)).toHaveLength(1)

    const changed = await world.submit(me, 'DDDDD')
    expect(changed.status).toBe(409)
    expect(changed.body).toMatchObject({ error: { code: 'ALREADY_SUBMITTED' } })
    expect((await saveDraft(world, me, 'DDDDD', 0)).status).toBe(409)
    expect((await submissions(world))[0]?.data.answers).toBe('ABCDA')
  })

  it('hai tab nộp hai nội dung khác nhau cùng lúc: đúng một bài thắng', async () => {
    const world = createWorld()
    await world.openRound()
    const [me = ''] = await world.selected()
    const results = await Promise.all([
      world.submit(me, 'AAAAA'),
      secondServer(world).submit(me, 'BBBBB'),
    ])
    expect(results.map((r) => r.status).sort()).toEqual([200, 409])
    expect((await world.state()).submittedCount).toBe(1)
  })

  it('18 người gửi cùng một lúc: đếm đủ 18 và tự chuyển READY', async () => {
    const world = createWorld()
    await world.openRound()
    const emails = await world.selected()
    const results = await Promise.all(emails.map((e) => world.submit(e, 'ABCDA')))
    expect(results.every((r) => r.status === 200)).toBe(true)
    const state = await world.state()
    expect(state).toMatchObject({ state: 'READY', submittedCount: 18 })

    // Bấm gửi lại sau khi đã khóa lượt vẫn nhận đúng biên nhận cũ.
    const again = await world.submit(emails[0] ?? '', 'ABCDA')
    expect(again.status).toBe(200)
    expect(again.text).toBe(results[0]?.text)
  })

  it('A09: thay người trong lúc người cũ đang nộp, chỉ một thao tác thắng', async () => {
    for (let round = 0; round < 12; round++) {
      const world = createWorld()
      await world.openRound(20)
      const { members, selectedIds, reserveIds, revision } = await world.roster()
      const outgoing = members.find((m) => m.id === selectedIds[0])
      const submit = () => world.submit(outgoing?.email ?? '', 'ABCDA')
      const replace = () =>
        secondServer(world).call('POST', '/admin/replace', {
          body: { expectedRevision: revision, outgoingId: outgoing?.id, reserveId: reserveIds[0] },
        })
      const [first, second] = await Promise.all(
        round % 2 ? [submit(), replace()] : [replace(), submit()],
      )
      const statuses = [first?.status, second?.status]
      expect(statuses.filter((s) => s === 200)).toHaveLength(1)

      const after = await world.roster()
      expect(after.selectedIds).toHaveLength(18)
      expect(new Set(after.selectedIds).size).toBe(18)
      const won = after.selectedIds.includes(outgoing?.id ?? '') ? 1 : 0
      expect((await world.state()).submittedCount).toBe(won)
      expect(await submissions(world)).toHaveLength(won)
    }
  })

  it('người vừa bị thay không lưu nháp hay nộp được nữa, nháp cũ bị xóa', async () => {
    const world = createWorld()
    await world.openRound(19)
    const [out = ''] = await world.selected()
    await saveDraft(world, out, 'ABC', 0)
    const before = await world.roster()
    const outgoing = before.members.find((m) => m.email === out)
    const res = await world.command('/admin/replace', {
      outgoingId: outgoing?.id,
      reserveId: before.reserveIds[0],
    })
    expect(res.status).toBe(200)
    expect((await world.submit(out, 'ABCDA')).status).toBe(403)
    expect((await saveDraft(world, out, 'ABCD', 1)).status).toBe(403)
    const draft = await world.ctx.store.get<DraftDoc>(
      paths(world.ctx.config.eventId).draft(outgoing?.id ?? ''),
    )
    expect(draft).toBeNull()

    const after = await world.roster()
    const incoming = after.members.find((m) => m.id === before.reserveIds[0])
    expect(incoming).toMatchObject({
      status: 'selected',
      slot: outgoing?.slot,
      bodyKey: outgoing?.bodyKey,
      submitted: false,
    })
    expect((await world.submit(incoming?.email ?? '', 'ABCDA')).status).toBe(200)
  })
})
