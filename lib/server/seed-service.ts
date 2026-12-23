import { randomUUID } from 'node:crypto'
import { checkRows } from '../domain/roster.ts'
import type { SeedMember } from '../seed/types.ts'
import type { AppContext } from './context.ts'
import { paths, type EventDoc } from './docs.ts'
import { newMember } from './roster-service.ts'

/** Sự kiện vừa tạo, chưa ai đụng vào. */
export const isUntouched = (event: EventDoc) => event.state === 'DRAFT' && event.revision === 1

let running: Promise<void> | null = null

/**
 * Nạp sẵn danh sách và ảnh cho sự kiện vừa tạo, đánh dấu tất cả có mặt.
 * Giao dịch kiểm tra lại revision, nên mở trang hai lần cũng chỉ nạp một lần.
 */
export function seedTeam(ctx: AppContext, team: readonly SeedMember[]): Promise<void> {
  running ??= load(ctx, team).finally(() => {
    running = null
  })
  return running
}

async function load(ctx: AppContext, team: readonly SeedMember[]): Promise<void> {
  const rows = checkRows(team, new Set())
  const bad = rows.find((r) => r.errors.length)
  if (bad) throw new Error(`Danh sách nạp sẵn sai ở dòng ${bad.line}: ${bad.errors.join(', ')}`)
  const path = paths(ctx.config.eventId)
  const photoKeys = await Promise.all(
    team.map(async ({ photo }) => {
      if (!photo) return null
      const key = randomUUID()
      await ctx.blobs.put(path.photo(key), {
        bytes: Buffer.from(photo, 'base64'),
        contentType: 'image/webp',
      })
      return key
    }),
  )
  const seeded = await ctx.store.transaction(async (tx) => {
    const event = await tx.get<EventDoc>(path.event)
    if (!event || !isUntouched(event)) return false
    const now = ctx.now()
    rows.forEach((row, i) => {
      const id = randomUUID()
      const photoKey = photoKeys[i] ?? null
      tx.create(
        path.member(id),
        newMember(row, i, now, { present: true, photoKey, photoRevision: photoKey ? 1 : 0 }),
      )
      tx.create(path.emailIndex(row.email), { memberId: id })
    })
    tx.update(path.event, { revision: event.revision + 1 })
    return true
  })
  if (!seeded)
    await Promise.all(photoKeys.map((key) => (key ? ctx.blobs.delete(path.photo(key)) : null)))
  ctx.snapshot.invalidate()
}
