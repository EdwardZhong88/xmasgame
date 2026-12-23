/**
 * Bộ vẽ đồ chơi vải nỉ bằng SVG: mỗi mảnh nỉ có thớ vải, viền phồng nhẹ và đường may tay.
 * Hình được dựng từ đường cong khép kín rồi lấy mẫu, nhờ vậy đường may luôn chạy đều
 * cách mép một khoảng cố định dù mảnh nỉ có hình gì.
 */

const f = (n) => Number(n.toFixed(1))

/** Đường cong trơn khép kín đi qua các điểm (Catmull–Rom), lấy mẫu thành đa giác mịn. */
export function blob(points, samples = 14) {
  const out = []
  const n = points.length
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n]
    const p1 = points[i]
    const p2 = points[(i + 1) % n]
    const p3 = points[(i + 2) % n]
    for (let s = 0; s < samples; s++) {
      const t = s / samples
      const at = (a, b, c, d) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
      out.push([at(p0[0], p1[0], p2[0], p3[0]), at(p0[1], p1[1], p2[1], p3[1])])
    }
  }
  return out
}

export function ellipse(cx, cy, rx, ry, rotate = 0, steps = 72) {
  const r = (rotate * Math.PI) / 180
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2
    const x = Math.cos(a) * rx
    const y = Math.sin(a) * ry
    return [cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)]
  })
}

export function roundRect(x, y, w, h, r, rotate = 0) {
  const pts = []
  const corner = (cx, cy, from) => {
    for (let i = 0; i <= 8; i++) {
      const a = ((from + (i / 8) * 90) * Math.PI) / 180
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
  }
  const edge = (ax, ay, bx, by) => {
    for (let i = 1; i < 8; i++) pts.push([ax + ((bx - ax) * i) / 8, ay + ((by - ay) * i) / 8])
  }
  corner(x + w - r, y + r, -90)
  edge(x + w, y + r, x + w, y + h - r)
  corner(x + w - r, y + h - r, 0)
  edge(x + w - r, y + h, x + r, y + h)
  corner(x + r, y + h - r, 90)
  edge(x, y + h - r, x, y + r)
  corner(x + r, y + r, 180)
  edge(x + r, y, x + w - r, y)
  return rotate ? turn(pts, x + w / 2, y + h / 2, rotate) : pts
}

export function turn(points, cx, cy, degrees) {
  const r = (degrees * Math.PI) / 180
  return points.map(([x, y]) => [
    cx + (x - cx) * Math.cos(r) - (y - cy) * Math.sin(r),
    cy + (x - cx) * Math.sin(r) + (y - cy) * Math.cos(r),
  ])
}

/** Ống thuôn chạy theo một đường cong Bezier bậc ba, dùng cho tay, chân, khăn, sừng. */
export function tube([p0, p1, p2, p3], w0, w1, steps = 26) {
  const left = []
  const right = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const u = 1 - t
    const at = (k) => u ** 3 * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t ** 3 * p3[k]
    const slope = (k) =>
      3 * u * u * (p1[k] - p0[k]) + 6 * u * t * (p2[k] - p1[k]) + 3 * t * t * (p3[k] - p2[k])
    const dx = slope(0)
    const dy = slope(1)
    const len = Math.hypot(dx, dy) || 1
    const w = (w0 + (w1 - w0) * t) / 2
    left.push([at(0) - (dy / len) * w, at(1) + (dx / len) * w])
    right.push([at(0) + (dy / len) * w, at(1) - (dx / len) * w])
  }
  const cap = (center, from, w, side) => {
    const a0 = Math.atan2(from[1] - center[1], from[0] - center[0])
    return Array.from({ length: 9 }, (_, i) => {
      const a = a0 + side * ((i + 1) / 10) * Math.PI
      return [center[0] + Math.cos(a) * (w / 2), center[1] + Math.sin(a) * (w / 2)]
    })
  }
  return [
    ...left,
    ...cap(p3, left[left.length - 1], w1, -1),
    ...right.reverse(),
    ...cap(p0, right[right.length - 1], w0, -1),
  ]
}

export const mirror = (points) => points.map(([x, y]) => [1024 - x, y]).reverse()

/** Dịch viền vào trong một khoảng đều. Dấu tự tính theo chiều vẽ của hình. */
export function inset(points, distance) {
  let area = 0
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]
    area += x * ny - nx * y
  })
  const sign = area > 0 ? 1 : -1
  const n = points.length
  return points.map(([x, y], i) => {
    const [ax, ay] = points[(i - 2 + n) % n]
    const [bx, by] = points[(i + 2) % n]
    const dx = bx - ax
    const dy = by - ay
    const len = Math.hypot(dx, dy) || 1
    return [x - (dy / len) * distance * sign, y + (dx / len) * distance * sign]
  })
}

export const d = (points) =>
  `M${points.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`

/** Một mảnh nỉ: nền, bóng phồng và đường may. */
export function felt(points, color, options = {}) {
  const { thread = 'rgba(255,249,236,.72)', gap = 15, stitch = 5, dash = '17 13', shadow = true } = options
  const path = d(points)
  const parts = [
    `<g filter="url(#${shadow ? 'piece' : 'flat'})"><path d="${path}" fill="${color}"/></g>`,
  ]
  if (thread)
    parts.push(
      `<path d="${d(inset(points, gap))}" fill="none" stroke="${thread}" stroke-width="${stitch}" stroke-linecap="round" stroke-dasharray="${dash}"/>`,
    )
  return parts.join('')
}

/** Đường may hoặc sọc hở, không khép kín. */
export function line(points, color, width, dash = '', filter = '') {
  const path = `M${points.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`
  return `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}${filter ? ` filter="url(#${filter})"` : ''}/>`
}

/**
 * Bộ lọc tạo thớ nỉ: hai lớp nhiễu kéo dài theo hai hướng làm sợi vải đan nhau,
 * nhiễu thưa làm mép hơi xù, viền trong tối nhẹ cho cảm giác nhồi bông.
 */
const FIBER = (seed) => `
  <feTurbulence type="fractalNoise" baseFrequency=".07 .34" numOctaves="3" seed="${seed}" result="weft"/>
  <feTurbulence type="fractalNoise" baseFrequency=".36 .08" numOctaves="3" seed="${seed + 9}" result="warp"/>
  <feColorMatrix in="weft" type="matrix" values="0 0 0 0 .08  0 0 0 0 .03  0 0 0 0 .05  .95 0 0 0 -.4" result="dark"/>
  <feColorMatrix in="warp" type="matrix" values="0 0 0 0 1  0 0 0 0 .98  0 0 0 0 .94  .95 0 0 0 -.4" result="light"/>
  <feComposite in="dark" in2="shape" operator="in" result="darkIn"/>
  <feComposite in="light" in2="shape" operator="in" result="lightIn"/>`

export const FILTERS = `
<filter id="piece" x="-10%" y="-10%" width="120%" height="125%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4" result="wave"/>
  <feDisplacementMap in="SourceGraphic" in2="wave" scale="7" xChannelSelector="R" yChannelSelector="G" result="shape"/>
  ${FIBER(11)}
  <feGaussianBlur in="shape" stdDeviation="13" result="soft"/>
  <feComposite in="shape" in2="soft" operator="out" result="edge"/>
  <feColorMatrix in="edge" type="matrix" values="0 0 0 0 .16  0 0 0 0 .05  0 0 0 0 .08  0 0 0 .42 0" result="rim"/>
  <feOffset in="soft" dx="0" dy="-18" result="lifted"/>
  <feComposite in="shape" in2="lifted" operator="out" result="under"/>
  <feColorMatrix in="under" type="matrix" values="0 0 0 0 .12  0 0 0 0 .04  0 0 0 0 .1  0 0 0 .26 0" result="underIn"/>
  <feDropShadow in="shape" dx="0" dy="6" stdDeviation="6" flood-color="#1a0d10" flood-opacity=".3" result="base"/>
  <feMerge>
    <feMergeNode in="base"/><feMergeNode in="darkIn"/><feMergeNode in="lightIn"/>
    <feMergeNode in="underIn"/><feMergeNode in="rim"/>
  </feMerge>
</filter>
<filter id="flat" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="7" result="wave"/>
  <feDisplacementMap in="SourceGraphic" in2="wave" scale="5" xChannelSelector="R" yChannelSelector="G" result="shape"/>
  ${FIBER(3)}
  <feMerge><feMergeNode in="shape"/><feMergeNode in="darkIn"/><feMergeNode in="lightIn"/></feMerge>
</filter>
<filter id="icing" x="-10%" y="-30%" width="120%" height="170%" color-interpolation-filters="sRGB">
  <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#3b1c0a" flood-opacity=".45"/>
</filter>`

/** Cắt một mảnh theo dáng mảnh khác, ví dụ thắt lưng ôm theo thân áo. */
let clips = 0
export function clipTo(points, body) {
  const id = `clip${++clips}`
  return `<clipPath id="${id}"><path d="${d(points)}"/></clipPath><g clip-path="url(#${id})">${body}</g>`
}

export function svg(body, size = 1024) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="${size}" height="${size}"><defs>${FILTERS}</defs>${body}</svg>`
}
