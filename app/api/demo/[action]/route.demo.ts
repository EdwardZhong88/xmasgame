import type { DemoContext } from '@/lib/demo/context.ts'
import { fillAnswers, listPersonas, resetDemo } from '@/lib/demo/tools.ts'
import { getContext } from '@/lib/server/context.ts'
import { notFound } from '@/lib/server/errors.ts'
import { assertLocalHost, toErrorResponse } from '@/lib/server/http.ts'

export const dynamic = 'force-dynamic'

/**
 * Công cụ diễn tập. Đuôi .demo.ts khiến Next bỏ qua file này khi build production,
 * nên đường dẫn /api/demo/* không tồn tại trên bản thật.
 */
type Params = { params: Promise<{ action: string }> }

async function handle(req: Request, { params }: Params): Promise<Response> {
  try {
    assertLocalHost(req)
    const ctx = (await getContext()) as DemoContext
    if (ctx.config.mode !== 'demo') throw notFound()
    const { action } = await params

    if (req.method === 'GET' && action === 'personas') return Response.json(await listPersonas(ctx))
    if (req.method === 'POST' && action === 'reset') {
      await resetDemo(ctx)
      return Response.json({ ok: true })
    }
    if (req.method === 'POST' && action === 'fill') {
      const body = (await req.json().catch(() => ({}))) as { keep?: unknown; same?: unknown }
      return Response.json(
        await fillAnswers(ctx, {
          keep: typeof body.keep === 'string' ? body.keep : null,
          same: body.same === true,
        }),
      )
    }
    throw notFound()
  } catch (error) {
    return toErrorResponse(error)
  }
}

export { handle as GET, handle as POST }
