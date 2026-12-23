import { describe, expect, it } from 'vitest'
import { isCompanyEmail, normalizeEmail } from '../lib/domain/email.ts'
import { duplicateNames, initialOf, plainKey } from '../lib/domain/names.ts'
import { checkRows, parseRosterText } from '../lib/domain/roster.ts'
import type { ImportDto } from '../lib/domain/dto.ts'
import { createWorld, player } from './helpers/world.ts'

describe('đọc danh sách', () => {
  it('A03: bỏ BOM, giữ dấu tiếng Việt, báo đúng dòng trùng khác hoa thường', () => {
    const csv =
      '\ufeffdisplayName,email\r\nNguyễn Thị Ánh Tuyết,Tuyet@Athena.Studio\r\nĐỗ Đức,duc@athena.studio\r\n"Ánh, bản sao", tuyet@athena.studio \r\n'
    const checked = checkRows(parseRosterText(csv).rows, new Set())
    expect(checked.map((r) => r.displayName)).toEqual([
      'Nguyễn Thị Ánh Tuyết',
      'Đỗ Đức',
      'Ánh, bản sao',
    ])
    expect(checked[0]).toMatchObject({ line: 2, email: 'tuyet@athena.studio', errors: [] })
    expect(checked[1]?.errors).toEqual([])
    expect(checked[2]).toMatchObject({ line: 4, errors: ['Email trùng với dòng 2'] })
  })

  it('nhận bảng dán từ Sheets có cột số thứ tự và tiêu đề riêng', () => {
    const pasted =
      "No\tMember's Name\tEmail Athena Studio\n1\tNguyễn Văn An\tan@athena.studio\n2\tTrần Bình \tbinh@athena.studio\n"
    const rows = checkRows(parseRosterText(pasted).rows, new Set())
    expect(rows).toEqual([
      expect.objectContaining({ displayName: 'Nguyễn Văn An', email: 'an@athena.studio', errors: [] }),
      expect.objectContaining({ displayName: 'Trần Bình', email: 'binh@athena.studio', errors: [] }),
    ])
  })

  it('nhận bảng hai cột không tiêu đề', () => {
    expect(parseRosterText('Mít\tmit@athena.studio\nBơ\tbo@athena.studio').rows).toHaveLength(2)
    expect(parseRosterText('Mít;mit@athena.studio').rows[0]).toMatchObject({ displayName: 'Mít' })
  })

  it('bắt tên trống, tên quá 60 ký tự, email rỗng, sai miền, đã có sẵn', () => {
    const rows = checkRows(
      [
        { displayName: ' ', email: 'a@athena.studio' },
        { displayName: 'Đ'.repeat(61), email: 'b@athena.studio' },
        { displayName: 'Đ'.repeat(60), email: 'c@athena.studio' },
        { displayName: 'D', email: '' },
        { displayName: 'E', email: 'e@gmail.com' },
        { displayName: 'F', email: 'f@athena.studio' },
      ],
      new Set(['f@athena.studio']),
    )
    expect(rows.map((r) => r.errors.length)).toEqual([1, 1, 0, 1, 1, 1])
    expect(rows[5]?.existing).toBe(true)
  })

  it('miền email phải khớp chính xác', () => {
    expect(isCompanyEmail(normalizeEmail('  An.Nguyen+noel@ATHENA.studio '))).toBe(true)
    for (const bad of [
      'an@gmail.com',
      'an@hcm.athena.studio',
      'an@athena.studio.example.org',
      'an@athenа.studio',
      'an@@athena.studio',
      'an@x@athena.studio',
      '@athena.studio',
      'an athena.studio',
      'a/b@athena.studio',
    ])
      expect(isCompanyEmail(bad), bad).toBe(false)
  })

  it('tên trùng, chữ cái đại diện và so tên file ảnh', () => {
    expect(duplicateNames(['Minh', ' minh ', 'Mính', 'Bơ'])).toEqual(['Minh'])
    expect(initialOf('Nguyễn Minh Ánh')).toBe('Á')
    expect(initialOf('Minh (Design)')).toBe('M')
    expect(initialOf('Người chơi 01')).toBe('C')
    expect(plainKey('Nguyen_Duc_Linh.png'.replace(/\.png$/, ''))).toBe(plainKey('Nguyễn Đức Linh'))
  })
})

describe('nhập danh sách qua API', () => {
  it('A03: còn một dòng lỗi thì không ghi ai', async () => {
    const world = createWorld()
    const rows = [
      { displayName: 'Mít', email: 'mit@athena.studio' },
      { displayName: 'Bơ', email: 'MIT@athena.studio' },
    ]
    const dry = await world.call<ImportDto>('POST', '/admin/import', { body: { rows } })
    expect(dry.status).toBe(200)
    expect(dry.body).toMatchObject({ ok: false, committed: false })

    const commit = await world.call('POST', '/admin/import', { body: { rows, dryRun: false } })
    expect(commit.status).toBe(422)
    expect((await world.roster()).members).toHaveLength(0)
  })

  it('đọc file CSV thô để xem trước và báo khi file không phải UTF-8', async () => {
    const world = createWorld()
    const csv = '\ufeffdisplayName,email\nThảo,thao@athena.studio\n'
    const ok = await world.call<ImportDto>('POST', '/admin/import', {
      raw: csv,
      headers: { 'Content-Type': 'text/csv' },
    })
    expect(ok.body.rows[0]).toMatchObject({ displayName: 'Thảo', errors: [] })

    const bad = await world.call('POST', '/admin/import', {
      raw: new Uint8Array([0xff, 0xfe, 0x41, 0x00]),
      headers: { 'Content-Type': 'text/csv' },
    })
    expect(bad.status).toBe(422)
    expect(bad.text).toContain('UTF-8')
  })

  it('gửi lại cùng lệnh nhập không tạo thêm người', async () => {
    const world = createWorld()
    const rows = [{ displayName: 'Mít', email: 'mit@athena.studio' }]
    const key = 'nhap-lan-1'
    await world.call('POST', '/admin/import', { body: { rows, dryRun: false }, key })
    const again = await world.call('POST', '/admin/import', { body: { rows, dryRun: false }, key })
    expect(again.status).toBe(200)
    expect((await world.roster()).members).toHaveLength(1)
  })

  it('sửa tên, xóa người và xóa luôn chỉ mục email', async () => {
    const world = createWorld()
    await world.invite(2)
    const target = (await world.roster()).members[0]
    await world.call('PATCH', `/admin/members/${target?.id}`, { body: { displayName: '  Tí  Nị ' } })
    expect((await world.roster()).members.map((m) => m.name)).toContain('Tí Nị')

    const { revision } = await world.state()
    const gone = await world.call('DELETE', `/admin/members/${target?.id}`, {
      body: { expectedRevision: revision },
    })
    expect(gone.status).toBe(200)
    const again = await world.call('POST', '/admin/import', {
      body: { rows: [{ displayName: 'Tí Nị', email: target?.email ?? player(1) }], dryRun: false },
    })
    expect(again.status).toBe(200)
  })
})
