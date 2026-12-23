import type { Assist, Level } from './core/ai'
import { defaultSpec, sanitize } from './core/build'
import type { CharacterSpec } from './core/types'

export type Control = 'human' | 'assist' | 'ai'
export interface Save {
  chars: CharacterSpec[]
  selected: string
  rival: string
  control: Control
  level: Level
  assist: Assist
  muted: boolean
  calm: boolean
}
const KEY = 'seoyak-nantu.v1'
const LEVELS: Level[] = ['dummy', 'easy', 'normal', 'hard']

export function parseSave(text: string | null): Save {
  let r: Record<string, unknown> = {}
  try { const p = JSON.parse(text ?? '{}'); if (p && typeof p === 'object') r = p } catch { /* 읽을 수 없으면 새로 시작한다 */ }
  const chars = (Array.isArray(r.chars) ? r.chars : []).slice(0, 24).map(sanitize)
  if (!chars.length) chars.push(defaultSpec())
  const seen = new Set<string>()
  chars.forEach((c, i) => { while (seen.has(c.id)) c.id = `${c.id}-${i}`; seen.add(c.id) })
  const a = (r.assist && typeof r.assist === 'object' ? r.assist : {}) as Record<string, unknown>
  return {
    chars,
    selected: chars.some(c => c.id === r.selected) ? r.selected as string : chars[0].id,
    rival: typeof r.rival === 'string' ? r.rival : 'rival-2',
    control: r.control === 'assist' || r.control === 'ai' ? r.control : 'human',
    level: LEVELS.includes(r.level as Level) ? r.level as Level : 'easy',
    assist: { dodge: a.dodge !== false, aim: a.aim !== false, skill: a.skill === true },
    muted: r.muted === true, calm: r.calm === true,
  }
}
export const save: Save = parseSave((() => { try { return localStorage.getItem(KEY) } catch { return null } })())
if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) save.calm = true
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)) } catch { /* 저장 공간이 막혀 있어도 게임은 계속된다 */ } }
export const mine = () => save.chars.find(c => c.id === save.selected) ?? save.chars[0]
