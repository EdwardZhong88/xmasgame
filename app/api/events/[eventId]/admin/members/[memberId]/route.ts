import { api, requireInt } from '@/lib/server/http.ts'
import { deleteMember, updateMember } from '@/lib/server/roster-service.ts'

export const dynamic = 'force-dynamic'

export const PATCH = api(
  async ({ ctx, principal, params, json }) => {
    const { displayName, present } = await json()
    return updateMember(ctx, principal, params.memberId ?? '', {
      displayName: typeof displayName === 'string' ? displayName : undefined,
      present: typeof present === 'boolean' ? present : undefined,
    })
  },
  { admin: true },
)

export const DELETE = api(
  async ({ ctx, principal, params, json, key }) =>
    deleteMember(
      ctx,
      principal,
      params.memberId ?? '',
      requireInt(await json(), 'expectedRevision'),
      key(),
    ),
  { admin: true, audit: 'member.delete' },
)
