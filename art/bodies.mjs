import { blob, clipTo, ellipse, felt, line, mirror, roundRect, svg, tube, turn } from './felt.mjs'

/**
 * Sáu thân nhân vật tự vẽ, cùng khung và tỉ lệ (mục 06 của PRD):
 * khung 1024×1024, cổ áo ở x 50% y 8%, đáy giày ở y 95%, hai tay ôm hộp quà vàng dưới ngực.
 * Chỉ có thân: không đầu, không mặt, không mũ, không chữ.
 */

const C = {
  cranberry: '#b51e39',
  cranberryDeep: '#8f1730',
  pine: '#1c5a49',
  pineDeep: '#123f36',
  cream: '#fdf3df',
  snow: '#f6f3ee',
  gold: '#f0b548',
  goldDeep: '#d9972b',
  black: '#33302f',
  cinnamon: '#a5673a',
  cocoa: '#5f3b26',
  ginger: '#b9743c',
  blue: '#3f7ea6',
  ice: '#dfeaf0',
  mint: '#4f9a78',
}
const DARK = 'rgba(60,30,25,.45)'
const CREAM = 'rgba(255,249,236,.78)'
const GOLD = 'rgba(245,190,81,.95)'

const torso = blob([
  [512, 66],
  [622, 86],
  [700, 176],
  [752, 330],
  [796, 510],
  [796, 670],
  [736, 770],
  [620, 804],
  [512, 810],
  [404, 804],
  [288, 770],
  [228, 670],
  [228, 510],
  [272, 330],
  [324, 176],
  [402, 86],
])

const leg = (x) => roundRect(x, 744, 142, 184, 54)
const legs = (color, thread) => felt(leg(344), color, { thread }) + felt(leg(538), color, { thread })

const boot = blob([
  [330, 868],
  [410, 852],
  [488, 870],
  [500, 930],
  [482, 972],
  [404, 977],
  [318, 972],
  [292, 940],
  [304, 896],
])
const boots = (color, thread = CREAM) =>
  felt(boot, color, { thread, gap: 13 }) + felt(mirror(boot), color, { thread, gap: 13 })

const armLine = [
  [374, 158],
  [176, 236],
  [150, 520],
  [352, 622],
]
const cuffLine = [
  [292, 574],
  [306, 586],
  [320, 597],
  [334, 607],
]
const arms = (color, thread) => {
  const arm = tube(armLine, 128, 118)
  return felt(arm, color, { thread }) + felt(mirror(arm), color, { thread })
}
const cuffs = (color, thread = null) => {
  const cuff = tube(cuffLine, 142, 142)
  return felt(cuff, color, { thread }) + felt(mirror(cuff), color, { thread })
}
const mitten = blob([
  [340, 566],
  [398, 560],
  [446, 596],
  [452, 646],
  [420, 686],
  [362, 690],
  [318, 658],
  [310, 606],
])
const hands = (color, thread) =>
  felt(mitten, color, { thread, gap: 12, stitch: 4.5 }) +
  felt(mirror(mitten), color, { thread, gap: 12, stitch: 4.5 })

/** Hộp quà vàng nơ đỏ, giống nhau ở cả sáu thân. */
const gift = () => {
  const loop = blob([
    [512, 500],
    [470, 452],
    [414, 430],
    [388, 462],
    [410, 502],
    [464, 512],
  ])
  const tail = blob([
    [508, 508],
    [476, 548],
    [440, 572],
    [456, 584],
    [494, 562],
    [520, 520],
  ])
  return [
    felt(roundRect(390, 540, 244, 178, 20), C.gold, { thread: 'rgba(120,70,10,.42)' }),
    felt(roundRect(488, 536, 48, 184, 6), C.cranberry, { thread: null, shadow: false }),
    felt(roundRect(370, 500, 284, 66, 18), C.gold, { thread: 'rgba(120,70,10,.42)', gap: 12 }),
    felt(roundRect(486, 498, 52, 70, 6), C.cranberry, { thread: null, shadow: false }),
    felt(tail, C.cranberryDeep, { thread: null }),
    felt(mirror(tail), C.cranberryDeep, { thread: null }),
    felt(loop, C.cranberry, { thread: CREAM, gap: 13, stitch: 4, dash: '11 9' }),
    felt(mirror(loop), C.cranberry, { thread: CREAM, gap: 13, stitch: 4, dash: '11 9' }),
    felt(ellipse(512, 502, 27, 25), C.cranberryDeep, { thread: null }),
  ].join('')
}

/** Thắt lưng võng nhẹ theo bụng, vẽ dư hai đầu rồi cắt theo thân áo. */
const belt = Array.from({ length: 41 }, (_, i) => {
  const t = i / 20
  const top = t <= 1
  const x = top ? 200 + 624 * t : 824 - 624 * (t - 1)
  const bend = 26 * (1 - ((x - 512) / 312) ** 2)
  return [x, (top ? 676 : 730) + bend]
})

const collar = (color, thread = null, ry = 40) =>
  felt(ellipse(512, 86, 166, ry), color, { thread, gap: 12 })

const button = (x, y, r, color) =>
  felt(ellipse(x, y, r, r), color, { thread: null }) +
  line([[x - r * 0.3, y - r * 0.3], [x + r * 0.3, y + r * 0.3]], CREAM, 4.5) +
  line([[x + r * 0.3, y - r * 0.3], [x - r * 0.3, y + r * 0.3]], CREAM, 4.5)

const bell = (x, y, r = 19) =>
  felt(ellipse(x, y, r, r), C.gold, { thread: null }) +
  line([[x - r * 0.45, y + r * 0.25], [x + r * 0.45, y + r * 0.25]], DARK, 4)

/** Dải lông trắng bồng: nhiều cục tròn nối nhau. */
const fluff = (y, from, to, r, color = C.snow, bend = 0) => {
  const n = Math.round((to - from) / (r * 1.25))
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const x = from + (to - from) * t
    return felt(ellipse(x, y + bend * (4 * (t - 0.5) ** 2), r, r * 0.92), color, { thread: null, shadow: false })
  }).join('')
}

function santa() {
  return [
    legs(C.cranberryDeep, CREAM),
    boots(C.black),
    fluff(866, 336, 482, 25),
    fluff(866, 542, 688, 25),
    felt(torso, C.cranberry, { thread: CREAM }),
    felt(roundRect(476, 150, 72, 620, 30), C.snow, { thread: null }),
    clipTo(torso, felt(belt, C.black, { thread: 'rgba(255,249,236,.45)', gap: 13 })),
    felt(roundRect(456, 694, 112, 80, 16), C.gold, { thread: null }),
    felt(roundRect(480, 715, 64, 38, 8), C.black, { thread: null, shadow: false }),
    fluff(800, 276, 748, 31, C.snow, -30),
    collar(C.snow, null, 52),
    fluff(118, 372, 652, 36, C.snow, -34),
    arms(C.cranberry, CREAM),
    gift(),
    cuffs(C.snow),
    hands(C.pine, CREAM),
  ].join('')
}

function elf() {
  const stripes = (x) =>
    [806, 842].map((y) => felt(roundRect(x + 3, y, 136, 18, 8), C.cream, { thread: null, shadow: false })).join('')
  const curled = blob([
    [340, 868],
    [412, 854],
    [482, 868],
    [494, 926],
    [474, 970],
    [390, 976],
    [296, 966],
    [236, 926],
    [222, 868],
    [258, 850],
    [268, 884],
    [302, 908],
    [330, 900],
  ])
  const point = (cx, y, w, h, color, thread) =>
    felt(
      [
        ...blob([[cx - w / 2, y], [cx, y - 12], [cx + w / 2, y], [cx + w * 0.3, y + h * 0.5], [cx, y + h], [cx - w * 0.3, y + h * 0.5]]),
      ],
      color,
      { thread, gap: 12, stitch: 4, dash: '11 9' },
    )
  const hem = [282, 397, 512, 627, 742]
  const neck = [372, 442, 512, 582, 652]
  return [
    legs(C.cranberry, null),
    stripes(344),
    stripes(538),
    felt(curled, C.pineDeep, { thread: CREAM, gap: 13 }),
    felt(mirror(curled), C.pineDeep, { thread: CREAM, gap: 13 }),
    bell(236, 846),
    bell(788, 846),
    hem.map((x, i) => point(x, [716, 752, 764, 752, 716][i], 142, 104, C.mint, CREAM)).join(''),
    felt(torso, C.pine, { thread: GOLD }),
    clipTo(torso, felt(belt, C.cranberry, { thread: CREAM, gap: 13 })),
    felt(ellipse(512, 734, 46, 42), C.gold, { thread: 'rgba(120,70,10,.45)', gap: 12 }),
    neck.map((x, i) => point(x, 112 + [0, 30, 42, 30, 0][i], 104, 118, C.cranberry, CREAM)).join(''),
    neck.map((x, i) => bell(x, 226 + [0, 30, 42, 30, 0][i], 16)).join(''),
    collar(C.cranberry, CREAM, 44),
    arms(C.pine, GOLD),
    gift(),
    cuffs(C.cranberry, CREAM),
    hands(C.cream, DARK),
  ].join('')
}

function deer() {
  const hoof = blob([
    [330, 876],
    [412, 862],
    [492, 878],
    [496, 940],
    [476, 974],
    [418, 968],
    [410, 930],
    [400, 968],
    [336, 974],
    [314, 936],
  ])
  const tailSpots = [
    [300, 366, 26],
    [276, 470, 20],
    [336, 296, 17],
  ]
  return [
    legs(C.cinnamon, CREAM),
    felt(hoof, C.cocoa, { thread: null }),
    felt(mirror(hoof), C.cocoa, { thread: null }),
    felt(torso, C.cinnamon, { thread: CREAM }),
    felt(blob([[512, 236], [632, 300], [686, 520], [664, 708], [512, 768], [360, 708], [338, 520], [392, 300]]), C.cream, { thread: DARK }),
    tailSpots.map(([x, y, r]) => felt(ellipse(x, y, r, r * 0.9), C.cream, { thread: null, shadow: false }) + felt(ellipse(1024 - x, y, r, r * 0.9), C.cream, { thread: null, shadow: false })).join(''),
    felt(blob([[340, 82], [512, 60], [684, 82], [690, 150], [608, 206], [512, 224], [416, 206], [334, 150]]), C.cranberry, { thread: CREAM }),
    felt(ellipse(512, 256, 42, 42), C.gold, { thread: null }),
    line([[486, 262], [538, 262]], DARK, 7),
    line([[512, 264], [512, 284]], DARK, 7),
    arms(C.cinnamon, CREAM),
    gift(),
    hands(C.cocoa, 'rgba(255,249,236,.45)'),
  ].join('')
}

function knitScarf(color, ribs, tailX) {
  const ring = blob([
    [338, 96],
    [420, 66],
    [512, 58],
    [604, 66],
    [686, 96],
    [704, 158],
    [640, 206],
    [512, 226],
    [384, 206],
    [320, 158],
  ])
  const tail = turn(roundRect(tailX, 176, 104, 254, 20), tailX + 52, 190, tailX > 512 ? -9 : 9)
  const rib = (x0, y0, x1, y1) => line([[x0, y0], [x1, y1]], ribs, 7)
  const fringe = [0, 1, 2, 3].map((i) => {
    const x = tailX + 18 + i * 23
    return turn([[x, 428], [x, 462]], tailX + 52, 190, tailX > 512 ? -9 : 9)
  })
  return [
    fringe.map((p) => line(p, color, 13)).join(''),
    felt(tail, color, { thread: null }),
    [216, 250, 284, 318, 352, 386].map((y) =>
      line(turn([[tailX + 14, y], [tailX + 90, y]], tailX + 52, 190, tailX > 512 ? -9 : 9), ribs, 7),
    ).join(''),
    felt(ring, color, { thread: null }),
    Array.from({ length: 11 }, (_, i) => {
      const t = (i - 5) / 5
      const x = 512 + t * 168
      return rib(x, 92 + 20 * t * t, x + t * 10, 206 - 44 * t * t)
    }).join(''),
  ].join('')
}

function snow() {
  return [
    legs(C.snow, 'rgba(63,126,166,.45)'),
    boots(C.black),
    felt(blob([[512, 380], [690, 420], [808, 560], [802, 690], [704, 786], [512, 812], [320, 786], [222, 690], [216, 560], [334, 420]]), C.snow, { thread: 'rgba(63,126,166,.5)' }),
    felt(blob([[512, 74], [650, 110], [736, 226], [728, 360], [640, 452], [512, 472], [384, 452], [296, 360], [288, 226], [374, 110]]), C.snow, { thread: 'rgba(63,126,166,.5)' }),
    button(512, 296, 27, C.black),
    button(512, 388, 27, C.black),
    button(512, 762, 25, C.black),
    arms(C.snow, 'rgba(63,126,166,.5)'),
    knitScarf(C.cranberry, C.cranberryDeep, 604),
    gift(),
    cuffs(C.cranberryDeep, null),
    hands(C.cranberry, CREAM),
  ].join('')
}

function cookie() {
  const icing = 'rgba(255,252,244,.97)'
  const wave = (x0, x1, y, amp, n) =>
    Array.from({ length: n * 8 + 1 }, (_, i) => {
      const t = i / (n * 8)
      return [x0 + (x1 - x0) * t, y + Math.sin(t * n * Math.PI * 2) * amp]
    })
  const foot = blob([
    [334, 850],
    [412, 836],
    [490, 852],
    [506, 920],
    [476, 968],
    [404, 976],
    [326, 966],
    [298, 918],
  ])
  const armWave = [
    [212, 498],
    [238, 470],
    [246, 520],
    [274, 494],
    [280, 546],
    [310, 522],
  ]
  const ice = (points, width = 15) => line(points, icing, width, '', 'icing')
  return [
    legs(C.ginger, null),
    felt(foot, C.ginger, { thread: null }),
    felt(mirror(foot), C.ginger, { thread: null }),
    ice(wave(330, 490, 886, 10, 3)),
    ice(wave(534, 694, 886, 10, 3)),
    felt(torso, C.ginger, { thread: null }),
    ice(wave(282, 742, 744, 13, 7)),
    button(512, 286, 31, C.cranberry),
    button(512, 382, 31, C.mint),
    felt(ellipse(512, 92, 168, 44), C.ginger, { thread: null }),
    ice(wave(356, 668, 150, 13, 5).map(([x, y]) => [x, y + 62 - ((x - 512) / 156) ** 2 * 62])),
    arms(C.ginger, null),
    gift(),
    ice(armWave),
    ice(armWave.map(([x, y]) => [1024 - x, y])),
    hands(C.ginger, 'rgba(255,252,244,.8)'),
  ].join('')
}

function polar() {
  const paw = blob([
    [318, 868],
    [404, 838],
    [492, 866],
    [516, 926],
    [480, 972],
    [404, 978],
    [328, 972],
    [292, 926],
  ])
  const pads = (cx) =>
    [
      [cx, 934, 38, 25],
      [cx - 48, 896, 14, 16],
      [cx - 16, 882, 14, 16],
      [cx + 16, 882, 14, 16],
      [cx + 48, 896, 14, 16],
    ]
      .map(([x, y, rx, ry]) => felt(ellipse(x, y, rx, ry), '#8fa9b8', { thread: null, shadow: false }))
      .join('')
  return [
    legs(C.ice, 'rgba(63,126,166,.4)'),
    felt(torso, C.ice, { thread: 'rgba(63,126,166,.55)' }),
    felt(blob([[512, 262], [622, 316], [674, 520], [654, 700], [512, 762], [370, 700], [350, 520], [402, 316]]), C.snow, { thread: 'rgba(63,126,166,.4)' }),
    felt(paw, C.ice, { thread: null }),
    felt(mirror(paw), C.ice, { thread: null }),
    pads(404),
    pads(620),
    arms(C.ice, 'rgba(63,126,166,.55)'),
    knitScarf(C.blue, '#2f6385', 318),
    gift(),
    hands(C.snow, 'rgba(63,126,166,.5)'),
  ].join('')
}

export const BODIES = { santa, elf, deer, snow, cookie, polar }

export const bodySvg = (key) => svg(BODIES[key]())
