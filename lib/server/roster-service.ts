import { randomUUID } from 'node:crypto'
import { BODY_KEYS, MAX_IMPORT_ROWS, MAX_NAME_LENGTH } from '../domain/constants.ts'
import type { CommandDto, ImportDto } from '../domain/dto.ts'
import { cleanName, nameLength } from '../domain/names.ts'
import { checkRows, type RosterRow } from '../domain/roster.ts'
import { can, type Action } from '../domain/states.ts'
import type { Tx } from '../store/types.ts'
import { resolveViewer } from './access.ts'
import { runCommand } from './commands.ts'
import type { AppContext, Principal } from './context.ts'
import { paths, type EventDoc, type MemberDoc } from './docs.ts'
import { conflict, invalid, notFound, stateChanged } from './errors.ts'

export function requireState(action: Action, event: EventDoc): void {
  if (!can(action, event.state)) throw stateChanged()
}

export const toCommandDto = (event: EventDoc): CommandDto => ({
  state: event.state,
  revision: event.revision,
})

/** Bỏ kết quả bốc. Gọi khi danh sách có mặt thay đổi trước khi mở lượt. */
export function clearDraw(
  tx: Tx,
  eventId: string,
  event: EventDoc,
  except: readonly string[] = [],
): Pick<EventDoc, 'selectedIds' | 'reserveIds'> {
  const path = paths(eventId)
  for (const id of [...event.selectedIds, ...event.reserveIds]) {
    if (!except.includes(id)) tx.update(path.member(id), { status: 'invited', slot: null })
  }
  return { selectedIds: [], reserveIds: [] }
}

export function newMember(
  row: RosterRow,
  bodyIndex: number,
  now: Date,
  extra: Partial<MemberDoc> = {},
): MemberDoc {
  return {
    displayName: row.displayName,
    emailNormalized: row.email,
    uid: null,
    present: false,
    status: 'invited',
    slot: null,
    bodyKey: BODY_KEYS[bodyIndex % BODY_KEYS.length] ?? 'santa',
    photoKey: null,
    photoRevision: 0,
    startedAt: null,
    submittedAt: null,
    absent: false,
    createdAt: now,
    ...extra,
  }
}

/** Kiểm tra từng dòng, chỉ ghi khi toàn bộ hợp lệ. */
export async function importRoster(
  ctx: AppContext,
  actor: Principal,
  input: {
    rows: readonly (RosterRow & { line?: number })[]
    dryRun: boolean
    key: string | null
  },
): Promise<ImportDto> {
  if (input.rows.length > MAX_IMPORT_ROWS)
    throw invalid('TOO_MANY_ROWS', `Mỗi lần nhập tối đa ${MAX_IMPORT_ROWS} người.`)

  const { members } = await resolveViewer(ctx, actor, { fresh: true })
  const existing = new Set([...members.values()].map((m) => m.emailNormalized))
  const rows = checkRows(input.rows, existing)
  const ok = rows.length > 0 && rows.every((r) => r.errors.length === 0)
  if (input.dryRun) return { ok, committed: false, rows }

  return runCommand<ImportDto>(ctx, {
    actor,
    action: 'import',
    key: input.key,
    payload: rows.map((r) => [r.displayName, r.email]),
    run: async (tx, current) => {
      requireState('import', current)
      if (rows.length === 0) throw invalid('EMPTY_IMPORT', 'Chưa có dòng nào để nhập.')
      if (!ok)
        throw invalid('BAD_ROWS', 'Còn dòng chưa hợp lệ nên chưa nhập ai cả.', { rows })
      const path = paths(ctx.config.eventId)
      const taken = await tx.getMany(rows.map((r) => path.emailIndex(r.email)))
      if (taken.some(Boolean)) throw stateChanged()
      const now = ctx.now()
      rows.forEach((row, i) => {
        const id = randomUUID()
        tx.create(path.member(id), newMember(row, members.size + i, now))
        tx.create(path.emailIndex(row.email), { memberId: id })
      })
      return { patch: {}, response: () => ({ ok: true, committed: true, rows: [] }) }
    },
  })
}

export async function updateMember(
  ctx: AppContext,
  actor: Principal,
  memberId: string,
  change: { displayName?: string | undefined; present?: boolean | undefined },
): Promise<CommandDto> {
  const patch: Partial<MemberDoc> = {}
  if (change.displayName !== undefined) {
    const name = cleanName(change.displayName)
    if (!name) throw invalid('BAD_NAME', 'Tên không được để trống.')
    if (nameLength(name) > MAX_NAME_LENGTH)
      throw invalid('BAD_NAME', `Tên dài tối đa ${MAX_NAME_LENGTH} ký tự.`)
    patch.displayName = name
  }
  if (change.present !== undefined) patch.present = change.present
  if (Object.keys(patch).length === 0) throw invalid('NOTHING_TO_CHANGE', 'Chưa có gì để sửa.')

  return runCommand(ctx, {
    actor,
    action: 'member.update',
    key: null,
    payload: null,
    targetId: memberId,
    run: async (tx, event) => {
      requireState('member.update', event)
      const path = paths(ctx.config.eventId)
      const member = await tx.get<MemberDoc>(path.member(memberId))
      if (!member) throw notFound('Người này không còn trong danh sách.')
      const presenceChanged = patch.present !== undefined && patch.present !== member.present
      const draw =
        presenceChanged && event.selectedIds.length ? clearDraw(tx, ctx.config.eventId, event) : {}
      tx.update(path.member(memberId), patch)
      return { patch: draw, response: toCommandDto }
    },
  })
}

/** Đánh dấu có mặt cho nhiều người trong một giao dịch. */
export async function setPresence(
  ctx: AppContext,
  actor: Principal,
  ids: readonly string[],
  present: boolean,
): Promise<CommandDto> {
  const unique = [...new Set(ids)]
  if (unique.length === 0 || unique.length > MAX_IMPORT_ROWS)
    throw invalid('BAD_SELECTION', 'Chưa chọn ai.')
  return runCommand(ctx, {
    actor,
    action: 'member.present',
    key: null,
    payload: null,
    run: async (tx, event) => {
      requireState('member.update', event)
      const path = paths(ctx.config.eventId)
      const members = await tx.getMany<MemberDoc>(unique.map(path.member))
      if (members.some((m) => m === null)) throw stateChanged()
      const changed = unique.filter((_, i) => members[i]?.present !== present)
      if (changed.length === 0) return { patch: null, response: toCommandDto }
      const draw = event.selectedIds.length ? clearDraw(tx, ctx.config.eventId, event) : {}
      for (const id of changed) tx.update(path.member(id), { present })
      return { patch: draw, response: toCommandDto }
    },
  })
}

export async function deleteMember(
  ctx: AppContext,
  actor: Principal,
  memberId: string,
  expectedRevision: number,
  key: string | null,
): Promise<CommandDto> {
  let photoKey: string | null = null
  const result = await runCommand(ctx, {
    actor,
    action: 'member.delete',
    key,
    payload: { memberId },
    targetId: memberId,
    expectedRevision,
    run: async (tx, event) => {
      requireState('member.delete', event)
      const path = paths(ctx.config.eventId)
      const member = await tx.get<MemberDoc>(path.member(memberId))
      if (!member) throw notFound('Người này không còn trong danh sách.')
      photoKey = member.photoKey
      const inDraw = event.selectedIds.includes(memberId) || event.reserveIds.includes(memberId)
      const draw = inDraw ? clearDraw(tx, ctx.config.eventId, event, [memberId]) : {}
      tx.delete(path.member(memberId))
      tx.delete(path.emailIndex(member.emailNormalized))
      tx.delete(path.draft(memberId))
      return { patch: draw, response: toCommandDto }
    },
  })
  if (photoKey) await ctx.blobs.delete(paths(ctx.config.eventId).photo(photoKey))
  return result
}

export function assertDistinctNames(duplicates: readonly string[]): void {
  if (duplicates.length)
    throw conflict(
      'DUPLICATE_NAMES',
      `Có người trùng tên: ${duplicates.join(', ')}. Thêm biệt danh để cả phòng phân biệt nhé.`,
      { names: duplicates },
    )
}
