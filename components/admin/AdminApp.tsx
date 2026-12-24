'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Face } from '@/components/Doll.tsx'
import { groupsLabel, groupsOf, MIN_PLAYERS } from '@/lib/domain/constants.ts'
import type {
  CheckedRowDto,
  ImportDto,
  RevealDto,
  RosterDto,
  RosterMemberDto,
  StateDto,
} from '@/lib/domain/dto.ts'
import { circleLine, duplicateNames, nameKey, plainKey } from '@/lib/domain/names.ts'
import { parseRosterText } from '@/lib/domain/roster.ts'
import { ApiError } from '@/lib/client/api.ts'
import { useAction, useLiveState } from '@/lib/client/hooks.ts'
import { announce } from '@/lib/client/poller.ts'
import { useSession } from '@/lib/client/session.tsx'
import { PhotoEditor, prepareHead } from './PhotoEditor.tsx'

const STATE_LABEL: Record<StateDto['state'], string> = {
  DRAFT: 'Chuẩn bị',
  OPEN: 'Đang trả lời',
  READY: 'Đủ bài',
  MATCHED: 'Đã ghép, chờ mở hộp',
  REVEALING: 'Đang mở hộp',
  FINISHED: 'Đã mở hết hộp',
  CLOSED: 'Đã kết thúc',
}

export function AdminApp() {
  const { state: session, store } = useSession()
  if (session.status !== 'signed-in')
    return (
      <main className="admin admin-gate on-snow">
        <h1>Trang điều khiển của MC</h1>
        <p>Đăng nhập bằng tài khoản Google đã đăng ký làm MC.</p>
        <button
          type="button"
          className="btn btn-red"
          disabled={session.status === 'loading' || session.busy}
          onClick={() => void store.signIn()}
        >
          Đăng nhập với Google
        </button>
        {session.problem && <p className="error-note">{session.problem}</p>}
      </main>
    )
  return <Console />
}

const peopleIn = (r: RevealDto) => (r.third ? [r.left, r.right, r.third] : [r.left, r.right])

const namesOf = (r: RevealDto) =>
  peopleIn(r)
    .map((p) => p.name)
    .join(r.third ? ', ' : ' và ')

type Command = (path: string, body: Record<string, unknown>) => Promise<void>

function Console() {
  const { api, store, state: session } = useSession()
  const live = useLiveState('stage')
  const { refresh } = live
  const [roster, setRoster] = useState<RosterDto | null>(null)
  const state = live.data
  const revision = state?.revision
  const round = state?.round

  // Danh sách chỉ tải lại khi revision đổi.
  useEffect(() => {
    if (revision === undefined) return
    let alive = true
    api.get<RosterDto>(`/admin/roster?since=${revision}`).then(
      (next) => {
        if (alive) setRoster(next)
      },
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [api, revision, round])

  const phase = state?.state
  const command = useCallback<Command>(
    async (path, body) => {
      let payload = body
      for (let attempt = 0; ; attempt++) {
        try {
          const reply = await api.command<{ revision?: number }>(path, payload)
          if (reply.revision !== undefined) announce(reply.revision)
          await refresh(reply.revision)
          return
        } catch (error) {
          // Có người vừa đăng nhập hay nộp bài làm revision tăng, còn trạng thái vẫn vậy:
          // lấy mốc mới rồi gửi lại. Server vẫn kiểm tra lại mọi điều kiện trong giao dịch.
          const stale =
            error instanceof ApiError &&
            error.code === 'STATE_CHANGED' &&
            typeof payload.expectedRevision === 'number'
          if (stale && attempt < 4) {
            const latest = await api
              .get<StateDto>(`/state?view=stage&since=${Number(payload.expectedRevision) + 1}`)
              .catch(() => null)
            if (latest && latest.state === phase) {
              payload = { ...payload, expectedRevision: latest.revision }
              continue
            }
          }
          void refresh()
          throw error
        }
      }
    },
    [api, refresh, phase],
  )

  if (live.error)
    return (
      <main className="admin admin-gate on-snow">
        <h1>Chưa mở được trang điều khiển</h1>
        <p>{live.error.message}</p>
        <p>
          Bạn đang dùng <strong>{session.email}</strong>
        </p>
        <button type="button" className="btn" onClick={() => void store.signOut()}>
          Đổi tài khoản
        </button>
      </main>
    )
  if (!state || !roster)
    return (
      <main className="admin admin-gate on-snow">
        <p role="status">Đang tải danh sách…</p>
      </main>
    )

  return (
    <main className="admin on-snow">
      <header className="admin-top fabric">
        <div>
          <span className="wordmark">Mindlab.ai</span>
          <strong>{state.title}</strong>
          <span className="state-chip">{STATE_LABEL[state.state]}</span>
          {live.stale && <span role="status">Đang nối lại…</span>}
        </div>
        <div>
          <a className="btn" href="/stage" target="_blank" rel="noopener">
            Mở màn hình lớn
          </a>
          <button type="button" className="link-btn" onClick={() => void store.signOut()}>
            Đăng xuất
          </button>
        </div>
      </header>
      <div className="admin-grid">
        <Control state={state} roster={roster} command={command} />
        <Roster state={state} roster={roster} refresh={refresh} />
      </div>
    </main>
  )
}

function Control({
  state,
  roster,
  command,
}: {
  state: StateDto
  roster: RosterDto
  command: Command
}) {
  const { busy, error, run } = useAction()
  const [asking, setAsking] = useState<'match' | 'close' | 'absent' | 'reset' | null>(null)
  const expectedRevision = state.revision
  const act = (name: string, path: string, body: Record<string, unknown> = {}) =>
    void run(name, () => command(path, body)).then(() => setAsking(null))

  const players = roster.playerCount
  const groups = groupsOf(players)
  const label = groupsLabel(players)
  const tooFew = players < MIN_PLAYERS || roster.presentCount === 0
  const away = Math.max(0, players - roster.presentCount)
  const drawn = roster.selectedIds.length > 0
  const byId = new Map(roster.members.map((m) => [m.id, m]))
  const pending = roster.selectedIds.map((id) => byId.get(id)).filter((m) => m && !m.submitted)
  const revealed = state.revealedCount ?? 0
  const current = state.reveals.find((r) => r.index === state.stageIndex) ?? state.reveals.at(-1)
  const opening = state.state === 'MATCHED' || state.state === 'REVEALING'

  return (
    <section className="control">
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}

      {state.state === 'DRAFT' && (
        <>
          <h2>Bốc {players} người chơi</h2>
          <p className="big-line">
            Có mặt {roster.presentCount} · Suất chơi {players} · Dự bị{' '}
            {drawn ? roster.reserveIds.length : Math.max(0, roster.presentCount - players)}
          </p>
          {tooFew && (
            <p className="warn">
              Cần ít nhất {MIN_PLAYERS} người trong danh sách và một người có mặt.
            </p>
          )}
          {!tooFew && players % 2 === 1 && (
            <p>
              Lẻ người nên sẽ có <strong>{label}</strong>. Nhóm ba trao quà vòng tròn, ai cũng có quà.
            </p>
          )}
          {!tooFew && away > 0 && (
            <p className="warn">{away} người vắng vẫn giữ suất, tự động 0 điểm khi mở trả lời.</p>
          )}
          <button
            type="button"
            className={`btn btn-wide ${drawn ? 'btn-wool' : ''}`}
            disabled={tooFew || busy !== null}
            onClick={() => act('draw', '/admin/draw', { expectedRevision })}
          >
            {drawn ? 'Bốc lại' : `Bốc ${players} người`}
          </button>
          {drawn && (
            <>
              <p>
                Đã bốc xong {players} người
                {roster.reserveIds.length > 0 &&
                  `. Dự bị: ${roster.reserveIds.map((id) => byId.get(id)?.name).join(', ')}`}
                .
              </p>
              <button
                type="button"
                className="btn btn-red btn-wide"
                disabled={busy !== null}
                onClick={() => act('open', '/admin/open', { expectedRevision })}
              >
                Mở trả lời
              </button>
            </>
          )}
        </>
      )}

      {state.state === 'OPEN' && (
        <>
          <h2>
            {state.submittedCount}/{players} người đã gửi
          </h2>
          <p>Chưa gửi:</p>
          <ul className="pending">
            {pending.map(
              (m) =>
                m && (
                  <Pending
                    key={m.id}
                    member={m}
                    reserve={byId.get(roster.reserveIds[0] ?? '') ?? null}
                    onAbsent={() =>
                      act('absent', '/admin/absent', { ids: [m.id], expectedRevision })
                    }
                    onReplace={(body) =>
                      run('replace', () =>
                        command('/admin/replace', { ...body, outgoingId: m.id, expectedRevision }),
                      )
                    }
                  />
                ),
            )}
          </ul>
          {asking === 'absent' ? (
            <>
              <p>{pending.length} người chưa gửi sẽ nhận 0 điểm và vẫn được ghép cặp.</p>
              <button
                type="button"
                className="btn btn-red btn-wide"
                disabled={busy !== null}
                onClick={() =>
                  act('absent', '/admin/absent', {
                    ids: pending.flatMap((m) => (m ? [m.id] : [])),
                    expectedRevision,
                  })
                }
              >
                Đúng, họ vắng mặt
              </button>
              <button type="button" className="link-btn" onClick={() => setAsking(null)}>
                Khoan đã
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-wool btn-wide"
              onClick={() => setAsking('absent')}
            >
              Tất cả người chưa gửi đều vắng
            </button>
          )}
          <button type="button" className="btn btn-wide" disabled>
            Ghép {label} (chờ đủ {players} bài)
          </button>
        </>
      )}

      {state.state === 'READY' && (
        <>
          <h2>Đủ {players} bài rồi!</h2>
          {asking === 'match' ? (
            <>
              <p>Ghép xong là chốt kết quả, không ghép lại được.</p>
              <button
                type="button"
                className="btn btn-red btn-wide"
                disabled={busy !== null}
                onClick={() => act('match', '/admin/match', { expectedRevision })}
              >
                Chốt, ghép luôn
              </button>
              <button type="button" className="link-btn" onClick={() => setAsking(null)}>
                Khoan đã
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-red btn-wide" onClick={() => setAsking('match')}>
              Ghép {label}
            </button>
          )}
        </>
      )}

      {(opening || state.state === 'FINISHED') && (
        <>
          <h2>
            Đã mở {revealed}/{groups} hộp
          </h2>
          {current && (
            <div className="script">
              <p className="script-no">
                {current.third ? 'Nhóm ba' : 'Cặp'} {current.index}
              </p>
              <p className="script-names">{namesOf(current)}</p>
              {current.third && (
                <p>
                  {circleLine([current.left.name, current.right.name, current.third.name])}
                </p>
              )}
              {current.sharedChoice && (
                <p>
                  {current.third ? 'Cả ba' : 'Cả hai'} cùng chọn… {current.sharedChoice}
                </p>
              )}
              <p className="script-line">{current.mcLine}</p>
              {current.perfect && <p className="warn">Chung sóng cả 5 câu!</p>}
              {peopleIn(current)
                .filter((p) => byId.get(p.id)?.absent)
                .map((p) => (
                  <p key={p.id} className="warn">
                    {p.name} đang vắng, nhờ người nhận quà hộ.
                  </p>
                ))}
            </div>
          )}
          {opening && (
            <button
              type="button"
              className="btn btn-red btn-wide"
              disabled={busy !== null}
              onClick={() => act('reveal', '/admin/reveal', { expectedIndex: revealed + 1 })}
            >
              {revealed === 0 ? 'Mở cặp 1' : `Mở cặp tiếp theo (${revealed + 1})`}
            </button>
          )}
          {state.state === 'FINISHED' && state.stageMode !== 'grid' && (
            <button
              type="button"
              className="btn btn-red btn-wide"
              disabled={busy !== null}
              onClick={() => act('grid', '/admin/stage', { mode: 'grid' })}
            >
              Xem đủ {label}
            </button>
          )}
          {current && (
            <button
              type="button"
              className="btn btn-wool btn-wide"
              disabled={busy !== null}
              onClick={() => act('replay', '/admin/stage', { mode: 'replay', index: current.index })}
            >
              Phát lại hiệu ứng
            </button>
          )}
          {state.reveals.length > 1 && (
            <div className="replays">
              <span>Xem lại cặp:</span>
              {state.reveals.map((r) => (
                <button
                  key={r.index}
                  type="button"
                  disabled={busy !== null}
                  title={namesOf(r)}
                  onClick={() => act('replay', '/admin/stage', { mode: 'replay', index: r.index })}
                >
                  {r.index}
                </button>
              ))}
            </div>
          )}
          {state.state === 'FINISHED' &&
            (asking === 'close' ? (
              <>
                <p>Đóng xong, người chơi không xem được kết quả và ảnh nữa. Mọi người đã có quà chưa?</p>
                <button
                  type="button"
                  className="btn btn-red btn-wide"
                  disabled={busy !== null}
                  onClick={() => act('close', '/admin/close', { expectedRevision, confirm: true })}
                >
                  Đóng sự kiện
                </button>
                <button type="button" className="link-btn" onClick={() => setAsking(null)}>
                  Khoan đã
                </button>
              </>
            ) : (
              <button type="button" className="link-btn" onClick={() => setAsking('close')}>
                Kết thúc sự kiện
              </button>
            ))}
        </>
      )}

      {state.state !== 'DRAFT' &&
        (asking === 'reset' ? (
          <div className="danger">
            <p>
              <strong>Xóa hết bài đã nộp và kết quả của lượt này?</strong> Danh sách, ảnh và dấu có mặt
              vẫn giữ. Không lấy lại được.
            </p>
            <button
              type="button"
              className="btn btn-red btn-wide"
              disabled={busy !== null}
              onClick={() => act('reset', '/admin/reset', { expectedRevision, confirm: true })}
            >
              Xóa và chơi lại
            </button>
            <button type="button" className="link-btn" onClick={() => setAsking(null)}>
              Khoan đã
            </button>
          </div>
        ) : (
          <button type="button" className="link-btn reset-link" onClick={() => setAsking('reset')}>
            Chơi lại từ đầu
          </button>
        ))}

      {state.state === 'CLOSED' && (
        <>
          <h2>Đã kết thúc</h2>
          <p>Kết quả đã khóa. Dữ liệu cá nhân sẽ được xóa sau 7 ngày.</p>
          <ol className="closed-list">
            {state.reveals.map((r) => (
              <li key={r.index}>
                {r.index}. {namesOf(r)}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}

function Pending({
  member,
  reserve,
  onAbsent,
  onReplace,
}: {
  member: RosterMemberDto
  reserve: RosterMemberDto | null
  onAbsent: () => void
  onReplace: (body: Record<string, unknown>) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  return (
    <li>
      <span>
        {member.name} <small>{member.joined ? 'đã vào phòng' : 'chưa đăng nhập'}</small>
      </span>
      <span className="row-actions">
        <button type="button" className="link-btn" onClick={onAbsent}>
          Vắng mặt
        </button>
        <button type="button" className="link-btn" onClick={() => setOpen((o) => !o)}>
          Thay
        </button>
      </span>
      {open && (
        <div className="replace">
          {reserve ? (
            <button
              type="button"
              className="btn btn-wide"
              onClick={() => void onReplace({ reserveId: reserve.id }).then((ok) => ok && setOpen(false))}
            >
              Cho {reserve.name} vào thay
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void onReplace({ newMember: { displayName: name, email }, reservesGone: true })
              }}
            >
              <p>Hết dự bị. Thêm một người đang có mặt:</p>
              <input aria-label="Tên" placeholder="Tên" value={name} onChange={(e) => setName(e.target.value)} />
              <input
                aria-label="Email"
                placeholder="email@athena.studio"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button type="submit" className="btn btn-wide">
                Cho vào thay
              </button>
            </form>
          )}
        </div>
      )}
    </li>
  )
}

function Roster({
  state,
  roster,
  refresh,
}: {
  state: StateDto
  roster: RosterDto
  refresh: (since?: number) => Promise<void>
}) {
  const { api } = useSession()
  const { busy, error, run } = useAction()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<RosterMemberDto | null>(null)
  // Đổi dấu ngay khi chạm, rồi chờ server xác nhận.
  const [ticking, setTicking] = useState<{ id: string; present: boolean } | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const draft = state.state === 'DRAFT'
  const canPhoto = draft || state.state === 'OPEN' || state.state === 'READY'
  const dupes = new Set(
    duplicateNames(roster.members.filter((m) => m.present).map((m) => m.name)).map(nameKey),
  )
  const shown = roster.members.filter((m) =>
    `${m.name} ${m.email}`.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')),
  )
  const change = (name: string, job: () => Promise<{ revision: number }>) =>
    run(name, async () => refresh((await job()).revision))

  /** Nhiều ảnh một lần: tên file trùng tên người (không cần dấu) thì tự gắn. */
  const bulkPhotos = (files: File[]) =>
    void run('photos', async () => {
      let done = 0
      const lost: string[] = []
      for (const file of files) {
        const key = plainKey(file.name.replace(/\.[^.]+$/, ''))
        const target = roster.members.find(
          (m) => plainKey(m.name) === key || plainKey(m.email.split('@')[0] ?? '') === key,
        )
        if (!target) {
          lost.push(file.name)
          continue
        }
        await api.upload('PUT', `/admin/members/${target.id}/photo`, await prepareHead(file))
        done++
      }
      setNote(
        `Đã gắn ${done} ảnh.${lost.length ? ` Chưa khớp tên: ${lost.join(', ')}. Gắn tay từng người nhé.` : ''}`,
      )
      await refresh()
    })

  return (
    <section className="roster">
      {draft && <ImportPanel onDone={() => refresh()} startOpen={roster.members.length === 0} />}
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {note && <p className="note">{note}</p>}
      <div className="roster-tools">
        <h2>{roster.members.length} người trong danh sách</h2>
        <input
          type="search"
          placeholder="Tìm tên hoặc email"
          aria-label="Tìm tên hoặc email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {draft && (
          <button
            type="button"
            className="btn btn-wool"
            disabled={busy !== null || roster.members.length === 0}
            onClick={() =>
              void change('all', () =>
                api.send('POST', '/admin/present', {
                  ids: roster.members.map((m) => m.id),
                  present: roster.presentCount < roster.members.length,
                }),
              )
            }
          >
            {roster.presentCount < roster.members.length ? 'Chọn tất cả có mặt' : 'Bỏ chọn tất cả'}
          </button>
        )}
        {canPhoto && roster.members.length > 0 && (
          <>
            <button
              type="button"
              className="btn btn-wool"
              disabled={busy !== null}
              onClick={() => photoInput.current?.click()}
            >
              {busy === 'photos' ? 'Đang gắn ảnh…' : 'Gắn nhiều ảnh'}
            </button>
            <input
              ref={photoInput}
              type="file"
              multiple
              hidden
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                bulkPhotos([...(e.target.files ?? [])])
                e.target.value = ''
              }}
            />
          </>
        )}
      </div>
      <ul className="people">
        {shown.map((m) => (
          <li key={m.id} data-present={m.present}>
            {draft && (
              <label className="tick">
                <input
                  type="checkbox"
                  checked={ticking?.id === m.id ? ticking.present : m.present}
                  disabled={busy !== null}
                  aria-label={`${m.name} có mặt`}
                  onChange={(e) => {
                    const present = e.target.checked
                    setTicking({ id: m.id, present })
                    void change('present', () =>
                      api.send('PATCH', `/admin/members/${m.id}`, { present }),
                    ).finally(() => setTicking(null))
                  }}
                />
              </label>
            )}
            <Face person={m} size={48} />
            <span className="person">
              <strong>{m.name}</strong>
              <small>{m.email}</small>
              {dupes.has(nameKey(m.name)) && <small className="warn">Trùng tên, thêm biệt danh nhé</small>}
            </span>
            <span className="tags">
              {m.status === 'selected' && <span>Người chơi</span>}
              {m.status === 'reserve' && <span>Dự bị</span>}
              {m.status === 'replaced' && <span>Đã thay</span>}
              {m.absent ? (
                <span>Vắng, 0 điểm</span>
              ) : m.submitted ? (
                <span data-ok>Đã nộp</span>
              ) : (
                m.joined && <span>Đã vào</span>
              )}
            </span>
            <span className="row-actions">
              {canPhoto && (
                <button type="button" className="link-btn" onClick={() => setEditing(m)}>
                  {m.photo ? 'Thay ảnh' : 'Gắn ảnh'}
                </button>
              )}
              {draft && (
                <>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      const name = window.prompt('Tên hiển thị', m.name)
                      if (name !== null && name !== m.name)
                        void change('name', () =>
                          api.send('PATCH', `/admin/members/${m.id}`, { displayName: name }),
                        )
                    }}
                  >
                    Sửa tên
                  </button>
                  {removing === m.id ? (
                    <>
                      <button
                        type="button"
                        className="link-btn warn"
                        disabled={busy !== null}
                        onClick={() =>
                          void change('delete', () =>
                            api.send('DELETE', `/admin/members/${m.id}`, {
                              expectedRevision: state.revision,
                            }),
                          ).then(() => setRemoving(null))
                        }
                      >
                        Xóa hẳn
                      </button>
                      <button type="button" className="link-btn" onClick={() => setRemoving(null)}>
                        Thôi
                      </button>
                    </>
                  ) : (
                    <button type="button" className="link-btn" onClick={() => setRemoving(m.id)}>
                      Xóa
                    </button>
                  )}
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      {editing && (
        <PhotoEditor
          member={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await refresh()
          }}
        />
      )}
    </section>
  )
}

function ImportPanel({ onDone, startOpen }: { onDone: () => Promise<void>; startOpen: boolean }) {
  const { api } = useSession()
  const { busy, error, run } = useAction()
  const [text, setText] = useState('')
  const [rows, setRows] = useState<CheckedRowDto[] | null>(null)

  const check = (next: { displayName: string; email: string }[]) =>
    void run('check', async () => {
      const reply = await api.send<ImportDto>('POST', '/admin/import', { rows: next, dryRun: true })
      setRows(reply.rows)
    })
  const bad = rows?.filter((r) => r.errors.length > 0).length ?? 0

  return (
    <details className="import" open={startOpen || rows !== null}>
      <summary>Thêm người</summary>
      {error && <p className="error-note">{error}</p>}
      {!rows && (
        <>
          <p>Dán bảng từ Sheets (cột tên, cột email) hoặc chọn file CSV.</p>
          <textarea
            rows={5}
            value={text}
            aria-label="Danh sách tên và email"
            placeholder={'Nguyễn Văn A\tvana@athena.studio'}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="roster-tools">
            <button
              type="button"
              className="btn"
              disabled={!text.trim() || busy !== null}
              onClick={() => check(parseRosterText(text).rows)}
            >
              Kiểm tra danh sách
            </button>
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="Chọn file CSV"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file)
                  void run('check', async () => {
                    const reply = await api.upload<ImportDto>('POST', '/admin/import', file, 'text/csv')
                    setRows(reply.rows)
                  })
              }}
            />
          </div>
        </>
      )}
      {rows && (
        <>
          <p>
            {rows.length} dòng{bad > 0 ? `, ${bad} dòng cần sửa. Sửa xong bấm kiểm tra lại.` : ', tất cả hợp lệ.'}
          </p>
          <ol className="import-rows">
            {rows.map((r, i) => {
              const edit = (patch: Partial<CheckedRowDto>) =>
                setRows(rows.map((x, j) => (i === j ? { ...x, ...patch } : x)))
              return (
                <li key={i} data-bad={r.errors.length > 0}>
                  <input value={r.displayName} aria-label={`Tên dòng ${r.line}`} onChange={(e) => edit({ displayName: e.target.value })} />
                  <input value={r.email} aria-label={`Email dòng ${r.line}`} onChange={(e) => edit({ email: e.target.value })} />
                  <button type="button" className="link-btn" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                    Bỏ
                  </button>
                  {r.errors.length > 0 && <small className="warn">Dòng {r.line}: {r.errors.join('. ')}</small>}
                </li>
              )
            })}
          </ol>
          <div className="roster-tools">
            <button type="button" className="btn btn-wool" disabled={busy !== null} onClick={() => check(rows)}>
              Kiểm tra lại
            </button>
            <button
              type="button"
              className="btn btn-red"
              disabled={bad > 0 || rows.length === 0 || busy !== null}
              onClick={() =>
                void run('commit', async () => {
                  await api.command('/admin/import', { rows, dryRun: false })
                  setRows(null)
                  setText('')
                  await onDone()
                })
              }
            >
              Nhập {rows.length} người
            </button>
            <button type="button" className="link-btn" onClick={() => setRows(null)}>
              Hủy
            </button>
          </div>
        </>
      )}
    </details>
  )
}
