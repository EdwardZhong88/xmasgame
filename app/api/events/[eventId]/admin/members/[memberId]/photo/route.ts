import { PHOTO_MAX_BYTES } from '@/lib/domain/constants.ts'
import { api, readBytes } from '@/lib/server/http.ts'
import { removePhoto, setPhoto } from '@/lib/server/photo-service.ts'

export const dynamic = 'force-dynamic'

/** Body là chính file ảnh đã cắt. */
export const PUT = api(
  async ({ ctx, principal, params, req }) =>
    setPhoto(ctx, principal, params.memberId ?? '', await readBytes(req, PHOTO_MAX_BYTES)),
  { admin: true },
)

export const DELETE = api(
  ({ ctx, principal, params }) => removePhoto(ctx, principal, params.memberId ?? ''),
  { admin: true },
)
