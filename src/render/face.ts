import * as THREE from 'three'
import { ELEMENT_INFO } from '../core/data'
import type { CharacterSpec } from '../core/types'

export type Mood = 'calm' | 'shout' | 'hurt' | 'ko' | 'awake'
const DARK = '#1b0f16'

/** 얼굴 앞면에 비춰 칠할 그림. 좌표는 머리 크기를 1로 본 값이고 위가 +y 다. */
export function drawFace(spec: CharacterSpec, mood: Mood): THREE.CanvasTexture {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S
  const g = c.getContext('2d')!, k = S * .42
  g.setTransform(k, 0, 0, -k, S * .5, S * .53); g.lineCap = g.lineJoin = 'round'
  g.fillStyle = spec.look.skin; g.fillRect(-2, -2, 4, 4)
  const { eyes, hairColor, skin, hair } = spec.look, base = new THREE.Color(skin)
  const tone = (l: number, s = 1, h = 0) => { const q = { h: 0, s: 0, l: 0 }; base.getHSL(q, THREE.SRGBColorSpace); return '#' + new THREE.Color().setHSL((q.h + h + 1) % 1, Math.min(1, q.s * s), Math.min(1, q.l * l), THREE.SRGBColorSpace).getHexString(THREE.SRGBColorSpace) }
  const soft = (x: number, y: number, rx: number, ry: number, col: string, a: number) => { g.save(); g.translate(x, y); g.scale(rx, ry); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, col); q.addColorStop(1, col + '00'); g.globalAlpha = a; g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore() }
  /** 가운데가 굵고 끝이 가는 붓질 */
  const stroke = (p: number[], w0: number, w1: number, col: string, a = 1) => {
    const n = 26, [x0, y0, x1, y1, x2, y2] = p, L: number[][] = [], R: number[][] = []
    for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t, x = u * u * x0 + 2 * u * t * x1 + t * t * x2, y = u * u * y0 + 2 * u * t * y1 + t * t * y2, dx = 2 * u * (x1 - x0) + 2 * t * (x2 - x1), dy = 2 * u * (y1 - y0) + 2 * t * (y2 - y1), l = Math.hypot(dx, dy) || 1, w = (w0 + (w1 - w0) * t) * Math.sin(Math.PI * (.08 + .88 * t)) ** .6 / 2; L.push([x - dy / l * w, y + dx / l * w]); R.unshift([x + dy / l * w, y - dx / l * w]) }
    g.globalAlpha = a; g.fillStyle = col; g.beginPath(); for (const [x, y] of [...L, ...R]) g.lineTo(x, y); g.closePath(); g.fill(); g.globalAlpha = 1
  }
  const shade = tone(.62, .85, -.012), red = tone(.86, 1.12, -.025), iris = new THREE.Color(ELEMENT_INFO[spec.skills[0].element].color), loud = mood === 'shout' || mood === 'awake'
  const hex = (q: THREE.Color) => '#' + q.getHexString(THREE.SRGBColorSpace), mixed = (q: THREE.Color, to: string, n: number) => hex(q.clone().lerp(new THREE.Color(to), n))
  // 넓은 그늘과 옅은 홍조
  for (const s of [-1, 1]) { soft(s * .31, .085, .27, .1, shade, .42); soft(s * .13, .03, .07, .14, shade, .3); soft(s * .33, -.14, .2, .06, shade, .16); soft(s * .45, -.24, .24, .15, red, .3); soft(s * .55, -.55, .24, .3, shade, .2); soft(s * .1, -.25, .045, .16, shade, .24) }
  soft(0, -.32, .1, .06, red, .3); soft(0, -.395, .12, .035, shade, .62); soft(0, .02, .03, .22, tone(1.18, .85), .32); soft(-.015, -.3, .032, .028, tone(1.3, .7), .6)
  for (const s of [-1, 1]) { g.save(); g.translate(s * .058, -.372); g.rotate(s * -.35); g.scale(1, .5); soft(0, 0, .036, .036, tone(.3, .9, -.02), .95); g.restore(); stroke([s * .135, -.315, s * .15, -.35, s * .125, -.378], .012, .008, shade, .55) }
  soft(0, -.69, .13, .035, shade, .45); soft(0, -.93, .3, .06, shade, .3)

  const angry = loud ? 1 : mood === 'hurt' ? -.8 : eyes === 'calm' ? .22 : eyes === 'round' ? .12 : .6, line = mixed(new THREE.Color(DARK), skin, .08)
  for (const s of [-1, 1]) {
    g.save(); g.translate(s * .335, 0); g.scale(s, 1)
    const E = { round: { w: .2, up: .15, low: .105, r: .128, tilt: .02 }, wild: { w: .195, up: .112, low: .085, r: .088, tilt: .04 }, sharp: { w: .205, up: .108, low: .072, r: .106, tilt: .055 }, calm: { w: .205, up: .096, low: .074, r: .116, tilt: .02 }}[eyes], { w, tilt, r } = E, up = E.up * (loud ? 1.16 : 1), low = E.low
    if (mood === 'ko') { stroke([-w, .0, 0, -.095, w, .015], .036, .03, line); for (const x of [-.08, .02, .11]) stroke([x, -.05, x + .012, -.08, x + .03, -.1], .013, .006, line); stroke([-w * .9, .05, 0, .0, w * .9, .06], .01, .012, shade, .7) }
    else if (mood === 'hurt') { stroke([-w * .95, -.055, 0, .05, w, .05], .036, .03, line); stroke([-w * .9, -.06, 0, -.07, w * .85, -.09], .024, .014, line, .85); stroke([w * .75, .085, w * 1.05, .055, w * 1.25, .08], .014, .008, line, .6); stroke([w * .8, -.02, w * 1.05, -.03, w * 1.25, -.06], .012, .006, shade, .8) }
    else {
      const top = () => { g.moveTo(-w, -.032); g.bezierCurveTo(-w * .74, up * .72, -w * .1, up * 1.16, w * .35, up * .98); g.bezierCurveTo(w * .72, up * .82, w * .9, tilt + .045, w, tilt) }
      const eye = () => { g.beginPath(); top(); g.bezierCurveTo(w * .86, -low * .55, w * .45, -low * 1.02, 0, -low * .98); g.bezierCurveTo(-w * .45, -low * .92, -w * .78, -low * .72, -w, -.032); g.closePath() }
      eye(); g.fillStyle = '#ece6e4'; g.fill(); g.save(); eye(); g.clip()
      soft(-w, -.03, .1, .07, '#c98d86', .55); soft(w, tilt, .11, .09, '#b99a98', .5)
      const ix = -.004, iy = (up - low) * .42
      if (mood === 'awake') { const q = g.createRadialGradient(ix, iy, 0, ix, iy, .22); q.addColorStop(0, '#ffffff'); q.addColorStop(.6, '#fff0a0'); q.addColorStop(1, '#ffc93a'); g.fillStyle = q; g.fillRect(-.4, -.4, .8, .8) }
      else {
        const q = g.createLinearGradient(0, iy + r, 0, iy - r); q.addColorStop(0, mixed(iris, '#000000', .82)); q.addColorStop(.5, mixed(iris, '#000000', .45)); q.addColorStop(1, mixed(iris, '#ffffff', .2))
        g.fillStyle = q; g.beginPath(); g.ellipse(ix, iy, r * .94, r, 0, 0, 7); g.fill(); g.save(); g.clip()
        g.lineWidth = .005; g.strokeStyle = mixed(iris, '#ffffff', .6); g.globalAlpha = .35; for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283; g.beginPath(); g.moveTo(ix + Math.cos(a) * r * .46, iy + Math.sin(a) * r * .46); g.lineTo(ix + Math.cos(a) * r * .84, iy + Math.sin(a) * r * .84); g.stroke() } g.globalAlpha = 1
        soft(ix, iy - r * .62, r * .62, r * .34, mixed(iris, '#ffffff', .7), .65); g.restore()
        g.fillStyle = '#0b0610'; g.beginPath(); g.ellipse(ix, iy + r * .04, r * (eyes === 'wild' ? .32 : .4), r * (eyes === 'wild' ? .34 : .46), 0, 0, 7); g.fill()
        g.lineWidth = r * .11; g.strokeStyle = mixed(iris, '#080410', .86); g.beginPath(); g.ellipse(ix, iy, r * .92, r * .97, 0, 0, 7); g.stroke()
        g.fillStyle = '#fff'; g.beginPath(); g.ellipse(ix - s * r * .36, iy + r * .4, r * .22, r * .26, 0, 0, 7); g.fill(); g.globalAlpha = .7; g.beginPath(); g.arc(ix + s * r * .4, iy - r * .42, r * .11, 0, 7); g.fill(); g.globalAlpha = 1
        // 윗눈꺼풀이 눈알에 드리우는 그늘
        const sh = g.createLinearGradient(0, up * 1.02, 0, up * .2); sh.addColorStop(0, 'rgba(38,18,34,.78)'); sh.addColorStop(1, 'rgba(38,18,34,0)'); g.fillStyle = sh; g.fillRect(-.4, -.05, .8, .4)
      }
      g.restore()
      // 윗눈썹 선: 눈머리는 가늘고 눈꼬리로 갈수록 굵다.
      g.fillStyle = line; g.beginPath(); top(); g.lineTo(w * 1.17, tilt + .042); g.bezierCurveTo(w * .98, tilt + .085, w * .72, up * 1.08 + .032, w * .33, up * 1.02 + .036); g.bezierCurveTo(-w * .12, up * 1.18 + .024, -w * .76, up * .78 + .012, -w * 1.02, -.036); g.closePath(); g.fill()
      stroke([-w * .72, up * .86 + .038, w * .1, up * 1.32 + .056, w * 1.02, tilt + .098], .008, .015, shade, .85)
      stroke([w * .0, -low * .99, w * .62, -low * .98, w * .99, tilt - .012], .005, .013, mixed(new THREE.Color(shade), '#1b0f16', .45), .8); stroke([-w * .6, -low * 1.35, 0, -low * 1.75, w * .7, -low * 1.25], .009, .008, shade, .38)
    }
    // 눈썹: 눈썹머리가 도톰하고 꼬리로 갈수록 가늘어지는 한 덩어리에 결을 얹는다.
    const base = hair === 'bald' ? new THREE.Color('#2a1a18') : new THREE.Color(hairColor).multiplyScalar(.36), brow = hex(base), th = { round: .042, wild: .066, sharp: .05, calm: .038 }[eyes]
    const by = .178 + (E.up - .1) * .75 + (loud ? .012 : 0), y0 = by - angry * .062, y1 = by + .058 + angry * .008, y2 = by + .018 + angry * .034, B = (t: number, o: number) => { const q = 1 - t, x = q * q * -.185 + 2 * q * t * .06 + t * t * .285, y = q * q * y0 + 2 * q * t * (y1 + .022) + t * t * y2; return [x, y + o * th * (t < .12 ? .7 + t * 2.5 : 1 - ((t - .12) / .88) ** 1.7 * .9)] }
    g.fillStyle = brow; g.globalAlpha = .9; g.beginPath(); for (let i = 0; i <= 24; i++) g.lineTo(...B(i / 24, .5) as [number, number]); for (let i = 24; i >= 0; i--) g.lineTo(...B(i / 24, -.5) as [number, number]); g.closePath(); g.fill(); g.globalAlpha = 1
    for (let i = 0; i < 20; i++) { const t = i / 21, [x, y] = B(t, -.45), [x2, y2] = B(Math.min(1, t + .1), .5); stroke([x, y, (x + x2) / 2 - .004, (y + y2) / 2 + .004, x2, y2], .008, .003, i % 2 ? hex(base.clone().multiplyScalar(1.9)) : brow, .6) }
    if (angry > .55) stroke([-.272, by - .03, -.262, by - .07, -.24, by - .105], .011, .005, shade, .55 + .4 * (loud ? 1 : 0))
    g.restore()
  }
  const lip = tone(.72, .82, -.03), seam = tone(.3, 1, -.03)
  if (loud) {
    const m = () => { g.beginPath(); g.moveTo(-.165, -.505); g.bezierCurveTo(-.09, -.462, -.03, -.47, 0, -.478); g.bezierCurveTo(.03, -.47, .09, -.462, .165, -.505); g.bezierCurveTo(.175, -.63, .1, -.735, 0, -.738); g.bezierCurveTo(-.1, -.735, -.175, -.63, -.165, -.505); g.closePath() }
    m(); g.lineWidth = .05; g.strokeStyle = lip; g.globalAlpha = .75; g.stroke(); g.globalAlpha = 1; g.fillStyle = '#34090f'; g.fill(); g.save(); m(); g.clip()
    g.fillStyle = '#b8485a'; g.beginPath(); g.ellipse(0, -.735, .1, .075, 0, 0, 7); g.fill(); g.fillStyle = '#f0e9e4'; g.beginPath(); g.moveTo(-.18, -.44); g.lineTo(.18, -.44); g.lineTo(.145, -.528); g.quadraticCurveTo(0, -.55, -.145, -.528); g.closePath(); g.fill(); g.fillStyle = '#d9cdc8'; g.beginPath(); g.moveTo(-.1, -.76); g.lineTo(.1, -.76); g.lineTo(.09, -.712); g.quadraticCurveTo(0, -.7, -.09, -.712); g.fill()
    const q = g.createLinearGradient(0, -.46, 0, -.56); q.addColorStop(0, 'rgba(40,8,14,.6)'); q.addColorStop(1, 'rgba(40,8,14,0)'); g.fillStyle = q; g.fillRect(-.2, -.56, .4, .12); g.restore(); m(); g.lineWidth = .009; g.strokeStyle = seam; g.stroke()
    for (const s of [-1, 1]) stroke([s * .175, -.375, s * .265, -.47, s * .245, -.6], .016, .006, shade, .7)
  } else if (mood === 'hurt') { g.beginPath(); g.moveTo(-.15, -.535); g.quadraticCurveTo(0, -.515, .15, -.525); g.lineTo(.125, -.615); g.quadraticCurveTo(0, -.635, -.125, -.62); g.closePath(); g.lineWidth = .03; g.strokeStyle = lip; g.stroke(); g.fillStyle = '#ece4df'; g.fill(); g.lineWidth = .009; g.strokeStyle = seam; g.stroke(); stroke([-.13, -.575, 0, -.572, .13, -.568], .008, .008, seam); for (const x of [-.08, -.03, .03, .08]) stroke([x, -.53, x, -.575, x, -.615], .004, .004, '#a58f8a') }
  else if (mood === 'ko') { g.fillStyle = '#34090f'; g.beginPath(); g.ellipse(0, -.585, .075, .045, 0, 0, 7); g.fill(); g.lineWidth = .018; g.strokeStyle = lip; g.stroke() }
  else {
    const smirk = eyes === 'calm' ? -.004 : eyes === 'round' ? .02 : .012
    g.fillStyle = lip; g.globalAlpha = .62; g.beginPath(); g.moveTo(-.145, -.56 + smirk); g.bezierCurveTo(-.09, -.535, -.045, -.512, -.024, -.512); g.quadraticCurveTo(0, -.523, .024, -.512); g.bezierCurveTo(.045, -.512, .09, -.535, .145, -.56 + smirk); g.quadraticCurveTo(0, -.572, -.145, -.56 + smirk); g.fill()
    g.globalAlpha = .46; g.beginPath(); g.moveTo(-.125, -.566 + smirk); g.quadraticCurveTo(0, -.572, .125, -.566 + smirk); g.bezierCurveTo(.08, -.625, .03, -.638, 0, -.638); g.bezierCurveTo(-.03, -.638, -.08, -.625, -.125, -.566 + smirk); g.fill(); g.globalAlpha = 1
    stroke([-.158, -.558 + smirk, 0, -.578, .158, -.556 + smirk * 1.6], .01, .011, seam, .92); for (const s of [-1, 1]) soft(s * .168, -.562 + smirk, .026, .022, shade, .6); soft(0, -.6, .05, .014, tone(1.25, .8), .42)
  }
  if (spec.features.includes('scars')) {
    const cut = (p: number[], w: number) => { stroke(p, w * 2, w * 1.4, tone(.72, 1.3, -.03), .7); stroke(p, w, w * .6, '#7a2a2c', .85); stroke(p.map((v, i) => i % 2 ? v + .008 : v + .008), w * .4, w * .3, tone(1.25, .7), .55) }
    cut([.26, .38, .36, .1, .39, -.27], .026); cut([-.6, -.2, -.45, -.3, -.27, -.33], .024); stroke([-.5, -.19, -.47, -.27, -.44, -.36], .012, .008, '#7a2a2c', .75); stroke([-.39, -.23, -.36, -.31, -.34, -.4], .012, .008, '#7a2a2c', .75)
  }
  if (hair === 'bald') { for (const s of [-1, 1]) { stroke([s * .1, .95, s * .5, .8, s * .62, .42], .05, .02, '#7a1f1a', .75); stroke([s * .05, .72, s * .28, .62, s * .4, .44], .03, .01, '#7a1f1a', .75) } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
