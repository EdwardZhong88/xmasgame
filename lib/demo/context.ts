import { createHash } from 'node:crypto'
import { normalizeEmail, parseEmailList } from '../domain/email.ts'
import { createContext, type AppContext } from '../server/context.ts'
import { paths, type MemberDoc } from '../server/docs.ts'
import { notInvited, unauthenticated } from '../server/errors.ts'
import { MemoryBlobStore, MemoryStore } from '../store/memory.ts'
import { seedDemo } from './seed.ts'

/** Chỉ có trong bản `npm run demo`. Bản production không build file này. */

export const DEMO_EVENT_ID = 'dien-tap'
const DEMO_MC = 'mc@athena.studio'

export interface DemoContext extends AppContext {
  store: MemoryStore
  blobs: MemoryBlobStore
}

/** UID giả nhưng ổn định theo email, giống cách Google cấp UID. */
export const demoUid = (email: string) =>
  `demo-${createHash('sha256').update(email).digest('hex').slice(0, 20)}`

export function demoAdminEmails(): string[] {
  const configured = parseEmailList(process.env.DEMO_ADMIN_EMAILS)
  return configured.length ? configured : [DEMO_MC]
}

export async function createDemoContext(): Promise<DemoContext> {
  const store = new MemoryStore()
  const blobs = new MemoryBlobStore()
  const adminEmails = demoAdminEmails()
  const ctx = createContext({
    config: {
      mode: 'demo',
      eventId: DEMO_EVENT_ID,
      eventTitle: 'Quà này của ai?',
      appOrigin: process.env.APP_ORIGIN || 'http://localhost:3000',
      adminEmails,
      storageBucket: null,
      firebase: { apiKey: '', authDomain: '', projectId: '' },
    },
    store,
    blobs,
    auth: {
      /** Token diễn tập là "demo:<email>" của người trong danh sách giả hoặc MC. */
      async verify(token) {
        const email = normalizeEmail(/^demo:(\S+)$/.exec(token)?.[1] ?? '')
        if (!email) throw unauthenticated()
        if (!adminEmails.includes(email)) {
          const members = await store.list<MemberDoc>(paths(DEMO_EVENT_ID).collection('members'))
          if (!members.some((m) => m.data.emailNormalized === email)) throw notInvited()
        }
        return { uid: demoUid(email), email }
      },
    },
  }) as DemoContext
  await seedDemo(ctx)
  return ctx
}
