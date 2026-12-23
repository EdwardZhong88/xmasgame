import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { plainKey } from '../domain/names.ts'
import { parseRosterText, type RosterRow } from '../domain/roster.ts'
import type { AppContext, Principal } from '../server/context.ts'
import { paths, type MemberDoc } from '../server/docs.ts'
import { setPhoto } from '../server/photo-service.ts'
import { importRoster, setPresence } from '../server/roster-service.ts'

/** 20 tên giả cho diễn tập: bốc 18 người, còn 2 dự bị. */
export const DEMO_NAMES = [
  'Mít',
  'Bơ',
  'Cam',
  'Dừa',
  'Ổi',
  'Xoài',
  'Chanh',
  'Mận',
  'Khế',
  'Dâu',
  'Nho',
  'Táo',
  'Lê',
  'Đào',
  'Vải',
  'Nhãn',
  'Bưởi',
  'Cóc',
  'Sầu Riêng',
  'Thanh Long',
] as const

function demoRows(): RosterRow[] {
  return DEMO_NAMES.map((displayName, i) => ({
    displayName,
    email: `demo${String(i + 1).padStart(2, '0')}@athena.studio`,
  }))
}

/**
 * Danh sách thật trong thư mục private/, chỉ để xem trước trên máy của ban tổ chức.
 * Lệnh `npm run demo:team` bật chế độ này và chỉ mở cổng cho localhost.
 */
function teamFiles(dir: string): { rows: RosterRow[]; photos: Map<string, string> } {
  const { rows } = parseRosterText(readFileSync(join(dir, 'roster.csv'), 'utf8'))
  const photoDir = join(dir, 'photos')
  const files = existsSync(photoDir) ? readdirSync(photoDir) : []
  const photos = new Map(
    files
      .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
      .map((f) => [plainKey(f.replace(/\.[^.]+$/, '')), join(photoDir, f)]),
  )
  return { rows, photos }
}

export async function seedDemo(ctx: AppContext): Promise<void> {
  const mc: Principal = {
    uid: 'demo-seed',
    email: ctx.config.adminEmails[0] ?? '',
    isAdmin: true,
  }
  const teamDir = process.env.DEMO_ROSTER_DIR
  const team = teamDir ? teamFiles(teamDir) : null
  await importRoster(ctx, mc, {
    rows: team?.rows ?? demoRows(),
    dryRun: false,
    key: null,
  })

  const members = await ctx.store.list<MemberDoc>(paths(ctx.config.eventId).collection('members'))
  if (team) {
    for (const { id, data } of members) {
      const file = team.photos.get(plainKey(data.displayName))
      if (file) await setPhoto(ctx, mc, id, readFileSync(file))
    }
  }
  await setPresence(
    ctx,
    mc,
    members.map((m) => m.id),
    true,
  )
}
