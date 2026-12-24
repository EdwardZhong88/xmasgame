'use client'

import Link from 'next/link'
import { useState } from 'react'
import { MysteryDoll, Doll } from '@/components/Doll.tsx'
import type { ApiError } from '@/lib/client/api.ts'
import { useLiveState, useWakeLock } from '@/lib/client/hooks.ts'
import { useSession } from '@/lib/client/session.tsx'
import { Game } from './Game.tsx'
import { Scene } from './Scene.tsx'
import { Lobby, Reveals, Submitted } from './Waiting.tsx'
import { Welcome } from './Welcome.tsx'

export function PlayerApp() {
  const { state } = useSession()
  if (state.status === 'signed-in') return <SignedIn key={state.email} />
  return <Welcome />
}

const CONFIRM_KEY = 'gift-match:confirmed'

/** Bước “Đúng mình rồi!” chỉ là giao diện, nhớ trong tab này để tải lại trang không hỏi lại. */
function useConfirmed(email: string | null): [boolean, () => void] {
  const [confirmed, setConfirmed] = useState(() => {
    try {
      return sessionStorage.getItem(CONFIRM_KEY) === email
    } catch {
      return false
    }
  })
  const confirm = () => {
    setConfirmed(true)
    try {
      sessionStorage.setItem(CONFIRM_KEY, email ?? '')
    } catch {
      // Trình duyệt chặn lưu thì lần sau hỏi lại, không sao.
    }
  }
  return [confirmed, confirm]
}

function SignedIn() {
  const { state: session, store } = useSession()
  const live = useLiveState('player')
  const [confirmed, confirm] = useConfirmed(session.email)
  const state = live.data
  useWakeLock(confirmed && state !== null && state.state !== 'CLOSED')

  if (live.error && live.error.code !== 'STATE_CHANGED')
    return <Blocked error={live.error} email={session.email} onRetry={() => void live.refresh()} />

  if (!state)
    return (
      <Scene
        sky={<h1 className="headline">Đang tìm tên bạn…</h1>}
        figures={<MysteryDoll bodyKey="elf" />}
      >
        <p className="hint" role="status">
          {live.stale ? 'Chưa kết nối được. Mình đang thử lại.' : 'Chờ một chút nhé.'}
        </p>
      </Scene>
    )

  if (state.state === 'CLOSED')
    return (
      <Scene
        sky={
          <>
            <h1 className="headline">Cảm ơn bạn đã chơi!</h1>
            <p className="tagline">Chúc bạn một mùa Giáng Sinh thật vui.</p>
          </>
        }
        figures={
          <>
            <MysteryDoll bodyKey="snow" mark="♥" />
            <MysteryDoll bodyKey="cookie" mark="♥" />
          </>
        }
      >
        <p className="hint">Lượt chơi đã kết thúc. Ảnh và kết quả đã được khóa lại.</p>
      </Scene>
    )

  const { me } = state
  if (!me)
    return (
      <Scene
        sky={<h1 className="headline">Bạn là MC tối nay</h1>}
        figures={<MysteryDoll bodyKey="santa" mark="M" />}
      >
        <p className="hint">Tài khoản này điều khiển lượt chơi và không nằm trong danh sách người chơi.</p>
        <Link className="btn btn-wide" href="/admin">
          Mở trang điều khiển
        </Link>
      </Scene>
    )

  if (!confirmed)
    return (
      <Scene sky={<h1 className="headline">Chào {me.name}!</h1>} figures={<Doll person={me} />}>
        <button type="button" className="btn btn-wide btn-red" onClick={confirm}>
          Đúng mình rồi!
        </button>
        <button
          type="button"
          className="link-btn"
          onClick={() => void store.signOut().then(() => store.signIn())}
        >
          Đổi tài khoản
        </button>
      </Scene>
    )

  if (me.status === 'replaced')
    return (
      <Lobby
        me={me}
        live={live}
        title="Suất của bạn đã nhường cho người khác"
        note="Bạn vừa quay lại? Báo MC để được xếp vào nhé."
      />
    )
  if (me.status === 'reserve')
    return (
      <Lobby
        me={me}
        live={live}
        title="Bạn đang trong danh sách dự bị"
        note="Cứ giữ trang này mở nhé! Tới lượt là trang tự chuyển."
      />
    )
  if (me.status === 'invited')
    return (
      <Lobby
        me={me}
        live={live}
        title="Bạn đã vào phòng. Chờ MC gọi tên nhé!"
        note="Giữ trang này mở, tới lượt là trang tự chuyển."
      />
    )

  if (state.state === 'DRAFT')
    return (
      <Lobby
        me={me}
        live={live}
        title="Bạn có tên trong danh sách chơi!"
        note="Chờ MC mở câu hỏi, trang sẽ tự chuyển."
      />
    )
  if (state.questions && state.questionVersion)
    return (
      <Game
        key={state.round}
        me={me}
        questions={state.questions}
        version={state.questionVersion}
        onSubmitted={() => live.refresh(state.revision + 1)}
      />
    )
  if (state.state === 'OPEN' || state.state === 'READY')
    return <Submitted me={me} live={live} state={state} />
  return <Reveals key={state.round} me={me} live={live} state={state} />
}

function Blocked({
  error,
  email,
  onRetry,
}: {
  error: ApiError
  email: string | null
  onRetry: () => void
}) {
  const { store } = useSession()
  const account = error.status === 403 || error.status === 401
  return (
    <Scene
      sky={<h1 className="headline">{account ? 'Chưa vào phòng được' : 'Có trục trặc nhỏ'}</h1>}
      figures={<MysteryDoll bodyKey="polar" />}
    >
      <p className="blocked" role="alert">
        {error.message}
      </p>
      {account && email && (
        <p className="hint">
          Bạn đang dùng <strong>{email}</strong>
        </p>
      )}
      {account && (
        <button
          type="button"
          className="btn btn-wide btn-red"
          onClick={() => void store.signOut().then(() => store.signIn())}
        >
          Đổi tài khoản
        </button>
      )}
      <button type="button" className="link-btn" onClick={onRetry}>
        Thử lại
      </button>
    </Scene>
  )
}
