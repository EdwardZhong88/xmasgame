import { invalid } from '@/lib/server/errors.ts'
import { api } from '@/lib/server/http.ts'
import { setPresence } from '@/lib/server/roster-service.ts'

export const dynamic = 'force-dynamic'

/** Đánh dấu có mặt cho nhiều người cùng lúc (nút “Chọn tất cả có mặt”). */
export const POST = api(
  async ({ ctx, principal, json }) => {
    const { ids, present } = await json()
    if (!Array.isArray(ids) || typeof present !== 'boolean')
      throw invalid('BAD_INPUT', 'Thiếu danh sách người cần đánh dấu.')
    return setPresence(ctx, principal, ids.map(String), present)
  },
  { admin: true },
)
