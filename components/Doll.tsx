'use client'

import Image from 'next/image'
import { useState, type CSSProperties } from 'react'
import type { BodyKey } from '@/lib/domain/constants.ts'
import type { PersonDto } from '@/lib/domain/dto.ts'
import { initialOf } from '@/lib/domain/names.ts'
import { usePhoto } from '@/lib/client/hooks.ts'

/** Màu miếng nỉ và màu chữ của đầu chữ cái, đi theo từng thân để không chìm vào áo. */
const PATCHES: Record<BodyKey, [patch: string, letter: string]> = {
  santa: ['var(--snow)', 'var(--pine)'],
  elf: ['var(--gold)', 'var(--pine)'],
  deer: ['var(--cranberry)', 'var(--snow)'],
  snow: ['var(--gold)', 'var(--pine)'],
  cookie: ['var(--snow)', 'var(--pine)'],
  polar: ['var(--cranberry)', 'var(--snow)'],
}

const patchStyle = (bodyKey: BodyKey): CSSProperties => {
  const [patch, letter] = PATCHES[bodyKey]
  return { '--patch': patch, '--letter': letter } as CSSProperties
}

/** PNG đã tối ưu → PNG gốc → SVG tự vẽ, để thiếu hay hỏng file vẫn có thân nhân vật. */
function BodyImage({ bodyKey }: { bodyKey: BodyKey }) {
  const [step, setStep] = useState(0)
  return (
    <Image
      className="body"
      src={step < 2 ? `/bodies/${bodyKey}.png` : `/bodies/fallback/${bodyKey}.svg`}
      unoptimized={step > 0}
      width={1024}
      height={1024}
      sizes="384px"
      loading="eager"
      alt=""
      draggable={false}
      onError={() => setStep((s) => Math.min(s + 1, 2))}
    />
  )
}

function PersonHead({ person }: { person: PersonDto }) {
  const url = usePhoto(person.photo)
  const [broken, setBroken] = useState<string | null>(null)
  if (url && url !== broken)
    return (
      // Ảnh là object URL trong bộ nhớ tab nên không đi qua bộ tối ưu ảnh.
      // eslint-disable-next-line @next/next/no-img-element
      <img className="head head-photo" src={url} alt="" draggable={false} onError={() => setBroken(url)} />
    )
  return (
    <span className="head head-letter" style={patchStyle(person.bodyKey)} aria-hidden>
      <span>{initialOf(person.name)}</span>
    </span>
  )
}

export function Doll({ person, className = '' }: { person: PersonDto; className?: string }) {
  return (
    <div className={`doll ${className}`}>
      <BodyImage key={person.bodyKey} bodyKey={person.bodyKey} />
      <PersonHead person={person} />
    </div>
  )
}

/** Nhân vật bí ẩn cho trang chào: chưa biết là ai nên đầu là dấu hỏi. */
export function MysteryDoll({ bodyKey, mark = '?' }: { bodyKey: BodyKey; mark?: string }) {
  return (
    <div className="doll">
      <BodyImage bodyKey={bodyKey} />
      <span className="head head-letter" style={patchStyle(bodyKey)} aria-hidden>
        <span>{mark}</span>
      </span>
    </div>
  )
}

/** Chỉ phần đầu, dùng trong bảng và danh sách cặp. */
export function Face({ person, size }: { person: PersonDto; size?: number }) {
  const url = usePhoto(person.photo)
  const [broken, setBroken] = useState<string | null>(null)
  const style = size ? ({ '--face': `${size}px` } as CSSProperties) : undefined
  return (
    <span className="face" style={style} aria-hidden>
      {url && url !== broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="face-photo" src={url} alt="" draggable={false} onError={() => setBroken(url)} />
      ) : (
        <span className="face-letter" style={patchStyle(person.bodyKey)}>
          <span>{initialOf(person.name)}</span>
        </span>
      )}
    </span>
  )
}
