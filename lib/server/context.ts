import { randomInt } from 'node:crypto'
import type { Rand } from '../domain/match.mjs'
import type { BlobStore, DocStore } from '../store/types.ts'
import { readConfig, type AppConfig } from './config.ts'
import { AppError } from './errors.ts'
import { Snapshot } from './snapshot.ts'

/** Người đang gọi API, sau khi server đã tự kiểm tra token. Không lấy gì từ body. */
export interface Principal {
  uid: string
  email: string
  isAdmin: boolean
}

export interface TokenVerifier {
  /** Trả uid và email đã xác minh, hoặc ném AppError. */
  verify(token: string): Promise<{ uid: string; email: string }>
}

export interface AppContext {
  config: AppConfig
  store: DocStore
  blobs: BlobStore
  auth: TokenVerifier
  snapshot: Snapshot
  now: () => Date
  rand: Rand
}

export function createContext(
  parts: Pick<AppContext, 'config' | 'store' | 'blobs' | 'auth'> &
    Partial<Pick<AppContext, 'now' | 'rand'>>,
): AppContext {
  return {
    now: () => new Date(),
    rand: randomInt,
    ...parts,
    snapshot: new Snapshot(parts.store, parts.config.eventId),
  }
}

const holder = globalThis as typeof globalThis & { __giftMatch?: Promise<AppContext> }

/** Một context cho mỗi tiến trình server, giữ qua các route và qua hot reload. */
export function getContext(): Promise<AppContext> {
  if (!holder.__giftMatch) {
    const created = build()
    holder.__giftMatch = created
    created.catch(() => {
      holder.__giftMatch = undefined
    })
  }
  return holder.__giftMatch
}

/** Chỉ dùng trong test. */
export function setContext(ctx: AppContext | null): void {
  holder.__giftMatch = ctx ? Promise.resolve(ctx) : undefined
}

async function build(): Promise<AppContext> {
  // BUILD_MODE được chốt lúc build. Bản production không chứa nhánh demo.
  if (process.env.BUILD_MODE === 'demo') {
    const { createDemoContext } = await import('../demo/context.ts')
    return createDemoContext()
  }
  const env = process.env
  const result = readConfig(env)
  if (!result.ok) {
    throw new AppError(503, 'CONFIG_MISSING', 'Ứng dụng chưa được cấu hình xong.', {
      details: { missing: result.missing, problems: result.problems },
    })
  }
  const { createFirebaseParts } = await import('./firebase.ts')
  return createContext({ config: result.config, ...createFirebaseParts(result.config, env) })
}
