import { invalid } from '@/lib/server/errors.ts'
import { api, requireInt } from '@/lib/server/http.ts'
import { markAbsent } from '@/lib/server/round-service.ts'

export const dynamic = 'force-dynamic'

/** Cho người chưa gửi bài là vắng mặt: 0 điểm, vẫn giữ suất. */
export const POST = api(
  async ({ ctx, principal, json, key }) => {
    const body = await json()
    if (!Array.isArray(body.ids)) throw invalid('BAD_INPUT', 'Chưa chọn người vắng mặt.')
    return markAbsent(ctx, principal, {
      key: key(),
      expectedRevision: requireInt(body, 'expectedRevision'),
      ids: body.ids.map(String),
    })
  },
  { admin: true, audit: 'absent' },
)
