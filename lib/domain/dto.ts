import type { BodyKey, OptionId, QuestionId } from './constants.ts'
import type { EventState } from './states.ts'

/** Kiểu dữ liệu API trả về trình duyệt. Không có trường nào chứa kết quả chưa mở. */

export type MemberStatus = 'invited' | 'selected' | 'reserve' | 'replaced'
export type StageMode = 'current' | 'replay' | 'grid'

export interface PhotoRef {
  id: string
  rev: number
}

export interface PersonDto {
  id: string
  name: string
  bodyKey: BodyKey
  photo: PhotoRef | null
}

export interface RevealDto {
  index: number
  left: PersonDto
  right: PersonDto
  /** Người thứ ba khi lẻ người: left tặng right, right tặng third, third tặng left. */
  third: PersonDto | null
  sharedChoice: string | null
  mcLine: string
  perfect: boolean
}

export interface QuestionDto {
  id: QuestionId
  prompt: string
  options: { id: OptionId; text: string }[]
}

export interface MeDto extends PersonDto {
  status: MemberStatus
  submittedAt: string | null
}

export interface StateDto {
  eventId: string
  title: string
  /** Mốc tạo sự kiện, để client biết đã sang lượt khác và bỏ dữ liệu cũ. */
  round: string
  state: EventState
  revision: number
  isAdmin: boolean
  me: MeDto | null
  /** Số suất của lượt này, tối đa 18. */
  playerCount: number
  /** null khi người xem chưa được chọn vào lượt chơi. */
  submittedCount: number | null
  revealedCount: number | null
  reveals: RevealDto[]
  stageMode: StageMode
  stageIndex: number
  replaySeq: number
  /** Chỉ có khi người xem đang được trả lời. */
  questions: QuestionDto[] | null
  questionVersion: string | null
  /** Chỉ có cho MC, dùng để vẽ QR trên màn hình lớn. */
  joinUrl: string | null
}

export interface RosterMemberDto extends PersonDto {
  email: string
  present: boolean
  status: MemberStatus
  slot: number | null
  /** Đã đăng nhập ít nhất một lần. */
  joined: boolean
  /** Vắng mặt, được tự động cho 0 điểm. */
  absent: boolean
  submitted: boolean
}

export interface RosterDto {
  round: string
  revision: number
  state: EventState
  members: RosterMemberDto[]
  presentCount: number
  playerCount: number
  selectedIds: string[]
  reserveIds: string[]
  /** Thời gian làm bài gộp chung, chỉ có sau khi đủ bài. Không nêu tên ai. */
  timing: { finished: number; within2Minutes: number; medianSeconds: number } | null
  purgeAt: string | null
}

export interface CheckedRowDto {
  line: number
  displayName: string
  email: string
  errors: string[]
  existing: boolean
}

export interface ImportDto {
  ok: boolean
  committed: boolean
  rows: CheckedRowDto[]
}

export interface DraftDto {
  answers: Partial<Record<QuestionId, OptionId>>
  lastQuestion: number
  revision: number
}

export interface CommandDto {
  state: EventState
  revision: number
}

export interface ErrorDto {
  code: string
  message: string
  retryable: boolean
  details?: unknown
}
