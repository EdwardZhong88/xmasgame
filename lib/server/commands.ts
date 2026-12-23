import { createHash, randomUUID } from 'node:crypto'
import type { Tx } from '../store/types.ts'
import type { AppContext, Principal } from './context.ts'
import { paths, type AuditDoc, type EventDoc, type OperationDoc } from './docs.ts'
import { AppError, conflict, notFound, stateChanged } from './errors.ts'

export interface Outcome<R> {
  /** Thay đổi trên document sự kiện. null nghĩa là không có gì để ghi. */
  patch: Partial<EventDoc> | null
  response: (event: EventDoc) => R
}

export interface Command<R> {
  actor: Principal
  action: string
  /** Idempotency-Key do client tạo, giữ nguyên khi thử lại. */
  key: string | null
  payload: unknown
  targetId?: string | null
  /** Trả kết quả hiện có và bỏ qua kiểm tra revision, ví dụ khi MC khác vừa ghép xong. */
  settled?: (event: EventDoc) => R | null
  expectedRevision?: number | undefined
  run: (tx: Tx, event: EventDoc) => Promise<Outcome<R>>
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')

/** JSON với khóa đã sắp xếp, để cùng nội dung luôn cho cùng mã băm. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/**
 * Khung chung cho mọi lệnh của MC, chạy trọn trong một giao dịch:
 * nhận diện request lặp → kiểm tra revision → thực hiện → tăng revision → ghi nhật ký.
 */
export async function runCommand<R>(ctx: AppContext, command: Command<R>): Promise<R> {
  const path = paths(ctx.config.eventId)
  const { actor, action, key } = command
  const operationPath = key ? path.operation(sha256(`${actor.uid}|${action}|${key}`)) : null
  const payloadDigest = sha256(canonical(command.payload))

  const result = await ctx.store.transaction(async (tx) => {
    const event = await tx.get<EventDoc>(path.event)
    if (!event) throw notFound()

    if (operationPath) {
      const previous = await tx.get<OperationDoc>(operationPath)
      if (previous) {
        if (previous.payloadDigest !== payloadDigest)
          throw conflict('KEY_REUSED', 'Lệnh này đã được dùng cho một thao tác khác.')
        return previous.responseRef as R
      }
    }

    const settled = command.settled?.(event)
    if (settled) return settled

    if (command.expectedRevision !== undefined && command.expectedRevision !== event.revision)
      throw stateChanged()

    const { patch, response } = await command.run(tx, event)
    if (!patch) return response(event)

    const next: EventDoc = { ...event, ...patch, revision: event.revision + 1 }
    const reply = response(next)
    const now = ctx.now()
    tx.update(path.event, { ...patch, revision: next.revision })
    if (operationPath) {
      const operation: OperationDoc = {
        actorId: actor.uid,
        action,
        payloadDigest,
        responseRef: reply,
        createdAt: now,
      }
      tx.create(operationPath, operation)
    }
    const audit: AuditDoc = {
      actorId: actor.uid,
      action,
      targetId: command.targetId ?? null,
      beforeState: event.state,
      afterState: next.state,
      revision: next.revision,
      timestamp: now,
      outcome: 'ok',
    }
    tx.create(path.audit(randomUUID()), audit)
    return reply
  })
  ctx.snapshot.invalidate()
  return result
}

/** Ghi lại lệnh MC bị từ chối. Nhật ký lỗi thì bỏ qua, không làm hỏng câu trả lời chính. */
export async function auditRejection(
  ctx: AppContext,
  actor: Principal,
  action: string,
  error: unknown,
): Promise<void> {
  if (!(error instanceof AppError) || error.status === 401 || error.status >= 500) return
  const entry: AuditDoc = {
    actorId: actor.uid,
    action,
    targetId: null,
    beforeState: null,
    afterState: null,
    revision: null,
    timestamp: ctx.now(),
    outcome: `rejected:${error.code}`,
  }
  const path = paths(ctx.config.eventId)
  await ctx.store.add(path.collection('audit'), randomUUID(), entry).catch(() => undefined)
}
