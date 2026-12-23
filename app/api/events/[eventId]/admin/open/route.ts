import { api, requireInt } from '@/lib/server/http.ts'
import { openRound } from '@/lib/server/round-service.ts'

export const dynamic = 'force-dynamic'

export const POST = api(
  async ({ ctx, principal, json, key }) =>
    openRound(ctx, principal, {
      key: key(),
      expectedRevision: requireInt(await json(), 'expectedRevision'),
    }),
  { admin: true, audit: 'open' },
)
