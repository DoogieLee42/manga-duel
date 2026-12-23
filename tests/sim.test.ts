import { describe, expect, it } from 'vitest'
import { compile, defaultSpec } from '../src/core/build'
import { FORMS, FORM_LIST } from '../src/core/data'
import { DT, World, dist, type GameEvent, type Intent } from '../src/core/sim'
import type { CharacterSpec, Element, Form, Rank, Vow } from '../src/core/types'

function spec(form: Form = 'strike', element: Element = 'wind', vows: Vow[] = [], rank: Rank = 1): CharacterSpec {
  const s = defaultSpec()
  s.rank = rank; s.features = []; s.body = { height: 0, bulk: 0, arm: 0, leg: 0, head: 0 }
  s.skills = [0, 1, 2, 3].map(i => ({ name: 't' + i, form, element, power: 0, range: 0, speed: 0, vows: [...vows] })) as CharacterSpec['skills']
  return s
}
function duel(a = spec(), b = spec(), gap = 2) {
  const w = new World(compile(a), compile(b))
  w.rocks = []
  w.f[0].x = -gap / 2; w.f[1].x = gap / 2
  return w
}
function run(w: World, t: number, script: (w: World, n: number) => [Intent, Intent] = () => [{}, {}]) {
  const log: GameEvent[] = []
  for (let n = 0; n < t / DT; n++) { w.step(script(w, n)); log.push(...w.events) }
  return log
}
const castQ = (w: World, n: number): [Intent, Intent] => [n === 0 ? { cast: { slot: 0, aim: { x: w.f[1].x, z: w.f[1].z } } } : {}, {}]
const has = (log: GameEvent[], type: GameEvent['type']) => log.some(e => e.type === type)

describe('이동과 공격', () => {
  it('찍은 곳으로 가서 멈춘다', () => {
    const w = duel(); run(w, 2, (_, n) => [n ? {} : { move: { x: -5, z: 4 } }, {}])
    expect(dist(w.f[0], { x: -5, z: 4 })).toBeLessThan(.1)
  })
  it('쫓아가서 때린다', () => {
    const w = duel(undefined, undefined, 8); run(w, 3, (_, n) => [n ? {} : { attack: true }, {}])
    expect(w.f[1].hp).toBeLessThan(w.f[1].c.stats.maxHp)
  })
  it('때리기 전에 움직이면 공격이 취소된다', () => {
    const w = duel(); const log = run(w, .5, (_, n) => [n === 0 ? { attack: true } : n === 3 ? { move: { x: -9, z: 0 } } : {}, {}])
    expect(has(log, 'swing')).toBe(true); expect(has(log, 'hit')).toBe(false)
  })
  it('바위에 막히지 않고 돌아간다', () => {
    const w = new World(compile(spec()), compile(spec()))
    w.f[0].x = 0; w.f[0].z = 4; w.f[1].x = 12
    run(w, 4, (_, n) => [n ? {} : { move: { x: 0, z: 11 } }, {}])
    expect(dist(w.f[0], { x: 0, z: 11 })).toBeLessThan(.2)
  })
})

describe('기술 형태', () => {
  it.each(FORM_LIST.filter(f => f !== 'counter' && f !== 'boost'))('%s 은(는) 가만히 있는 상대를 맞힌다', form => {
    const w = duel(spec(form)); const log = run(w, 5, castQ)
    expect(has(log, 'hit')).toBe(true)
    const lost = 1 - w.f[1].hp / w.f[1].c.stats.maxHp
    expect(lost).toBeGreaterThan(.03); expect(lost).toBeLessThan(.2)
  })
  it('받아치기는 피해를 막고 되돌려준다', () => {
    const w = duel(spec('counter'), spec('strike'))
    const log = run(w, 1.5, (w, n) => [n === 8 ? { cast: { slot: 0, aim: w.f[1] } } : {}, n === 0 ? { cast: { slot: 0, aim: w.f[0] } } : {}])
    expect(has(log, 'counter')).toBe(true)
    expect(w.f[0].hp).toBe(w.f[0].c.stats.maxHp); expect(w.f[1].hp).toBeLessThan(w.f[1].c.stats.maxHp)
  })
  it('서로 받아쳐도 무한히 반복되지 않는다', () => {
    const w = duel(spec('counter'), spec('counter'))
    run(w, 2, (w, n) => [n === 0 ? { cast: { slot: 0, aim: w.f[1] } } : {}, n === 0 ? { cast: { slot: 0, aim: w.f[0] } } : {}])
    expect(w.over).toBe(false)
  })
  it('강화하면 더 아프게 때린다', () => {
    const w = duel(spec('boost')); run(w, .5, castQ)
    expect(w.damageScale(w.f[0])).toBeCloseTo(1 + .22 * 1.1)
  })
  it('광선은 멀리, 폭발은 가까이만 닿는다', () => {
    expect(has(run(duel(spec('beam'), undefined, 11), 3, castQ), 'hit')).toBe(true)
    expect(has(run(duel(spec('nova'), undefined, 11), 3, castQ), 'hit')).toBe(false)
  })
})

describe('회피', () => {
  it('제때 피하면 맞지 않고 보상을 받는다', () => {
    const w = duel(spec('strike'), spec(), 5), hitAt = Math.round((FORMS.strike.cast + .02) / DT)
    const log = run(w, 1, (w, n) => [n === 0 ? { cast: { slot: 0, aim: w.f[1] } } : {}, n === hitAt - 2 ? { dodge: { x: -1, z: 0 } } : {}])
    expect(has(log, 'hit')).toBe(false); expect(has(log, 'perfect')).toBe(true)
    expect(w.f[1].dodgeCd).toBeLessThan(w.f[1].c.stats.dodgeCd * .55)
  })
  it('바로 다시 쓸 수 없다', () => {
    const log = run(duel(), 1.5, (_, n) => [n === 0 || n === 40 ? { dodge: { x: 0, z: 1 } } : {}, {}])
    expect(log.filter(e => e.type === 'dodge')).toHaveLength(1)
  })
})

describe('제약의 대가', () => {
  it('피의 대가는 체력을 깎는다', () => {
    const w = duel(spec('nova', 'wind', ['blood']), undefined, 12); run(w, .1, castQ)
    expect(w.f[0].hp / w.f[0].c.stats.maxHp).toBeCloseTo(.955)
  })
  it('배수진은 체력이 많으면 거부된다', () => {
    const w = duel(spec('nova', 'wind', ['desperate']))
    expect(run(w, 1, castQ)).toContainEqual({ type: 'denied', who: 0, why: 'hp' })
    w.f[0].hp = w.f[0].c.stats.maxHp * .4
    expect(has(run(w, 1, castQ), 'cast')).toBe(true)
  })
  it.each(['nova', 'projectile', 'meteor', 'field', 'counter', 'beam'] as Form[])('빈틈: %s 이(가) 빗나가면 굳는다', form => {
    const log = run(duel(spec(form, 'wind', ['whiff']), undefined, 28), 6, (_, n) => [n ? {} : { cast: { slot: 0, aim: { x: -14, z: 14 } } }, {}])
    expect(log.filter(e => e.type === 'whiff')).toHaveLength(1)
  })
  it('빈틈: 맞히면 굳지 않는다', () => expect(has(run(duel(spec('projectile', 'wind', ['whiff'])), 3, castQ), 'whiff')).toBe(false))
  it('일생일대는 각성해도 다시 쓸 수 없다', () => {
    const w = duel(spec('nova', 'wind', ['once'])); run(w, 1, castQ)
    w.f[0].hp = 100
    const log = run(w, 1, (_, n) => [n === 0 ? { awaken: true } : n === 5 ? { cast: { slot: 0, aim: { x: 0, z: 0 } } } : {}, {}])
    expect(has(log, 'awaken')).toBe(true); expect(log).toContainEqual({ type: 'denied', who: 0, why: 'used' })
  })
  it('탈진은 느려지게 한다', () => {
    const w = duel(spec('nova', 'wind', ['exhaust']), undefined, 12); run(w, .8, castQ)
    expect(w.moveSpeed(w.f[0])).toBeCloseTo(w.f[0].c.stats.move * .65)
  })
})

describe('각성과 등급', () => {
  it('멀쩡할 때는 각성할 수 없고, 한 번만 할 수 있다', () => {
    const w = duel(undefined, undefined, 12)
    expect(has(run(w, .1, () => [{ awaken: true }, {}]), 'awaken')).toBe(false)
    w.f[0].hp = w.f[0].c.stats.maxHp * .3
    expect(run(w, 12, () => [{ awaken: true }, {}]).filter(e => e.type === 'awaken')).toHaveLength(1)
  })
  it('굳은 상태에서도 각성하면 풀려난다', () => {
    const w = duel(); w.f[0].hp = 100; w.f[0].stun = 2; run(w, .05, () => [{ awaken: true }, {}])
    expect(w.f[0].stun).toBe(0)
  })
  it('약자는 더 일찍, 더 강하게 각성한다', () => {
    const w = duel(spec('strike', 'wind', [], 0), spec('strike', 'wind', [], 4))
    expect(w.awakenAt(w.f[0])).toBeCloseTo(.55); expect(w.awakenAt(w.f[1])).toBeCloseTo(.35)
    expect(w.awakenPower(w.f[0])).toBeGreaterThan(w.awakenPower(w.f[1]))
  })
})

describe('속성', () => {
  it('불꽃은 여러 번 맞아도 준 피해의 35%만큼 더 태운다', () => {
    for (const form of ['nova', 'barrage'] as Form[]) {
      const w = duel(spec(form, 'fire')); const log = run(w, 7, castQ)
      const direct = log.reduce((n, e) => n + (e.type === 'hit' ? e.dmg : 0), 0)
      expect(1 - (w.f[1].c.stats.maxHp - w.f[1].hp) / (direct * 1.35)).toBeCloseTo(0, 1)
    }
  })
  it('강철은 시전 중에 맞아도 끊기지 않는다', () => {
    const cast = (el: Element) => {
      const w = duel(spec('beam', el), spec('projectile'), 4)
      return has(run(w, 1.2, (w, n) => [n === 0 ? { cast: { slot: 0, aim: w.f[1] } } : {}, n === 0 ? { cast: { slot: 0, aim: w.f[0] } } : {}]).filter(e => e.type === 'release' && e.who === 0), 'release')
    }
    expect(cast('steel')).toBe(true); expect(cast('wind')).toBe(false)
  })
})

describe('공정함', () => {
  it('거듭 맞아도 영원히 굳어 있지 않는다', () => {
    const w = duel(spec('dash')); let free = 0
    run(w, 8, w => { w.f[0].energy = 100; w.f[0].cds.fill(0); w.f[1].hp = 900; if (w.f[1].stun <= 0) free++; return [{ cast: { slot: 0, aim: { ...w.f[1] } } }, {}] })
    expect(free * DT).toBeGreaterThan(2)
  })
  it('동시에 쓰러지면 무승부다', () => {
    const w = duel(); w.f[0].hp = w.f[1].hp = .001; w.f[0].burn = w.f[1].burn = 50; w.f[0].burnT = w.f[1].burnT = 1
    const log = run(w, .1)
    expect(log).toContainEqual({ type: 'over', winner: null })
  })
  it('벽에 부딪히면 추가 피해를 받고, 밖으로 나가지 않는다', () => {
    const w = duel(spec('nova')); w.f[0].x = 11.5; w.f[1].x = 13.5
    const log = run(w, 1.5, castQ)
    expect(has(log, 'wall')).toBe(true); expect(Math.hypot(w.f[1].x, w.f[1].z)).toBeLessThanOrEqual(15)
  })
  it('시간이 지나면 경기장이 좁아져 반드시 끝난다', () => {
    const w = duel(undefined, undefined, 26); run(w, 150)
    expect(w.over).toBe(true)
  })
  it('같은 입력이면 같은 결과가 나온다', () => {
    const go = () => { const w = duel(spec('beam', 'fire'), spec('dash'), 8); run(w, 6, (w, n) => [n % 40 === 0 ? { cast: { slot: n % 4, aim: w.f[1] } } : {}, { attack: true }]); return [w.f[0].hp, w.f[1].hp, w.f[0].x] }
    expect(go()).toEqual(go())
  })
})
