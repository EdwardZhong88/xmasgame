import { OPTION_IDS, QUESTION_IDS, type OptionId, type QuestionId } from './constants.ts'

export type Answers = Partial<Record<QuestionId, OptionId>>

const isQuestion = (k: string): k is QuestionId => (QUESTION_IDS as readonly string[]).includes(k)
const isOption = (v: unknown): v is OptionId => (OPTION_IDS as readonly unknown[]).includes(v)

/** Nhận object đáp án từng phần. Trả null nếu có câu lạ hoặc lựa chọn ngoài A–D. */
export function parseAnswers(input: unknown): Answers | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null
  const out: Answers = {}
  for (const [key, value] of Object.entries(input)) {
    if (!isQuestion(key) || !isOption(value)) return null
    out[key] = value
  }
  return out
}

export function missingQuestions(answers: Answers): QuestionId[] {
  return QUESTION_IDS.filter((q) => answers[q] === undefined)
}

/** Năm ký tự theo thứ tự Q1..Q5. Chỉ gọi khi đã đủ câu. */
export function encodeAnswers(answers: Answers): string {
  return QUESTION_IDS.map((q) => answers[q] ?? '').join('')
}
