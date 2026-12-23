import { randomUUID } from 'node:crypto'
import type { Rand } from '../../lib/domain/match.mjs'
import type { RosterDto, StateDto } from '../../lib/domain/dto.ts'
import { checkClaims, type IdClaims } from '../../lib/server/claims.ts'
import { createContext, setContext, type AppContext } from '../../lib/server/context.ts'
import { unauthenticated } from '../../lib/server/errors.ts'
import { MemoryBlobStore, MemoryStore } from '../../lib/store/memory.ts'
import type { BlobStore, DocStore } from '../../lib/store/types.ts'
import { QUESTION_VERSION } from '../../lib/content/questions.ts'
import * as state from '../../app/api/events/[eventId]/state/route.ts'
import * as photos from '../../app/api/events/[eventId]/photos/[photoId]/route.ts'
import * as draft from '../../app/api/events/[eventId]/me/draft/route.ts'
import * as submit from '../../app/api/events/[eventId]/me/submit/route.ts'
import * as roster from '../../app/api/events/[eventId]/admin/roster/route.ts'
import * as importRoute from '../../app/api/events/[eventId]/admin/import/route.ts'
import * as present from '../../app/api/events/[eventId]/admin/present/route.ts'
import * as member from '../../app/api/events/[eventId]/admin/members/[memberId]/route.ts'
import * as memberPhoto from '../../app/api/events/[eventId]/admin/members/[memberId]/photo/route.ts'
import * as draw from '../../app/api/events/[eventId]/admin/draw/route.ts'
import * as open from '../../app/api/events/[eventId]/admin/open/route.ts'
import * as replace from '../../app/api/events/[eventId]/admin/replace/route.ts'
import * as absent from '../../app/api/events/[eventId]/admin/absent/route.ts'
import * as match from '../../app/api/events/[eventId]/admin/match/route.ts'
import * as reset from '../../app/api/events/[eventId]/admin/reset/route.ts'
import * as reveal from '../../app/api/events/[eventId]/admin/reveal/route.ts'
import * as stage from '../../app/api/events/[eventId]/admin/stage/route.ts'
import * as close from '../../app/api/events/[eventId]/admin/close/route.ts'

type Handler = (
  req: Request,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>
type Module = Partial<Record<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', Handler>>

/** Đúng các route Next sẽ phục vụ, gọi trực tiếp để test cả lớp quyền lẫn nghiệp vụ. */
const ROUTES: [RegExp, Module][] = [
  [/^\/state$/, state],
  [/^\/photos\/(?<photoId>[^/]+)$/, photos],
  [/^\/me\/draft$/, draft],
  [/^\/me\/submit$/, submit],
  [/^\/admin\/roster$/, roster],
  [/^\/admin\/import$/, importRoute],
  [/^\/admin\/present$/, present],
  [/^\/admin\/members\/(?<memberId>[^/]+)$/, member],
  [/^\/admin\/members\/(?<memberId>[^/]+)\/photo$/, memberPhoto],
  [/^\/admin\/draw$/, draw],
  [/^\/admin\/open$/, open],
  [/^\/admin\/replace$/, replace],
  [/^\/admin\/absent$/, absent],
  [/^\/admin\/match$/, match],
  [/^\/admin\/reset$/, reset],
  [/^\/admin\/reveal$/, reveal],
  [/^\/admin\/stage$/, stage],
  [/^\/admin\/close$/, close],
]

export const MC = 'mc@athena.studio'
export const player = (n: number) => `player${String(n).padStart(2, '0')}@athena.studio`

/** Token giả nhưng đi qua đúng hàm kiểm tra claim của production. */
export function token(email: string, overrides: Partial<IdClaims> = {}): string {
  const claims: IdClaims = {
    uid: `uid-${email.toLowerCase()}`,
    email,
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
    ...overrides,
  }
  return Buffer.from(JSON.stringify(claims)).toString('base64url')
}

export interface CallOptions {
  /** Email người gọi, hoặc token đã dựng sẵn, hoặc null để gọi không đăng nhập. */
  as?: string | null
  token?: string
  body?: unknown
  raw?: BodyInit
  key?: string
  headers?: Record<string, string>
}

export interface Reply<T = unknown> {
  status: number
  body: T
  text: string
  headers: Headers
  bytes: Uint8Array
}

export class World {
  readonly ctx: AppContext
  constructor(ctx: AppContext) {
    this.ctx = ctx
  }

  async call<T = Record<string, unknown>>(
    method: keyof Module,
    path: string,
    options: CallOptions = {},
  ): Promise<Reply<T>> {
    setContext(this.ctx)
    const [pathname = '', search = ''] = path.split('?')
    for (const [pattern, module] of ROUTES) {
      const hit = pattern.exec(pathname)
      const handler = module[method]
      if (!hit || !handler) continue
      const as = options.as === undefined ? MC : options.as
      const bearer = options.token ?? (as ? token(as) : null)
      const mutates = method !== 'GET'
      const init: RequestInit & { duplex?: 'half' } = {
        method,
        headers: {
          ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
          ...(mutates ? { 'Idempotency-Key': options.key ?? randomUUID() } : {}),
          ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...options.headers,
        },
      }
      if (mutates && options.raw !== undefined) init.body = options.raw
      else if (mutates && options.body !== undefined) init.body = JSON.stringify(options.body)
      const eventId = this.ctx.config.eventId
      const req = new Request(`http://localhost/api/events/${eventId}${pathname}?${search}`, init)
      const res = await handler(req, { params: Promise.resolve({ eventId, ...hit.groups }) })
      const bytes = new Uint8Array(await res.arrayBuffer())
      const text = new TextDecoder().decode(bytes)
      const isJson = res.headers.get('content-type')?.includes('json')
      return {
        status: res.status,
        body: (isJson ? JSON.parse(text) : null) as T,
        text,
        headers: res.headers,
        bytes,
      }
    }
    throw new Error(`Không có route ${method} ${pathname}`)
  }

  async state(as = MC, view: 'player' | 'stage' = 'player'): Promise<StateDto> {
    const known = this.ctx.snapshot
    known.invalidate()
    const res = await this.call<StateDto>('GET', `/state?view=${view}`, { as })
    if (res.status !== 200) throw new Error(`GET /state ${res.status} ${res.text}`)
    return res.body
  }

  async roster(): Promise<RosterDto> {
    this.ctx.snapshot.invalidate()
    return (await this.call<RosterDto>('GET', '/admin/roster')).body
  }

  async command(path: string, body: Record<string, unknown> = {}, options: CallOptions = {}) {
    const { revision } = await this.state()
    return this.call('POST', path, { body: { expectedRevision: revision, ...body }, ...options })
  }

  /** Nhập n người, đánh dấu tất cả có mặt. */
  async invite(n: number, present = true): Promise<void> {
    const rows = Array.from({ length: n }, (_, i) => ({
      displayName: `Bạn ${String(i + 1).padStart(2, '0')}`,
      email: player(i + 1),
    }))
    const res = await this.call('POST', '/admin/import', { body: { rows, dryRun: false } })
    if (res.status !== 200) throw new Error(res.text)
    if (present) {
      const { members } = await this.roster()
      await this.call('POST', '/admin/present', {
        body: { ids: members.map((m) => m.id), present: true },
      })
    }
  }

  async openRound(n = 18): Promise<void> {
    await this.invite(n)
    for (const step of ['/admin/draw', '/admin/open']) {
      const res = await this.command(step)
      if (res.status !== 200) throw new Error(`${step} ${res.text}`)
    }
  }

  /** Email 18 người được chọn, theo thứ tự suất. */
  async selected(): Promise<string[]> {
    const { members, selectedIds } = await this.roster()
    return selectedIds.map((id) => members.find((m) => m.id === id)?.email ?? '')
  }

  submit(email: string, answers: string, options: CallOptions & { version?: string } = {}) {
    const { version, ...rest } = options
    return this.call('POST', '/me/submit', {
      as: email,
      body: { answers: toAnswers(answers), questionVersion: version ?? QUESTION_VERSION },
      ...rest,
    })
  }

  /** Mở lượt, nộp đủ 18 bài theo hàm sinh đáp án rồi ghép. */
  async matched(answerOf: (i: number) => string = () => 'AAAAA'): Promise<string[]> {
    await this.openRound()
    const emails = await this.selected()
    for (const [i, email] of emails.entries()) {
      const res = await this.submit(email, answerOf(i))
      if (res.status !== 200) throw new Error(res.text)
    }
    const res = await this.command('/admin/match')
    if (res.status !== 200) throw new Error(res.text)
    return emails
  }

  reveal(index: number, options: CallOptions = {}) {
    return this.call('POST', '/admin/reveal', { body: { expectedIndex: index }, ...options })
  }
}

export function toAnswers(text: string): Record<string, string> {
  return Object.fromEntries([...text].map((c, i) => [`Q${i + 1}`, c]))
}

export function createWorld(
  parts: {
    store?: DocStore
    blobs?: BlobStore
    eventId?: string
    rand?: Rand
    now?: () => Date
    adminEmails?: string[]
  } = {},
): World {
  const ctx = createContext({
    config: {
      mode: 'production',
      eventId: parts.eventId ?? 'noel-test',
      eventTitle: 'Quà này của ai?',
      appOrigin: 'https://qua.example.com',
      adminEmails: parts.adminEmails ?? [MC, 'mc2@athena.studio'],
      storageBucket: null,
      firebase: { apiKey: 'k', authDomain: 'd', projectId: 'p' },
    },
    store: parts.store ?? new MemoryStore(),
    blobs: parts.blobs ?? new MemoryBlobStore(),
    auth: {
      async verify(raw) {
        let claims: IdClaims
        try {
          claims = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as IdClaims
        } catch {
          throw unauthenticated()
        }
        return checkClaims(claims)
      },
    },
    ...(parts.rand ? { rand: parts.rand } : {}),
    ...(parts.now ? { now: parts.now } : {}),
  })
  return new World(ctx)
}

/** Server thứ hai dùng chung kho dữ liệu, như khi Vercel chạy nhiều instance. */
export function secondServer(world: World): World {
  const { snapshot: _unused, ...parts } = world.ctx
  void _unused
  return new World(createContext(parts))
}

/** Bộ sinh số giả lập có hạt giống, để test lặp lại được. */
export function seededRand(seed: number): Rand {
  let s = seed >>> 0
  return (n) => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n)
  }
}
