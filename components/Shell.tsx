'use client'

import dynamic from 'next/dynamic'
import type { ReactNode } from 'react'
import { SessionProvider, type Boot } from '@/lib/client/session.tsx'

// Bản production thay BUILD_MODE lúc build nên khối diễn tập không có trong mã tải về.
const DemoShell =
  process.env.BUILD_MODE === 'demo' ? dynamic(() => import('./demo/DemoShell.tsx')) : null

export function Shell({
  boot,
  page,
  children,
}: {
  boot: Boot
  page: 'player' | 'admin' | 'stage'
  children: ReactNode
}) {
  if (DemoShell && boot.mode === 'demo')
    return (
      <DemoShell boot={boot} page={page}>
        {children}
      </DemoShell>
    )
  return <SessionProvider boot={boot}>{children}</SessionProvider>
}
