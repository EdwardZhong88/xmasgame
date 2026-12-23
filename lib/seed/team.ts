import 'server-only'
import type { SeedMember } from './types.ts'

/**
 * Danh sách nạp sẵn khi sự kiện được tạo lần đầu, để MC khỏi nhập tay.
 * Trong repo công khai file này luôn để trống. Bản có tên và ảnh thật chỉ nằm ở repo riêng tư.
 */
export const TEAM: readonly SeedMember[] = []
