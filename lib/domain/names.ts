/** Gộp khoảng trắng, bỏ ký tự điều khiển, giữ nguyên dấu tiếng Việt (chuẩn hóa NFC). */
export function cleanName(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function nameLength(name: string): number {
  return Array.from(name).length
}

/** Hai tên bị coi là trùng khi chỉ khác hoa thường hoặc khoảng trắng. Khác dấu là khác tên. */
export function nameKey(name: string): string {
  return cleanName(name).toLocaleLowerCase('vi')
}

/** Trả về các nhóm tên đang trùng nhau. */
export function duplicateNames(names: readonly string[]): string[] {
  const seen = new Map<string, { label: string; count: number }>()
  for (const name of names) {
    const key = nameKey(name)
    const hit = seen.get(key)
    if (hit) hit.count += 1
    else seen.set(key, { label: name, count: 1 })
  }
  return [...seen.values()].filter((x) => x.count > 1).map((x) => x.label)
}

/** Chữ đầu của tên gọi: “Nguyễn Minh Anh” ra “A”, “Minh (Design)” ra “M”. */
export function initialOf(name: string): string {
  const base = cleanName(name).replace(/\([^)]*\)/g, ' ')
  const words = base.split(/\s+/).filter((w) => /^\p{L}/u.test(w))
  const word = words.at(-1) ?? cleanName(name)
  return (Array.from(word)[0] ?? '?').toLocaleUpperCase('vi')
}

/** Bỏ dấu và ký tự đặc biệt để so tên file ảnh với tên người: “Võ Minh Lứt” ra “vominhlut”. */
export function plainKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/**
 * Tên gọi ngắn để đọc trong một nhóm: “Nguyễn Công Hoàng” ra “Hoàng”.
 * Trùng tên gọi thì thêm chữ đệm, ví dụ “Anh Vũ” và “Xuân Vũ”.
 */
export function callNames(names: readonly string[]): string[] {
  const words = names.map((n) => cleanName(n).split(' '))
  return words.map((own, i) => {
    for (let take = 1; take < own.length; take++) {
      const short = own.slice(-take).join(' ')
      const clash = words.some(
        (other, j) => j !== i && nameKey(other.slice(-take).join(' ')) === nameKey(short),
      )
      if (!clash) return short
    }
    return own.join(' ')
  })
}

/** “An tặng Bình, Bình tặng Chi, Chi tặng An.” */
export function circleLine(names: readonly string[]): string {
  const short = callNames(names)
  return `${short.map((name, i) => `${name} tặng ${short[(i + 1) % short.length]}`).join(', ')}.`
}
