import { api, requireInt } from '@/lib/server/http.ts'
import { closeEvent } from '@/lib/server/round-service.ts'

export const dynamic = 'force-dynamic'

export const POST = api(
  async ({ ctx, principal, json, key }) => {
    const body = await json()
    return closeEvent(ctx, principal, {
      key: key(),
      expectedRevision: requireInt(body, 'expectedRevision'),
      confirm: body.confirm === true,
    })
  },
  { admin: true, audit: 'close' },
)
