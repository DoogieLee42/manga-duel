import type { CharacterSpec, Element, Form } from '../core/types'

export const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
/** 받침에 맞는 조사를 붙인다. */
export const josa = (w: string, a: string, b: string) => { const n = w.charCodeAt(w.length - 1) - 0xac00; return w + (n >= 0 && n < 11172 && n % 28 ? a : b) }
export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T
/** 몸의 속성은 Q 기술을 따른다. */
export const bodyElement = (c: CharacterSpec): Element => c.skills[0].element

/** 속성마다 빛나는 색과 어둠에 잠긴 색 */
export const GLOW: Record<Element, { spot: string; deep: string }> = {
  fire: { spot: '#ff8a2a', deep: '#3d120a' }, steel: { spot: '#b9c8d6', deep: '#1b2430' }, ice: { spot: '#6fd0ff', deep: '#0c2440' },
  wind: { spot: '#6ff0ab', deep: '#0a2d22' }, thunder: { spot: '#ffd44a', deep: '#33230c' }, shadow: { spot: '#b57bff', deep: '#1f0f38' },
}
export const pageVars = (e: Element) => `--spot:${GLOW[e].spot};--deep:${GLOW[e].deep}`

const ART: Record<Form, string> = {
  barrage: 'M9 4a5 5 0 1 0 .1 0zM22 6a6 6 0 1 0 .1 0zM12 18a5.5 5.5 0 1 0 .1 0z', strike: 'M1 19l14-1v-5L1 14zM16 9h9c4 0 6 3 6 7s-2 7-6 7h-9z', dash: 'M12 4l17 12-17 12 5-12zM1 9l9 1v2l-9 1zM3 19l8 0v2l-8 1z', projectile: 'M21 7.5a8.5 8.5 0 1 1-6 14.5L1 26l10-6L2 17l11-3a8.5 8.5 0 0 1 8-6.5z',
  nova: 'M16 1l3 9 8-5-4 8 8 3-8 3 4 8-8-4-3 8-3-8-8 4 4-8-8-3 8-3-4-8 8 5z', meteor: 'M12 12a8.5 8.5 0 1 0 8 9L31 9l-9 4L28 1 16 11z', beam: 'M8 9c4 0 6 2 7 4h16v6H15c-1 2-3 4-7 4a7 7 0 0 1 0-14z', field: 'M16 18c8 0 14 3 14 6s-6 6-14 6S2 27 2 24s6-6 14-6zM8 17l2-12 2 12zM15 16l2-14 2 14zM21 17l2-10 2 10z',
  counter: 'M16 2l12 4v9c0 8-6 13-12 15C10 28 4 23 4 15V6zM16 7v17c4-2 7-5 7-9V9z', boost: 'M16 1l11 13h-6v8h-10v-8H5zM11 25h10v4H11z',
}
const tiles = new Map<string, string>()
/** 기술 그림. 속성의 색으로 붓질한 바탕에 형태를 빛으로 새긴다. */
export function icon(f: Form, e: Element) {
  let url = tiles.get(f + e)
  if (!url) {
    const S = 128, c = document.createElement('canvas'), g = c.getContext('2d')!, { spot, deep } = GLOW[e]; c.width = c.height = S
    let n = [...f + e].reduce((a, q) => Math.imul(a ^ q.charCodeAt(0), 16777619), 2166136261) >>> 0
    const r = () => (n = Math.imul(n ^ (n >>> 15), 2246822519) + 1013904223 >>> 0) / 4294967296
    let q = g.createRadialGradient(60, 52, 4, 64, 64, 88); q.addColorStop(0, spot); q.addColorStop(.42, `color-mix(in srgb, ${spot} 38%, ${deep})`); q.addColorStop(1, '#090507'); g.fillStyle = q; g.fillRect(0, 0, S, S)
    g.lineCap = 'round'; const a0 = r() * 6.3
    for (let i = 0; i < 70; i++) { const R = 18 + r() * 70, a = a0 + r() * 6.3, w = .3 + r() * .9; g.globalCompositeOperation = i % 3 ? 'screen' : 'multiply'; g.globalAlpha = .1 + r() * .22; g.strokeStyle = i % 3 ? (r() < .3 ? '#fff' : spot) : deep; g.lineWidth = 1 + r() * 8; g.beginPath(); g.arc(62, 60, R, a, a + w); g.stroke() }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; const p = new Path2D(ART[f]); g.save(); g.translate(15, 13); g.scale(3.05, 3.05)
    g.shadowColor = '#000'; g.shadowBlur = 16; g.shadowOffsetY = 4; g.fillStyle = deep; g.fill(p, 'evenodd'); g.shadowColor = spot; g.shadowBlur = 18; g.shadowOffsetY = 0
    q = g.createLinearGradient(8, 0, 20, 32); q.addColorStop(0, '#fff'); q.addColorStop(.38, `color-mix(in srgb, ${spot} 45%, #fff)`); q.addColorStop(1, spot); g.fillStyle = q; g.fill(p, 'evenodd'); g.shadowBlur = 0; g.lineWidth = .7; g.strokeStyle = deep; g.lineJoin = 'round'; g.stroke(p); g.restore()
    q = g.createRadialGradient(64, 58, 38, 64, 64, 92); q.addColorStop(0, 'transparent'); q.addColorStop(1, 'rgb(5 2 4 / .85)'); g.fillStyle = q; g.fillRect(0, 0, S, S)
    tiles.set(f + e, url = c.toDataURL())
  }
  return `<img class="ic" alt="" src="${url}">`
}
