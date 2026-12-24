import type { CaptionCode } from '../domain/captions.ts'
import type { Answers } from '../domain/answers.ts'
import type { BodyKey } from '../domain/constants.ts'
import type { MemberStatus, PersonDto, QuestionDto, StageMode } from '../domain/dto.ts'
import type { EventState } from '../domain/states.ts'

/** Hình dạng document trong Firestore, theo mục 07 của PRD. */

export interface EventDoc {
  title: string
  state: EventState
  /** Tăng 1 mỗi khi có thay đổi chung. Client dùng để bỏ response cũ về muộn. */
  revision: number
  questionVersion: string | null
  selectedIds: string[]
  reserveIds: string[]
  submittedCount: number
  revealedCount: number
  stageMode: StageMode
  stageIndex: number
  replaySeq: number
  createdAt: Date
  closedAt: Date | null
  purgeAt: Date | null
  /** Có giá trị khi dữ liệu cá nhân đã được xóa, chỉ còn lại vỏ sự kiện. */
  purgedAt: Date | null
}

export interface MemberDoc {
  displayName: string
  emailNormalized: string
  uid: string | null
  present: boolean
  status: MemberStatus
  slot: number | null
  bodyKey: BodyKey
  photoKey: string | null
  photoRevision: number
  startedAt: Date | null
  submittedAt: Date | null
  /** Bài hiện có là bài 0 điểm tự động. Tới kịp trước khi đủ bài thì vẫn trả lời được. */
  absent: boolean
  createdAt: Date
}

export interface EmailIndexDoc {
  memberId: string
}

export interface RoundDoc {
  version: string
  questions: QuestionDto[]
  openedAt: Date
  lockedAt: Date | null
}

export interface DraftDoc {
  answers: Answers
  lastQuestion: number
  revision: number
  startedAt: Date
  updatedAt: Date
}

export interface SubmissionDoc {
  /** Năm ký tự theo thứ tự Q1..Q5. */
  answers: string
  questionVersion: string
  submittedAt: Date
  requestId: string
}

export interface ResultDoc {
  pairs: {
    left: string
    right: string
    third: string | null
    score: number
    caption: CaptionCode | null
  }[]
  score: number
  ways: number
  algorithm: string
  createdAt: Date
}

export interface RevealDoc {
  index: number
  leftId: string
  rightId: string
  /** Bản chụp để hiển thị, tránh đọc lại danh sách mỗi lần đồng bộ. Không có email. */
  left: PersonDto
  right: PersonDto
  third: PersonDto | null
  sharedChoiceText: string | null
  mcLine: string
  perfectMatch: boolean
  revealedAt: Date
}

export interface OperationDoc {
  actorId: string
  action: string
  payloadDigest: string
  responseRef: unknown
  createdAt: Date
}

export interface AuditDoc {
  actorId: string
  action: string
  targetId: string | null
  beforeState: EventState | null
  afterState: EventState | null
  revision: number | null
  timestamp: Date
  outcome: string
}

export const SUBCOLLECTIONS = [
  'members',
  'emailIndex',
  'rounds',
  'drafts',
  'submissions',
  'private',
  'reveals',
  'operations',
  'audit',
  'photos',
] as const

export function paths(eventId: string) {
  const root = `events/${eventId}`
  return {
    event: root,
    collection: (name: (typeof SUBCOLLECTIONS)[number]) => `${root}/${name}`,
    member: (id: string) => `${root}/members/${id}`,
    emailIndex: (email: string) => `${root}/emailIndex/${email}`,
    round: `${root}/rounds/current`,
    draft: (id: string) => `${root}/drafts/${id}`,
    submission: (id: string) => `${root}/submissions/${id}`,
    result: `${root}/private/result`,
    reveal: (index: number) => `${root}/reveals/${String(index).padStart(2, '0')}`,
    operation: (id: string) => `${root}/operations/${id}`,
    audit: (id: string) => `${root}/audit/${id}`,
    photo: (id: string) => `${root}/photos/${id}`,
    photoPrefix: `${root}/photos/`,
  }
}

export function toPerson(id: string, m: MemberDoc): PersonDto {
  return {
    id,
    name: m.displayName,
    bodyKey: m.bodyKey,
    photo: m.photoKey ? { id: m.photoKey, rev: m.photoRevision } : null,
  }
}
