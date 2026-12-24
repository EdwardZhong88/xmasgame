import type { AppContext, Principal } from './context.ts'
import { paths, type EventDoc, type MemberDoc } from './docs.ts'
import { AppError, notInvited, unauthenticated } from './errors.ts'
import { isUntouched, seedTeam } from './seed-service.ts'
import type { Members } from './snapshot.ts'

export interface Viewer {
  principal: Principal
  event: EventDoc
  members: Members
  memberId: string | null
  member: MemberDoc | null
}

/** Danh tính chỉ đến từ token. Email, vai trò hay ID do client tự khai đều bị bỏ qua. */
export async function authenticate(ctx: AppContext, req: Request): Promise<Principal> {
  const header = req.headers.get('authorization') ?? ''
  const token = /^Bearer (\S+)$/.exec(header)?.[1]
  if (!token) throw unauthenticated()
  const { uid, email } = await ctx.auth.verify(token)
  return { uid, email, isAdmin: ctx.config.adminEmails.includes(email) }
}

/** Tạo sự kiện khi MC mở app lần đầu. Hai MC cùng mở thì chỉ một bản được tạo. */
async function createEvent(ctx: AppContext): Promise<EventDoc> {
  const path = paths(ctx.config.eventId)
  await ctx.store.transaction(async (tx) => {
    if (await tx.get(path.event)) return
    const doc: EventDoc = {
      title: ctx.config.eventTitle,
      state: 'DRAFT',
      revision: 1,
      questionVersion: null,
      selectedIds: [],
      reserveIds: [],
      submittedCount: 0,
      revealedCount: 0,
      stageMode: 'current',
      stageIndex: 0,
      replaySeq: 0,
      createdAt: ctx.now(),
      closedAt: null,
      purgeAt: null,
      purgedAt: null,
    }
    tx.create(path.event, doc)
  })
  ctx.snapshot.invalidate()
  const event = await ctx.snapshot.event({ fresh: true })
  if (!event) throw new Error('Không tạo được sự kiện')
  return event
}

/** Gắn UID Google vào suất chơi ở lần đăng nhập đầu. UID khác không nhận lại được suất đó. */
async function bindUid(ctx: AppContext, memberId: string, principal: Principal): Promise<void> {
  const path = paths(ctx.config.eventId)
  await ctx.store.transaction(async (tx) => {
    const event = await tx.get<EventDoc>(path.event)
    const member = await tx.get<MemberDoc>(path.member(memberId))
    if (!event || !member || member.emailNormalized !== principal.email) throw notInvited()
    if (member.uid === principal.uid) return
    if (member.uid !== null)
      throw new AppError(
        403,
        'ACCOUNT_MISMATCH',
        'Suất này đã gắn với một tài khoản Google khác. Bạn báo MC giúp nhé.',
      )
    tx.update(path.member(memberId), { uid: principal.uid })
    tx.update(path.event, { revision: event.revision + 1 })
  })
  ctx.snapshot.invalidate()
}

/** Tìm người gọi trong danh sách sự kiện. Không có tên và không phải MC thì dừng ở đây. */
export async function resolveViewer(
  ctx: AppContext,
  principal: Principal,
  options: { since?: number; fresh?: boolean } = {},
): Promise<Viewer> {
  let event = await ctx.snapshot.event(options)
  if (!event) {
    if (!principal.isAdmin) throw notInvited()
    event = await createEvent(ctx)
  }
  if (principal.isAdmin && ctx.team.length > 0 && isUntouched(event)) {
    await seedTeam(ctx, ctx.team)
    event = (await ctx.snapshot.event({ fresh: true })) ?? event
  }
  let members = await ctx.snapshot.members(event)
  let hit = findByEmail(members, principal.email)
  if (!hit) {
    // Danh sách đã xóa theo lịch thì chỉ còn trang cảm ơn, không có dữ liệu nào để lộ.
    if (!principal.isAdmin && !event.purgedAt) throw notInvited()
    return { principal, event, members, memberId: null, member: null }
  }
  if (hit.member.uid !== principal.uid && event.state !== 'CLOSED') {
    await bindUid(ctx, hit.id, principal)
    event = (await ctx.snapshot.event({ fresh: true })) ?? event
    members = await ctx.snapshot.members(event)
    hit = findByEmail(members, principal.email)
    if (!hit) throw notInvited()
  }
  return { principal, event, members, memberId: hit.id, member: hit.member }
}

function findByEmail(members: Members, email: string): { id: string; member: MemberDoc } | null {
  for (const [id, member] of members) if (member.emailNormalized === email) return { id, member }
  return null
}

/** Người đang nằm trong các suất của lượt này. */
export function isPlaying(viewer: Viewer): boolean {
  return (
    viewer.memberId !== null &&
    viewer.member?.status === 'selected' &&
    viewer.event.selectedIds.includes(viewer.memberId)
  )
}
