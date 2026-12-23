import { blob, clipTo, ellipse, felt, line, mirror, roundRect, svg } from './felt.mjs'

/** Đạo cụ sân khấu: cây thông, chiếc tất và hộp quà tách nắp để nắp bật lên được. */

const C = {
  cranberry: '#b51e39',
  cranberryDeep: '#8f1730',
  pine: '#23705a',
  pineMid: '#1d6350',
  pineDark: '#185545',
  cream: '#fdf3df',
  gold: '#f0b548',
  cocoa: '#6b442c',
}
const CREAM = 'rgba(255,249,236,.72)'
const BROWN = 'rgba(120,70,10,.45)'

/** Một tầng lá hình tam giác mép lượn sóng. */
function tier(top, bottom, half, scallops) {
  const pts = [[512, top]]
  pts.push([512 + half * 0.34, top + (bottom - top) * 0.42])
  pts.push([512 + half * 0.72, top + (bottom - top) * 0.78])
  for (let i = 0; i <= scallops * 2; i++) {
    const x = 512 + half - (half * 2 * i) / (scallops * 2)
    const sag = 1 - ((x - 512) / half) ** 2
    pts.push([x, bottom + sag * 26 + (i % 2 ? 22 : -8)])
  }
  pts.push([512 - half * 0.72, top + (bottom - top) * 0.78])
  pts.push([512 - half * 0.34, top + (bottom - top) * 0.42])
  return blob(pts, 8)
}

function garland(half, y, sag) {
  return Array.from({ length: 40 }, (_, i) => {
    const t = i / 39
    return [512 - half + 2 * half * t, y + sag * (1 - (2 * t - 1) ** 2)]
  })
}

function star(cx, cy, r) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const q = i % 2 ? r * 0.52 : r
    return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]
  })
  return pts.flatMap(([x, y], i) => {
    const [nx, ny] = pts[(i + 1) % 10]
    return [0, 0.25, 0.5, 0.75].map((t) => [x + (nx - x) * t, y + (ny - y) * t])
  })
}

export function tree() {
  const layers = [
    [560, 872, 440, 9, C.pineDark],
    [404, 690, 356, 7, C.pineMid],
    [250, 508, 270, 6, C.pine],
    [104, 326, 178, 4, '#2b7f67'],
  ]
  return svg(
    [
      felt(roundRect(452, 850, 120, 130, 18), C.cocoa, { thread: null }),
      ...layers.map(([top, bottom, half, n, color]) =>
        felt(tier(top, bottom, half, n), color, { thread: 'rgba(255,249,236,.34)', gap: 17, stitch: 4.5, dash: '14 12' }),
      ),
      line(garland(84, 262, 24), C.gold, 7, '', 'icing'),
      line(garland(134, 430, 34), C.gold, 7, '', 'icing'),
      line(garland(182, 604, 42), C.gold, 7, '', 'icing'),
      line(garland(232, 782, 48), C.gold, 7, '', 'icing'),
      felt(star(512, 88, 74), C.gold, { thread: BROWN, gap: 13, stitch: 4.5, dash: '11 9' }),
    ].join(''),
  )
}

export function stocking() {
  const sock = blob([
    [330, 210],
    [512, 196],
    [694, 210],
    [700, 420],
    [690, 610],
    [640, 740],
    [520, 820],
    [330, 872],
    [196, 838],
    [168, 730],
    [230, 650],
    [320, 600],
    [338, 420],
  ])
  const toe = blob([
    [120, 640],
    [250, 640],
    [360, 760],
    [360, 900],
    [120, 900],
  ])
  const heel = blob([
    [560, 560],
    [720, 540],
    [740, 780],
    [600, 800],
    [540, 690],
  ])
  return svg(
    [
      line([[600, 150], [612, 90], [656, 74], [676, 112], [650, 160]], C.gold, 20, '', 'icing'),
      felt(sock, C.cranberry, { thread: CREAM, gap: 34, stitch: 13, dash: '40 32' }),
      clipTo(sock, felt(toe, C.gold, { thread: null, shadow: false }) + felt(heel, C.gold, { thread: null, shadow: false })),
      felt(roundRect(282, 130, 460, 168, 70), C.cream, { thread: 'rgba(181,30,57,.5)', gap: 34, stitch: 12, dash: '36 30' }),
    ].join(''),
  )
}

const BOXES = {
  red: { box: C.cranberry, lid: '#c42642', ribbon: C.gold, thread: CREAM, knot: '#d9972b', loop: BROWN },
  gold: { box: C.gold, lid: '#f6c160', ribbon: C.cranberry, thread: BROWN, knot: C.cranberryDeep, loop: CREAM },
  cream: { box: '#f4e7cb', lid: C.cream, ribbon: C.pineMid, thread: 'rgba(16,61,52,.4)', knot: C.pineDark, loop: CREAM },
}

export function boxBase(kind) {
  const c = BOXES[kind]
  return svg(
    [
      felt(roundRect(162, 440, 700, 520, 46), c.box, { thread: c.thread, gap: 24, stitch: 8, dash: '26 20' }),
      felt(roundRect(452, 436, 120, 526, 12), c.ribbon, { thread: null, shadow: false }),
    ].join(''),
  )
}

export function boxLid(kind) {
  const c = BOXES[kind]
  const loop = blob([
    [512, 300],
    [430, 196],
    [312, 140],
    [246, 196],
    [286, 288],
    [404, 322],
  ])
  return svg(
    [
      felt(roundRect(112, 330, 800, 150, 44), c.lid, { thread: c.thread, gap: 24, stitch: 8, dash: '26 20' }),
      felt(roundRect(448, 326, 128, 158, 12), c.ribbon, { thread: null, shadow: false }),
      felt(loop, c.ribbon, { thread: c.loop, gap: 24, stitch: 8, dash: '22 18' }),
      felt(mirror(loop), c.ribbon, { thread: c.loop, gap: 24, stitch: 8, dash: '22 18' }),
      felt(ellipse(512, 306, 62, 56), c.knot, { thread: null }),
    ].join(''),
  )
}

export const PROPS = {
  tree: tree(),
  stocking: stocking(),
  ...Object.fromEntries(
    Object.keys(BOXES).flatMap((kind) => [
      [`box-${kind}`, boxBase(kind)],
      [`lid-${kind}`, boxLid(kind)],
    ]),
  ),
}
