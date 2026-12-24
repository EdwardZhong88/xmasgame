/* eslint-disable @next/next/no-img-element -- chiếc tất là WebP nhỏ đã đúng cỡ */
'use client'

import { useEffect, useState } from 'react'
import { groupsLabel, groupsOf } from '@/lib/domain/constants.ts'
import type { MeDto, PersonDto, RevealDto, StateDto } from '@/lib/domain/dto.ts'
import type { Live } from '@/lib/client/hooks.ts'
import { Doll, Face } from '@/components/Doll.tsx'
import { GiftBox } from '@/components/GiftBox.tsx'
import { Scene, SyncNote, TopBar } from './Scene.tsx'

const clock = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
})

function LastSync({ live }: { live: Live<StateDto> }) {
  if (!live.stale) return null
  return (
    <div className="last-sync" role="status">
      <p>
        Mất kết nối.
        {live.lastSyncAt ? ` Cập nhật lần cuối lúc ${clock.format(live.lastSyncAt)}.` : ''}
      </p>
      <button type="button" className="btn btn-wool" onClick={() => void live.refresh()}>
        Thử lại
      </button>
    </div>
  )
}

/** Chờ MC, dự bị, đã được chọn hoặc đã bị thay: một nhân vật và một câu nói rõ tình trạng. */
export function Lobby({
  me,
  live,
  title,
  note,
}: {
  me: MeDto
  live: Live<StateDto>
  title: string
  note?: string
}) {
  return (
    <Scene sky={<h1 className="headline">{title}</h1>} figures={<Doll person={me} />}>
      <p className="nameplate">{me.name}</p>
      {note && <p className="hint">{note}</p>}
      <LastSync live={live} />
    </Scene>
  )
}

export function Submitted({ me, live, state }: { me: MeDto; live: Live<StateDto>; state: StateDto }) {
  const count = state.submittedCount ?? 0
  const all = count >= state.playerCount
  return (
    <Scene
      sky={<h1 className="headline">Quà đã lên xe tuần lộc!</h1>}
      figures={<Doll person={me} />}
    >
      <p className="count" role="status">
        <strong>
          {count}/{state.playerCount}
        </strong>{' '}
        người đã gửi
      </p>
      <div className="sock-row" aria-hidden>
        {Array.from({ length: state.playerCount }, (_, i) => (
          <img key={i} src="/stage/stocking.webp" alt="" data-on={i < count} />
        ))}
      </div>
      <p className="hint">
        {all ? 'Đủ người rồi. Nhìn lên màn hình lớn nhé!' : 'Chờ cả phòng gửi xong là mở quà.'}
      </p>
      <LastSync live={live} />
    </Scene>
  )
}

const peopleOf = (r: RevealDto): PersonDto[] =>
  r.third ? [r.left, r.right, r.third] : [r.left, r.right]

const mine = (r: RevealDto, me: MeDto) => peopleOf(r).some((p) => p.id === me.id)

/** Người mình tặng và người tặng mình. Ở một cặp thì là cùng một người. */
function partnersOf(r: RevealDto, me: MeDto): { to: PersonDto; from: PersonDto } {
  const people = peopleOf(r)
  const at = people.findIndex((p) => p.id === me.id)
  const to = people[(at + 1) % people.length] ?? r.right
  const from = people[(at + people.length - 1) % people.length] ?? r.left
  return { to, from }
}

/** Hộp rung rồi bật nắp, dài bằng đúng nhịp trên màn hình lớn để điện thoại không lộ trước. */
function Unwrap({ index }: { index: number }) {
  return (
    <span className="unwrap" aria-hidden>
      <GiftBox index={index} />
    </span>
  )
}

function MyPair({ reveal, me, fresh }: { reveal: RevealDto; me: MeDto; fresh: boolean }) {
  const { to, from } = partnersOf(reveal, me)
  useEffect(() => {
    if (!fresh || typeof navigator.vibrate !== 'function') return
    const timer = setTimeout(() => navigator.vibrate([90, 70, 160]), 1000)
    return () => clearTimeout(timer)
  }, [fresh])
  return (
    <section className="mypair" data-fresh={fresh}>
      {fresh && <Unwrap index={reveal.index} />}
      <div className="mypair-inner">
        <p className="mypair-lead">{reveal.third ? 'Bạn tặng quà cho' : 'Bạn trao quà với'}</p>
        <h1 className="mypair-name">{to.name}</h1>
        <div className="mypair-dolls">
          <Doll person={me} />
          <Doll person={to} />
        </div>
        {reveal.third && (
          <p className="mypair-from">
            <Face person={from} size={56} />
            <span>
              Bạn nhận quà từ <strong>{from.name}</strong>
            </span>
          </p>
        )}
      </div>
    </section>
  )
}

export function PairRow({ reveal, me }: { reveal: RevealDto; me: MeDto | null }) {
  const isMine = me !== null && mine(reveal, me)
  return (
    <li className="pair-row fabric" data-mine={isMine}>
      <span className="pair-no" style={{ gridRow: `1 / span ${peopleOf(reveal).length}` }}>
        {reveal.index}
      </span>
      {peopleOf(reveal).map((person) => (
        <span className="pair-person" key={person.id}>
          <Face person={person} size={52} />
          <span>{person.name}</span>
        </span>
      ))}
      {isMine && <span className="pair-tag">{reveal.third ? 'Nhóm của bạn' : 'Cặp của bạn'}</span>}
    </li>
  )
}

/** Từ lúc ghép xong tới hết lượt: cặp của mình ghim trên cùng, cặp vừa mở, rồi các cặp trước. */
export function Reveals({ me, live, state }: { me: MeDto; live: Live<StateDto>; state: StateDto }) {
  const { reveals } = state
  // Cặp đã mở trước khi vào trang thì hiện thẳng, không diễn lại hiệu ứng cũ.
  const [baseline] = useState(reveals.length)
  const own = reveals.find((r) => mine(r, me))
  const latest = reveals.at(-1)
  const finished = state.state === 'FINISHED'
  const groups = groupsOf(state.playerCount)

  if (!latest)
    return (
      <Scene
        sky={
          <>
            <h1 className="headline">{groups} hộp quà đã gói xong</h1>
            <p className="tagline">Nhìn lên màn hình lớn, MC sắp mở hộp đầu tiên.</p>
          </>
        }
        figures={<Doll person={me} />}
      >
        <p className="hint">Hộp có tên bạn mở ra là máy báo ngay.</p>
        <LastSync live={live} />
      </Scene>
    )

  const showLatest = latest !== own && !(finished && state.stageMode === 'grid')
  return (
    <main className="reveals fabric">
      <TopBar />
      {own && <MyPair key={own.index} reveal={own} me={me} fresh={own.index > baseline} />}
      {showLatest && (
        <section className="latest" key={latest.index} data-fresh={latest.index > baseline}>
          <p className="latest-lead">
            Vừa mở {latest.third ? 'nhóm ba' : 'cặp'} {latest.index}/{groups}
          </p>
          {latest.index > baseline && <Unwrap index={latest.index} />}
          <div className="latest-inner">
            <div className="latest-dolls">
              {peopleOf(latest).map((person) => (
                <Doll key={person.id} person={person} />
              ))}
            </div>
            <p className="latest-names">{peopleOf(latest).map((p) => p.name).join(latest.third ? ', ' : ' và ')}</p>
          </div>
        </section>
      )}
      <details className="opened" open={finished}>
        <summary>
          {finished
            ? `Đủ ${groupsLabel(state.playerCount)}`
            : `Xem các cặp đã mở (${reveals.length}/${groups})`}
        </summary>
        <ol>
          {reveals.map((r) => (
            <PairRow key={r.index} reveal={r} me={me} />
          ))}
        </ol>
      </details>
      <SyncNote stale={live.stale} onRetry={() => void live.refresh()} />
    </main>
  )
}
