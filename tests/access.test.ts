import { describe, expect, it } from 'vitest'
import type { StateDto } from '../lib/domain/dto.ts'
import { createWorld, MC, player, token, toAnswers } from './helpers/world.ts'
import { solidPng } from './helpers/images.ts'

const ADMIN_CALLS: ['GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT', string][] = [
  ['GET', '/admin/roster'],
  ['POST', '/admin/import'],
  ['POST', '/admin/present'],
  ['PATCH', '/admin/members/x'],
  ['DELETE', '/admin/members/x'],
  ['PUT', '/admin/members/x/photo'],
  ['DELETE', '/admin/members/x/photo'],
  ['POST', '/admin/draw'],
  ['POST', '/admin/open'],
  ['POST', '/admin/replace'],
  ['POST', '/admin/match'],
  ['POST', '/admin/reveal'],
  ['POST', '/admin/stage'],
  ['POST', '/admin/close'],
]

describe('A01: chỉ email trong danh sách, đăng nhập bằng Google', () => {
  const strangers: [string, string][] = [
    ['email cá nhân', token('an@gmail.com')],
    ['email chưa xác minh', token(player(1), { email_verified: false })],
    ['miền phụ', token('player01@hcm.athena.studio')],
    ['miền giả đuôi', token('player01@athena.studio.example.org')],
    ['email công ty ngoài danh sách', token('nguoila@athena.studio')],
    ['email MC nhưng đăng nhập bằng mật khẩu', token(MC, { firebase: { sign_in_provider: 'password' } })],
    ['token ẩn danh', token(player(1), { firebase: { sign_in_provider: 'anonymous' } })],
    ['token rác', 'khong-phai-token'],
  ]

  it.each(strangers)('%s không đọc được gì', async (_label, bearer) => {
    const world = createWorld()
    await world.openRound()
    const { members } = await world.roster()
    await world.call('PUT', `/admin/members/${members[0]?.id}/photo`, {
      raw: new Uint8Array(await solidPng(50, 50)),
    })
    const photoId = (await world.roster()).members.find((m) => m.photo)?.photo?.id

    for (const path of ['/state', '/state?view=stage', '/me/draft', `/photos/${photoId}`]) {
      const res = await world.call('GET', path, { token: bearer })
      expect([401, 403], path).toContain(res.status)
      expect(res.text).not.toMatch(/submittedCount|Bạn 0|player0/)
    }
    for (const [method, path] of ADMIN_CALLS) {
      const res = await world.call(method, path, { token: bearer, body: {} })
      expect([401, 403], path).toContain(res.status)
    }
  })

  it('không gửi token thì nhận 401 kèm lời nhắc đăng nhập lại', async () => {
    const world = createWorld()
    const res = await world.call('GET', '/state', { as: null })
    expect(res.status).toBe(401)
    expect(res.body).toMatchObject({ error: { code: 'UNAUTHENTICATED', retryable: false } })
    expect(res.headers.get('cache-control')).toBe('private, no-store')
  })

  it('người được mời vào được dù token viết hoa email', async () => {
    const world = createWorld()
    await world.invite(1)
    const res = await world.call<StateDto>('GET', '/state', {
      token: token('Player01@Athena.Studio', { uid: 'u1' }),
    })
    expect(res.status).toBe(200)
    expect(res.body.me).toMatchObject({ name: 'Bạn 01', status: 'invited' })
  })

  it('UID thứ hai không nhận lại được suất đã gắn', async () => {
    const world = createWorld()
    await world.invite(1)
    expect((await world.call('GET', '/state', { token: token(player(1), { uid: 'a' }) })).status).toBe(200)
    const other = await world.call('GET', '/state', { token: token(player(1), { uid: 'b' }) })
    expect(other.status).toBe(403)
    expect(other.body).toMatchObject({ error: { code: 'ACCOUNT_MISMATCH' } })
  })

  it('sai mã sự kiện trên URL thì 404', async () => {
    const world = createWorld()
    await world.invite(1)
    const { GET } = await import('../app/api/events/[eventId]/state/route.ts')
    const res = await GET(
      new Request('http://localhost/api/events/khac/state', {
        headers: { Authorization: `Bearer ${token(MC)}` },
      }),
      { params: Promise.resolve({ eventId: 'khac' }) },
    )
    expect(res.status).toBe(404)
  })
})

describe('A02: người chơi không vượt quyền', () => {
  it('mọi API của MC trả 403 và dữ liệu giữ nguyên', async () => {
    const world = createWorld()
    await world.openRound()
    const before = await world.roster()
    const [victim] = before.members
    for (const [method, path] of ADMIN_CALLS) {
      const res = await world.call(method, path.replace('/x', `/${victim?.id}`), {
        as: player(2),
        body: { expectedRevision: before.revision, present: false, displayName: 'Bị đổi' },
      })
      expect(res.status, path).toBe(403)
    }
    const stage = await world.call('GET', '/state?view=stage', { as: player(2) })
    expect(stage.status).toBe(403)
    const after = await world.roster()
    expect(after.members.map((m) => [m.id, m.name, m.present])).toEqual(
      before.members.map((m) => [m.id, m.name, m.present]),
    )
  })

  it('tự khai email, vai trò, participantId hay score trong body đều bị bỏ qua', async () => {
    const world = createWorld()
    await world.openRound()
    const [a, b] = await world.selected()
    const other = (await world.roster()).members.find((m) => m.email === b)
    const res = await world.call('POST', '/me/submit', {
      as: a ?? '',
      body: {
        answers: toAnswers('ABCDA'),
        questionVersion: 'noel-2026-v1',
        email: b,
        memberId: other?.id,
        participantId: other?.id,
        role: 'admin',
        score: 5,
      },
    })
    expect(res.status).toBe(200)
    const { members } = await world.roster()
    expect(members.find((m) => m.email === a)?.submitted).toBe(true)
    expect(members.find((m) => m.email === b)?.submitted).toBe(false)
  })

  it('MC ngoài 18 người không nộp bài được, MC trong danh sách thì chơi bình thường', async () => {
    const outside = createWorld()
    await outside.openRound()
    expect((await outside.submit(MC, 'AAAAA')).status).toBe(403)

    const playing = createWorld({ adminEmails: [player(1)] })
    const as = player(1)
    const rows = Array.from({ length: 18 }, (_, i) => ({
      displayName: `Bạn ${i + 1}`,
      email: player(i + 1),
    }))
    await playing.call('POST', '/admin/import', { as, body: { rows, dryRun: false } })
    const roster = await playing.call<{ members: { id: string }[] }>('GET', '/admin/roster', { as })
    await playing.call('POST', '/admin/present', {
      as,
      body: { ids: roster.body.members.map((m) => m.id), present: true },
    })
    for (const step of ['/admin/draw', '/admin/open']) {
      const { revision } = await playing.state(as)
      expect((await playing.call('POST', step, { as, body: { expectedRevision: revision } })).status).toBe(200)
    }
    const state = await playing.state(as)
    expect(state.isAdmin).toBe(true)
    expect(state.me?.status).toBe('selected')
    expect(state.questions).toHaveLength(5)
    expect((await playing.submit(as, 'ABCDA')).status).toBe(200)
  })

  it('người dự bị chỉ thấy thẻ của mình, không thấy tiến độ', async () => {
    const world = createWorld()
    await world.openRound(20)
    const { members, reserveIds } = await world.roster()
    const reserve = members.find((m) => m.id === reserveIds[0])
    const state = await world.state(reserve?.email)
    expect(state.me?.status).toBe('reserve')
    expect(state).toMatchObject({ submittedCount: null, revealedCount: null, questions: null, reveals: [] })
    expect((await world.submit(reserve?.email ?? '', 'AAAAA')).status).toBe(403)
    expect((await world.call('GET', '/me/draft', { as: reserve?.email ?? '' })).status).toBe(403)
  })
})
