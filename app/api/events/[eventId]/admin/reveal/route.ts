import { api, requireInt } from '@/lib/server/http.ts'
import { revealNext } from '@/lib/server/round-service.ts'

export const dynamic = 'force-dynamic'

export const POST = api(
  async ({ ctx, principal, json, key }) =>
    revealNext(ctx, principal, {
      key: key(),
      expectedIndex: requireInt(await json(), 'expectedIndex'),
    }),
  { admin: true, audit: 'reveal' },
)
