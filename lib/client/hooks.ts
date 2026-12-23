'use client'

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { PhotoRef, StateDto } from '../domain/dto.ts'
import { messageOf, type ApiClient } from './api.ts'
import { Poller, type PollState } from './poller.ts'
import { useSession } from './session.tsx'

const ANSWERING_MS = 5000
const WAITING_MS = 2000
const CLOSED_MS = 30_000

const intervalOf = (s: StateDto) =>
  s.state === 'CLOSED' ? CLOSED_MS : s.questions ? ANSWERING_MS : WAITING_MS

export interface Live<T> extends PollState<T> {
  refresh: (since?: number) => Promise<void>
}

const EMPTY = { data: null, error: null, stale: false, lastSyncAt: null }

export function useLiveState(view: 'player' | 'stage'): Live<StateDto> {
  const { api } = useSession()
  const poller = useMemo(
    () =>
      new Poller<StateDto>(
        (since) =>
          api.get(`/state?view=${view}${since === undefined ? '' : `&since=${since}`}`),
        intervalOf,
      ),
    [api, view],
  )
  const state = useSyncExternalStore(poller.subscribe, poller.getSnapshot, () => EMPTY)
  return { ...state, refresh: poller.refresh }
}

/** Ảnh lấy qua request có đăng nhập rồi giữ trong bộ nhớ tab. Không có URL ảnh công khai. */
const photoCaches = new WeakMap<ApiClient, Map<string, Promise<string>>>()

function loadPhoto(api: ApiClient, id: string, rev: number): Promise<string> {
  let cache = photoCaches.get(api)
  if (!cache) photoCaches.set(api, (cache = new Map()))
  const key = `${id}:${rev}`
  let url = cache.get(key)
  if (!url) {
    url = api.photo(id, rev).then((blob) => URL.createObjectURL(blob))
    cache.set(key, url)
    url.catch(() => cache.delete(key))
  }
  return url
}

/** Trả null khi không có ảnh hoặc ảnh lỗi, để nơi gọi hiện chữ cái thay thế. */
export function usePhoto(photo: PhotoRef | null): string | null {
  const { api } = useSession()
  const [loaded, setLoaded] = useState<{ key: string; url: string } | null>(null)
  const id = photo?.id
  const rev = photo?.rev ?? 0
  const key = id ? `${id}:${rev}` : ''
  useEffect(() => {
    if (!id) return
    let alive = true
    loadPhoto(api, id, rev).then(
      (url) => {
        if (alive) setLoaded({ key: `${id}:${rev}`, url })
      },
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [api, id, rev])
  return loaded && loaded.key === key ? loaded.url : null
}

/** Chạy một thao tác, khóa nút trong lúc chờ và giữ lại câu báo lỗi. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(async (name: string, job: () => Promise<void>): Promise<boolean> => {
    setBusy(name)
    setError(null)
    try {
      await job()
      return true
    } catch (e) {
      setError(messageOf(e))
      return false
    } finally {
      setBusy(null)
    }
  }, [])
  return { busy, error, run, clear: useCallback(() => setError(null), []) }
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    useCallback(
      (notify) => {
        const media = window.matchMedia(query)
        media.addEventListener('change', notify)
        return () => media.removeEventListener('change', notify)
      },
      [query],
    ),
    () => window.matchMedia(query).matches,
    () => false,
  )
}

export const useReducedMotion = () => useMedia('(prefers-reduced-motion: reduce)')

/** Giữ màn hình không tự tắt khi thiết bị cho phép. Không được thì thôi, không báo lỗi. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let alive = true
    const acquire = () => {
      if (document.hidden) return
      navigator.wakeLock.request('screen').then(
        (next) => {
          if (alive) lock = next
          else void next.release()
        },
        () => undefined,
      )
    }
    acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', acquire)
      void lock?.release().catch(() => undefined)
    }
  }, [active])
}
