import { api, sinceParam } from '@/lib/server/http.ts'
import { getRoster } from '@/lib/server/state-service.ts'

export const dynamic = 'force-dynamic'

export const GET = api(({ ctx, principal, query }) => getRoster(ctx, principal, sinceParam(query)), {
  admin: true,
})
