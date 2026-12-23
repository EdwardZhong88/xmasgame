import { api } from '@/lib/server/http.ts'
import { submitAnswers } from '@/lib/server/play-service.ts'

export const dynamic = 'force-dynamic'

export const POST = api(async ({ ctx, principal, json, key }) => {
  const requestId = key()
  const { answers, questionVersion } = await json()
  return submitAnswers(ctx, principal, { answers, questionVersion, requestId })
})
