import { timingSafeEqual } from 'node:crypto'
import { getContext } from '@/lib/server/context.ts'
import { toErrorResponse } from '@/lib/server/http.ts'
import { dueEvents, purgeEvent } from '@/lib/server/purge-service.ts'

export const dynamic = 'force-dynamic'

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Vercel Cron gọi mỗi ngày. Chỉ xóa sự kiện đã đóng và quá hạn 7 ngày.
 * Không đặt CRON_SECRET thì đường dẫn này coi như không tồn tại.
 */
export async function GET(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim()
  const given = req.headers.get('authorization') ?? ''
  if (!secret || !sameSecret(given, `Bearer ${secret}`)) return new Response(null, { status: 404 })
  try {
    const ctx = await getContext()
    const now = ctx.now()
    const purged: string[] = []
    for (const eventId of await dueEvents(ctx.store, now)) {
      const report = await purgeEvent(ctx.store, ctx.blobs, eventId, { dryRun: false, now })
      if (report.status === 'purged') purged.push(eventId)
    }
    ctx.snapshot.invalidate()
    return Response.json({ purged }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return toErrorResponse(error)
  }
}
