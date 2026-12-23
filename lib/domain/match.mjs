import { randomInt } from 'node:crypto'

/**
 * Thuật toán ghép cặp v1 (mục 08 của PRD).
 * Quy hoạch động theo tập người còn lại: tối ưu TỔNG số câu trùng của cả phòng,
 * rồi bốc đều giữa mọi cách ghép cùng đạt tổng tối ưu.
 */

export const ALGORITHM_VERSION = 'v1'

/** Trộn Fisher–Yates. Dùng cho cả bốc người có mặt lẫn thứ tự công bố. */
export function shuffle(input, rand = randomInt) {
  const a = [...input]
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function assertRows(rows, size) {
  if (rows.length !== size || new Set(rows.map((r) => r.id)).size !== size ||
      rows.some((r) => typeof r.id !== 'string' || !r.id ||
        typeof r.answers !== 'string' || !/^([ABCD]{5}|00000)$/.test(r.answers)))
    throw new Error('INVALID_ROUND')
}

function solveAndSample(rows, rand) {
  const a = shuffle(rows, rand)
  const weights = a.map((x) => a.map((y) =>
    [...x.answers].filter((c, k) => c !== '0' && c === y.answers[k]).length))
  const memo = new Map([[0, { score: 0, ways: 1 }]])
  const bitIndex = (b) => 31 - Math.clz32(b)
  function solve(mask) {
    if (memo.has(mask)) return memo.get(mask)
    const first = mask & -mask, i = bitIndex(first), rest = mask ^ first
    let score = -1, ways = 0, choices = []
    for (let m = rest; m; m &= m - 1) {
      const bit = m & -m, j = bitIndex(bit), next = rest ^ bit
      const child = solve(next), total = weights[i][j] + child.score
      if (total > score) { score = total; ways = 0; choices = [] }
      if (total === score) {
        ways += child.ways
        choices.push({ i, j, next, until: ways })
      }
    }
    const result = { score, ways, choices }
    memo.set(mask, result)
    return result
  }
  let mask = (1 << a.length) - 1
  const { score, ways } = solve(mask), pairs = []
  while (mask) {
    const node = solve(mask), ticket = rand(node.ways)
    const { i, j, next } = node.choices.find((c) => c.until > ticket)
    pairs.push({ left: a[i].id, right: a[j].id, score: weights[i][j] })
    mask = next
  }
  return { score, ways, pairs: shuffle(pairs, rand) }
}

/**
 * rows = [{ id: "uuid", answers: "ACBDA" }, ...] theo thứ tự Q1..Q5. Bắt buộc đúng 18 người.
 * Người vắng mang "00000": 0 điểm với mọi người.
 */
export function match(rows, rand = randomInt) {
  assertRows(rows, 18)
  return solveAndSample(rows, rand)
}

/** Chỉ dùng trong test để so với vét cạn trên 2–18 người. Server không gọi hàm này. */
export function matchForTest(rows, rand = randomInt) {
  if (rows.length < 2 || rows.length > 18 || rows.length % 2) throw new Error('INVALID_ROUND')
  assertRows(rows, rows.length)
  return solveAndSample(rows, rand)
}
