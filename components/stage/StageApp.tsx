/* eslint-disable @next/next/no-img-element -- đạo cụ sân khấu là WebP đã đúng cỡ */
'use client'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import QRCode from 'qrcode'
import { Doll, Face } from '@/components/Doll.tsx'
import { GiftBox } from '@/components/GiftBox.tsx'
import { groupsLabel, groupsOf } from '@/lib/domain/constants.ts'
import type { RevealDto, StateDto } from '@/lib/domain/dto.ts'
import { circleLine } from '@/lib/domain/names.ts'
import { useLiveState, useReducedMotion, useWakeLock } from '@/lib/client/hooks.ts'
import { useSession } from '@/lib/client/session.tsx'

/** Vị trí 18 chiếc tất trên cây, theo phần trăm khung cây. */
const SOCKS = [
  [44, 27], [56, 27],
  [38, 44], [50, 46], [62, 44],
  [31, 60], [43.5, 63], [56.5, 63], [69, 60],
  [22, 76], [36, 79.5], [50, 81], [64, 79.5], [78, 76],
  [14, 92], [30, 95], [70, 95], [86, 92],
] as const

/** Thứ tự giữ tất khi ít hơn 18 người: bỏ chiếc ở giữa hàng trước để cây vẫn cân. */
const SOCK_ORDER = [0, 1, 2, 4, 5, 8, 6, 7, 9, 13, 10, 12, 15, 16, 14, 17, 3, 11]

/** Số cột của lưới hộp và lưới kết quả, để hàng cuối không lẻ loi. */
const columnsOf = (groups: number) => (groups === 9 ? 3 : groups > 6 ? 4 : groups > 4 ? 3 : 2)

const two = (n: number) => String(n).padStart(2, '0')

export function StageApp() {
  const { state: session, store } = useSession()
  if (session.status !== 'signed-in')
    return (
      <main className="stage stage-center fabric">
        <h1 className="stage-title">Quà này của ai?</h1>
        <p className="stage-sub">Màn hình lớn chỉ mở bằng tài khoản MC.</p>
        <button
          type="button"
          className="btn"
          disabled={session.status === 'loading' || session.busy}
          onClick={() => void store.signIn()}
        >
          Đăng nhập với Google
        </button>
        {session.problem && <p className="error-note">{session.problem}</p>}
      </main>
    )
  return <LiveStage />
}

function LiveStage() {
  const live = useLiveState('stage')
  const { store } = useSession()
  const [sound, setSound] = useState(false)
  useWakeLock(true)
  const state = live.data

  if (live.error)
    return (
      <main className="stage stage-center fabric">
        <h1 className="stage-title">Chưa mở được màn hình lớn</h1>
        <p className="stage-sub">{live.error.message}</p>
        <button type="button" className="btn" onClick={() => void store.signOut()}>
          Đổi tài khoản
        </button>
      </main>
    )
  if (!state)
    return (
      <main className="stage stage-center fabric">
        <h1 className="stage-title">Đang chuẩn bị sân khấu…</h1>
      </main>
    )

  return (
    <main className="stage fabric">
      <header className="stage-top">
        <span className="wordmark">Mindlab.ai</span>
        {live.stale && (
          <span className="stage-sync" role="status">
            <span className="spinner" aria-hidden /> Đang nối lại…
          </span>
        )}
        <span className="stage-tools">
          <button type="button" onClick={() => setSound((s) => !s)} aria-pressed={sound}>
            {sound ? 'Tắt chuông' : 'Bật chuông'}
          </button>
          <button
            type="button"
            onClick={() =>
              void (document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
              ).catch(() => undefined)
            }
          >
            Toàn màn hình
          </button>
        </span>
      </header>
      <Board key={state.round} state={state} sound={sound} />
    </main>
  )
}

function Board({ state, sound }: { state: StateDto; sound: boolean }) {
  // Trạng thái lúc vừa mở trang: hiện thẳng, chỉ diễn hiệu ứng cho sự kiện đến sau đó.
  const [first] = useState({ count: state.reveals.length, replay: state.replaySeq })
  if (state.state === 'CLOSED')
    return (
      <section className="stage-body stage-center">
        <h1 className="stage-title">Cảm ơn cả nhà!</h1>
        <p className="stage-sub">Chúc mọi người một mùa Giáng Sinh thật vui.</p>
      </section>
    )
  if (state.state === 'DRAFT' || state.state === 'OPEN' || state.state === 'READY')
    return <TreeLobby state={state} />
  const groups = groupsOf(state.playerCount)
  if (state.state === 'MATCHED') return <ClosedBoxes groups={groups} />
  if (state.stageMode === 'grid') return <Grid reveals={state.reveals} players={state.playerCount} />
  const reveal = state.reveals.find((r) => r.index === state.stageIndex) ?? state.reveals.at(-1)
  if (!reveal) return <ClosedBoxes groups={groups} />
  const fresh = reveal.index > first.count || state.replaySeq > first.replay
  return (
    <Scene
      key={`${reveal.index}:${state.replaySeq}`}
      reveal={reveal}
      groups={groups}
      animate={fresh}
      sound={sound}
    />
  )
}

function TreeLobby({ state }: { state: StateDto }) {
  const count = state.submittedCount ?? 0
  const socks = SOCK_ORDER.slice(0, state.playerCount)
    .sort((a, b) => a - b)
    .flatMap((i) => SOCKS[i] ? [SOCKS[i]] : [])
  const url = state.joinUrl ?? ''
  const qr = useMemo(() => {
    if (!url) return null
    const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' })
    let path = ''
    for (let y = 0; y < modules.size; y++)
      for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) path += `M${x} ${y}h1v1h-1z`
    return { path, size: modules.size }
  }, [url])
  const line = {
    DRAFT: 'Quét mã để vào phòng',
    OPEN: 'Trả lời 5 câu trên điện thoại nha!',
    READY: `Đủ ${state.playerCount} người rồi!`,
  }[state.state as 'DRAFT' | 'OPEN' | 'READY']
  return (
    <section className="stage-body lobby">
      <div className="lobby-side">
        <h1 className="stage-title">Quà này của ai?</h1>
        <p className="stage-sub">{line}</p>
        {qr && state.state !== 'READY' && (
          <div className="qr fabric stitched">
            <svg viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} role="img" aria-label={`Mã QR tới ${url}`}>
              <path d={qr.path} fill="var(--pine-deep)" shapeRendering="crispEdges" />
            </svg>
          </div>
        )}
        <p className="join-url">{url.replace(/^https?:\/\//, '')}</p>
      </div>
      <div className="lobby-tree">
        <img className="tree" src="/stage/tree.webp" alt="" />
        {socks.map(([x, y], i) => (
          <img
            key={i}
            className="sock"
            src="/stage/stocking.webp"
            alt=""
            data-on={i < count}
            style={{ left: `${x}%`, top: `${y}%` }}
          />
        ))}
        {state.state !== 'DRAFT' && (
          <p className="lobby-count" role="status">
            <strong>
              {count}/{state.playerCount}
            </strong>{' '}
            người đã gửi
          </p>
        )}
      </div>
    </section>
  )
}

function ClosedBoxes({ groups }: { groups: number }) {
  const columns = columnsOf(groups)
  return (
    <section
      className="stage-body nine"
      aria-label={`${groups} hộp quà chưa mở`}
      style={{ '--cols': columns, '--rows': Math.ceil(groups / columns) } as CSSProperties}
    >
      {Array.from({ length: groups }, (_, i) => (
        <div className="nine-box" key={i} data-next={i === 0}>
          <GiftBox index={i + 1} />
          <span className="nine-no">{i + 1}</span>
        </div>
      ))}
    </section>
  )
}

/** Chuông ngắn tự tổng hợp, không cần file âm thanh. */
function ring() {
  const audio = new AudioContext()
  const at = audio.currentTime
  ;[1318.5, 1568, 2093].forEach((frequency, i) => {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, at + i * 0.09)
    gain.gain.exponentialRampToValueAtTime(0.22, at + i * 0.09 + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + i * 0.09 + 0.9)
    osc.connect(gain).connect(audio.destination)
    osc.start(at + i * 0.09)
    osc.stop(at + i * 0.09 + 1)
  })
  setTimeout(() => void audio.close(), 1600)
}

const PAPER = ['var(--snow)', 'var(--gold)', 'var(--cranberry)', 'var(--snow)']

/** Vị trí từng mảnh giấy, cố định theo số cặp để phát lại trông giống lần đầu. */
function scatter(seed: number): CSSProperties[] {
  let s = seed * 7919 + 17
  const next = () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
  return Array.from(
    { length: 70 },
    (_, i) =>
      ({
        left: `${next() * 100}%`,
        background: PAPER[i % PAPER.length],
        '--drift': `${(next() - 0.5) * 220}px`,
        '--spin': `${(next() - 0.5) * 900}deg`,
        '--size': `${8 + next() * 12}px`,
        animationDelay: `${1.6 + next() * 0.5}s`,
        borderRadius: next() > 0.5 ? '50%' : '2px',
      }) as CSSProperties,
  )
}

function Confetti({ seed }: { seed: number }) {
  const bits = useMemo(() => scatter(seed), [seed])
  return (
    <div className="confetti" aria-hidden>
      {bits.map((style, i) => (
        <span key={i} style={style} />
      ))}
    </div>
  )
}

function Scene({
  reveal,
  groups,
  animate,
  sound,
}: {
  reveal: RevealDto
  groups: number
  animate: boolean
  sound: boolean
}) {
  const reduced = useReducedMotion()
  const play = animate && !reduced
  useEffect(() => {
    if (!animate || !sound) return
    const timer = setTimeout(ring, reduced ? 0 : 600)
    return () => clearTimeout(timer)
    // Chỉ kêu lúc cặp vừa hiện ra, không kêu lại khi bật tắt chuông giữa chừng.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <section className="stage-body pair" data-play={play} data-trio={reveal.third !== null}>
      <p className="pair-count">
        {reveal.third ? 'Nhóm ba' : 'Cặp'} {two(reveal.index)}/{two(groups)}
      </p>
      <div className="pair-show">
        <div className="pair-side pair-left">
          <Doll person={reveal.left} />
        </div>
        <div className="pair-gift">
          <GiftBox index={reveal.index} />
        </div>
        <div className="pair-side pair-right">
          <span hidden />
          <Doll person={reveal.right} />
        </div>
        {reveal.third && (
          <>
            <div className="pair-gift">
              <GiftBox index={reveal.index + 1} />
            </div>
            <div className="pair-side pair-right">
              <Doll person={reveal.third} />
            </div>
          </>
        )}
      </div>
      <div className="pair-text">
        <h1
          className="pair-names"
          data-long={Math.max(reveal.left.name.length, reveal.right.name.length) > 30}
        >
          <span>{reveal.left.name}</span>
          {!reveal.third && (
            <span className="pair-amp" aria-label="và">
              &amp;
            </span>
          )}
          <span>{reveal.right.name}</span>
          {reveal.third && <span>{reveal.third.name}</span>}
        </h1>
        {reveal.third && (
          <p className="pair-circle">
            {circleLine([reveal.left.name, reveal.right.name, reveal.third.name])}
          </p>
        )}
        {reveal.sharedChoice && (
          <p className="pair-shared">
            {reveal.third ? 'Cả ba' : 'Cả hai'} cùng chọn… <strong>{reveal.sharedChoice}</strong>
          </p>
        )}
        <p className="pair-line">{reveal.mcLine}</p>
        {reveal.perfect && <p className="pair-perfect">Chung sóng cả 5 câu!</p>}
      </div>
      {play && <Confetti seed={reveal.index} />}
    </section>
  )
}

function Grid({ reveals, players }: { reveals: RevealDto[]; players: number }) {
  const columns = columnsOf(reveals.length)
  return (
    <section
      className="stage-body grid9"
      aria-label={`Kết quả ${groupsLabel(players)}`}
      data-rows={Math.ceil(reveals.length / columns)}
      style={{ '--cols': columns, '--rows': Math.ceil(reveals.length / columns) } as CSSProperties}
    >
      {reveals.map((r) => (
        <div className="grid-card fabric stitched" key={r.index} data-trio={r.third !== null}>
          <span className="grid-no">{r.index}</span>
          <div>
            <Face person={r.left} />
            <span>{r.left.name}</span>
          </div>
          <div>
            <Face person={r.right} />
            <span>{r.right.name}</span>
          </div>
          {r.third && (
            <div>
              <Face person={r.third} />
              <span>{r.third.name}</span>
            </div>
          )}
        </div>
      ))}
    </section>
  )
}
