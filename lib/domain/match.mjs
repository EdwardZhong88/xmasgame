import { randomInt } from 'node:crypto'

/**
 * Thuật toán ghép cặp (mục 08 của PRD). v2 thêm nhóm ba cho trường hợp lẻ người.
 * Quy hoạch động theo tập người còn lại: tối ưu TỔNG số câu trùng của cả phòng,
 * rồi bốc đều giữa mọi cách ghép cùng đạt tổng tối ưu.
 */

export const ALGORITHM_VERSION = 'v2'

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
 * Lẻ người: đúng một nhóm ba, còn lại là cặp. Vẫn tối ưu tổng của cả phòng và bốc đều
 * giữa mọi cách cùng tối ưu. Điểm nhóm ba là tổng ba đôi bên trong, vì quà đi vòng qua cả ba.
 * Số người còn lại là lẻ nghĩa là nhóm ba chưa được chọn, nên không cần lưu thêm trạng thái.
 */
function solveWithTrio(rows, rand) {
  const a = shuffle(rows, rand)
  const weights = a.map((x) => a.map((y) =>
    [...x.answers].filter((c, k) => c !== '0' && c === y.answers[k]).length))
  const bitIndex = (b) => 31 - Math.clz32(b)
  const size = 1 << a.length
  const score = new Int16Array(size).fill(-1)
  const ways = new Float64Array(size)
  const odd = new Uint8Array(size)
  score[0] = 0
  ways[0] = 1

  /** Duyệt mọi nhóm có thể chứa người đầu tiên của tập, bỏ các nhánh không chia hết được. */
  function eachGroup(mask, visit) {
    const first = mask & -mask, i = bitIndex(first), rest = mask ^ first
    for (let m = rest; m; m &= m - 1) {
      const bit = m & -m, j = bitIndex(bit), next = rest ^ bit
      if (score[next] >= 0 && visit(i, j, -1, next, weights[i][j] + score[next])) return
      if (!odd[mask]) continue
      for (let t = m & (m - 1); t; t &= t - 1) {
        const bit3 = t & -t, k = bitIndex(bit3), left = next ^ bit3
        const gain = weights[i][j] + weights[j][k] + weights[k][i]
        if (score[left] >= 0 && visit(i, j, k, left, gain + score[left])) return
      }
    }
  }

  for (let mask = 1; mask < size; mask++) {
    odd[mask] = odd[mask & (mask - 1)] ^ 1
    eachGroup(mask, (_i, _j, _k, next, total) => {
      if (total > score[mask]) { score[mask] = total; ways[mask] = 0 }
      if (total === score[mask]) ways[mask] += ways[next]
      return false
    })
  }

  let mask = size - 1
  const best = { score: score[mask], ways: ways[mask] }, pairs = []
  while (mask) {
    let ticket = rand(ways[mask])
    const current = mask
    eachGroup(current, (i, j, k, next, total) => {
      if (total !== score[current]) return false
      if (ticket >= ways[next]) { ticket -= ways[next]; return false }
      const pair = { left: a[i].id, right: a[j].id, score: total - score[next] }
      pairs.push(k < 0 ? pair : { ...pair, third: a[k].id })
      mask = next
      return true
    })
  }
  return { ...best, pairs: shuffle(pairs, rand) }
}

/**
 * rows = [{ id: "uuid", answers: "ACBDA" }, ...] theo thứ tự Q1..Q5, từ 4 đến 18 người.
 * Người vắng mang "00000": 0 điểm với mọi người.
 * Nhóm ba có thêm `third`: left tặng right, right tặng third, third tặng left.
 */
export function match(rows, rand = randomInt) {
  if (rows.length < 4 || rows.length > 18) throw new Error('INVALID_ROUND')
  assertRows(rows, rows.length)
  return rows.length % 2 ? solveWithTrio(rows, rand) : solveAndSample(rows, rand)
}
