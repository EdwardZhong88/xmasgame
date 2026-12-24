import { encodeAnswers, missingQuestions, parseAnswers } from '../domain/answers.ts'
import { QUESTION_IDS } from '../domain/constants.ts'
import type { DraftDto } from '../domain/dto.ts'
import { can, stateAfterSubmit } from '../domain/states.ts'
import { isPlaying, resolveViewer } from './access.ts'
import type { AppContext, Principal } from './context.ts'
import { paths, type DraftDoc, type EventDoc, type MemberDoc, type SubmissionDoc } from './docs.ts'
import { AppError, conflict, invalid, stateChanged } from './errors.ts'

const notPlaying = () =>
  new AppError(403, 'NOT_SELECTED', 'Bạn chưa nằm trong danh sách chơi của lượt này.')

const alreadySubmitted = () =>
  conflict('ALREADY_SUBMITTED', 'Bài của bạn đã khóa nên không sửa được nữa.')

/** Suất chơi của chính người gọi. Không nhận ID người khác từ client. */
async function ownSeat(ctx: AppContext, principal: Principal): Promise<string> {
  const viewer = await resolveViewer(ctx, principal)
  if (!isPlaying(viewer) || !viewer.memberId) {
    // Có thể vừa được thay vào: đọc lại bản mới nhất trước khi từ chối.
    const fresh = await resolveViewer(ctx, principal, { fresh: true })
    if (!isPlaying(fresh) || !fresh.memberId) throw notPlaying()
    return fresh.memberId
  }
  return viewer.memberId
}

const toDraftDto = (draft: DraftDoc | null): DraftDto => ({
  answers: draft?.answers ?? {},
  lastQuestion: draft?.lastQuestion ?? 0,
  revision: draft?.revision ?? 0,
})

export async function getDraft(ctx: AppContext, principal: Principal): Promise<DraftDto> {
  const memberId = await ownSeat(ctx, principal)
  return toDraftDto(await ctx.store.get<DraftDoc>(paths(ctx.config.eventId).draft(memberId)))
}

/**
 * Lưu nháp. Client gửi revision đang giữ, lệch nghĩa là có tab khác vừa sửa.
 * Chỉ đọc document của chính người chơi nên không tranh khóa với lượt nộp của người khác.
 */
export async function saveDraft(
  ctx: AppContext,
  principal: Principal,
  input: { answers: unknown; lastQuestion: unknown; draftRevision: unknown },
): Promise<DraftDto> {
  const answers = parseAnswers(input.answers)
  const lastQuestion = Number(input.lastQuestion)
  if (!answers || !Number.isInteger(lastQuestion) || lastQuestion < 1 || lastQuestion > QUESTION_IDS.length)
    throw invalid('BAD_ANSWERS', 'Đáp án không hợp lệ.')

  const memberId = await ownSeat(ctx, principal)
  const event = await ctx.snapshot.event()
  if (!event || !can('draft', event.state)) throw stateChanged()

  const path = paths(ctx.config.eventId)
  return ctx.store.transaction(async (tx) => {
    const [member, draft] = await Promise.all([
      tx.get<MemberDoc>(path.member(memberId)),
      tx.get<DraftDoc>(path.draft(memberId)),
    ])
    if (member?.status !== 'selected') throw notPlaying()
    if (member.submittedAt && !member.absent) throw alreadySubmitted()
    if ((draft?.revision ?? 0) !== input.draftRevision)
      throw conflict(
        'DRAFT_CONFLICT',
        'Bài này vừa được sửa ở một tab khác. Mình đã tải bản mới nhất.',
        toDraftDto(draft),
      )
    const now = ctx.now()
    const next: DraftDoc = {
      answers,
      lastQuestion,
      revision: (draft?.revision ?? 0) + 1,
      startedAt: draft?.startedAt ?? now,
      updatedAt: now,
    }
    tx.set(path.draft(memberId), next)
    return toDraftDto(next)
  })
}

export interface Receipt {
  submittedAt: string
}

/**
 * Nộp bài. Mỗi người đúng một bài, bộ đếm tăng đúng một lần, đủ người thì khóa lượt.
 * Gửi lặp cùng nội dung nhận lại biên nhận cũ.
 */
export async function submitAnswers(
  ctx: AppContext,
  principal: Principal,
  input: { answers: unknown; questionVersion: unknown; requestId: string },
): Promise<Receipt> {
  const answers = parseAnswers(input.answers)
  if (!answers) throw invalid('BAD_ANSWERS', 'Đáp án không hợp lệ.')
  const missing = missingQuestions(answers)
  if (missing.length)
    throw invalid('MISSING_ANSWERS', `Còn thiếu ${missing.length} câu chưa chọn.`, { missing })
  const encoded = encodeAnswers(answers)

  const { memberId } = await resolveViewer(ctx, principal)
  if (!memberId) throw notPlaying()

  const path = paths(ctx.config.eventId)
  const receipt = await ctx.store.transaction(async (tx) => {
    const [event, member, submission, draft] = await Promise.all([
      tx.get<EventDoc>(path.event),
      tx.get<MemberDoc>(path.member(memberId)),
      tx.get<SubmissionDoc>(path.submission(memberId)),
      tx.get<DraftDoc>(path.draft(memberId)),
    ])
    if (!event || !member) throw stateChanged()

    if (submission && !member.absent) {
      const same =
        submission.answers === encoded && submission.questionVersion === input.questionVersion
      if (!same) throw alreadySubmitted()
      return { submittedAt: submission.submittedAt.toISOString() }
    }
    if (member.status !== 'selected' || !event.selectedIds.includes(memberId)) throw notPlaying()
    if (!can('submit', event.state)) throw stateChanged()
    if (input.questionVersion !== event.questionVersion)
      throw invalid('WRONG_VERSION', 'Bộ câu hỏi đã thay đổi. Bạn tải lại trang nhé.')

    const now = ctx.now()
    // Người từng bị đánh dấu vắng đã được đếm một lần, bài thật chỉ thay bài 0 điểm.
    const submittedCount = event.submittedCount + (submission ? 0 : 1)
    const state = stateAfterSubmit(submittedCount, event.selectedIds.length)
    const doc: SubmissionDoc = {
      answers: encoded,
      questionVersion: event.questionVersion ?? '',
      submittedAt: now,
      requestId: input.requestId,
    }
    if (submission) tx.set(path.submission(memberId), doc)
    else tx.create(path.submission(memberId), doc)
    tx.update(path.member(memberId), {
      submittedAt: now,
      startedAt: draft?.startedAt ?? null,
      absent: false,
    })
    tx.update(path.event, { submittedCount, state, revision: event.revision + 1 })
    if (state === 'READY') tx.update(path.round, { lockedAt: now })
    return { submittedAt: now.toISOString() }
  })
  ctx.snapshot.invalidate()
  return receipt
}
