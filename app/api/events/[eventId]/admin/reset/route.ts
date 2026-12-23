import { api, requireInt } from '@/lib/server/http.ts'
import { resetRound } from '@/lib/server/round-service.ts'

export const dynamic = 'force-dynamic'

/** Chơi lại từ đầu. Xóa bài nộp và kết quả, giữ danh sách và ảnh. */
export const POST = api(
  async ({ ctx, principal, json, key }) => {
    const body = await json()
    return resetRound(ctx, principal, {
      key: key(),
      expectedRevision: requireInt(body, 'expectedRevision'),
      confirm: body.confirm === true,
    })
  },
  { admin: true, audit: 'reset' },
)
