import { beats } from './data'
import type { Form, Skill } from './types'

/** 힘을 실을 수 있는 박자. 뒤로 갈수록 빨라진다. */
export const BEATS = [1.05, 1.62, 2.12, 2.54]
/** 마지막 박자가 지나면 정적이 흐르고, 이때 승부가 난다. */
export const CLASH_TIME = 3.3
export const BEAT_PERFECT = .07, BEAT_WINDOW = .17
/** 이보다 적게 앞서면 비긴다. */
export const DRAW = .05

export interface Side { skill: Skill; force: number; marks: (number | null)[]; spill: number }
export interface Clash {
  t: number
  /** 각성처럼 흐름이 멈춘 동안 남은 시간 */
  hold: number
  dx: number; dz: number
  /** 기술이 겨루기 좋은 거리로 다가서는 시작점과 끝점 */
  from: [number, number, number, number]; to: [number, number, number, number]
  side: [Side, Side]
}

const PUSHING: Form[] = ['barrage', 'strike', 'dash', 'projectile', 'nova', 'meteor', 'beam']
export const canPush = (s: Skill) => PUSHING.includes(s.spec.form)
export const isFar = (s: Skill) => s.spec.form === 'beam' || s.spec.form === 'projectile' || s.spec.form === 'meteor'

/** 박자에서 err 초 벗어나게 눌렀을 때 실리는 힘 */
export const quality = (err: number) => err <= BEAT_PERFECT ? 1 : err <= BEAT_WINDOW ? 1 - (err - BEAT_PERFECT) / (BEAT_WINDOW - BEAT_PERFECT) * .6 : 0
export const clashForce = (s: Skill, scale: number, foe: Skill, hp: number, energy: number) =>
  s.damage * scale * (beats(s.spec.element, foe.spec.element) ? 1.15 : beats(foe.spec.element, s.spec.element) ? .87 : 1) * (1 + .1 * hp) * (1 + .1 * energy / 100)
/** 기본 힘의 차이. 두 배 넘게 차이 나면 더 벌어지지 않는다. */
export const edge = (a: number, b: number) => Math.max(-1, Math.min(1, Math.log(a / b) / Math.LN2))
export const played = (s: Side) => s.marks.reduce((n: number, m) => n + (m ?? 0), 0) / BEATS.length - Math.min(.6, s.spill)

/** 양수면 0번이 앞선다. 기본 힘은 서서히, 박자는 누른 만큼 바로 드러난다. */
export function lead(c: Clash): number {
  const [a, b] = c.side, k = Math.min(1, Math.max(0, (c.t - .5) / (BEATS[3] - .5)))
  return edge(a.force, b.force) * .55 * k + (played(a) - played(b)) * .7
}
export function press(c: Clash, id: 0 | 1): number {
  const s = c.side[id]; let i = -1, err = 9
  BEATS.forEach((b, n) => { const e = Math.abs(c.t - b); if (e < err) { err = e; i = n } })
  if (c.t < BEATS[0] - .45 || c.t > BEATS[3] + BEAT_WINDOW) return 0
  if (err > BEAT_WINDOW || s.marks[i] !== null) { s.spill += .12; return 0 }
  return s.marks[i] = quality(err)
}
