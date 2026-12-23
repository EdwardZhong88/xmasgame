'use client'

import {
  createContext,
  use,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { EMAIL_DOMAIN } from '../domain/constants.ts'
import { ApiClient } from './api.ts'

/** Cấu hình công khai server gửi xuống trang. Không chứa khóa bí mật nào. */
export interface Boot {
  mode: 'demo' | 'production'
  eventId: string
  firebase: { apiKey: string; authDomain: string; projectId: string }
  /** Chỉ có khi chạy test với Firebase Emulator trên localhost. */
  authEmulator: string | null
}

export interface SessionState {
  status: 'loading' | 'signed-out' | 'signed-in'
  email: string | null
  /** Đang mở cửa sổ đăng nhập. */
  busy: boolean
  problem: string | null
}

export interface SessionStore {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => SessionState
  getToken: (refresh: boolean) => Promise<string>
  signIn: () => Promise<void>
  signOut: () => Promise<void>
}

export const LOADING: SessionState = {
  status: 'loading',
  email: null,
  busy: false,
  problem: null,
}

const PROBLEMS: Record<string, string | null> = {
  'auth/popup-closed-by-user': null,
  'auth/cancelled-popup-request': null,
  'auth/user-cancelled': null,
  'auth/popup-blocked': 'Trình duyệt đang chặn cửa sổ đăng nhập. Bạn cho phép pop-up rồi bấm lại nhé.',
  'auth/network-request-failed': 'Chưa kết nối được. Bấm thử lại nhé.',
  'auth/unauthorized-domain':
    'Địa chỉ web này chưa được phép đăng nhập. MC vào Firebase → Authentication → Settings → Authorized domains để thêm.',
  'auth/operation-not-allowed':
    'Đăng nhập Google chưa được bật. MC vào Firebase → Authentication → Sign-in method để bật.',
  'auth/web-storage-unsupported': 'Trình duyệt đang chặn lưu phiên đăng nhập. Bạn tắt chế độ ẩn danh rồi thử lại nhé.',
}

/** Đăng nhập Google qua Firebase Auth. Thư viện chỉ tải ở trình duyệt. */
class FirebaseSession implements SessionStore {
  private state = LOADING
  private readonly listeners = new Set<() => void>()
  private readonly boot: Boot
  private ready: Promise<{
    lib: typeof import('firebase/auth')
    auth: import('firebase/auth').Auth
  }> | null = null

  constructor(boot: Boot) {
    this.boot = boot
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    void this.start().catch(() =>
      this.set({ ...LOADING, status: 'signed-out', problem: 'Chưa kết nối được. Bạn tải lại trang nhé.' }),
    )
    return () => this.listeners.delete(listener)
  }

  readonly getSnapshot = () => this.state

  readonly getToken = async (refresh: boolean) => {
    const { auth } = await this.start()
    if (!auth.currentUser) throw new Error('signed-out')
    return auth.currentUser.getIdToken(refresh)
  }

  readonly signIn = async () => {
    const { lib, auth } = await this.start()
    const provider = new lib.GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account', hd: EMAIL_DOMAIN })
    this.set({ ...this.state, busy: true, problem: null })
    try {
      await lib.signInWithPopup(auth, provider)
      this.set({ ...this.state, busy: false })
    } catch (error) {
      const code = (error as { code?: string }).code ?? ''
      const problem =
        code in PROBLEMS ? (PROBLEMS[code] ?? null) : `Chưa đăng nhập được (${code || 'lỗi lạ'}). Bạn thử lại nhé.`
      this.set({ ...this.state, busy: false, problem })
    }
  }

  readonly signOut = async () => {
    const { lib, auth } = await this.start()
    await lib.signOut(auth)
  }

  private start() {
    this.ready ??= (async () => {
      const [app, lib] = await Promise.all([import('firebase/app'), import('firebase/auth')])
      const auth = lib.getAuth(app.getApps()[0] ?? app.initializeApp(this.boot.firebase))
      auth.languageCode = 'vi'
      if (this.boot.authEmulator)
        lib.connectAuthEmulator(auth, this.boot.authEmulator, { disableWarnings: true })
      lib.onAuthStateChanged(auth, (user) =>
        this.set({
          status: user ? 'signed-in' : 'signed-out',
          email: user?.email ?? null,
          busy: false,
          problem: null,
        }),
      )
      return { lib, auth }
    })()
    this.ready.catch(() => {
      this.ready = null
    })
    return this.ready
  }

  private set(next: SessionState) {
    this.state = next
    for (const listener of this.listeners) listener()
  }
}

interface SessionValue {
  store: SessionStore
  api: ApiClient
  boot: Boot
}

const SessionContext = createContext<SessionValue | null>(null)

export function SessionProvider({
  boot,
  demoStore,
  children,
}: {
  boot: Boot
  /** Phiên giả lập, chỉ có ở bản diễn tập. */
  demoStore?: SessionStore
  children: ReactNode
}) {
  const value = useMemo<SessionValue>(() => {
    const store = demoStore ?? new FirebaseSession(boot)
    return { store, boot, api: new ApiClient(boot.eventId, store.getToken) }
  }, [boot, demoStore])
  return <SessionContext value={value}>{children}</SessionContext>
}

export function useSession() {
  const value = use(SessionContext)
  if (!value) throw new Error('Thiếu SessionProvider')
  const state = useSyncExternalStore(
    value.store.subscribe,
    value.store.getSnapshot,
    () => LOADING,
  )
  return { ...value, state }
}
