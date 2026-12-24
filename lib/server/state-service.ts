import type {
  MeDto,
  PersonDto,
  RevealDto,
  RosterDto,
  RosterMemberDto,
  StateDto,
} from '../domain/dto.ts'
import { PLAYERS } from '../domain/constants.ts'
import { can } from '../domain/states.ts'
import { isPlaying, resolveViewer } from './access.ts'
import type { AppContext, Principal } from './context.ts'
import { toPerson, type EventDoc, type RevealDoc } from './docs.ts'
import { forbidden } from './errors.ts'
import type { Members } from './snapshot.ts'

export interface StateQuery {
  view: 'player' | 'stage'
  since?: number | undefined
}

/** Trả đúng phần dữ liệu mà vai trò của người gọi được xem, không hơn. */
export async function getState(
  ctx: AppContext,
  principal: Principal,
  query: StateQuery,
): Promise<StateDto> {
  if (query.view === 'stage' && !principal.isAdmin) throw forbidden()
  const viewer = await resolveViewer(
    ctx,
    principal,
    query.since === undefined ? {} : { since: query.since },
  )
  const { event, member, memberId } = viewer
  const closed = event.state === 'CLOSED'

  const dto: StateDto = {
    eventId: ctx.config.eventId,
    title: event.title,
    round: event.createdAt.toISOString(),
    state: event.state,
    revision: event.revision,
    isAdmin: principal.isAdmin,
    me: null,
    playerCount: playerCountOf(event, viewer.members.size),
    submittedCount: null,
    revealedCount: null,
    reveals: [],
    stageMode: 'current',
    stageIndex: 0,
    replaySeq: 0,
    questions: null,
    questionVersion: null,
    joinUrl: null,
  }
  // Đóng sự kiện là thu hồi quyền xem của mọi người chơi. MC còn thấy tên 9 cặp để đối chiếu.
  if (closed && !principal.isAdmin) return dto

  const playing = isPlaying(viewer)
  if (principal.isAdmin || playing) {
    dto.submittedCount = event.submittedCount
    dto.revealedCount = event.revealedCount
    dto.stageMode = event.stageMode
    dto.stageIndex = event.stageIndex
    dto.replaySeq = event.replaySeq
    if (event.revealedCount > 0 && !(closed && query.view === 'stage'))
      dto.reveals = (await ctx.snapshot.reveals(event)).map((r) => toReveal(r, closed))
  }

  if (query.view === 'stage') {
    dto.joinUrl = ctx.config.appOrigin
    return dto
  }

  if (member && memberId && !closed) {
    const me: MeDto = {
      ...toPerson(memberId, member),
      status: member.status,
      submittedAt: member.absent ? null : (member.submittedAt?.toISOString() ?? null),
    }
    dto.me = me
    if (playing && can('submit', event.state) && (!member.submittedAt || member.absent)) {
      const round = await ctx.snapshot.round(event)
      dto.questions = round?.questions ?? null
      dto.questionVersion = round?.version ?? null
    }
  }
  return dto
}

/** Đã bốc thì theo số suất đã chốt, chưa bốc thì theo danh sách, tối đa 18. */
function playerCountOf(event: EventDoc, members: number): number {
  return event.selectedIds.length || Math.min(PLAYERS, members)
}

function toReveal(doc: RevealDoc, hidePhotos: boolean): RevealDto {
  const person = (p: PersonDto): PersonDto => (hidePhotos ? { ...p, photo: null } : p)
  return {
    index: doc.index,
    left: person(doc.left),
    right: person(doc.right),
    third: doc.third ? person(doc.third) : null,
    sharedChoice: doc.sharedChoiceText,
    mcLine: doc.mcLine,
    perfect: doc.perfectMatch,
  }
}

/** Danh sách cho riêng trang MC. Không bao giờ kèm nội dung đáp án. */
export async function getRoster(
  ctx: AppContext,
  principal: Principal,
  since?: number,
): Promise<RosterDto> {
  if (!principal.isAdmin) throw forbidden()
  const { event, members } = await resolveViewer(
    ctx,
    principal,
    since === undefined ? {} : { since },
  )
  const rows: RosterMemberDto[] = [...members]
    .map(([id, m]) => ({
      ...toPerson(id, m),
      photo: event.state === 'CLOSED' ? null : toPerson(id, m).photo,
      email: m.emailNormalized,
      present: m.present,
      status: m.status,
      slot: m.slot,
      joined: m.uid !== null,
      submitted: m.submittedAt !== null,
      absent: m.absent,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  return {
    round: event.createdAt.toISOString(),
    revision: event.revision,
    state: event.state,
    members: rows,
    presentCount: rows.filter((r) => r.present).length,
    playerCount: playerCountOf(event, members.size),
    selectedIds: event.selectedIds,
    reserveIds: event.reserveIds,
    timing: timingOf(members, playerCountOf(event, members.size)),
    purgeAt: event.purgeAt?.toISOString() ?? null,
  }
}

/** Chỉ dùng mốc bắt đầu và nộp để kiểm tra mục tiêu 2 phút, gộp chung cả phòng. */
function timingOf(members: Members, players: number): RosterDto['timing'] {
  const seconds: number[] = []
  let finished = 0
  for (const m of members.values()) {
    if (!m.submittedAt) continue
    finished++
    if (m.startedAt) seconds.push((m.submittedAt.getTime() - m.startedAt.getTime()) / 1000)
  }
  if (finished < players || seconds.length === 0) return null
  seconds.sort((a, b) => a - b)
  return {
    finished: seconds.length,
    within2Minutes: seconds.filter((s) => s <= 120).length,
    medianSeconds: Math.round(seconds[Math.floor(seconds.length / 2)] ?? 0),
  }
}
