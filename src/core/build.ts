import {
  AXIS_COST, BODY_LIST, ELEMENTS, ELEMENT_INFO, FEATURE_LIST, FORMS, FORM_LIST, MAX_FEATURES, MAX_VOWS, RANKS, TRAIN_COST, TRAIN_LIST, VOWS,
} from './data'
import { pick, type Rng } from './rng'
import type { CharacterSpec, Compiled, Element, Eyes, Feature, Form, Hair, Outfit, Rank, Skill, SkillSpec, Stats, Vow } from './types'

export const HAIRS: Hair[] = ['spiky', 'long', 'knot', 'puff', 'crest', 'bald']
export const EYES: Eyes[] = ['sharp', 'round', 'calm', 'wild']
export const OUTFITS: Outfit[] = ['gi', 'coat', 'vest']
export const SKINS = ['#ffd9b8', '#f0b98a', '#c98a5b', '#8a5636', '#b9d8c2', '#c3b7e6']
export const HAIR_COLORS = ['#1c1a26', '#f3c321', '#d8382b', '#f4f4f8', '#2f7fd0', '#e573a8', '#3fa06a', '#7a4a2b']
export const CLOTHES = ['#d8382b', '#f0f0f4', '#23212f', '#2458b8', '#f2a51d', '#2f8f63', '#6b3fb0', '#8b5a3c']

export const budgetOf = (r: Rank) => RANKS[r].budget
export const skillCost = (s: SkillSpec) => AXIS_COST[s.power] + AXIS_COST[s.range] + AXIS_COST[s.speed]
export const spent = (c: CharacterSpec) =>
  c.skills.reduce((n, s) => n + skillCost(s), 0) + TRAIN_LIST.reduce((n, k) => n + TRAIN_COST[c.train[k]], 0)
export const isLegal = (c: CharacterSpec) => spent(c) <= budgetOf(c.rank)

export function compileStats(c: CharacterSpec): Stats {
  const { height: h, bulk: b, arm: a, leg: l, head: d } = c.body
  const has = (f: Feature) => c.features.includes(f)
  const radius = .55 * (1 + .16 * h + .18 * b)
  return {
    maxHp: 2100 * (1 + .085 * h + .1 * b) * (1 + .07 * c.train.hp) * (has('wings') ? .94 : 1) * (has('scars') ? .92 : 1),
    radius,
    move: 6.1 * (1 - .04 * h - .07 * b + .09 * l) * (has('armor') ? .91 : 1),
    taken: (1 + .05 * d) * (has('armor') ? .89 : 1),
    meleeTaken: has('cape') ? 1.09 : 1,
    projTaken: has('cape') ? .78 : 1,
    atkDmg: 50 * (1 + .1 * b) * (1 + .08 * c.train.str) * (has('eye') ? .8 : 1) * (has('fist') ? 1.3 : 1),
    atkRange: 1.75 * (1 + .1 * h + .32 * a) + radius,
    atkPeriod: .92 * (1 + .05 * b + .15 * a) / (has('fist') ? .82 : 1),
    dodgeDist: 4.3 * (1 + .1 * l) * (has('wings') ? 1.4 : 1),
    dodgeCd: 4.2 * (has('tail') ? 1.2 : 1),
    stunTaken: (1 + .2 * l - .1 * b) * (has('tail') ? .7 : 1),
    knockTaken: (1 + .15 * l - .2 * b) * (has('tail') ? .7 : 1),
    regen: 8.5 * (1 + .2 * d),
    skillPower: 1 + .05 * c.train.ki,
    dashPower: has('horns') ? 1.25 : 1,
    barragePower: has('fist') ? 1.15 : 1,
    skillRange: has('eye') ? 1.15 : 1,
    castTime: has('horns') ? 1.08 : 1,
    rage: has('scars') ? .28 : 0,
  }
}

export function compileSkill(spec: SkillSpec, slot: number, st: Stats): Skill {
  const f = FORMS[spec.form], ult = slot === 3, boost = spec.form === 'boost'
  // 강화는 상대를 때리지 않으므로 속성의 이득도 대가도 없다.
  const el = boost ? null : spec.element
  const has = (v: Vow) => spec.vows.includes(v)
  const vow = 1 + spec.vows.reduce((n, v) => n + VOWS[v].gain, 0)
  let damage = f.damage * (1 + .15 * spec.power) * vow * st.skillPower * (ult ? 1.6 : 1)
  if (el === 'fire') damage *= .85
  if (el === 'wind') damage *= .95
  if (spec.form === 'dash') damage *= st.dashPower
  if (spec.form === 'barrage') damage *= st.barragePower
  const reach = (has('close') ? .6 : 1) * (el === 'thunder' ? .87 : 1)

  return {
    spec, slot, ult, damage,
    hits: f.hits,
    range: f.range * (1 + .09 * spec.range) * (boost ? 1 : reach * st.skillRange),
    radius: f.radius * (1 + .08 * spec.range) * reach * (ult ? 1.2 : 1) * (spec.form === 'nova' ? st.skillRange : 1),
    cast: (f.cast * (1 - .07 * spec.speed) * (ult ? 1.25 : 1) + (has('charge') ? .4 : 0) + (has('shout') ? .2 : 0))
      * st.castTime * (el === 'thunder' ? .75 : 1) * (el === 'ice' ? 1.12 : 1),
    active: f.active,
    recover: f.recover,
    cooldown: f.cd * (1 - .055 * spec.speed) * (el === 'steel' ? 1.28 : 1) * (ult ? 2.2 : 1),
    energy: Math.round(Math.min(70, (f.energy + .6 * skillCost(spec)) * (ult ? 1.4 : 1))),
    speed: f.speed * (1 + .07 * spec.speed),
    delay: f.delay * (spec.form === 'meteor' ? 1 - .05 * spec.speed : 1),
    stun: f.stun * (ult ? 1.25 : 1),
    knock: f.knock * (el === 'wind' ? 1.7 : 1) * (ult ? 1.2 : 1),
    hpCost: (has('blood') ? .045 : 0) + (el === 'shadow' ? .015 : 0),
  }
}

export function compile(spec: CharacterSpec): Compiled {
  const stats = compileStats(spec)
  return { spec, stats, skills: spec.skills.map((s, i) => compileSkill(s, i, stats)) as Compiled['skills'] }
}

const mk = (name: string, form: Form, element: Element, power: number, range: number, speed: number, vows: Vow[] = []): SkillSpec =>
  ({ name, form, element, power, range, speed, vows })

export function defaultSpec(): CharacterSpec {
  return {
    id: 'me', name: '강무진', epithet: '굶주린 주먹', rank: 1,
    body: { height: 0, bulk: 0, arm: .3, leg: .2, head: .2 },
    features: ['scars'],
    train: { hp: 2, str: 2, ki: 2 },
    look: { hair: 'spiky', eyes: 'sharp', outfit: 'gi', skin: SKINS[0], hairColor: HAIR_COLORS[0], main: CLOTHES[0], accent: CLOTHES[4] },
    skills: [
      mk('작열강권', 'strike', 'fire', 2, 2, 1),
      mk('홍련난무', 'barrage', 'fire', 2, 1, 1),
      mk('전광돌파', 'dash', 'thunder', 1, 2, 2),
      mk('업화천락', 'meteor', 'fire', 4, 1, 0, ['shout']),
    ],
  }
}

export function skillName(rng: Rng, form: Form, element: Element) {
  return pick(rng, ELEMENT_INFO[element].words) + FORMS[form].word
}

const FAMILY = ['강', '백', '흑', '류', '도', '적', '진', '설', '남궁', '황보', '구', '마']
const GIVEN = ['무진', '하랑', '태산', '도깨비', '은호', '라온', '철', '비', '한결', '사월', '가람', '범']
const EPITHET = ['산을 가르는', '웃지 않는', '백 번 쓰러진', '밤을 삼킨', '하늘을 때린', '이름을 버린', '배고픈', '마지막 문의', '번개를 문', '바다를 건넌']

export function randomSpec(rng: Rng, rank: Rank, id = 'random'): CharacterSpec {
  const v = () => Math.round((rng() * 2 - 1) * 10) / 10 || 0
  const main = pick(rng, ELEMENTS)
  const forms = [...FORM_LIST].sort(() => rng() - .5)
  // 공격 수단이 부족한 캐릭터가 나오지 않게 비공격 형태는 하나까지만 넣는다.
  const passive = (f: Form) => f === 'boost' || f === 'counter'
  const chosen: Form[] = [...forms.filter(f => !passive(f)).slice(0, 3)]
  const last = forms.find(f => !chosen.includes(f))!
  chosen.splice(Math.floor(rng() * 3), 0, last)
  if (passive(chosen[3])) [chosen[0], chosen[3]] = [chosen[3], chosen[0]]
  const spec: CharacterSpec = {
    id, rank,
    name: pick(rng, FAMILY) + pick(rng, GIVEN), epithet: pick(rng, EPITHET),
    body: { height: v(), bulk: v(), arm: v(), leg: v(), head: v() },
    features: [...FEATURE_LIST].sort(() => rng() - .5).slice(0, Math.floor(rng() * 3)),
    train: { hp: 0, str: 0, ki: 0 },
    look: {
      hair: pick(rng, HAIRS), eyes: pick(rng, EYES), outfit: pick(rng, OUTFITS),
      skin: pick(rng, SKINS), hairColor: pick(rng, HAIR_COLORS), main: pick(rng, CLOTHES), accent: pick(rng, CLOTHES),
    },
    skills: chosen.map((form, i) => {
      const element = rng() < .65 ? main : pick(rng, ELEMENTS)
      const allowed = [...FORMS[form].vows].filter(x => x !== 'once' || i === 3).sort(() => rng() - .5)
      return mk(skillName(rng, form, element), form, element, 0, 0, 0, allowed.slice(0, Math.floor(rng() * 2.4)))
    }) as CharacterSpec['skills'],
  }
  for (let guard = 0; guard < 400 && spent(spec) < budgetOf(rank); guard++) {
    const trial: CharacterSpec = structuredClone(spec)
    if (rng() < .3) {
      const k = pick(rng, TRAIN_LIST)
      if (trial.train[k] < 8) trial.train[k]++
    } else {
      const s = pick(rng, trial.skills), k = pick(rng, ['power', 'range', 'speed'] as const)
      if (s[k] < 5) s[k]++
    }
    if (isLegal(trial)) { spec.train = trial.train; spec.skills = trial.skills }
  }
  return spec
}

/** 저장소에서 읽은 값을 항상 쓸 수 있는 캐릭터로 고친다. */
export function sanitize(raw: unknown): CharacterSpec {
  const base = defaultSpec()
  const o = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' ? x as Record<string, unknown> : {})
  const num = (x: unknown, lo: number, hi: number, dflt: number) => typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : dflt
  const int = (x: unknown, lo: number, hi: number, dflt: number) => Math.round(num(x, lo, hi, dflt))
  const str = (x: unknown, max: number, dflt: string) => typeof x === 'string' && x.trim() ? x.slice(0, max) : dflt
  const one = <T>(x: unknown, list: readonly T[], dflt: T) => list.includes(x as T) ? x as T : dflt
  const many = <T>(x: unknown, list: readonly T[], max: number) =>
    Array.isArray(x) ? [...new Set(x)].filter(v => list.includes(v as T)).slice(0, max) as T[] : []
  const color = (x: unknown, dflt: string) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : dflt
  const r = o(raw), body = o(r.body), train = o(r.train), look = o(r.look)
  const skills = Array.isArray(r.skills) ? r.skills : []
  const out = structuredClone(base)
  out.id = str(r.id, 40, base.id)
  out.name = str(r.name, 12, base.name)
  out.epithet = typeof r.epithet === 'string' ? r.epithet.slice(0, 16) : base.epithet
  out.rank = int(r.rank, 0, 4, base.rank) as Rank
  for (const k of BODY_LIST) out.body[k] = num(body[k], -1, 1, 0)
  for (const k of TRAIN_LIST) out.train[k] = int(train[k], 0, 8, 0)
  out.features = many(r.features, FEATURE_LIST, MAX_FEATURES)
  out.look = {
    hair: one(look.hair, HAIRS, base.look.hair), eyes: one(look.eyes, EYES, base.look.eyes), outfit: one(look.outfit, OUTFITS, base.look.outfit),
    skin: color(look.skin, base.look.skin), hairColor: color(look.hairColor, base.look.hairColor),
    main: color(look.main, base.look.main), accent: color(look.accent, base.look.accent),
  }
  out.skills = base.skills.map((b, i) => {
    const s = o(skills[i]), form = one(s.form, FORM_LIST, b.form)
    return {
      name: str(s.name, 12, b.name), form, element: one(s.element, ELEMENTS, b.element),
      power: int(s.power, 0, 5, 0), range: int(s.range, 0, 5, 0), speed: int(s.speed, 0, 5, 0),
      vows: many(s.vows, FORMS[form].vows, MAX_VOWS),
    }
  }) as CharacterSpec['skills']
  return out
}
