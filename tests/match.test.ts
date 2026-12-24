import { describe, expect, it } from 'vitest'
import { assignCaptions, sharedCodes } from '../lib/domain/captions.ts'
import { match, shuffle, type MatchRow } from '../lib/domain/match.mjs'
import { verifyResult } from '../lib/server/round-service.ts'
import { CAPTIONS } from '../lib/content/captions.ts'
import { QUESTIONS } from '../lib/content/questions.ts'
import { seededRand } from './helpers/world.ts'

const rowsOf = (answers: string[]): MatchRow[] =>
  answers.map((a, i) => ({ id: `p${i}`, answers: a }))

const link = (a: MatchRow, b: MatchRow) => sharedCodes(a.answers, b.answers).length

/** Vét cạn mọi cách chia, lẻ người thì có đúng một nhóm ba: trả tổng cao nhất và số cách. */
function bruteForce(rows: readonly MatchRow[]): { score: number; ways: number } {
  if (rows.length === 0) return { score: 0, ways: 1 }
  if (rows.length === 1) return { score: -1, ways: 0 }
  const [first, ...rest] = rows as [MatchRow, ...MatchRow[]]
  let best = { score: -1, ways: 0 }
  const consider = (gain: number, left: MatchRow[]) => {
    const child = bruteForce(left)
    if (child.ways === 0) return
    const score = child.score + gain
    if (score > best.score) best = { score, ways: child.ways }
    else if (score === best.score) best = { score, ways: best.ways + child.ways }
  }
  rest.forEach((b, i) => {
    const others = rest.filter((_, j) => j !== i)
    consider(link(first, b), others)
    if (rows.length % 2)
      rest.slice(i + 1).forEach((c) =>
        consider(link(first, b) + link(b, c) + link(c, first), others.filter((x) => x !== c)),
      )
  })
  return best
}

const randomRows = (n: number, seed: number) => {
  const rand = seededRand(seed)
  return rowsOf(
    Array.from({ length: n }, () => Array.from({ length: 5 }, () => 'ABCD'[rand(4)]).join('')),
  )
}

describe('ghép cặp tối ưu', () => {
  it('A11: 18 người giống hệt nhau cho tổng 45 và 34.459.425 cách', () => {
    const result = match(rowsOf(Array(18).fill('AAAAA')))
    expect(result.score).toBe(45)
    expect(result.ways).toBe(34_459_425)
    expect(result.pairs).toHaveLength(9)
  })

  it('A12: một người lệch hẳn cho tổng 40, 8 cặp tuyệt đối và 1 cặp 0 điểm', () => {
    const result = match(rowsOf([...Array(17).fill('AAAAA'), 'BBBBB']))
    expect(result.score).toBe(40)
    expect(result.pairs.map((p) => p.score).sort()).toEqual([0, 5, 5, 5, 5, 5, 5, 5, 5])
  })

  it('A13: 9 chuỗi khác nhau, mỗi chuỗi hai người thì ghép đúng từng đôi giống hệt', () => {
    const codes = ['AAAAA', 'BBBBB', 'CCCCC', 'DDDDD', 'ABCDA', 'BCDAB', 'CDABC', 'DABCD', 'ACBDC']
    const rows = rowsOf([...codes, ...codes])
    const result = match(rows)
    const answers = new Map(rows.map((r) => [r.id, r.answers]))
    expect(result.score).toBe(45)
    for (const p of result.pairs) expect(answers.get(p.left)).toBe(answers.get(p.right))
    expect(new Set(result.pairs.flatMap((p) => [p.left, p.right])).size).toBe(18)
  })

  it('A14: ví dụ mục 08 đạt 6 thay vì 4 như cách chọn cặp cao nhất trước', () => {
    const result = match(rowsOf(['AAAAA', 'AAAAB', 'AABBA', 'BBAAB']))
    expect(result.score).toBe(6)
  })

  it('A14: khớp vét cạn về tổng điểm và số cách trên 4 đến 9 người, cả chẵn lẫn lẻ', () => {
    for (const n of [4, 5, 6, 7, 8, 9]) {
      for (let seed = 1; seed <= 60; seed++) {
        const rows = randomRows(n, seed * 100 + n)
        const { score, ways } = match(rows, seededRand(seed))
        expect({ n, seed, score, ways }).toEqual({ n, seed, ...bruteForce(rows) })
      }
    }
  })

  it('bốc đều giữa các cách ghép cùng tối ưu', () => {
    const rows = rowsOf(['AAAAA', 'AAAAA', 'AAAAA', 'AAAAA', 'AAAAA', 'AAAAA'])
    const rand = seededRand(2026)
    const seen = new Map<string, number>()
    const rounds = 15_000
    for (let i = 0; i < rounds; i++) {
      const key = match(rows, rand)
        .pairs.map((p) => [p.left, p.right].sort().join('-'))
        .sort()
        .join('|')
      seen.set(key, (seen.get(key) ?? 0) + 1)
    }
    // 6 người có 15 cách chia, mỗi cách kỳ vọng 1000 lần.
    expect(seen.size).toBe(15)
    for (const count of seen.values()) expect(Math.abs(count - rounds / 15)).toBeLessThan(130)
  })

  it('17 người: 7 cặp và đúng một nhóm ba, không sót hay trùng ai', () => {
    const same = match(rowsOf(Array(17).fill('AAAAA')))
    // C(17,3) cách chọn nhóm ba, nhân 13!! cách chia 14 người còn lại thành cặp.
    expect(same.ways).toBe(680 * 135_135)
    expect(same.score).toBe(7 * 5 + 15)
    for (let seed = 1; seed <= 25; seed++) {
      const rows = randomRows(17, seed)
      const result = match(rows, seededRand(seed))
      expect(result.pairs).toHaveLength(8)
      expect(result.pairs.filter((p) => p.third)).toHaveLength(1)
      expect(() => verifyResult(result, rows)).not.toThrow()
    }
  })

  it('5 người bốc đều giữa mọi cách tối ưu', () => {
    const rand = seededRand(11)
    const seen = new Map<string, number>()
    for (let i = 0; i < 10_000; i++) {
      const key = match(rowsOf(Array(5).fill('AAAAA')), rand)
        .pairs.map((p) => [p.left, p.right, p.third ?? ''].sort().join('-'))
        .sort()
        .join('|')
      seen.set(key, (seen.get(key) ?? 0) + 1)
    }
    expect(seen.size).toBe(10)
    for (const count of seen.values()) expect(Math.abs(count - 1000)).toBeLessThan(130)
  })

  it('từ chối lượt dưới 4, trên 18 người hoặc đáp án lạ', () => {
    const good = Array(18).fill('ABCDA') as string[]
    expect(() => match(rowsOf(good.slice(15)))).toThrow('INVALID_ROUND')
    expect(() => match(rowsOf([...good, 'ABCDA']))).toThrow('INVALID_ROUND')
    expect(() => match(rowsOf([...good, 'ABCDA', 'ABCDA']))).toThrow('INVALID_ROUND')
    expect(() => match(rowsOf([...good.slice(1), 'ABCDE']))).toThrow('INVALID_ROUND')
    expect(() => match(rowsOf([...good.slice(1), 'ABCD']))).toThrow('INVALID_ROUND')
    expect(() => match(good.map((answers) => ({ id: 'trùng', answers })))).toThrow('INVALID_ROUND')
  })

  it('luôn cho 9 cặp hợp lệ trên 40 lượt ngẫu nhiên', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rows = randomRows(18, seed)
      const result = match(rows, seededRand(seed))
      expect(() => verifyResult(result, rows)).not.toThrow()
    }
  })

  it('shuffle giữ đủ phần tử và không sửa mảng gốc', () => {
    const source = Array.from({ length: 21 }, (_, i) => i)
    const mixed = shuffle(source, seededRand(5))
    expect([...mixed].sort((a, b) => a - b)).toEqual(source)
    expect(source[0]).toBe(0)
    expect(mixed).not.toEqual(source)
  })
})

describe('lời dẫn cho MC', () => {
  it('ưu tiên câu chưa dùng, rồi câu ít dùng nhất', () => {
    const ids = Array.from({ length: 6 }, (_, i) => `p${i}`)
    const answers = new Map(ids.map((id) => [id, 'AAAAA']))
    const pairs = [
      { left: 'p0', right: 'p1' },
      { left: 'p2', right: 'p3' },
      { left: 'p4', right: 'p5' },
    ]
    const codes = assignCaptions(pairs, answers, seededRand(1))
    expect(new Set(codes).size).toBe(3)

    const nine = Array.from({ length: 9 }, () => ({ left: 'p0', right: 'p1' }))
    const used = assignCaptions(nine, answers, seededRand(3))
    const counts = Object.values(Object.groupBy(used, (c) => c ?? 'none')).map((g) => g?.length)
    expect(counts.sort()).toEqual([1, 2, 2, 2, 2])
  })

  it('chỉ chọn trong các câu hai người thật sự trùng, không trùng thì trả null', () => {
    const answers = new Map([
      ['a', 'ABCDA'],
      ['b', 'DBCAB'],
      ['c', 'BADCD'],
    ])
    const [first, second] = assignCaptions(
      [
        { left: 'a', right: 'b' },
        { left: 'a', right: 'c' },
      ],
      answers,
      seededRand(9),
    )
    expect(['Q2B', 'Q3C']).toContain(first)
    expect(second).toBeNull()
  })

  it('đủ 20 lời dẫn cho 5 câu, mỗi câu đúng 4 lựa chọn A–D', () => {
    expect(QUESTIONS.map((q) => q.id)).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'Q5'])
    for (const q of QUESTIONS) {
      expect(q.options.map((o) => o.id)).toEqual(['A', 'B', 'C', 'D'])
      for (const o of q.options) expect(CAPTIONS[`${q.id}${o.id}`].length).toBeGreaterThan(10)
    }
    expect(new Set(Object.values(CAPTIONS)).size).toBe(20)
  })
})
