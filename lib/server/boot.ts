import 'server-only'
import type { Boot } from '../client/session.tsx'
import { readConfig } from './config.ts'

/** Phần cấu hình công khai gửi xuống trang, hoặc danh sách việc còn thiếu. */
export type BootResult =
  | { ok: true; boot: Boot }
  | { ok: false; missing: string[]; problems: string[] }

export async function getBoot(): Promise<BootResult> {
  if (process.env.BUILD_MODE === 'demo') {
    const { DEMO_EVENT_ID } = await import('../demo/context.ts')
    return {
      ok: true,
      boot: {
        mode: 'demo',
        eventId: DEMO_EVENT_ID,
        firebase: { apiKey: '', authDomain: '', projectId: '' },
        authEmulator: null,
      },
    }
  }
  const env = process.env
  const result = readConfig(env)
  if (!result.ok) return result
  const { eventId, firebase } = result.config
  const emulator = env.FIREBASE_AUTH_EMULATOR_HOST
  return {
    ok: true,
    boot: {
      mode: 'production',
      eventId,
      firebase,
      authEmulator: emulator ? `http://${emulator}` : null,
    },
  }
}
