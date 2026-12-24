import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { PHOTO_MAX_BYTES, PHOTO_MAX_PIXELS, PHOTO_MAX_SIDE } from '../domain/constants.ts'
import type { CommandDto, PhotoRef } from '../domain/dto.ts'
import type { Blob } from '../store/types.ts'
import { isPlaying, resolveViewer } from './access.ts'
import { runCommand } from './commands.ts'
import type { AppContext, Principal } from './context.ts'
import { paths, type MemberDoc } from './docs.ts'
import { invalid, notFound } from './errors.ts'
import { requireState, toCommandDto } from './roster-service.ts'

/** Vừa giới hạn 1 MiB mỗi document khi ảnh lưu trong Firestore. */
const STORED_MAX_BYTES = 900 * 1024

type Format = 'jpeg' | 'png' | 'webp'

/** Nhìn byte đầu file, không tin phần mở rộng hay Content-Type. SVG và HEIC dừng ở đây. */
export function sniffFormat(bytes: Uint8Array): Format | null {
  const at = (offset: number, ...expected: number[]) =>
    expected.every((value, i) => bytes[offset + i] === value)
  if (at(0, 0xff, 0xd8, 0xff)) return 'jpeg'
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png'
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'webp'
  return null
}

const badPhoto = (message: string) => invalid('BAD_PHOTO', message)

/** Xoay theo EXIF, thu nhỏ, mã hóa lại thành WebP. Mã hóa lại cũng bỏ luôn vị trí và metadata. */
export async function normalizePhoto(bytes: Uint8Array): Promise<Blob> {
  if (bytes.byteLength === 0) throw badPhoto('File ảnh trống.')
  if (bytes.byteLength > PHOTO_MAX_BYTES) throw badPhoto('Ảnh nặng quá 8 MB.')
  const format = sniffFormat(bytes)
  if (!format) throw badPhoto('Chỉ nhận ảnh JPG, PNG hoặc WebP.')

  try {
    const open = () => sharp(bytes, { limitInputPixels: PHOTO_MAX_PIXELS, failOn: 'error' })
    const meta = await open().metadata()
    if (meta.format !== format) throw new Error('định dạng không khớp')
    for (const quality of [88, 74, 58]) {
      const output = await open()
        .rotate()
        .resize(PHOTO_MAX_SIDE, PHOTO_MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality, alphaQuality: 90 })
        .toBuffer()
      if (output.byteLength <= STORED_MAX_BYTES) return { bytes: output, contentType: 'image/webp' }
    }
  } catch {
    throw badPhoto('Không đọc được ảnh này. Ảnh có thể bị hỏng hoặc lớn hơn 20 megapixel.')
  }
  throw badPhoto('Ảnh quá phức tạp để nén. Bạn thử ảnh khác nhé.')
}

export async function setPhoto(
  ctx: AppContext,
  actor: Principal,
  memberId: string,
  bytes: Uint8Array,
): Promise<CommandDto & { photo: PhotoRef }> {
  const blob = await normalizePhoto(bytes)
  const path = paths(ctx.config.eventId)
  const photoKey = randomUUID()
  await ctx.blobs.put(path.photo(photoKey), blob)
  let replaced: string | null = null
  try {
    const result = await runCommand(ctx, {
      actor,
      action: 'member.photo',
      key: null,
      payload: null,
      targetId: memberId,
      run: async (tx, event) => {
        requireState('member.photo', event)
        const member = await tx.get<MemberDoc>(path.member(memberId))
        if (!member) throw notFound('Người này không còn trong danh sách.')
        replaced = member.photoKey
        const photoRevision = member.photoRevision + 1
        tx.update(path.member(memberId), { photoKey, photoRevision })
        return {
          patch: {},
          response: (next) => ({
            ...toCommandDto(next),
            photo: { id: photoKey, rev: photoRevision },
          }),
        }
      },
    })
    if (replaced) await ctx.blobs.delete(path.photo(replaced))
    return result
  } catch (error) {
    await ctx.blobs.delete(path.photo(photoKey)).catch(() => undefined)
    throw error
  }
}

export async function removePhoto(
  ctx: AppContext,
  actor: Principal,
  memberId: string,
): Promise<CommandDto> {
  const path = paths(ctx.config.eventId)
  let removed: string | null = null
  const result = await runCommand(ctx, {
    actor,
    action: 'member.photo',
    key: null,
    payload: null,
    targetId: memberId,
    run: async (tx, event) => {
      requireState('member.photo', event)
      const member = await tx.get<MemberDoc>(path.member(memberId))
      if (!member) throw notFound('Người này không còn trong danh sách.')
      removed = member.photoKey
      tx.update(path.member(memberId), {
        photoKey: null,
        photoRevision: member.photoRevision + 1,
      })
      return { patch: {}, response: toCommandDto }
    },
  })
  if (removed) await ctx.blobs.delete(path.photo(removed))
  return result
}

/**
 * MC xem mọi ảnh trong sự kiện. Người chơi chỉ xem ảnh mình và ảnh các cặp đã mở.
 * Đóng sự kiện là không ai đọc được nữa. Không được phép thì trả 404 như ảnh không tồn tại.
 */
export async function readPhoto(
  ctx: AppContext,
  principal: Principal,
  photoId: string,
): Promise<Blob> {
  const missing = () => notFound('Không tìm thấy ảnh.')
  if (!/^[0-9a-f-]{36}$/.test(photoId)) throw missing()
  const viewer = await resolveViewer(ctx, principal, { fresh: true })
  if (viewer.event.state === 'CLOSED') throw missing()

  const allowed = new Set<string>()
  if (principal.isAdmin) {
    for (const m of viewer.members.values()) if (m.photoKey) allowed.add(m.photoKey)
  } else {
    if (viewer.member?.photoKey) allowed.add(viewer.member.photoKey)
    if (isPlaying(viewer)) {
      for (const pair of await ctx.snapshot.reveals(viewer.event))
        for (const person of [pair.left, pair.right, pair.third])
          if (person?.photo) allowed.add(person.photo.id)
    }
  }
  if (!allowed.has(photoId)) throw missing()
  const blob = await ctx.blobs.get(paths(ctx.config.eventId).photo(photoId))
  if (!blob) throw missing()
  return blob
}
