'use client'

import type { ReactNode } from 'react'
import { useSession } from '@/lib/client/session.tsx'

/** Mép tuyết lượn sóng có đường may, là đường chân trời của mọi màn hình người chơi. */
function SnowLine() {
  return (
    <svg className="snowline" viewBox="0 0 400 44" preserveAspectRatio="none" aria-hidden>
      <path d="M0 44V22C46 4 92 6 140 17s92 15 140 3 84-14 120-2v26z" fill="var(--snow)" />
      <path
        d="M0 34C46 16 92 18 140 29s92 15 140 3 84-14 120-2"
        fill="none"
        stroke="var(--pine)"
        strokeOpacity=".3"
        strokeWidth="2"
        strokeDasharray="8 7"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

export function TopBar({ children }: { children?: ReactNode }) {
  const { state, store } = useSession()
  return (
    <header className="topbar">
      <span className="wordmark">Mindlab.ai</span>
      {children}
      {state.status === 'signed-in' && (
        <button type="button" className="link-btn topbar-out" onClick={() => void store.signOut()}>
          Đăng xuất
        </button>
      )}
    </header>
  )
}

/** Trời xanh thông phía trên, nền tuyết phía dưới. Nhân vật đứng ngay mép tuyết. */
export function Scene({
  sky,
  figures,
  children,
}: {
  sky: ReactNode
  figures?: ReactNode
  children: ReactNode
}) {
  return (
    <main className="scene fabric">
      <TopBar />
      <div className="sky">{sky}</div>
      {figures && <div className="figures">{figures}</div>}
      <SnowLine />
      <div className="ground fabric on-snow">
        <div className="ground-inner">{children}</div>
      </div>
    </main>
  )
}

/** Báo mất kết nối, giữ nguyên khung hình phía dưới. */
export function SyncNote({ stale, onRetry }: { stale: boolean; onRetry: () => void }) {
  if (!stale) return null
  return (
    <div className="sync-note" role="status">
      <span className="spinner" aria-hidden />
      Đang nối lại…
      <button type="button" onClick={onRetry}>
        Thử lại
      </button>
    </div>
  )
}
