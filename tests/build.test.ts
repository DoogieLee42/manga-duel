import { describe, expect, it } from 'vitest'
import { budgetOf, compile, compileStats, defaultSpec, isLegal, randomSpec, sanitize, skillCost, spent } from '../src/core/build'
import { beats, BODY_LIST, ELEMENTS, FEATURE_LIST, FORMS, FORM_LIST } from '../src/core/data'
import { RIVALS } from '../src/core/presets'
import { makeRng } from '../src/core/rng'
import type { CharacterSpec, Stats } from '../src/core/types'

/** 클수록 좋은 능력치는 +1, 작을수록 좋은 능력치는 -1 */
const GOOD: Record<keyof Stats, 1 | -1> = {
  maxHp: 1, radius: -1, move: 1, taken: -1, meleeTaken: -1, projTaken: -1, atkDmg: 1, atkRange: 1, atkPeriod: -1,
  dodgeDist: 1, dodgeCd: -1, stunTaken: -1, knockTaken: -1, regen: 1, skillPower: 1, dashPower: 1, barragePower: 1,
  skillRange: 1, castTime: -1, rage: 1,
}
function delta(a: CharacterSpec, b: CharacterSpec) {
  const x = compileStats(a), y = compileStats(b)
  let gain = 0, loss = 0
  for (const k of Object.keys(GOOD) as (keyof Stats)[]) {
    const d = (y[k] - x[k]) * GOOD[k]
    if (d > 1e-9) gain++
    if (d < -1e-9) loss++
  }
  return { gain, loss }
}

describe('트레이드오프', () => {
  it.each(BODY_LIST)('%s: 어느 쪽으로 바꿔도 얻고 잃는다', key => {
    for (const v of [-1, 1]) {
      const s = defaultSpec(); s.body[key] = v
      const d = delta(defaultSpec(), s)
      expect(d.gain).toBeGreaterThan(0)
      expect(d.loss).toBeGreaterThan(0)
    }
  })
  it.each(FEATURE_LIST)('%s: 얻고 잃는다', f => {
    const s = defaultSpec(); s.features = [f]
    const d = delta({ ...defaultSpec(), features: [] }, s)
    expect(d.gain).toBeGreaterThan(0)
    expect(d.loss).toBeGreaterThan(0)
  })
  it.each(FORM_LIST)('%s: 모든 제약이 위력을 올린다', form => {
    const s = defaultSpec(); s.skills[0] = { ...s.skills[0], form, vows: [] }
    const base = compile(s).skills[0].damage
    for (const v of FORMS[form].vows) {
      s.skills[0].vows = [v]
      expect(compile(s).skills[0].damage).toBeGreaterThan(base)
    }
  })
  it('상성은 한 바퀴 돌고 서로 이기는 쌍이 없다', () => {
    for (const a of ELEMENTS) {
      expect(ELEMENTS.filter(b => beats(a, b))).toHaveLength(1)
      for (const b of ELEMENTS) expect(beats(a, b) && beats(b, a)).toBe(false)
    }
  })
})

describe('등급과 포인트', () => {
  it('등급별 포인트', () => expect([0, 1, 2, 3, 4].map(r => budgetOf(r as 0))).toEqual([18, 28, 40, 54, 70]))
  it('강화 단계만큼 포인트를 쓴다', () => {
    const s = defaultSpec().skills[0]
    expect(skillCost({ ...s, power: 0, range: 0, speed: 0 })).toBe(0)
    expect(skillCost({ ...s, power: 5, range: 2, speed: 1 })).toBe(12)
  })
  it('등급을 낮춰 초과하면 대전에 나갈 수 없다', () => {
    const s = randomSpec(makeRng(1), 4)
    expect(isLegal(s)).toBe(true)
    s.rank = 0
    expect(spent(s)).toBeGreaterThan(budgetOf(0))
    expect(isLegal(s)).toBe(false)
  })
  it('무작위 캐릭터는 규칙을 지키고 포인트를 거의 다 쓴다', () => {
    const rng = makeRng(7)
    for (let i = 0; i < 300; i++) {
      const s = randomSpec(rng, (i % 5) as 0)
      expect(isLegal(s)).toBe(true)
      expect(budgetOf(s.rank) - spent(s)).toBeLessThanOrEqual(3)
      expect(sanitize(JSON.parse(JSON.stringify(s)))).toEqual(s)
    }
  })
  it('준비된 라이벌도 같은 규칙을 지킨다', () => {
    for (const r of [defaultSpec(), ...RIVALS]) {
      expect(isLegal(r), r.name).toBe(true)
      expect(sanitize(JSON.parse(JSON.stringify(r)))).toEqual(r)
    }
  })
})

describe('깨진 저장 데이터', () => {
  it.each([null, 3, 'x', [], {}, { skills: [null, {}], body: { arm: 'NaN' }, features: ['없음', 'horns', 'horns'], rank: 99 }])('%j 도 쓸 수 있는 캐릭터가 된다', raw => {
    const s = sanitize(raw)
    expect(s.skills).toHaveLength(4)
    expect(isLegal(s) || spent(s) > budgetOf(s.rank)).toBe(true)
    for (const v of Object.values(compile(s).stats)) expect(Number.isFinite(v)).toBe(true)
  })
  it('쓸 수 없는 제약과 중복 제약은 버린다', () => {
    const raw = JSON.parse(JSON.stringify(defaultSpec()))
    raw.skills[0].form = 'counter'; raw.skills[0].vows = ['close', 'blood', 'blood', 'once', 'whiff']
    expect(sanitize(raw).skills[0].vows).toEqual(['blood', 'once'])
  })
})
