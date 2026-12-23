import { api } from '@/lib/server/http.ts'
import { getDraft, saveDraft } from '@/lib/server/play-service.ts'

export const dynamic = 'force-dynamic'

export const GET = api(({ ctx, principal }) => getDraft(ctx, principal))

export const PUT = api(async ({ ctx, principal, json }) => {
  const { answers, lastQuestion, draftRevision } = await json()
  return saveDraft(ctx, principal, { answers, lastQuestion, draftRevision })
})
