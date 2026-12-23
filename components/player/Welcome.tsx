'use client'

import { useState, useSyncExternalStore } from 'react'
import { MysteryDoll } from '@/components/Doll.tsx'
import { inAppBrowser } from '@/lib/client/in-app.ts'
import { useSession } from '@/lib/client/session.tsx'
import { Scene } from './Scene.tsx'

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden>
      <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8a10.1 10.1 0 0 1-4.4 6.6v5.5h7.1c4.2-3.8 6.6-9.5 6.6-16.1Z" />
      <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.6-5.4l-7.1-5.5c-2 1.3-4.5 2.1-7.5 2.1-5.7 0-10.6-3.9-12.3-9.1H4.3v5.7A22 22 0 0 0 24 46Z" />
      <path fill="#FBBC05" d="M11.7 28.1a13.2 13.2 0 0 1 0-8.4V14H4.3a22 22 0 0 0 0 19.8l7.4-5.7Z" />
      <path fill="#EA4335" d="M24 10.6c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3A22 22 0 0 0 4.3 14l7.4 5.7c1.7-5.2 6.6-9.1 12.3-9.1Z" />
    </svg>
  )
}

const noSubscribe = () => () => {}

/** Zalo, Facebook… mở trang trong trình duyệt riêng, nơi Google không cho đăng nhập. */
function InAppNotice({ app }: { app: string }) {
  const [copied, setCopied] = useState(false)
  const android = /Android/i.test(navigator.userAgent)
  const { host, pathname, href } = window.location
  return (
    <div className="inapp">
      <h2>Bạn đang mở bằng {app}</h2>
      <p>
        Google không cho đăng nhập ở đây. Bấm nút <strong>⋯</strong> ở góc màn hình rồi chọn mở bằng
        trình duyệt, hoặc chép đường dẫn sang Chrome hay Safari.
      </p>
      {android && (
        <a
          className="btn btn-wide"
          href={`intent://${host}${pathname}#Intent;scheme=https;package=com.android.chrome;end`}
        >
          Mở bằng Chrome
        </a>
      )}
      <button
        type="button"
        className={`btn btn-wide ${android ? 'btn-wool' : ''}`}
        onClick={() =>
          void navigator.clipboard.writeText(href).then(
            () => setCopied(true),
            () => window.prompt('Chép đường dẫn này:', href),
          )
        }
      >
        {copied ? 'Đã chép đường dẫn' : 'Chép đường dẫn'}
      </button>
    </div>
  )
}

export function Welcome() {
  const { state, store } = useSession()
  const app = useSyncExternalStore(
    noSubscribe,
    () => inAppBrowser(navigator.userAgent),
    () => null,
  )
  return (
    <Scene
      sky={
        <>
          <h1 className="title">Quà này của ai?</h1>
          <p className="tagline">5 câu hơi vô tri. 1 người sẽ mang quà đến cho bạn.</p>
        </>
      }
      figures={
        <>
          <MysteryDoll bodyKey="santa" />
          <MysteryDoll bodyKey="deer" />
        </>
      }
    >
      {app ? (
        <InAppNotice app={app} />
      ) : (
        <>
          <button
            type="button"
            className="btn btn-wide btn-red"
            disabled={state.busy || state.status === 'loading'}
            onClick={() => void store.signIn()}
          >
            <span className="google-chip">
              <GoogleMark />
            </span>
            Đăng nhập với Google
          </button>
          <p className="hint">Dùng email @athena.studio đã đăng ký với ban tổ chức.</p>
        </>
      )}
      {state.problem && (
        <p className="error-note" role="alert">
          {state.problem}
        </p>
      )}
      <p className="fine">
        Khi mở cặp, tên, hình và một lựa chọn chung của bạn có thể hiện trên màn hình lớn. Muốn dùng
        chữ cái thay ảnh, bạn nhắn MC nhé.
      </p>
    </Scene>
  )
}
