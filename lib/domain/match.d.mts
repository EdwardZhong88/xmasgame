/** Trả số nguyên từ 0 đến n−1. Mặc định dùng crypto.randomInt. */
export type Rand = (n: number) => number

export interface MatchRow {
  id: string
  /** Năm ký tự A–D theo thứ tự Q1..Q5. */
  answers: string
}

export interface MatchPair {
  left: string
  right: string
  /** Chỉ có ở nhóm ba: left tặng right, right tặng third, third tặng left. */
  third?: string
  score: number
}

export interface MatchResult {
  score: number
  /** Số cách ghép cùng đạt tổng tối ưu. */
  ways: number
  pairs: MatchPair[]
}

export const ALGORITHM_VERSION: string
export function shuffle<T>(input: readonly T[], rand?: Rand): T[]
export function match(rows: readonly MatchRow[], rand?: Rand): MatchResult
