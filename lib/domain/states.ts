import { PAIRS, PLAYERS } from './constants.ts'

export const EVENT_STATES = [
  'DRAFT',
  'OPEN',
  'READY',
  'MATCHED',
  'REVEALING',
  'FINISHED',
  'CLOSED',
] as const
export type EventState = (typeof EVENT_STATES)[number]

export type Action =
  | 'import'
  | 'member.update'
  | 'member.delete'
  | 'member.photo'
  | 'draw'
  | 'open'
  | 'replace'
  | 'draft'
  | 'submit'
  | 'absent'
  | 'match'
  | 'reveal'
  | 'stage'
  | 'close'
  | 'reset'

/** Mỗi thao tác chỉ hợp lệ ở một số trạng thái. Server kiểm tra lại trong giao dịch. */
const ALLOWED: Record<Action, readonly EventState[]> = {
  import: ['DRAFT'],
  'member.update': ['DRAFT'],
  'member.delete': ['DRAFT'],
  'member.photo': ['DRAFT', 'OPEN', 'READY'],
  draw: ['DRAFT'],
  open: ['DRAFT'],
  replace: ['OPEN'],
  draft: ['OPEN'],
  submit: ['OPEN'],
  absent: ['OPEN'],
  match: ['READY'],
  reveal: ['MATCHED', 'REVEALING'],
  stage: ['REVEALING', 'FINISHED'],
  close: ['FINISHED'],
  // Chơi lại được từ mọi bước sau khi đã mở trả lời. Ở DRAFT thì chỉ cần bốc lại.
  reset: ['OPEN', 'READY', 'MATCHED', 'REVEALING', 'FINISHED', 'CLOSED'],
}

export function can(action: Action, state: EventState): boolean {
  return ALLOWED[action].includes(state)
}

export function stateAfterSubmit(submittedCount: number): EventState {
  return submittedCount >= PLAYERS ? 'READY' : 'OPEN'
}

export function stateAfterReveal(revealedCount: number): EventState {
  return revealedCount >= PAIRS ? 'FINISHED' : 'REVEALING'
}

/** Kết quả ghép đã tồn tại kể từ MATCHED trở đi. */
export function hasResult(state: EventState): boolean {
  return state === 'MATCHED' || state === 'REVEALING' || state === 'FINISHED' || state === 'CLOSED'
}
