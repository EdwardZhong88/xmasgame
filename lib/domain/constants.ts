/** Luật chơi cố định của P0. Đổi các số này là đổi luật, không phải đổi cấu hình. */
export const PLAYERS = 18
export const PAIRS = 9

/** Miền email duy nhất được đăng nhập. So khớp chính xác, không chấp nhận miền phụ. */
export const EMAIL_DOMAIN = 'athena.studio'

export const QUESTION_IDS = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'] as const
export type QuestionId = (typeof QUESTION_IDS)[number]

export const OPTION_IDS = ['A', 'B', 'C', 'D'] as const
export type OptionId = (typeof OPTION_IDS)[number]

/** Sáu thân nhân vật, mỗi thân dùng cho đúng ba người. */
export const BODY_KEYS = ['santa', 'elf', 'deer', 'snow', 'cookie', 'polar'] as const
export type BodyKey = (typeof BODY_KEYS)[number]

/** Đáp án tự động của người vắng. Số 0 không bao giờ tính là trùng, kể cả với số 0 khác. */
export const ABSENT_ANSWERS = '00000'

export const MAX_NAME_LENGTH = 60
export const MAX_IMPORT_ROWS = 200

export const PURGE_AFTER_DAYS = 7

export const PHOTO_MAX_BYTES = 8 * 1024 * 1024
export const PHOTO_MAX_PIXELS = 20_000_000
export const PHOTO_MAX_SIDE = 768
