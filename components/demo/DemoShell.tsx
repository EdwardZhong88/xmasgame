'use client'

import { useEffect, useState, type ReactNode } from 'react'
import type { PersonasDto } from '@/lib/demo/tools.ts'
import { announce } from '@/lib/client/poller.ts'
import {
  SessionProvider,
  type Boot,
  type SessionState,
  type SessionStore,
} from '@/lib/client/session.tsx'

const KEY = 'gift-match:persona'

/** Phiên giả lập theo từng tab, để mở nhiều tab đóng nhiều vai. */
class DemoSession implements SessionStore {
  private state: SessionState = { status: 'loading', email: null, busy: false, problem: null }
  private readonly listeners = new Set<() => void>()
  private readonly fallback: string | null
  constructor(fallback: string | null) {
    this.fallback = fallback
  }
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    if (this.state.status === 'loading')
      queueMicrotask(() => this.become(sessionStorage.getItem(KEY) ?? this.fallback))
    return () => this.listeners.delete(listener)
  }
  readonly getSnapshot = () => this.state
  readonly getToken = async () => `demo:${this.state.email}`
  readonly signIn = async () =>
    this.set({ ...this.state, problem: 'Bản diễn tập: chọn vai ở thanh phía dưới.' })
  readonly signOut = async () => this.become(null)
  become(email: string | null) {
    if (email) sessionStorage.setItem(KEY, email)
    else sessionStorage.removeItem(KEY)
    this.set({ status: email ? 'signed-in' : 'signed-out', email, busy: false, problem: null })
  }
  private set(next: SessionState) {
    this.state = next
    for (const listener of this.listeners) listener()
  }
}

export default function DemoShell({
  boot,
  page,
  children,
}: {
  boot: Boot
  page: 'player' | 'admin' | 'stage'
  children: ReactNode
}) {
  const [personas, setPersonas] = useState<PersonasDto | null>(null)
  const [store, setStore] = useState<DemoSession | null>(null)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const load = () =>
    fetch('/api/demo/personas')
      .then((r) => r.json() as Promise<PersonasDto>)
      .then((next) => {
        setPersonas(next)
        setStore((s) => s ?? new DemoSession(page === 'player' ? null : next.mc))
      })
  useEffect(() => {
    void load()
    // Chỉ tải một lần khi mở trang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const tool = async (action: string, body: object = {}) => {
    setNote('Đang chạy…')
    const res = await fetch(`/api/demo/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const reply = (await res.json()) as { submitted?: number; error?: { message: string } }
    setNote(reply.error?.message ?? (reply.submitted === undefined ? 'Xong.' : `Đã nộp ${reply.submitted} bài.`))
    announce(0)
    await load()
  }

  return (
    <>
      {store && (
        <SessionProvider boot={boot} demoStore={store}>
          {children}
        </SessionProvider>
      )}
      <aside className="demo-bar" data-open={open}>
        <button type="button" className="demo-tag" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          DIỄN TẬP
        </button>
        {open && personas && store && (
          <div className="demo-tools">
            <button type="button" onClick={() => store.become(personas.mc)}>
              Vào vai MC
            </button>
            <select
              aria-label="Vào vai người chơi"
              value=""
              onFocus={() => void load()}
              onChange={(e) => store.become(e.target.value)}
            >
              <option value="">Vào vai người chơi…</option>
              {personas.players.map((p) => (
                <option key={p.id} value={p.email}>
                  {p.name}
                  {p.status === 'selected' ? ' (chơi)' : p.status === 'reserve' ? ' (dự bị)' : ''}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => void tool('fill', { keep: store.getSnapshot().email === personas.mc ? personas.players.find((p) => p.status === 'selected' && !p.submitted)?.email : store.getSnapshot().email })}>
              Tạo bài, chừa người đang chơi
            </button>
            <button type="button" onClick={() => void tool('fill')}>
              Tạo đủ bài
            </button>
            <button type="button" onClick={() => void tool('fill', { same: true })}>
              Tất cả trùng
            </button>
            <button type="button" onClick={() => void tool('reset')}>
              Bắt đầu lại
            </button>
            {note && <span role="status">{note}</span>}
          </div>
        )}
      </aside>
    </>
  )
}
