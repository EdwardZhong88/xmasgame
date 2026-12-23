import { api, requireInt } from '@/lib/server/http.ts'
import { replacePlayer } from '@/lib/server/round-service.ts'

export const dynamic = 'force-dynamic'

export const POST = api(
  async ({ ctx, principal, json, key }) => {
    const body = await json()
    const person = body.newMember as Record<string, unknown> | null | undefined
    return replacePlayer(ctx, principal, {
      key: key(),
      expectedRevision: requireInt(body, 'expectedRevision'),
      outgoingId: String(body.outgoingId ?? ''),
      reserveId: typeof body.reserveId === 'string' ? body.reserveId : null,
      newMember: person
        ? { displayName: String(person.displayName ?? ''), email: String(person.email ?? '') }
        : null,
      reservesGone: body.reservesGone === true,
    })
  },
  { admin: true, audit: 'replace' },
)
