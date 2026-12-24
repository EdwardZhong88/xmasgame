import { QUESTION_IDS, type OptionId, type QuestionId } from './constants.ts'
import type { Rand } from './match.mjs'

/** Mã lời dẫn, ví dụ Q2B. */
export type CaptionCode = `${QuestionId}${OptionId}`

/** Các câu mà mọi người trong nhóm cùng chọn, dưới dạng mã lời dẫn. */
export function sharedCodes(first: string, ...others: string[]): CaptionCode[] {
  const codes: CaptionCode[] = []
  QUESTION_IDS.forEach((q, i) => {
    const option = first[i]
    if (option !== undefined && option !== '0' && others.every((o) => o[i] === option))
      codes.push(`${q}${option as OptionId}`)
  })
  return codes
}

/**
 * Chọn lời dẫn cho từng cặp theo đúng thứ tự mở hộp: ưu tiên lời chưa dùng,
 * rồi đến lời ít dùng nhất, hòa thì bốc ngẫu nhiên. Cặp không trùng câu nào nhận null.
 */
export function assignCaptions(
  pairs: readonly { left: string; right: string; third?: string | null }[],
  answersById: ReadonlyMap<string, string>,
  rand: Rand,
): (CaptionCode | null)[] {
  const used = new Map<CaptionCode, number>()
  return pairs.map(({ left, right, third }) => {
    const members = third ? [right, third] : [right]
    const codes = sharedCodes(
      answersById.get(left) ?? '',
      ...members.map((id) => answersById.get(id) ?? ''),
    )
    if (codes.length === 0) return null
    const least = Math.min(...codes.map((c) => used.get(c) ?? 0))
    const pool = codes.filter((c) => (used.get(c) ?? 0) === least)
    const pick = pool[rand(pool.length)] as CaptionCode
    used.set(pick, least + 1)
    return pick
  })
}
