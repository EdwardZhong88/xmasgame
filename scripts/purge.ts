/**
 * Xóa dữ liệu cá nhân của sự kiện đã đóng quá 7 ngày.
 *
 *   npm run purge -- --event noel-2026              xem trước, không xóa gì
 *   npm run purge -- --event noel-2026 --confirm noel-2026   xóa thật
 *   npm run purge -- --due --yes                    xóa mọi sự kiện quá hạn, dùng cho lịch hằng ngày
 *
 * Thêm --delete-auth-users để xóa cả tài khoản đăng nhập trong Firebase Auth.
 * Chỉ dùng cờ này khi project Firebase không phục vụ app nào khác.
 */
import { parseArgs } from 'node:util'
import { getAuth } from 'firebase-admin/auth'
import { openFirebaseApp, openStores } from '../lib/server/firebase.ts'
import { dueEvents, purgeEvent } from '../lib/server/purge-service.ts'

const { values } = parseArgs({
  options: {
    event: { type: 'string' },
    confirm: { type: 'string' },
    due: { type: 'boolean', default: false },
    yes: { type: 'boolean', default: false },
    'delete-auth-users': { type: 'boolean', default: false },
  },
})

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
if (!projectId || (!values.event && !values.due)) {
  console.error('Cần NEXT_PUBLIC_FIREBASE_PROJECT_ID và --event <mã sự kiện> hoặc --due.')
  process.exit(1)
}

const bucket = process.env.FIREBASE_STORAGE_BUCKET?.trim() || null
const app = openFirebaseApp(projectId, bucket, process.env)
const { store, blobs } = openStores(app, bucket)
const now = new Date()
const targets = values.event ? [values.event] : await dueEvents(store, now)
if (targets.length === 0) console.log('Không có sự kiện nào quá hạn.')

for (const eventId of targets) {
  const confirmed = values.event ? values.confirm === eventId : values.yes
  const report = await purgeEvent(store, blobs, eventId, { dryRun: !confirmed, now })
  const text = {
    purged: 'Đã xóa sạch, kiểm tra lại còn 0 mục',
    'dry-run': 'Xem trước, chưa xóa gì',
    'not-due': 'Chưa tới hạn xóa',
    'not-closed': 'Sự kiện chưa kết thúc nên không xóa',
    'not-found': 'Không có sự kiện này',
    'already-purged': 'Đã xóa từ trước',
  }[report.status]
  console.log(`\n${eventId}: ${text}`)
  if (report.purgeAt) console.log(`  Hạn xóa: ${report.purgeAt}`)
  if (Object.keys(report.counts).length) console.table({ ...report.counts, anh: report.photos })
  if (report.status === 'dry-run')
    console.log(`  Xóa thật: npm run purge -- --event ${eventId} --confirm ${eventId}`)
  if (report.status === 'purged' && values['delete-auth-users'] && report.uids.length) {
    const { successCount } = await getAuth(app).deleteUsers(report.uids)
    console.log(`  Đã xóa ${successCount} tài khoản Firebase Auth`)
  }
}
process.exit(0)
