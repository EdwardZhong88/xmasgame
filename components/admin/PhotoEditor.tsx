'use client'

import { useEffect, useRef, useState } from 'react'
import { PHOTO_MAX_BYTES } from '@/lib/domain/constants.ts'
import type { RosterMemberDto } from '@/lib/domain/dto.ts'
import { useAction } from '@/lib/client/hooks.ts'
import { useSession } from '@/lib/client/session.tsx'

const SIZE = 768
type Mode = 'portrait' | 'cutout'
interface Placement {
  mode: Mode
  zoom: number
  x: number
  y: number
}

/** Trình duyệt tự xoay theo EXIF khi giải mã. Ảnh gốc không rời khỏi máy này. */
async function decode(file: Blob): Promise<ImageBitmap> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw new Error('Chỉ nhận ảnh JPG, PNG hoặc WebP.')
  if (file.size > PHOTO_MAX_BYTES) throw new Error('Ảnh nặng quá 8 MB.')
  return createImageBitmap(file, { imageOrientation: 'from-image' })
}

function hasAlpha(image: ImageBitmap): boolean {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return false
  ctx.drawImage(image, 0, 0, 32, 32)
  const { data } = ctx.getImageData(0, 0, 32, 32)
  return [0, 31, 31 * 32, 32 * 32 - 1].some((i) => (data[i * 4 + 3] ?? 255) < 40)
}

function draw(canvas: HTMLCanvasElement, image: ImageBitmap, p: Placement): void {
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.imageSmoothingQuality = 'high'
  const fit = p.mode === 'portrait' ? Math.max : Math.min
  const scale = fit(SIZE / image.width, SIZE / image.height) * p.zoom
  const w = image.width * scale
  const h = image.height * scale
  const x = (SIZE - w) / 2 + p.x * SIZE
  const y = (SIZE - h) / 2 + p.y * SIZE
  if (p.mode === 'portrait') {
    ctx.save()
    ctx.beginPath()
    ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 14, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(image, x, y, w, h)
    ctx.restore()
    ctx.lineWidth = 28
    ctx.strokeStyle = '#FFF9EC'
    ctx.beginPath()
    ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 14, 0, Math.PI * 2)
    ctx.stroke()
    return
  }
  // Viền sticker kem chạy theo hình đầu: in bóng của ảnh lệch quanh một vòng rồi đặt ảnh lên trên.
  const mask = document.createElement('canvas')
  mask.width = mask.height = SIZE
  const m = mask.getContext('2d')
  if (!m) return
  m.imageSmoothingQuality = 'high'
  m.drawImage(image, x, y, w, h)
  m.globalCompositeOperation = 'source-in'
  m.fillStyle = '#FFF9EC'
  m.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2
    ctx.drawImage(mask, Math.cos(a) * 14, Math.sin(a) * 14)
  }
  ctx.drawImage(image, x, y, w, h)
}

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Không xuất được ảnh.'))), 'image/png'),
  )

/** Dùng khi gắn nhiều ảnh: đầu đã tách nền thì giữ nguyên, còn lại cắt tròn ở giữa. */
export async function prepareHead(file: File): Promise<Blob> {
  const image = await decode(file)
  if (hasAlpha(image) && image.width === image.height) return file
  const canvas = document.createElement('canvas')
  draw(canvas, image, { mode: hasAlpha(image) ? 'cutout' : 'portrait', zoom: 1, x: 0, y: 0 })
  return toBlob(canvas)
}

export function PhotoEditor({
  member,
  onClose,
  onSaved,
}: {
  member: RosterMemberDto
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { api } = useSession()
  const { busy, error, run } = useAction()
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const [image, setImage] = useState<ImageBitmap | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [place, setPlace] = useState<Placement>({ mode: 'portrait', zoom: 1, x: 0, y: 0 })

  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  useEffect(() => {
    if (image && canvas.current) draw(canvas.current, image, place)
  }, [image, place])

  const path = `/admin/members/${member.id}/photo`
  return (
    <dialog ref={dialog} className="photo-dialog on-snow" onClose={onClose}>
      <h2>Ảnh của {member.name}</h2>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label="Chọn ảnh"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (!file) return
          decode(file).then(
            (next) => {
              setProblem(null)
              setImage(next)
              setPlace({ mode: hasAlpha(next) ? 'cutout' : 'portrait', zoom: 1, x: 0, y: 0 })
            },
            (e2: Error) => setProblem(e2.message || 'Không đọc được ảnh này.'),
          )
        }}
      />
      {(problem ?? error) && <p className="error-note">{problem ?? error}</p>}
      {image && (
        <>
          <div className="doll editor-doll">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="body" src={`/bodies/${member.bodyKey}.png`} alt="" />
            <canvas
              ref={canvas}
              className="head"
              style={{ animation: 'none', touchAction: 'none', cursor: 'grab' }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = { x: e.clientX, y: e.clientY }
              }}
              onPointerMove={(e) => {
                const from = drag.current
                if (!from) return
                const size = e.currentTarget.clientWidth
                const dx = (e.clientX - from.x) / size
                const dy = (e.clientY - from.y) / size
                drag.current = { x: e.clientX, y: e.clientY }
                setPlace((p) => ({ ...p, x: p.x + dx, y: p.y + dy }))
              }}
              onPointerUp={() => {
                drag.current = null
              }}
            />
          </div>
          <label>
            Kiểu ảnh{' '}
            <select value={place.mode} onChange={(e) => setPlace((p) => ({ ...p, mode: e.target.value as Mode }))}>
              <option value="portrait">Ảnh chân dung</option>
              <option value="cutout">Đầu đã tách nền</option>
            </select>
          </label>
          <label>
            Kích thước{' '}
            <input type="range" min={1} max={3} step={0.02} value={place.zoom} onChange={(e) => setPlace((p) => ({ ...p, zoom: Number(e.target.value) }))} />
          </label>
          <label>
            Lên xuống{' '}
            <input type="range" min={-0.5} max={0.5} step={0.01} value={place.y} onChange={(e) => setPlace((p) => ({ ...p, y: Number(e.target.value) }))} />
          </label>
        </>
      )}
      <div className="roster-tools">
        <button
          type="button"
          className="btn btn-red"
          disabled={!image || busy !== null}
          onClick={() =>
            void run('save', async () => {
              if (!canvas.current) return
              await api.upload('PUT', path, await toBlob(canvas.current))
              await onSaved()
            })
          }
        >
          Lưu
        </button>
        {member.photo && (
          <button
            type="button"
            className="btn btn-wool"
            disabled={busy !== null}
            onClick={() =>
              void run('letter', async () => {
                await api.send('DELETE', path)
                await onSaved()
              })
            }
          >
            Dùng chữ cái
          </button>
        )}
        <button type="button" className="link-btn" onClick={() => dialog.current?.close()}>
          Đóng
        </button>
      </div>
    </dialog>
  )
}
