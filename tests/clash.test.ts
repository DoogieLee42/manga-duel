import { describe, expect, it } from 'vitest'
import { autoFight, Brain } from '../src/core/ai'
import { compile, defaultSpec, randomSpec } from '../src/core/build'
import { BEATS, CLASH_TIME, quality } from '../src/core/clash'
import { makeRng } from '../src/core/rng'
import { DT, World, type GameEvent, type Intent } from '../src/core/sim'
import type { Element, Form, Rank } from '../src/core/types'

const spec = (form: Form = 'strike', element: Element = 'fire', power = 3) => { const s = defaultSpec(); s.features = []; s.skills[3] = { ...s.skills[3], form, element, power, range: 2, speed: 0, vows: [] }; return s }
const world = (a = spec(), b = spec(), gap = 4) => { const w = new World(compile(a), compile(b)); w.rocks = []; w.f[0].x = w.f[0].px = -gap / 2; w.f[1].x = w.f[1].px = gap / 2; return w }
const ult = (w: World, id: 0 | 1): Intent => ({ cast: { slot: 3, aim: { x: w.f[1 - id].x, z: w.f[1 - id].z } } })
/** 두 사람이 조금 어긋나게 필살기를 쓰고, 정해진 오차로 박자를 누른다. */
function duel(w: World, err: [number | null, number | null], late = .1) {
  const log: GameEvent[] = [], hit = [new Set<number>(), new Set<number>()]
  for (let i = 0; i < 60 * 12 && !w.over; i++) {
    const act = (id: 0 | 1): Intent => {
      if (!w.clash) return i === (id ? Math.round(late * 60) : 0) ? ult(w, id) : {}
      const e = err[id]; if (e === null) return {}
      const n = BEATS.findIndex((b, k) => !hit[id].has(k) && w.clash!.t + DT >= b + e); if (n < 0) return {}
      hit[id].add(n); return { push: true }
    }
    w.step([act(0), act(1)]); log.push(...w.events)
    if (w.events.some(e => e.type === 'clashEnd')) break
  }
  return log
}
const end = (l: GameEvent[]) => l.find(e => e.type === 'clashEnd') as Extract<GameEvent, { type: 'clashEnd' }> | undefined

describe('격돌', () => {
  it('서로를 향해 필살기를 준비하면 격돌하고 패자만 크게 다친다', () => {
    const w = world(), l = duel(w, [0, null])
    expect(l.filter(e => e.type === 'clash')).toHaveLength(1)
    expect(end(l)!.winner).toBe(0)
    expect(w.f[0].hp).toBe(w.f[0].c.stats.maxHp); expect(w.f[1].hp).toBeLessThan(w.f[1].c.stats.maxHp * .95)
    expect(w.f[1].stun).toBeGreaterThan(0)
  })
  it('한쪽만 쓰거나 등을 돌리면 격돌하지 않는다', () => {
    const a = world(); for (let i = 0; i < 120; i++) { a.step([i ? {} : ult(a, 0), {}]); expect(a.clash).toBeNull() }
    const b = world(); for (let i = 0; i < 120; i++) { b.step(i ? [{}, {}] : [ult(b, 0), { cast: { slot: 3, aim: { x: 14, z: 0 } } }]); expect(b.clash).toBeNull() }
  })
  it('힘도 박자도 같으면 비기고 둘 다 튕겨 나간다', () => {
    const w = world(), l = duel(w, [0, 0], 0)
    expect(end(l)!.winner).toBeNull()
    expect(w.f[0].hp).toBeCloseTo(w.f[1].hp, 5); expect(w.f[0].kx).toBeLessThan(0); expect(w.f[1].kx).toBeGreaterThan(0)
  })
  it('비슷한 상대는 박자로 이기고, 압도적으로 강한 상대는 박자만으로 못 이긴다', () => {
    expect(end(duel(world(spec('strike', 'fire', 2), spec('strike', 'fire', 4)), [0, .15]))!.winner).toBe(0)
    const w = world(spec('strike', 'fire', 0), spec('strike', 'fire', 5)); w.f[1].awakenT = 9; w.f[1].boost = .6; w.f[1].boostT = 30
    expect(end(duel(w, [0, .1]))!.winner).toBe(1)
  })
  it('마구 누르면 박자를 맞춘 것보다 못하다', () => {
    const w = world(); let i = 0
    while (!w.events.some(e => e.type === 'clashEnd') && i < 900) { w.step(w.clash ? [{ push: i % 5 === 0 }, { push: BEATS.some(b => Math.abs(w.clash!.t + DT - b - .1) < DT / 2) }] : i ? [{}, {}] : [ult(w, 0), ult(w, 1)]); i++ }
    expect(end(w.events)!.winner).toBe(1)
  })
  it('밀리는 중에 각성하면 힘이 다시 계산되고 뒤집을 수 있다', () => {
    const run = (awake: boolean) => {
      const w = world(spec('strike', 'fire', 2), spec('strike', 'fire', 3)); w.f[0].hp *= .3; let i = 0
      while (!w.events.some(e => e.type === 'clashEnd') && i < 900) { w.step(w.clash ? [{ awaken: awake && w.clash.t > 1.2 && !w.f[0].awakened }, {}] : i ? [{}, {}] : [ult(w, 0), ult(w, 1)]); i++ }
      return end(w.events)!.winner
    }
    expect(run(false)).toBe(1); expect(run(true)).toBe(0)
  })
  it('격돌하는 동안 경기 시간은 멈춘다', () => {
    const w = world(); w.step([ult(w, 0), ult(w, 1)]); while (!w.clash) w.step([{}, {}])
    const t = w.time; for (let i = 0; i < 60; i++) w.step([{}, {}]); expect(w.time).toBe(t); expect(w.clash!.t).toBeLessThan(CLASH_TIME)
  })
  it('날아오는 필살기도 필살기로 받아낼 수 있다', () => {
    const w = world(spec('projectile'), spec('beam', 'ice'), 10); let met = false
    for (let i = 0; i < 180; i++) { const p = w.projectiles[0]; w.step([i ? {} : ult(w, 0), p && !met && w.f[1].act === null ? ult(w, 1) : {}]); met ||= !!w.clash }
    expect(met).toBe(true)
  })
  it('박자 점수', () => { expect(quality(.03)).toBe(1); expect(quality(.17)).toBeCloseTo(.4); expect(quality(.2)).toBe(0) })
})
describe('기술끼리의 충돌', () => {
  it('비슷한 탄은 함께 사라지고, 훨씬 강한 탄은 약해진 채 뚫고 간다', () => {
    const run = (pa: number, pb: number) => {
      const s = (p: number) => { const x = spec(); x.skills[0] = { ...x.skills[0], form: 'projectile', element: 'fire', power: p, vows: [] }; return x }, w = world(s(pa), s(pb), 9); let t: GameEvent | undefined
      for (let i = 0; i < 90; i++) { w.step(i ? [{}, {}] : [{ cast: { slot: 0, aim: { x: 9, z: 0 } } }, { cast: { slot: 0, aim: { x: -9, z: 0 } } }]); t ??= w.events.find(e => e.type === 'trade') }
      return [t && t.type === 'trade' ? t.winner : 'none', w.f[0].hp < w.f[0].c.stats.maxHp, w.f[1].hp < w.f[1].c.stats.maxHp]
    }
    expect(run(2, 2)).toEqual([null, false, false]); expect(run(5, 0)).toEqual([0, false, true])
  })
})
it('실제 대전에서 격돌이 가끔 나온다', () => {
  const rng = makeRng(4); let n = 0, m = 0; const N = 300, per = [0, 0, 0, 0]
  for (let i = 0; i < N; i++) { const r = (1 + i % 3) as Rank, w = new World(compile(randomSpec(rng, r)), compile(randomSpec(rng, r))); let tr = 0; const a = new Brain(0, 'hard', i), b = new Brain(1, 'hard', i + 3); while (!w.over && w.time < 200) { w.step([a.think(w), b.think(w)]); tr += w.events.filter(e => e.type === 'trade').length }; n += w.clashes; m += tr; per[Math.min(3, w.clashes)]++ }
  console.log(`한 판당 격돌 ${(n / N).toFixed(2)}번, 작은 충돌 ${(m / N).toFixed(2)}번, 격돌 횟수별 판 수 ${per}`)
  expect(n / N).toBeGreaterThan(.2); expect(n / N).toBeLessThan(1.5); void autoFight
}, 60000)
