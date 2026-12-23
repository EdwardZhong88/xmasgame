import { EMAIL_DOMAIN, MAX_NAME_LENGTH } from './constants.ts'
import { isCompanyEmail, normalizeEmail } from './email.ts'
import { cleanName, nameLength } from './names.ts'

export interface RosterRow {
  displayName: string
  email: string
}

export interface CheckedRow extends RosterRow {
  /** Số dòng để người nhập đối chiếu, tính từ 1 và có tính dòng tiêu đề nếu có. */
  line: number
  errors: string[]
  /** Email này đã có sẵn trong danh sách của sự kiện. */
  existing: boolean
}

export interface ParsedTable {
  rows: (RosterRow & { line: number })[]
}

/** Tách bảng có dấu nháy theo chuẩn CSV. Tự nhận dấu phẩy, chấm phẩy hoặc tab. */
function splitTable(text: string): { cells: string[]; line: number }[] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const count = (s: string) => firstLine.split(s).length - 1
  const delimiter = count('\t') > 0 ? '\t' : count(';') > count(',') ? ';' : ','

  const out: { cells: string[]; line: number }[] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  let line = 1
  let startLine = 1

  const endCell = () => {
    cells.push(cell)
    cell = ''
  }
  const endRow = () => {
    endCell()
    if (cells.some((c) => c.trim() !== '')) out.push({ cells, line: startLine })
    cells = []
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else {
        if (ch === '\n') line++
        cell += ch
      }
    } else if (ch === '"' && cell.trim() === '') {
      quoted = true
      cell = ''
    } else if (ch === delimiter) endCell()
    else if (ch === '\n') {
      endRow()
      line++
      startLine = line
    } else if (ch !== '\r') cell += ch
  }
  endRow()
  return out
}

/**
 * Đọc CSV hoặc bảng dán từ Sheets.
 * - Có tiêu đề displayName,email thì theo tiêu đề.
 * - Không có thì ô chứa @ là email, ô chữ đứng ngay trước là tên (bỏ qua cột số thứ tự).
 */
export function parseRosterText(raw: string): ParsedTable {
  const table = splitTable(raw.replace(/^\ufeff/, ''))
  const head = table[0]?.cells.map((c) => c.trim().toLowerCase()) ?? []
  const nameCol = head.indexOf('displayname')
  const emailCol = head.indexOf('email')
  if (nameCol >= 0 && emailCol >= 0) {
    return {
      rows: table.slice(1).map(({ cells, line }) => ({
        displayName: cells[nameCol] ?? '',
        email: cells[emailCol] ?? '',
        line,
      })),
    }
  }

  const isHeader = head.some((c) => c.includes('email')) && !head.some((c) => c.includes('@'))
  const rows = (isHeader ? table.slice(1) : table).map(({ cells, line }) => {
    const isText = (c: string) => c.trim() !== '' && !/^\d+[.)]?$/.test(c.trim())
    const at = cells.findIndex((c) => c.includes('@'))
    const others = cells.filter((c, i) => i !== at && isText(c))
    const before = at > 0 ? cells.slice(0, at).filter(isText) : []
    return {
      displayName: before.at(-1) ?? others[0] ?? '',
      email: at >= 0 ? (cells[at] ?? '') : '',
      line,
    }
  })
  return { rows }
}

/** Chuẩn hóa và kiểm tra từng dòng. Chỉ được ghi khi mọi dòng đều không có lỗi. */
export function checkRows(
  rows: readonly (RosterRow & { line?: number })[],
  existingEmails: ReadonlySet<string>,
): CheckedRow[] {
  const firstLine = new Map<string, number>()
  return rows.map((row, i) => {
    const line = row.line ?? i + 1
    const displayName = cleanName(String(row.displayName ?? ''))
    const email = normalizeEmail(String(row.email ?? ''))
    const errors: string[] = []
    let existing = false

    if (!displayName) errors.push('Thiếu tên')
    else if (nameLength(displayName) > MAX_NAME_LENGTH)
      errors.push(`Tên dài quá ${MAX_NAME_LENGTH} ký tự`)

    if (!email) errors.push('Thiếu email')
    else if (!isCompanyEmail(email)) errors.push(`Email phải thuộc @${EMAIL_DOMAIN}`)
    else {
      const seen = firstLine.get(email)
      if (seen !== undefined) errors.push(`Email trùng với dòng ${seen}`)
      else firstLine.set(email, line)
      if (existingEmails.has(email)) {
        existing = true
        errors.push('Email đã có trong danh sách')
      }
    }
    return { line, displayName, email, errors, existing }
  })
}
