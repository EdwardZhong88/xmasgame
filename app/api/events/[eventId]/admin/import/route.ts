import { parseRosterText, type RosterRow } from '@/lib/domain/roster.ts'
import { invalid } from '@/lib/server/errors.ts'
import { api, readBytes } from '@/lib/server/http.ts'
import { importRoster } from '@/lib/server/roster-service.ts'

export const dynamic = 'force-dynamic'

const CSV_LIMIT = 512 * 1024

function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw invalid('NOT_UTF8', 'File chưa ở dạng UTF-8. Trong Excel, chọn lưu dạng “CSV UTF-8”.')
  }
}

function toRows(value: unknown): (RosterRow & { line?: number })[] {
  if (!Array.isArray(value)) throw invalid('BAD_INPUT', 'Thiếu danh sách cần nhập.')
  return value.map((row: Record<string, unknown>) => ({
    displayName: String(row?.displayName ?? ''),
    email: String(row?.email ?? ''),
    ...(typeof row?.line === 'number' ? { line: row.line } : {}),
  }))
}

/** Gửi text/csv để xem trước, gửi JSON { rows, dryRun } để xem trước hoặc nhập thật. */
export const POST = api(
  async ({ ctx, req, principal, json, key }) => {
    if (req.headers.get('content-type')?.startsWith('text/csv')) {
      const { rows } = parseRosterText(decodeCsv(await readBytes(req, CSV_LIMIT)))
      return importRoster(ctx, principal, { rows, dryRun: true, key: null })
    }
    const body = await json()
    const dryRun = body.dryRun !== false
    return importRoster(ctx, principal, {
      rows: toRows(body.rows),
      dryRun,
      key: dryRun ? null : key(),
    })
  },
  { admin: true, audit: 'import' },
)
