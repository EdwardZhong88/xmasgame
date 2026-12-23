import { OPTION_IDS, QUESTION_IDS } from '../domain/constants.ts'
import type { MemberStatus } from '../domain/dto.ts'
import { QUESTION_VERSION } from '../content/questions.ts'
import { paths, type EventDoc, type MemberDoc } from '../server/docs.ts'
import { invalid, notFound } from '../server/errors.ts'
import { submitAnswers } from '../server/play-service.ts'
import { demoUid, type DemoContext } from './context.ts'
import { seedDemo } from './seed.ts'

export interface Persona {
  id: string
  name: string
  email: string
  status: MemberStatus
  submitted: boolean
}

export interface PersonasDto {
  mc: string
  players: Persona[]
}

async function roster(ctx: DemoContext) {
  return ctx.store.list<MemberDoc>(paths(ctx.config.eventId).collection('members'))
}

export async function listPersonas(ctx: DemoContext): Promise<PersonasDto> {
  const members = await roster(ctx)
  return {
    mc: ctx.config.adminEmails[0] ?? '',
    players: members
      .map(({ id, data }) => ({
        id,
        name: data.displayName,
        email: data.emailNormalized,
        status: data.status,
        submitted: data.submittedAt !== null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Nộp hộ những người chơi giả còn thiếu, qua đúng hàm nộp bài thật.
 * `keep` là email người đang chơi, được chừa lại để tự trả lời.
 */
export async function fillAnswers(
  ctx: DemoContext,
  options: { keep: string | null; same: boolean },
): Promise<{ submitted: number }> {
  const event = await ctx.store.get<EventDoc>(paths(ctx.config.eventId).event)
  if (!event) throw notFound()
  if (event.state !== 'OPEN')
    throw invalid('NOT_OPEN', 'Bốc 18 người và mở trả lời trước rồi mới tạo bài giả được.')

  const members = await roster(ctx)
  const waiting = members.filter(({ data }) => data.status === 'selected' && !data.submittedAt)
  const kept = options.keep
    ? (waiting.find(({ data }) => data.emailNormalized === options.keep) ?? null)
    : null

  let submitted = 0
  for (const { id, data } of waiting) {
    if (id === kept?.id) continue
    const answers = Object.fromEntries(
      QUESTION_IDS.map((q) => [q, options.same ? 'A' : OPTION_IDS[ctx.rand(OPTION_IDS.length)]]),
    )
    await submitAnswers(
      ctx,
      {
        uid: data.uid ?? demoUid(data.emailNormalized),
        email: data.emailNormalized,
        isAdmin: false,
      },
      { answers, questionVersion: QUESTION_VERSION, requestId: `demo-${id}` },
    )
    submitted++
    // Giãn nhịp để thấy từng chiếc tất sáng lên trên màn hình lớn.
    await wait(120)
  }
  return { submitted }
}

export async function resetDemo(ctx: DemoContext): Promise<void> {
  ctx.store.clear()
  ctx.blobs.clear()
  ctx.snapshot.invalidate()
  await seedDemo(ctx)
}
