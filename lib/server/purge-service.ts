import type { BlobStore, DocStore } from '../store/types.ts'
import { paths, SUBCOLLECTIONS, type EventDoc } from './docs.ts'

export interface PurgeReport {
  eventId: string
  status: 'purged' | 'dry-run' | 'not-due' | 'not-closed' | 'not-found' | 'already-purged'
  purgeAt: string | null
  /** Số document theo từng nhóm, trước khi xóa. */
  counts: Record<string, number>
  photos: number
  /** Phải bằng 0 sau khi xóa. */
  remaining: number
  /** UID đã đăng nhập, để người vận hành tự quyết có xóa tài khoản Firebase Auth hay không. */
  uids: string[]
}

/**
 * Xóa ảnh, nháp, email, đáp án, kết quả và nhật ký của một sự kiện đã quá hạn giữ.
 * Giữ lại vỏ sự kiện không có dữ liệu cá nhân, để mở lại đường dẫn cũ vẫn thấy lời cảm ơn.
 */
export async function purgeEvent(
  store: DocStore,
  blobs: BlobStore,
  eventId: string,
  options: { dryRun: boolean; now: Date },
): Promise<PurgeReport> {
  const path = paths(eventId)
  const event = await store.get<EventDoc>(path.event)
  const report: PurgeReport = {
    eventId,
    status: 'dry-run',
    purgeAt: event?.purgeAt?.toISOString() ?? null,
    counts: {},
    photos: 0,
    remaining: 0,
    uids: [],
  }
  if (!event) return { ...report, status: 'not-found' }
  if (event.purgedAt) return { ...report, status: 'already-purged' }
  if (event.state !== 'CLOSED' || !event.purgeAt) return { ...report, status: 'not-closed' }

  // Ảnh trong Firestore cũng nằm dưới "photos" nên chỉ đếm ở cột ảnh.
  const collections = SUBCOLLECTIONS.filter((name) => name !== 'photos')
  for (const name of collections) {
    const rows = await store.list<{ uid?: string | null }>(path.collection(name))
    report.counts[name] = rows.length
    if (name === 'members') report.uids = rows.flatMap((r) => r.data.uid ?? [])
  }
  report.photos = await blobs.count(path.photoPrefix)

  if (event.purgeAt > options.now) return { ...report, status: 'not-due' }
  if (options.dryRun) return report

  await blobs.deletePrefix(path.photoPrefix)
  for (const name of collections) await store.deleteCollection(path.collection(name))

  report.remaining = await blobs.count(path.photoPrefix)
  for (const name of collections)
    report.remaining += (await store.list(path.collection(name))).length
  if (report.remaining > 0) throw new Error(`Còn sót ${report.remaining} mục sau khi xóa ${eventId}`)

  await store.transaction(async (tx) => {
    const current = await tx.get<EventDoc>(path.event)
    if (!current) return
    tx.update(path.event, {
      selectedIds: [],
      reserveIds: [],
      revealedCount: 0,
      submittedCount: 0,
      stageIndex: 0,
      purgedAt: options.now,
      revision: current.revision + 1,
    })
  })
  return { ...report, status: 'purged' }
}

/** Tìm mọi sự kiện đã đóng và quá hạn, dùng cho lịch chạy hằng ngày. */
export async function dueEvents(store: DocStore, now: Date): Promise<string[]> {
  const events = await store.list<EventDoc>('events')
  return events
    .filter(({ data }) => data.state === 'CLOSED' && data.purgeAt && !data.purgedAt && data.purgeAt <= now)
    .map(({ id }) => id)
}
