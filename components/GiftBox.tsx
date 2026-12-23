/* eslint-disable @next/next/no-img-element -- đạo cụ đã là WebP đúng kích thước, không cần tối ưu lại */

const KINDS = ['red', 'gold', 'cream'] as const

/** Hộp quà đóng. Chỉ biết số thứ tự, không nhận dữ liệu nào về người bên trong. */
export function GiftBox({ index, className = '' }: { index: number; className?: string }) {
  const kind = KINDS[(index - 1) % KINDS.length] ?? 'red'
  return (
    <span className={`box box-${kind} ${className}`} aria-hidden>
      <img src={`/stage/box-${kind}.webp`} alt="" draggable={false} />
      <img className="box-lid" src={`/stage/lid-${kind}.webp`} alt="" draggable={false} />
    </span>
  )
}
