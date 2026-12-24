import { randomUUID } from 'node:crypto'
import { CAPTIONS, FALLBACK_CAPTION, TRIO_CAPTION } from '../content/captions.ts'
import { QUESTIONS, QUESTION_VERSION } from '../content/questions.ts'
import { assignCaptions, sharedCodes, type CaptionCode } from '../domain/captions.ts'
import {
  ABSENT_ANSWERS,
  BODY_KEYS,
  groupsLabel,
  groupsOf,
  MIN_PLAYERS,
  PLAYERS,
  PURGE_AFTER_DAYS,
} from '../domain/constants.ts'
import type { CommandDto, StageMode } from '../domain/dto.ts'
import {
  ALGORITHM_VERSION,
  match,
  shuffle,
  type MatchResult,
  type MatchRow,
} from '../domain/match.mjs'
import { duplicateNames } from '../domain/names.ts'
import { checkRows, type RosterRow } from '../domain/roster.ts'
import { can, hasResult, stateAfterReveal, stateAfterSubmit } from '../domain/states.ts'
import type { Row, Tx } from '../store/types.ts'
import { runCommand } from './commands.ts'
import type { AppContext, Principal } from './context.ts'
import {
  paths,
  toPerson,
  type EmailIndexDoc,
  type EventDoc,
  type MemberDoc,
  type ResultDoc,
  type RevealDoc,
  type RoundDoc,
  type SubmissionDoc,
} from './docs.ts'
import { conflict, invalid, notFound, stateChanged } from './errors.ts'
import { assertDistinctNames, newMember, requireState, toCommandDto } from './roster-service.ts'

interface CommandInput {
  key: string | null
  expectedRevision: number
}

/** Bài 0 điểm cho người vắng: vẫn giữ suất và được ghép, nhưng không trùng với ai. */
function writeAbsent(tx: Tx, eventId: string, ids: readonly string[], version: string, now: Date) {
  const path = paths(eventId)
  for (const id of ids) {
    const doc: SubmissionDoc = {
      answers: ABSENT_ANSWERS,
      questionVersion: version,
      submittedAt: now,
      requestId: 'absent',
    }
    tx.create(path.submission(id), doc)
    tx.update(path.member(id), { submittedAt: now, absent: true })
  }
}

/**
 * Bốc đều trong số có mặt, tối đa 18 suất, phần còn lại thành hàng dự bị theo thứ tự đã trộn.
 * Không đủ người có mặt thì lấy hết, rồi thêm người vắng trong danh sách.
 * Danh sách dưới 18 người thì chơi với đúng số người đang có, lẻ người thì có một nhóm ba.
 */
export function draw(
  ctx: AppContext,
  actor: Principal,
  input: CommandInput,
): Promise<CommandDto> {
  return runCommand(ctx, {
    actor,
    action: 'draw',
    key: input.key,
    payload: { expectedRevision: input.expectedRevision },
    expectedRevision: input.expectedRevision,
    run: async (tx, event) => {
      requireState('draw', event)
      const path = paths(ctx.config.eventId)
      const members = await tx.list<MemberDoc>(path.collection('members'))
      const present = members.filter((m) => m.data.present)
      const seats = Math.min(PLAYERS, members.length)
      if (seats < MIN_PLAYERS || present.length === 0)
        throw invalid(
          'NOT_ENOUGH_PLAYERS',
          `Cần ít nhất ${MIN_PLAYERS} người trong danh sách và một người có mặt.`,
          { present: present.length, listed: members.length },
        )
      const absent = shuffle(
        members.filter((m) => !m.data.present),
        ctx.rand,
      ).slice(0, Math.max(0, seats - present.length))
      const pool = [...present, ...absent]
      assertDistinctNames(duplicateNames(pool.map((m) => m.data.displayName)))

      const order = shuffle(
        pool.map((m) => m.id),
        ctx.rand,
      )
      const selectedIds = order.slice(0, seats)
      const reserveIds = order.slice(seats)
      // Mỗi thân dùng cho tối đa ba người, trộn một lần rồi gắn cố định theo suất.
      const bodies = shuffle(
        Array.from({ length: seats }, (_, i) => BODY_KEYS[i % BODY_KEYS.length] ?? 'santa'),
        ctx.rand,
      )
      for (const { id, data } of members) {
        const slot = selectedIds.indexOf(id)
        if (slot >= 0)
          tx.update(path.member(id), {
            status: 'selected',
            slot: slot + 1,
            bodyKey: bodies[slot] ?? 'santa',
          })
        else if (reserveIds.includes(id))
          tx.update(path.member(id), { status: 'reserve', slot: null })
        else if (data.status !== 'invited')
          tx.update(path.member(id), { status: 'invited', slot: null })
      }
      return { patch: { selectedIds, reserveIds }, response: toCommandDto }
    },
  })
}

/** Chốt danh sách và chụp lại bộ câu hỏi trong cùng một giao dịch. */
export function openRound(
  ctx: AppContext,
  actor: Principal,
  input: CommandInput,
): Promise<CommandDto> {
  return runCommand(ctx, {
    actor,
    action: 'open',
    key: input.key,
    payload: { expectedRevision: input.expectedRevision },
    expectedRevision: input.expectedRevision,
    run: async (tx, event) => {
      requireState('open', event)
      if (event.selectedIds.length < MIN_PLAYERS)
        throw invalid('DRAW_FIRST', 'Cần bốc người chơi trước khi mở trả lời.')
      const path = paths(ctx.config.eventId)
      const selected = await tx.getMany<MemberDoc>(event.selectedIds.map(path.member))
      if (selected.some((m) => m?.status !== 'selected')) throw stateChanged()
      assertDistinctNames(duplicateNames(selected.map((m) => m?.displayName ?? '')))
      const round: RoundDoc = {
        version: QUESTION_VERSION,
        questions: QUESTIONS.map((q) => ({
          id: q.id,
          prompt: q.prompt,
          options: q.options.map((o) => ({ ...o })),
        })),
        openedAt: ctx.now(),
        lockedAt: null,
      }
      tx.set(path.round, round)
      const absent = event.selectedIds.filter((_, i) => !selected[i]?.present)
      writeAbsent(tx, ctx.config.eventId, absent, QUESTION_VERSION, ctx.now())
      return {
        patch: {
          state: stateAfterSubmit(absent.length, event.selectedIds.length),
          questionVersion: QUESTION_VERSION,
          submittedCount: absent.length,
        },
        response: toCommandDto,
      }
    },
  })
}

/** MC xác nhận những người chưa gửi là vắng mặt. Ai vừa kịp gửi bài thì giữ nguyên bài của họ. */
export function markAbsent(
  ctx: AppContext,
  actor: Principal,
  input: CommandInput & { ids: readonly string[] },
): Promise<CommandDto> {
  const ids = [...new Set(input.ids)]
  return runCommand(ctx, {
    actor,
    action: 'absent',
    key: input.key,
    payload: { ids, expectedRevision: input.expectedRevision },
    targetId: ids.length === 1 ? (ids[0] ?? null) : null,
    expectedRevision: input.expectedRevision,
    run: async (tx, event) => {
      requireState('absent', event)
      if (ids.length === 0 || ids.some((id) => !event.selectedIds.includes(id)))
        throw invalid('NOT_IN_ROUND', 'Người này không còn trong lượt chơi.')
      const path = paths(ctx.config.eventId)
      const members = await tx.getMany<MemberDoc>(ids.map(path.member))
      const waiting = ids.filter((_, i) => members[i] && !members[i]?.submittedAt)
      if (waiting.length === 0) return { patch: null, response: toCommandDto }
      const now = ctx.now()
      writeAbsent(tx, ctx.config.eventId, waiting, event.questionVersion ?? '', now)
      const submittedCount = event.submittedCount + waiting.length
      const state = stateAfterSubmit(submittedCount, event.selectedIds.length)
      if (state === 'READY') tx.update(path.round, { lockedAt: now })
      return { patch: { submittedCount, state }, response: toCommandDto }
    },
  })
}

export interface ReplaceInput extends CommandInput {
  outgoingId: string
  reserveId: string | null
  newMember: RosterRow | null
  /** MC xác nhận không còn ai trong hàng dự bị ở lại tiệc. */
  reservesGone: boolean
}

/** Thay một người chưa nộp. Nếu họ vừa kịp nộp trong lúc này thì lệnh bị từ chối. */
export function replacePlayer(
  ctx: AppContext,
  actor: Principal,
  input: ReplaceInput,
): Promise<CommandDto> {
  const { key, ...payload } = input
  return runCommand(ctx, {
    actor,
    action: 'replace',
    key,
    payload,
    targetId: input.outgoingId,
    expectedRevision: input.expectedRevision,
    run: async (tx, event) => {
      requireState('replace', event)
      const path = paths(ctx.config.eventId)
      if (!event.selectedIds.includes(input.outgoingId))
        throw invalid('NOT_IN_ROUND', 'Người này không còn trong lượt chơi.')
      const outgoing = await tx.get<MemberDoc>(path.member(input.outgoingId))
      const submission = await tx.get<SubmissionDoc>(path.submission(input.outgoingId))
      if (!outgoing) throw stateChanged()
      if (submission || outgoing.submittedAt)
        throw conflict('ALREADY_SUBMITTED', 'Người này vừa gửi bài nên không thay được nữa.')

      const seat = {
        status: 'selected' as const,
        slot: outgoing.slot,
        bodyKey: outgoing.bodyKey,
        present: true,
      }
      let incomingId: string
      let write: () => void

      if (input.reserveId) {
        incomingId = input.reserveId
        if (!event.reserveIds.includes(incomingId))
          throw invalid('NOT_RESERVE', 'Người này không còn trong hàng dự bị.')
        const incoming = await tx.get<MemberDoc>(path.member(incomingId))
        if (!incoming?.present) throw invalid('NOT_PRESENT', 'Người dự bị này chưa có mặt.')
        write = () => tx.update(path.member(incomingId), seat)
      } else if (input.newMember) {
        if (event.reserveIds.length > 0 && !input.reservesGone)
          throw invalid('RESERVES_LEFT', 'Vẫn còn người trong hàng dự bị. Mời họ trước nhé.')
        const row = checkRows([input.newMember], new Set())[0]
        if (!row || row.errors.length)
          throw invalid('BAD_ROWS', row?.errors.join('. ') ?? 'Thiếu thông tin người mới.')
        const others = await tx.getMany<MemberDoc>(
          event.selectedIds.filter((id) => id !== input.outgoingId).map(path.member),
        )
        const known = await tx.get<EmailIndexDoc>(path.emailIndex(row.email))
        const existing = known ? await tx.get<MemberDoc>(path.member(known.memberId)) : null
        if (known && existing) {
          if (existing.status === 'selected')
            throw invalid('ALREADY_PLAYING', 'Người này đã có trong danh sách chơi.')
          incomingId = known.memberId
          write = () =>
            tx.update(path.member(known.memberId), { ...seat, displayName: row.displayName })
        } else {
          incomingId = randomUUID()
          write = () => {
            tx.create(path.member(incomingId), newMember(row, 0, ctx.now(), seat))
            tx.set(path.emailIndex(row.email), { memberId: incomingId })
          }
        }
        assertDistinctNames(
          duplicateNames([...others.map((m) => m?.displayName ?? ''), row.displayName]),
        )
      } else {
        throw invalid('MISSING_REPLACEMENT', 'Chưa chọn người vào thay.')
      }

      write()
      tx.update(path.member(input.outgoingId), { status: 'replaced', slot: null })
      tx.delete(path.draft(input.outgoingId))
      return {
        patch: {
          selectedIds: event.selectedIds.map((id) => (id === input.outgoingId ? incomingId : id)),
          reserveIds: event.reserveIds.filter((id) => id !== incomingId),
        },
        response: toCommandDto,
      }
    },
  })
}

/** Bài nộp phải khớp chính xác các suất đã chốt và đúng phiên bản câu hỏi, nếu không thì dừng. */
export function verifyRound(
  event: EventDoc,
  round: RoundDoc | null,
  submissions: readonly Row<SubmissionDoc>[],
): MatchRow[] {
  const expected = new Set(event.selectedIds)
  const valid =
    round !== null &&
    round.version === event.questionVersion &&
    expected.size >= MIN_PLAYERS &&
    submissions.length === expected.size &&
    submissions.every(
      (s) =>
        expected.has(s.id) &&
        s.data.questionVersion === round.version &&
        (/^[ABCD]{5}$/.test(s.data.answers) || s.data.answers === ABSENT_ANSWERS),
    )
  if (!valid)
    throw invalid('ROUND_INVALID', 'Dữ liệu bài nộp chưa khớp danh sách người chơi nên chưa ghép.')
  return submissions.map((s) => ({ id: s.id, answers: s.data.answers }))
}

const membersOf = (p: { left: string; right: string; third?: string | null }) =>
  p.third ? [p.left, p.right, p.third] : [p.left, p.right]

/** Tự kiểm tra lại trước khi lưu: đủ nhóm, không sót hay trùng ai, tổng điểm đúng. */
export function verifyResult(result: MatchResult, rows: readonly MatchRow[]): void {
  const answers = new Map(rows.map((r) => [r.id, r.answers]))
  const people = new Set(result.pairs.flatMap(membersOf))
  const link = (a: string, b: string) =>
    sharedCodes(answers.get(a) ?? '', answers.get(b) ?? '').length
  const total = result.pairs.reduce(
    (sum, { left, right, third }) =>
      sum + link(left, right) + (third ? link(right, third) + link(third, left) : 0),
    0,
  )
  const ok =
    result.pairs.length === groupsOf(rows.length) &&
    result.pairs.filter((p) => p.third).length === rows.length % 2 &&
    people.size === rows.length &&
    [...people].every((id) => answers.has(id)) &&
    total === result.score
  if (!ok) throw new Error('Kết quả ghép không hợp lệ')
}

interface MatchDto extends CommandDto {
  pairCount: number
}

/**
 * Tính ngoài giao dịch trên dữ liệu READY đã khóa, rồi ghi một lần duy nhất.
 * Hai MC cùng bấm thì người sau nhận lại trạng thái hiện có. Không có đường nào để ghép lại.
 */
export async function matchRound(
  ctx: AppContext,
  actor: Principal,
  input: CommandInput,
): Promise<MatchDto> {
  const toDto = (event: EventDoc): MatchDto => ({
    ...toCommandDto(event),
    pairCount: groupsOf(event.selectedIds.length),
  })
  const path = paths(ctx.config.eventId)
  const event = await ctx.snapshot.event({ fresh: true })
  if (!event) throw notFound()
  if (hasResult(event.state)) return toDto(event)
  if (!can('match', event.state))
    throw conflict('NOT_READY', 'Chưa đủ bài nên chưa ghép được.')
  if (event.revision !== input.expectedRevision) throw stateChanged()

  const [round, submissions] = await Promise.all([
    ctx.store.get<RoundDoc>(path.round),
    ctx.store.list<SubmissionDoc>(path.collection('submissions')),
  ])
  const rows = verifyRound(event, round, submissions)
  const result = match(rows, ctx.rand)
  verifyResult(result, rows)
  const captions = assignCaptions(
    result.pairs,
    new Map(rows.map((r) => [r.id, r.answers])),
    ctx.rand,
  )

  return runCommand<MatchDto>(ctx, {
    actor,
    action: 'match',
    key: input.key,
    payload: { expectedRevision: input.expectedRevision },
    settled: (current) => (hasResult(current.state) ? toDto(current) : null),
    expectedRevision: input.expectedRevision,
    run: async (tx, current) => {
      requireState('match', current)
      if (await tx.get<ResultDoc>(path.result)) throw stateChanged()
      const doc: ResultDoc = {
        pairs: result.pairs.map((p, i) => ({
          left: p.left,
          right: p.right,
          third: p.third ?? null,
          score: p.score,
          caption: captions[i] ?? null,
        })),
        score: result.score,
        ways: result.ways,
        algorithm: ALGORITHM_VERSION,
        createdAt: ctx.now(),
      }
      tx.create(path.result, doc)
      return {
        patch: { state: 'MATCHED', revealedCount: 0, stageMode: 'current', stageIndex: 0 },
        response: toDto,
      }
    },
  })
}

interface RevealResultDto extends CommandDto {
  revealedCount: number
}

function optionText(round: RoundDoc, code: CaptionCode): string {
  const question = round.questions.find((q) => q.id === code.slice(0, 2))
  return question?.options.find((o) => o.id === code.slice(2))?.text ?? ''
}

/** Mở đúng hộp kế tiếp. Chỉ lúc này dữ liệu của cặp mới rời khỏi vùng private. */
export function revealNext(
  ctx: AppContext,
  actor: Principal,
  input: { key: string | null; expectedIndex: number },
): Promise<RevealResultDto> {
  return runCommand<RevealResultDto>(ctx, {
    actor,
    action: 'reveal',
    key: input.key,
    payload: { expectedIndex: input.expectedIndex },
    targetId: String(input.expectedIndex),
    run: async (tx, event) => {
      requireState('reveal', event)
      const index = event.revealedCount + 1
      const groups = groupsOf(event.selectedIds.length)
      if (input.expectedIndex !== index || index > groups) throw stateChanged()
      const path = paths(ctx.config.eventId)
      const result = await tx.get<ResultDoc>(path.result)
      const round = await tx.get<RoundDoc>(path.round)
      const pair = result?.pairs[index - 1]
      if (!pair || !round) throw new Error(`Thiếu dữ liệu cặp ${index}`)
      const [left, right, third] = await tx.getMany<MemberDoc>(membersOf(pair).map(path.member))
      if (!left || !right || (pair.third && !third))
        throw new Error(`Thiếu người chơi ở cặp ${index}`)

      const doc: RevealDoc = {
        index,
        leftId: pair.left,
        rightId: pair.right,
        left: toPerson(pair.left, left),
        right: toPerson(pair.right, right),
        third: pair.third && third ? toPerson(pair.third, third) : null,
        sharedChoiceText: pair.caption ? optionText(round, pair.caption) : null,
        mcLine: pair.third
          ? TRIO_CAPTION
          : pair.caption
            ? CAPTIONS[pair.caption]
            : FALLBACK_CAPTION,
        // Nhóm ba có ba đôi bên trong nên trùng tuyệt đối là gấp ba số câu.
        perfectMatch: pair.score === round.questions.length * (pair.third ? 3 : 1),
        revealedAt: ctx.now(),
      }
      tx.create(path.reveal(index), doc)
      return {
        patch: {
          revealedCount: index,
          state: stateAfterReveal(index, groups),
          stageMode: 'current',
          stageIndex: index,
        },
        response: (next) => ({ ...toCommandDto(next), revealedCount: next.revealedCount }),
      }
    },
  })
}

/** Điều khiển màn hình lớn. Không đổi cặp, thứ tự hay số hộp đã mở. */
export function setStage(
  ctx: AppContext,
  actor: Principal,
  input: { key: string | null; mode: StageMode; index: number | null },
): Promise<CommandDto> {
  return runCommand(ctx, {
    actor,
    action: 'stage',
    key: input.key,
    payload: { mode: input.mode, index: input.index },
    run: async (_tx, event) => {
      requireState('stage', event)
      if (input.mode === 'grid') {
        if (event.revealedCount < groupsOf(event.selectedIds.length))
          throw invalid(
            'GRID_TOO_EARLY',
            `Mở đủ ${groupsLabel(event.selectedIds.length)} rồi mới xem được cả lưới.`,
          )
        return { patch: { stageMode: 'grid' }, response: toCommandDto }
      }
      const index =
        input.mode === 'replay' ? (input.index ?? event.stageIndex) : event.revealedCount
      if (!Number.isInteger(index) || index < 1 || index > event.revealedCount)
        throw invalid('NOT_REVEALED', 'Cặp này chưa được mở.')
      return {
        patch:
          input.mode === 'replay'
            ? { stageMode: 'replay', stageIndex: index, replaySeq: event.replaySeq + 1 }
            : { stageMode: 'current', stageIndex: index },
        response: toCommandDto,
      }
    },
  })
}

/**
 * Chơi lại từ đầu: xóa bài nộp, nháp và kết quả của lượt này rồi quay về bước chuẩn bị.
 * Giữ nguyên danh sách, ảnh, dấu có mặt và tài khoản đã đăng nhập.
 */
export function resetRound(
  ctx: AppContext,
  actor: Principal,
  input: CommandInput & { confirm: boolean },
): Promise<CommandDto> {
  return runCommand(ctx, {
    actor,
    action: 'reset',
    key: input.key,
    payload: { expectedRevision: input.expectedRevision, confirm: input.confirm },
    expectedRevision: input.expectedRevision,
    run: async (tx, event) => {
      requireState('reset', event)
      if (!input.confirm) throw invalid('CONFIRM_REQUIRED', 'Cần xác nhận trước khi chơi lại.')
      if (event.purgedAt)
        throw invalid('PURGED', 'Dữ liệu lượt này đã được xóa. Hãy dùng EVENT_ID mới.')
      const path = paths(ctx.config.eventId)
      const [members, drafts, submissions, reveals] = await Promise.all([
        tx.list<MemberDoc>(path.collection('members')),
        tx.list(path.collection('drafts')),
        tx.list(path.collection('submissions')),
        tx.list(path.collection('reveals')),
      ])
      for (const { id } of drafts) tx.delete(path.draft(id))
      for (const { id } of submissions) tx.delete(path.submission(id))
      for (const { id } of reveals) tx.delete(`${path.collection('reveals')}/${id}`)
      tx.delete(path.result)
      tx.delete(path.round)
      for (const { id } of members)
        tx.update(path.member(id), {
          status: 'invited',
          slot: null,
          startedAt: null,
          submittedAt: null,
          absent: false,
        })
      return {
        patch: {
          state: 'DRAFT',
          questionVersion: null,
          selectedIds: [],
          reserveIds: [],
          submittedCount: 0,
          revealedCount: 0,
          stageMode: 'current',
          stageIndex: 0,
          closedAt: null,
          purgeAt: null,
          // Mốc mới để mọi máy bỏ dữ liệu của lượt cũ.
          createdAt: ctx.now(),
        },
        response: toCommandDto,
      }
    },
  })
}

/** Kết thúc: thu hồi quyền xem của người chơi và đặt lịch xóa dữ liệu cá nhân. */
export function closeEvent(
  ctx: AppContext,
  actor: Principal,
  input: CommandInput & { confirm: boolean },
): Promise<CommandDto> {
  return runCommand(ctx, {
    actor,
    action: 'close',
    key: input.key,
    payload: { expectedRevision: input.expectedRevision, confirm: input.confirm },
    expectedRevision: input.expectedRevision,
    run: async (_tx, event) => {
      requireState('close', event)
      if (!input.confirm) throw invalid('CONFIRM_REQUIRED', 'Cần xác nhận trước khi đóng.')
      const closedAt = ctx.now()
      const purgeAt = new Date(closedAt.getTime() + PURGE_AFTER_DAYS * 24 * 60 * 60 * 1000)
      return { patch: { state: 'CLOSED', closedAt, purgeAt }, response: toCommandDto }
    },
  })
}
