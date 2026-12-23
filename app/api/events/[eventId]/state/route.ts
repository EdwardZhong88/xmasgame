import { api, sinceParam } from '@/lib/server/http.ts'
import { getState } from '@/lib/server/state-service.ts'

export const dynamic = 'force-dynamic'

export const GET = api(({ ctx, principal, query }) =>
  getState(ctx, principal, {
    view: query.get('view') === 'stage' ? 'stage' : 'player',
    since: sinceParam(query),
  }),
)
