import type { StageMode } from '@/lib/domain/dto.ts'
import { invalid } from '@/lib/server/errors.ts'
import { api } from '@/lib/server/http.ts'
import { setStage } from '@/lib/server/round-service.ts'

export const dynamic = 'force-dynamic'

const MODES: readonly unknown[] = ['current', 'replay', 'grid']

export const POST = api(
  async ({ ctx, principal, json, key }) => {
    const { mode, index } = await json()
    if (!MODES.includes(mode)) throw invalid('BAD_INPUT', 'Chế độ sân khấu không hợp lệ.')
    return setStage(ctx, principal, {
      key: key(),
      mode: mode as StageMode,
      index: typeof index === 'number' ? index : null,
    })
  },
  { admin: true, audit: 'stage' },
)
