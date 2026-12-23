import { api } from '@/lib/server/http.ts'
import { readPhoto } from '@/lib/server/photo-service.ts'

export const dynamic = 'force-dynamic'

export const GET = api(async ({ ctx, principal, params }) => {
  const blob = await readPhoto(ctx, principal, params.photoId ?? '')
  return new Response(new Uint8Array(blob.bytes), {
    headers: {
      'Content-Type': blob.contentType,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    },
  })
})
