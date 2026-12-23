import { NeedsConfig } from '@/components/NeedsConfig.tsx'
import { Shell } from '@/components/Shell.tsx'
import { PlayerApp } from '@/components/player/PlayerApp.tsx'
import { getBoot } from '@/lib/server/boot.ts'
import '@/styles/player.css'
import '@/styles/stage.css'
import '@/styles/admin.css'

export const dynamic = 'force-dynamic'

export default async function Page() {
  const result = await getBoot()
  if (!result.ok) return <NeedsConfig missing={result.missing} problems={result.problems} />
  return (
    <Shell boot={result.boot} page="player">
      <PlayerApp />
    </Shell>
  )
}
