import { describe, expect, it } from 'vitest'
import { match } from '../lib/domain/match.mjs'
import { paths, type SubmissionDoc } from '../lib/server/docs.ts'
import { createWorld, player, seededRand, type World } from './helpers/world.ts'

const answersOf = async (world: World) =>
  (
    await world.ctx.store.list<SubmissionDoc>(
      paths(world.ctx.config.eventId).collection('submissions'),
    )
  ).map((s) => s.data.answers)

/** Danh sách đủ 18 người nhưng một số vắng mặt. */
async function openWithAbsent(world: World, away: number): Promise<void> {
  await world.invite(18, false)
  const { members } = await world.roster()
  await world.call('POST', '/admin/present', {
    body: { ids: members.slice(away).map((m) => m.id), present: true },
  })
  for (const step of ['/admin/draw', '/admin/open'])
    expect((await world.command(step)).status, step).toBe(200)
}

describe('người vắng mặt', () => {
  it('đáp án 0 không trùng với ai, kể cả với người vắng khác', () => {
    const rows = [
      ...Array.from({ length: 16 }, (_, i) => ({ id: `p${i}`, answers: 'AAAAA' })),
      { id: 'v1', answers: '00000' },
      { id: 'v2', answers: '00000' },
    ]
    const result = match(rows, seededRand(4))
    // 16 người có mặt ghép với nhau được 40 điểm, nên hai người vắng tự về một cặp 0 điểm.
    expect(result.score).toBe(40)
    const zero = result.pairs.filter((p) => p.score === 0)
    expect(zero).toHaveLength(1)
    expect([zero[0]?.left, zero[0]?.right].sort()).toEqual(['v1', 'v2'])
  })

  it('bỏ dấu có mặt thì vẫn đủ 18 suất, mở lượt là tự có bài 0 điểm', async () => {
    const world = createWorld()
    await openWithAbsent(world, 3)
    expect(await world.state()).toMatchObject({ state: 'OPEN', submittedCount: 3 })
    expect((await answersOf(world)).filter((a) => a === '00000')).toHaveLength(3)
    const { members } = await world.roster()
    for (const m of members.filter((x) => !x.absent))
      expect((await world.submit(m.email, 'ABCDA')).status).toBe(200)
    expect((await world.state()).state).toBe('READY')
    expect((await world.command('/admin/match')).status).toBe(200)
    for (let i = 1; i <= 9; i++) expect((await world.reveal(i)).status).toBe(200)
    const { reveals } = await world.state()
    expect(new Set(reveals.flatMap((r) => [r.left.id, r.right.id])).size).toBe(18)
    expect(reveals.some((r) => r.sharedChoice === null && !r.perfect)).toBe(true)
  })

  it('MC đánh dấu vắng lúc đang chơi, đủ 18 thì khóa lượt', async () => {
    const world = createWorld()
    await world.openRound()
    const emails = await world.selected()
    for (const e of emails.slice(0, 16)) await world.submit(e, 'ABCDA')
    const { members } = await world.roster()
    const waiting = members.filter((m) => !m.submitted).map((m) => m.id)
    expect((await world.command('/admin/absent', { ids: waiting.slice(0, 1) })).status).toBe(200)
    expect(await world.state()).toMatchObject({ state: 'OPEN', submittedCount: 17 })
    expect((await world.command('/admin/absent', { ids: waiting })).status).toBe(200)
    expect(await world.state()).toMatchObject({ state: 'READY', submittedCount: 18 })
  })

  it('tới muộn vẫn trả lời được, bộ đếm không tăng thêm', async () => {
    const world = createWorld()
    await world.openRound()
    const [late = ''] = await world.selected()
    const { members } = await world.roster()
    await world.command('/admin/absent', { ids: [members.find((m) => m.email === late)?.id] })
    expect((await world.state(late)).questions).toHaveLength(5)
    expect((await world.submit(late, 'DCBAD')).status).toBe(200)
    expect((await world.state()).submittedCount).toBe(1)
    expect(await answersOf(world)).toEqual(['DCBAD'])
    expect((await world.submit(late, 'AAAAA')).status).toBe(409)
  })

  it('người đã nộp không bị ghi đè, người chơi không tự đánh dấu người khác', async () => {
    const world = createWorld()
    await world.openRound()
    const [a = ''] = await world.selected()
    await world.submit(a, 'ABCDA')
    const { members } = await world.roster()
    const id = members.find((m) => m.email === a)?.id
    await world.command('/admin/absent', { ids: [id] })
    expect(await answersOf(world)).toEqual(['ABCDA'])
    const other = await world.call('POST', '/admin/absent', {
      as: player(2),
      body: { ids: [id], expectedRevision: 1 },
    })
    expect(other.status).toBe(403)
  })
})
