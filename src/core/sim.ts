import { CLASH_TIME, BEATS, DRAW, canPush, clashForce, isFar, lead, press, type Clash } from './clash'
import { beats } from './data'
import type { Compiled, Element, Skill, V2 } from './types'

export const DT = 1 / 60
export const ARENA = 15
export const RING_START = 75
export const RING_END = 105
export const RING_MIN = 4.5
export const AWAKEN_TIME = 9
export const DODGE_TIME = .3
const DODGE_SAFE = .24

export interface Intent {
  move?: V2
  attack?: boolean
  stop?: boolean
  cast?: { slot: number; aim: V2 }
  dodge?: V2
  awaken?: boolean
  /** 격돌 중에 힘을 싣는다 */
  push?: boolean
}

export type Act =
  | { kind: 'attack'; t: number; windup: number; total: number; hit: boolean }
  | { kind: 'dodge'; t: number; dx: number; dz: number; rewarded: boolean }
  | { kind: 'skill'; t: number; skill: Skill; aim: V2; dx: number; dz: number; phase: 'cast' | 'active' | 'recover'; tick: number; landed: boolean; triggered: boolean; traveled: number; power: number; weak: number }

type SkillAct = Extract<Act, { kind: 'skill' }>
const MELEE = new Set(['barrage', 'strike', 'dash', 'nova'])

export interface Fighter {
  id: 0 | 1
  c: Compiled
  x: number; z: number; px: number; pz: number
  vx: number; vz: number
  face: number
  kx: number; kz: number
  hp: number; energy: number
  cds: number[]; used: boolean[]
  dodgeCd: number; atkCd: number
  moveTo: V2 | null; chase: boolean
  act: Act | null
  buffer: { intent: Intent; t: number } | null
  stun: number; fatigue: number; fatigueT: number
  slow: number; slowT: number
  burn: number; burnT: number
  exhaustT: number
  boost: number; boostT: number; boostMax: number
  awakenT: number; awakened: boolean
  wallHit: boolean
  dealt: number; landedHits: number
}

export interface Projectile { id: number; owner: 0 | 1; skill: Skill; power: number; x: number; z: number; px: number; pz: number; dx: number; dz: number; dist: number }
export interface Zone { id: number; owner: 0 | 1; skill: Skill; power: number; kind: 'meteor' | 'field'; x: number; z: number; t: number; dur: number; tick: number; landed: boolean }
export interface Rock { id: number; x: number; z: number; r: number; hp: number }

export type GameEvent =
  | { type: 'cast'; who: 0 | 1; skill: Skill }
  | { type: 'release'; who: 0 | 1; skill: Skill; x: number; z: number; dx: number; dz: number }
  | { type: 'swing'; who: 0 | 1 }
  | { type: 'hit'; who: 0 | 1; by: 0 | 1; dmg: number; heavy: number; element: Element | null; x: number; z: number; dx: number; dz: number; matchup: number; form: string | null }
  | { type: 'land'; skill: Skill; x: number; z: number; owner: 0 | 1 }
  | { type: 'fizzle'; x: number; z: number; element: Element }
  | { type: 'dodge'; who: 0 | 1 }
  | { type: 'perfect'; who: 0 | 1 }
  | { type: 'counter'; who: 0 | 1 }
  | { type: 'whiff'; who: 0 | 1 }
  | { type: 'boost'; who: 0 | 1; element: Element }
  | { type: 'awaken'; who: 0 | 1 }
  | { type: 'wall'; who: 0 | 1; x: number; z: number }
  | { type: 'rock'; id: number; x: number; z: number; r: number }
  | { type: 'denied'; who: 0 | 1; why: 'cd' | 'energy' | 'hp' | 'used' | 'awaken' }
  | { type: 'clash'; first: 0 | 1; x: number; z: number }
  | { type: 'push'; who: 0 | 1; q: number }
  | { type: 'clashEnd'; winner: 0 | 1 | null; x: number; z: number; margin: number }
  | { type: 'trade'; winner: 0 | 1 | null; x: number; z: number; a: Element; b: Element }
  | { type: 'ring' }
  | { type: 'over'; winner: 0 | 1 | null }

export const dist = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.z - b.z)
export const norm = (x: number, z: number): V2 => { const l = Math.hypot(x, z); return l > 1e-6 ? { x: x / l, z: z / l } : { x: 0, z: 1 } }
/** 점 p 에서 선분 a→a+d*len 까지의 거리 */
export function segDist(p: V2, a: V2, dx: number, dz: number, len: number) {
  const t = Math.max(0, Math.min(len, (p.x - a.x) * dx + (p.z - a.z) * dz))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}
export const CONE = Math.cos(.78)
export function inCone(p: V2, a: V2, dx: number, dz: number, range: number, pad: number) {
  const d = dist(p, a)
  if (d > range + pad) return false
  if (d < pad + .4) return true
  return ((p.x - a.x) * dx + (p.z - a.z) * dz) / d > CONE
}

function makeFighter(id: 0 | 1, c: Compiled): Fighter {
  const x = id === 0 ? -6 : 6
  return {
    id, c, x, z: 0, px: x, pz: 0, vx: 0, vz: 0, face: id === 0 ? Math.PI / 2 : -Math.PI / 2, kx: 0, kz: 0,
    hp: c.stats.maxHp, energy: 100, cds: [0, 0, 0, 0], used: [false, false, false, false], dodgeCd: 0, atkCd: 0,
    moveTo: null, chase: false, act: null, buffer: null, stun: 0, fatigue: 0, fatigueT: 0, slow: 0, slowT: 0, burn: 0, burnT: 0,
    exhaustT: 0, boost: 0, boostT: 0, boostMax: 0, awakenT: 0, awakened: false, wallHit: false, dealt: 0, landedHits: 0,
  }
}

export class World {
  time = 0
  ring = ARENA
  f: [Fighter, Fighter]
  projectiles: Projectile[] = []
  zones: Zone[] = []
  rocks: Rock[] = []
  events: GameEvent[] = []
  over = false
  winner: 0 | 1 | null = null
  clash: Clash | null = null
  clashes = 0
  private nextId = 1

  constructor(a: Compiled, b: Compiled) {
    this.f = [makeFighter(0, a), makeFighter(1, b)]
    const spots = [[0, 7.5, 1.15], [0, -7.5, 1.15], [-9.4, 6.4, .95], [9.4, -6.4, .95], [-9.4, -6.4, .8], [9.4, 6.4, .8]]
    this.rocks = spots.map(([x, z, r]) => ({ id: this.nextId++, x, z, r, hp: 130 }))
  }

  foe(f: Fighter) { return this.f[1 - f.id] }

  /** 등급이 낮을수록 더 이른 체력에서 각성할 수 있다. */
  awakenAt(f: Fighter) { return .35 + .05 * this.gap(f) }
  awakenPower(f: Fighter) { return .25 + .07 * this.gap(f) }
  gap(f: Fighter) { return Math.max(0, this.foe(f).c.spec.rank - f.c.spec.rank) }
  canAwaken(f: Fighter) { return !f.awakened && f.hp > 0 && f.hp / f.c.stats.maxHp <= this.awakenAt(f) }

  damageScale(f: Fighter) {
    const lost = 1 - f.hp / f.c.stats.maxHp
    return (1 + f.c.stats.rage * lost) * (f.awakenT > 0 ? 1 + this.awakenPower(f) : 1) * (f.boostT > 0 ? 1 + f.boost : 1)
  }
  moveSpeed(f: Fighter) {
    return f.c.stats.move * (f.slowT > 0 ? 1 - f.slow : 1) * (f.exhaustT > 0 ? .65 : 1) * (f.awakenT > 0 ? 1.18 : 1) * (f.boostT > 0 ? 1.18 : 1)
  }

  blocked(f: Fighter, slot: number): 'cd' | 'energy' | 'hp' | 'used' | null {
    const s = f.c.skills[slot]
    if (f.used[slot]) return 'used'
    if (f.cds[slot] > 0) return 'cd'
    if (f.energy < s.energy) return 'energy'
    if (s.spec.vows.includes('desperate') && f.hp / f.c.stats.maxHp > .5) return 'hp'
    if (s.hpCost > 0 && f.hp <= f.c.stats.maxHp * s.hpCost) return 'hp'
    return null
  }

  step(intents: [Intent, Intent]) {
    this.events = []
    if (this.over) return
    // 격돌하는 동안 나머지 세상은 멈춘다.
    if (this.clash) { this.tickClash(this.clash, intents); this.checkOver(); return }
    this.time += DT
    if (this.time >= RING_START) {
      if (this.time - DT < RING_START) this.events.push({ type: 'ring' })
      const k = Math.min(1, (this.time - RING_START) / (RING_END - RING_START))
      this.ring = ARENA + (RING_MIN - ARENA) * k
    }
    for (const f of this.f) { f.px = f.x; f.pz = f.z }
    for (const f of this.f) this.command(f, intents[f.id])
    for (const f of this.f) { this.tickFighter(f); if (this.clash) return }
    this.meetIncoming(); if (this.clash) return
    this.separate()
    for (const f of this.f) this.collide(f)
    this.tickProjectiles()
    this.tickZones()
    for (const f of this.f) { f.vx = (f.x - f.px) / DT; f.vz = (f.z - f.pz) / DT }
    this.checkOver()
  }

  private checkOver() {
    const dead = this.f.map(f => f.hp <= 0)
    if (dead[0] || dead[1]) {
      this.over = true
      this.winner = dead[0] && dead[1] ? null : dead[0] ? 1 : 0
      this.events.push({ type: 'over', winner: this.winner })
    }
  }

  private command(f: Fighter, i: Intent) {
    if (i.awaken) this.awaken(f)
    if (i.stop) { f.moveTo = null; f.chase = false }
    if (i.move) {
      f.moveTo = { ...i.move }; f.chase = false
      if (f.act?.kind === 'attack') {
        // 때리기 전에 움직이면 공격이 취소되고, 때린 뒤라면 후딜만 사라진다.
        if (!f.act.hit) f.atkCd = 0
        f.act = null
      }
    }
    if (i.attack) { f.chase = true; f.moveTo = null }
    if (i.dodge && !this.tryDodge(f, i.dodge)) f.buffer = { intent: { dodge: i.dodge }, t: .2 }
    if (i.cast) {
      const why = this.blocked(f, i.cast.slot)
      if (why && !(why === 'cd' && f.cds[i.cast.slot] < .25)) this.events.push({ type: 'denied', who: f.id, why })
      else if (!this.tryCast(f, i.cast.slot, i.cast.aim)) f.buffer = { intent: { cast: i.cast }, t: .3 }
    }
    if (f.buffer) {
      f.buffer.t -= DT
      const b = f.buffer.intent
      if (b.dodge ? this.tryDodge(f, b.dodge) : b.cast && this.tryCast(f, b.cast.slot, b.cast.aim)) f.buffer = null
      else if (f.buffer.t <= 0) f.buffer = null
    }
  }

  private awaken(f: Fighter) {
    if (!this.canAwaken(f)) {
      if (!f.awakened) this.events.push({ type: 'denied', who: f.id, why: 'awaken' })
      return
    }
    f.awakened = true
    f.awakenT = AWAKEN_TIME
    if (this.clash) {
      f.energy = 100; f.cds = f.cds.map(() => 0); f.dodgeCd = 0; f.slowT = f.burnT = f.exhaustT = 0
      this.clash.hold = .6; this.weigh(this.clash)
      this.events.push({ type: 'awaken', who: f.id })
      return
    }
    f.stun = 0; f.slowT = 0; f.burnT = 0; f.exhaustT = 0; f.kx = f.kz = 0
    f.act = null
    f.energy = 100
    f.cds = f.cds.map(() => 0)
    f.dodgeCd = 0
    const e = this.foe(f)
    if (dist(f, e) < 5) {
      const d = norm(e.x - f.x, e.z - f.z)
      this.applyStun(e, .35)
      this.push(e, d.x, d.z, 16)
    }
    this.events.push({ type: 'awaken', who: f.id })
  }

  private tryDodge(f: Fighter, dir: V2) {
    if (f.dodgeCd > 0 || f.stun > 0 || f.act?.kind === 'dodge') return false
    if (f.act?.kind === 'skill' && f.act.phase !== 'recover') return false
    const d = norm(dir.x, dir.z)
    f.act = { kind: 'dodge', t: 0, dx: d.x, dz: d.z, rewarded: false }
    f.dodgeCd = f.c.stats.dodgeCd
    f.face = Math.atan2(d.x, d.z)
    f.moveTo = null
    this.events.push({ type: 'dodge', who: f.id })
    return true
  }

  private tryCast(f: Fighter, slot: number, aim: V2) {
    if (f.stun > 0 || this.blocked(f, slot)) return false
    if (f.act?.kind === 'dodge' || (f.act?.kind === 'skill' && f.act.phase !== 'recover')) return false
    const s = f.c.skills[slot]
    const d = Math.hypot(aim.x - f.x, aim.z - f.z) < .05 ? { x: Math.sin(f.face), z: Math.cos(f.face) } : norm(aim.x - f.x, aim.z - f.z)
    const reach = Math.min(dist(aim, f), s.range)
    f.energy -= s.energy
    f.cds[slot] = s.cooldown
    if (s.spec.vows.includes('once')) f.used[slot] = true
    if (s.hpCost) f.hp = Math.max(1, f.hp - f.c.stats.maxHp * s.hpCost)
    f.face = Math.atan2(d.x, d.z)
    f.act = {
      kind: 'skill', t: 0, skill: s, aim: { x: f.x + d.x * reach, z: f.z + d.z * reach }, dx: d.x, dz: d.z,
      phase: 'cast', tick: 0, landed: false, triggered: false, traveled: 0, power: 1, weak: 1,
    }
    this.events.push({ type: 'cast', who: f.id, skill: s })
    return true
  }

  private tickFighter(f: Fighter) {
    const st = f.c.stats
    for (let i = 0; i < 4; i++) f.cds[i] = Math.max(0, f.cds[i] - DT)
    for (const k of ['dodgeCd', 'atkCd', 'slowT', 'exhaustT', 'boostT', 'awakenT'] as const) f[k] = Math.max(0, f[k] - DT)
    f.energy = Math.min(100, f.energy + st.regen * (f.awakenT > 0 ? 1.8 : 1) * DT)
    if (f.fatigueT > 0) f.fatigueT -= DT; else f.fatigue = Math.max(0, f.fatigue - DT * 1.5)
    if (f.burnT > 0) { f.burnT -= DT; this.chip(f, f.burn * DT) }
    if (Math.hypot(f.x, f.z) > this.ring + .1) this.chip(f, st.maxHp * .05 * DT)

    const k = Math.hypot(f.kx, f.kz)
    if (k > .3) {
      f.x += f.kx * DT; f.z += f.kz * DT
      const drop = Math.max(0, k - 34 * DT) / k * .985
      f.kx *= drop; f.kz *= drop
    } else { f.kx = f.kz = 0; f.wallHit = false }

    if (f.stun > 0) { f.stun -= DT; return }
    if (f.act) this.tickAct(f, f.act)
    else this.locomote(f)
  }

  private locomote(f: Fighter) {
    const e = this.foe(f)
    if (f.chase) {
      const reach = f.c.stats.atkRange + e.c.stats.radius
      if (dist(f, e) <= reach) {
        f.face = Math.atan2(e.x - f.x, e.z - f.z)
        if (f.atkCd <= 0) {
          const total = f.c.stats.atkPeriod / (f.boostT > 0 ? 1 + f.boost * .6 : 1) / (f.awakenT > 0 ? 1.25 : 1)
          f.act = { kind: 'attack', t: 0, windup: total * .28, total: total * .55, hit: false }
          f.atkCd = total
          this.events.push({ type: 'swing', who: f.id })
        }
        return
      }
      this.walk(f, e.x, e.z)
    } else if (f.moveTo) {
      if (dist(f, f.moveTo) < .08) f.moveTo = null
      else this.walk(f, f.moveTo.x, f.moveTo.z)
    }
  }

  private walk(f: Fighter, x: number, z: number) {
    let d = norm(x - f.x, z - f.z)
    const gap = Math.hypot(x - f.x, z - f.z)
    // 바로 앞의 바위는 옆으로 돌아간다.
    for (const r of this.rocks) {
      const need = r.r + f.c.stats.radius + .12
      const ox = r.x - f.x, oz = r.z - f.z
      const along = ox * d.x + oz * d.z
      if (along <= 0 || along > Math.min(gap, need + 1.1)) continue
      const side = ox * d.z - oz * d.x
      if (Math.abs(side) >= need) continue
      const s = side > 0 ? -1 : 1
      d = norm(d.x * .35 + s * d.z, d.z * .35 - s * d.x)
      break
    }
    const v = Math.min(this.moveSpeed(f) * DT, gap)
    f.x += d.x * v; f.z += d.z * v
    f.face = Math.atan2(d.x, d.z)
  }

  private tickAct(f: Fighter, a: Act) {
    a.t += DT
    const e = this.foe(f)
    if (a.kind === 'dodge') {
      const v = f.c.stats.dodgeDist / DODGE_TIME
      f.x += a.dx * v * DT; f.z += a.dz * v * DT
      if (a.t >= DODGE_TIME) f.act = null
      return
    }
    if (a.kind === 'attack') {
      if (!a.hit && a.t >= a.windup) {
        a.hit = true
        if (dist(f, e) <= f.c.stats.atkRange + e.c.stats.radius + .7) {
          const d = norm(e.x - f.x, e.z - f.z)
          this.hit(f, e, f.c.stats.atkDmg * this.damageScale(f), { dx: d.x, dz: d.z, stun: .1, knock: 2.2, heavy: 0, element: null, melee: true, form: null })
        }
      }
      if (a.t >= a.total) f.act = null
      return
    }
    this.tickSkill(f, e, a)
  }

  private tickSkill(f: Fighter, e: Fighter, a: Extract<Act, { kind: 'skill' }>) {
    const s = a.skill, form = s.spec.form
    if (a.phase === 'cast') {
      if (a.t < s.cast) return
      if (s.ult && this.meet(f, e, a)) return
      if (this.trade(f, e, a)) return
      a.phase = 'active'; a.t = 0
      a.power = this.damageScale(f) * a.weak
      this.events.push({ type: 'release', who: f.id, skill: s, x: form === 'meteor' || form === 'field' ? a.aim.x : f.x, z: form === 'meteor' || form === 'field' ? a.aim.z : f.z, dx: a.dx, dz: a.dz })
      if (form === 'projectile') this.projectiles.push({ id: this.nextId++, owner: f.id, skill: s, power: a.power, x: f.x + a.dx * .6, z: f.z + a.dz * .6, px: f.x, pz: f.z, dx: a.dx, dz: a.dz, dist: 0 })
      if (form === 'meteor' || form === 'field') this.zones.push({ id: this.nextId++, owner: f.id, skill: s, power: a.power, kind: form, x: a.aim.x, z: a.aim.z, t: 0, dur: s.delay, tick: 0, landed: false })
      if (form === 'boost') {
        f.boost = s.damage; f.boostT = f.boostMax = s.range
        this.events.push({ type: 'boost', who: f.id, element: s.spec.element })
      }
      if (form === 'nova') {
        if (dist(f, e) <= s.radius + e.c.stats.radius) a.landed = this.skillHit(f, e, s, a.power, f, 1)
        for (const r of this.rocks) if (dist(f, r) <= s.radius + r.r) this.hurtRock(r, s.damage)
      }
      return
    }
    if (a.phase === 'active') {
      if (form === 'barrage') {
        f.x += a.dx * 2.4 * DT; f.z += a.dz * 2.4 * DT
        while (a.tick < s.hits && a.t >= (a.tick + .5) * s.active / s.hits) {
          a.tick++
          if (inCone(e, f, a.dx, a.dz, s.range, e.c.stats.radius)) a.landed = this.skillHit(f, e, s, a.power / s.hits, f, a.tick === s.hits ? 1 : .15) || a.landed
          for (const r of this.rocks) if (inCone(r, f, a.dx, a.dz, s.range, r.r)) this.hurtRock(r, s.damage / s.hits)
        }
      } else if (form === 'strike') {
        const len = s.range * Math.min(1, a.t / s.active)
        if (!a.landed && segDist(e, f, a.dx, a.dz, len) <= s.radius + e.c.stats.radius) a.landed = this.skillHit(f, e, s, a.power, f, 1)
        if (a.tick === 0) for (const r of this.rocks) if (segDist(r, f, a.dx, a.dz, len) <= s.radius + r.r) { this.hurtRock(r, s.damage); a.tick = 1 }
      } else if (form === 'dash') {
        const v = s.speed * DT
        f.x += a.dx * v; f.z += a.dz * v; a.traveled += v
        for (const r of this.rocks) if (dist(f, r) <= f.c.stats.radius + r.r + .1) this.hurtRock(r, 999)
        if (!a.landed && dist(f, e) <= s.radius + e.c.stats.radius) {
          a.landed = this.skillHit(f, e, s, a.power, f, 1)
          if (a.landed) a.traveled = Math.max(a.traveled, s.range - .8)
        }
        if (a.traveled < s.range && Math.hypot(f.x, f.z) < ARENA - f.c.stats.radius) return
        a.t = 99
      } else if (form === 'beam') {
        while (a.tick < s.hits && a.t >= (a.tick + .3) * s.active / s.hits) {
          a.tick++
          if (segDist(e, f, a.dx, a.dz, s.range) <= s.radius + e.c.stats.radius) a.landed = this.skillHit(f, e, s, a.power / s.hits, f, a.tick === s.hits ? 1 : .2, true) || a.landed
          for (const r of this.rocks) if (segDist(r, f, a.dx, a.dz, s.range) <= s.radius + r.r) this.hurtRock(r, s.damage / s.hits)
        }
      }
      if (a.t < s.active) return
      a.phase = 'recover'; a.t = 0
      if (s.spec.vows.includes('exhaust')) f.exhaustT = 3
      const pending = form === 'projectile' || form === 'meteor' || form === 'field' || form === 'boost'
      if (!pending) this.resolve(f, s, form === 'counter' ? a.triggered : a.landed)
      return
    }
    if (a.t >= s.recover) f.act = null
  }

  /** 지금 자리에서 이 기술이 상대에게 닿는가 */
  private reaches(f: Fighter, a: SkillAct, e: Fighter) {
    const s = a.skill, r = e.c.stats.radius
    switch (s.spec.form) {
      case 'barrage': return inCone(e, f, a.dx, a.dz, s.range, r)
      case 'nova': return dist(f, e) <= s.radius + r
      case 'meteor': return dist(a.aim, e) <= s.radius + r
      default: return segDist(e, f, a.dx, a.dz, s.range) <= s.radius + r + .3
    }
  }
  /** 상대 쪽을 겨누고 필살기를 준비하는 중인가 */
  private bracing(f: Fighter, e: Fighter): SkillAct | null {
    const a = f.act
    if (a?.kind !== 'skill' || a.phase !== 'cast' || !a.skill.ult || !canPush(a.skill)) return null
    const d = norm(e.x - f.x, e.z - f.z)
    return a.dx * d.x + a.dz * d.z > .6 ? a : null
  }
  /** 상대가 나를 겨눈 필살기를 준비하고 있고, 나도 필살기로 맞설 수 있는가 */
  canMeet(f: Fighter) {
    const e = this.foe(f), a = this.bracing(e, f), ult = f.c.skills.findIndex(s => s.ult)
    return !!a && !this.clash && canPush(f.c.skills[ult]) && f.stun <= 0 && !this.blocked(f, ult) && f.act?.kind !== 'dodge' && !(f.act?.kind === 'skill' && f.act.phase !== 'recover') && this.reaches(e, a, f)
  }

  /** 필살기가 터지는 순간 상대도 나를 향해 필살기를 준비하고 있으면 격돌한다. */
  private meet(f: Fighter, e: Fighter, a: SkillAct) {
    const b = this.bracing(e, f)
    if (!b || !canPush(a.skill) || !this.reaches(f, a, e)) return false
    this.startClash(f.id, a.skill, b.skill); return true
  }
  /** 이미 날아오는 필살기를 필살기로 받아내는 경우 */
  private meetIncoming() {
    for (const f of this.f) {
      const e = this.foe(f), a = this.bracing(f, e)
      if (!a || e.stun > 0) continue
      const p = this.projectiles.find(q => q.owner === e.id && q.skill.ult && dist(q, f) < q.skill.radius + f.c.stats.radius + 1.3)
      const z = this.zones.find(q => q.owner === e.id && q.skill.ult && q.kind === 'meteor' && q.dur - q.t < .3 && dist(q, f) <= q.skill.radius + f.c.stats.radius)
      if (!p && !z) continue
      this.zones = this.zones.filter(q => q !== z)
      this.startClash(e.id, (p ?? z)!.skill, a.skill); return
    }
  }
  private startClash(first: 0 | 1, sf: Skill, se: Skill) {
    const [a, b] = this.f, sa = first === 0 ? sf : se, sb = first === 0 ? se : sf, d = norm(b.x - a.x, b.z - a.z), gap = dist(a, b)
    const want = isFar(sa) && isFar(sb) ? Math.min(8, Math.max(5, gap)) : 3.4, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, room = ARENA - 1.2 - want / 2, l = Math.hypot(mx, mz), k = l > room ? room / l : 1
    const blank = (skill: Skill) => ({ skill, force: 1, marks: BEATS.map(() => null), spill: 0 })
    this.clash = { t: 0, hold: 0, dx: d.x, dz: d.z, from: [a.x, a.z, b.x, b.z], to: [mx * k - d.x * want / 2, mz * k - d.z * want / 2, mx * k + d.x * want / 2, mz * k + d.z * want / 2], side: [blank(sa), blank(sb)] }
    this.weigh(this.clash); this.clashes++
    for (const f of this.f) { f.act = null; f.stun = 0; f.kx = f.kz = 0; f.vx = f.vz = 0; f.moveTo = null; f.buffer = null; f.px = f.x; f.pz = f.z; f.face = Math.atan2(f.id ? -d.x : d.x, f.id ? -d.z : d.z) }
    // 충격이 날아다니던 것과 두 사람 사이의 바위를 쓸어버린다.
    for (const p of this.projectiles) if (!p.skill.ult) this.events.push({ type: 'fizzle', x: p.x, z: p.z, element: p.skill.spec.element })
    this.projectiles = []
    const c = this.clash
    for (const r of [...this.rocks]) if (segDist(r, { x: c.to[0], z: c.to[1] }, d.x, d.z, want) < r.r + .9) this.hurtRock(r, 999)
    this.events.push({ type: 'clash', first, x: mx * k, z: mz * k })
  }
  private weigh(c: Clash) {
    this.f.forEach((f, i) => { const s = c.side[i]; s.force = clashForce(s.skill, this.damageScale(f), c.side[1 - i].skill, f.hp / f.c.stats.maxHp, f.energy) })
  }
  private tickClash(c: Clash, intents: [Intent, Intent]) {
    const k = Math.min(1, c.t / .3), q = 1 - (1 - k) ** 3
    this.f.forEach((f, i) => { f.px = f.x; f.pz = f.z; f.x = c.from[i * 2] + (c.to[i * 2] - c.from[i * 2]) * q; f.z = c.from[i * 2 + 1] + (c.to[i * 2 + 1] - c.from[i * 2 + 1]) * q })
    if (c.hold > 0) { c.hold -= DT; return }
    c.t += DT
    for (const f of this.f) {
      const i = intents[f.id]
      if (i.awaken && c.t < BEATS[3] && this.canAwaken(f)) { this.awaken(f); return }
      if (i.push) this.events.push({ type: 'push', who: f.id, q: press(c, f.id) })
    }
    if (c.t >= CLASH_TIME) this.settle(c)
  }
  private settle(c: Clash) {
    const l = lead(c), margin = Math.min(1, Math.abs(l)), winner = margin < DRAW ? null : l > 0 ? 0 : 1, x = (c.to[0] + c.to[2]) / 2, z = (c.to[1] + c.to[3]) / 2
    const force = [0, 1].map(i => c.side[i].skill.damage * this.damageScale(this.f[i]))
    this.clash = null
    this.events.push({ type: 'clashEnd', winner, x, z, margin })
    for (const f of this.f) { f.vx = f.vz = 0; f.px = f.x; f.pz = f.z; if (c.side[f.id].skill.spec.vows.includes('exhaust')) f.exhaustT = 3 }
    const blow = (by: 0 | 1, k: number, heavy: number) => {
      const s = c.side[by].skill, g = by ? -1 : 1
      this.hit(this.f[by], this.f[1 - by], force[by] * k, { dx: c.dx * g, dz: c.dz * g, stun: heavy === 2 ? .9 : .4, knock: heavy === 2 ? Math.max(19, s.knock * 1.3) : 13, heavy, element: s.spec.element, melee: false, form: 'clash', noCounter: true })
    }
    if (winner === null) { blow(0, .3, 1); blow(1, .3, 1); return }
    const w = this.f[winner], g = winner ? -1 : 1
    blow(winner, .9 + .4 * margin, 2)
    w.energy = Math.min(100, w.energy + 15)
    w.act = { kind: 'skill', t: 0, skill: c.side[winner].skill, aim: { x, z }, dx: c.dx * g, dz: c.dz * g, phase: 'recover', tick: 0, landed: true, triggered: false, traveled: 0, power: 1, weak: 1 }
  }

  /** 몸으로 치는 기술끼리 부딪히면 센 쪽이 뚫고 나가고, 비슷하면 서로 튕겨 나간다. */
  private trade(f: Fighter, e: Fighter, a: SkillAct) {
    const b = e.act
    if (b?.kind !== 'skill' || !MELEE.has(a.skill.spec.form) || !MELEE.has(b.skill.spec.form) || b.landed) return false
    if (!(b.phase === 'active' || (b.phase === 'cast' && b.skill.cast - b.t < .22)) || !this.reaches(f, a, e) || !this.reaches(e, b, f)) return false
    const el = [a.skill.spec.element, b.skill.spec.element] as const, tilt = beats(el[0], el[1]) ? 1.15 : beats(el[1], el[0]) ? .87 : 1
    const ratio = a.skill.damage * a.weak * this.damageScale(f) * tilt / (b.skill.damage * b.weak * this.damageScale(e)), d = norm(e.x - f.x, e.z - f.z), x = (f.x + e.x) / 2, z = (f.z + e.z) / 2
    const out = (who: 0 | 1 | null) => this.events.push({ type: 'trade', winner: who, x, z, a: f.id ? el[1] : el[0], b: f.id ? el[0] : el[1] })
    const lose = (l: Fighter, slot: number, s: number) => { l.act = null; this.applyStun(l, .2); this.push(l, d.x * s, d.z * s, 9); l.energy = Math.min(100, l.energy + 10); l.cds[slot] *= .6 }
    if (ratio > 1.35) { lose(e, b.skill.slot, 1); a.weak *= .7; out(f.id); return false }
    lose(f, a.skill.slot, -1)
    if (ratio < 1 / 1.35) { b.weak *= .7; b.power *= .7; out(e.id) } else { lose(e, b.skill.slot, 1); out(null) }
    return true
  }

  /** 기술의 명중 여부가 확정됐을 때 '빈틈' 제약을 처리한다. */
  private resolve(f: Fighter, s: Skill, landed: boolean) {
    if (landed || !s.spec.vows.includes('whiff')) return
    f.act = null
    f.stun = Math.max(f.stun, .8)
    this.events.push({ type: 'whiff', who: f.id })
  }

  private skillHit(f: Fighter, e: Fighter, s: Skill, power: number, from: V2, force: number, ranged = false) {
    const d = norm(e.x - from.x, e.z - from.z)
    return this.hit(f, e, s.damage * power, {
      dx: d.x, dz: d.z, stun: force < 1 ? .16 : s.stun, knock: s.knock * force, element: s.spec.element,
      heavy: force < 1 ? 0 : s.ult ? 2 : 1, melee: !ranged && s.spec.form !== 'meteor' && s.spec.form !== 'field', ranged, form: s.spec.form,
    })
  }

  private hit(f: Fighter, e: Fighter, raw: number, o: { dx: number; dz: number; stun: number; knock: number; heavy: number; element: Element | null; melee: boolean; ranged?: boolean; form: string | null; noCounter?: boolean }): boolean {
    if (e.act?.kind === 'dodge' && e.act.t <= DODGE_SAFE) {
      if (!e.act.rewarded) {
        e.act.rewarded = true
        e.dodgeCd *= .5
        e.energy = Math.min(100, e.energy + 12)
        this.events.push({ type: 'perfect', who: e.id })
      }
      return false
    }
    const guard = e.act?.kind === 'skill' && e.act.skill.spec.form === 'counter' && e.act.phase === 'active' ? e.act : null
    if (guard && !o.noCounter && o.form !== 'field') {
      if (!guard.triggered) {
        guard.triggered = true
        this.events.push({ type: 'counter', who: e.id })
        if (dist(e, f) <= guard.skill.range + f.c.stats.radius) {
          const d = norm(f.x - e.x, f.z - e.z), s = guard.skill
          e.face = Math.atan2(d.x, d.z)
          this.hit(e, f, s.damage * guard.power, { dx: d.x, dz: d.z, stun: s.stun, knock: s.knock, heavy: s.ult ? 2 : 1, element: s.spec.element, melee: true, form: 'counter', noCounter: true })
        }
      }
      return false
    }
    const st = e.c.stats
    const body = o.element ? e.c.skills[0].spec.element : null
    const matchup = o.element && body ? (beats(o.element, body) ? 1.15 : beats(body, o.element) ? .9 : 1) : 1
    const dmg = raw * st.taken * matchup * (o.ranged ? st.projTaken : o.melee ? st.meleeTaken : 1)
    e.hp = Math.max(0, e.hp - dmg)
    f.dealt += dmg; f.landedHits++
    if (o.element === 'fire') { e.burn = (e.burn * Math.max(0, e.burnT) + dmg * .35) / 3; e.burnT = 3 }
    if (o.element === 'ice') { e.slow = .35; e.slowT = 1.5 }
    if (o.element === 'shadow') f.hp = Math.min(f.c.stats.maxHp, f.hp + dmg * .26)
    const firm = e.act?.kind === 'skill' && e.act.skill.spec.element === 'steel' && e.act.phase !== 'recover'
    if (!firm && (o.stun > .12 || !e.act)) {
      this.applyStun(e, o.stun)
      this.push(e, o.dx, o.dz, o.knock)
    }
    this.events.push({ type: 'hit', who: e.id, by: f.id, dmg, heavy: o.heavy, element: o.element, x: e.x, z: e.z, dx: o.dx, dz: o.dz, matchup, form: o.form })
    return true
  }

  /** 짧은 시간에 거듭 굳을수록 경직이 줄어든다. */
  private applyStun(e: Fighter, t: number) {
    const real = t * e.c.stats.stunTaken * Math.max(.15, 1 - e.fatigue)
    if (real < .03) return
    e.stun = Math.max(e.stun, real)
    e.fatigue = Math.min(1, e.fatigue + t * .55)
    e.fatigueT = 1.6
    e.act = null
  }
  private push(e: Fighter, dx: number, dz: number, v: number) {
    const s = v * e.c.stats.knockTaken
    if (s < Math.hypot(e.kx, e.kz) * .6) return
    e.kx = dx * s; e.kz = dz * s
  }
  /** 화상이나 경기장 밖 피해처럼 경직이 없는 피해 */
  private chip(f: Fighter, dmg: number) { f.hp = Math.max(0, f.hp - dmg) }

  private hurtRock(r: Rock, dmg: number) {
    r.hp -= dmg
    if (r.hp > 0) return
    this.rocks = this.rocks.filter(q => q !== r)
    this.events.push({ type: 'rock', id: r.id, x: r.x, z: r.z, r: r.r })
  }

  private separate() {
    const [a, b] = this.f
    if (a.act?.kind === 'dodge' || b.act?.kind === 'dodge') return
    const need = a.c.stats.radius + b.c.stats.radius, d = dist(a, b)
    if (d >= need) return
    const n = norm(b.x - a.x, b.z - a.z), p = (need - d) / 2
    a.x -= n.x * p; a.z -= n.z * p; b.x += n.x * p; b.z += n.z * p
  }

  private collide(f: Fighter) {
    const r = f.c.stats.radius, k = Math.hypot(f.kx, f.kz)
    const slam = (x: number, z: number) => {
      if (k > 6 && !f.wallHit) {
        f.wallHit = true
        this.chip(f, 60)
        this.applyStun(f, .4)
        this.events.push({ type: 'wall', who: f.id, x, z })
      }
      f.kx = f.kz = 0
    }
    const d = Math.hypot(f.x, f.z)
    if (d > ARENA - r) {
      const n = norm(f.x, f.z)
      f.x = n.x * (ARENA - r); f.z = n.z * (ARENA - r)
      if (k > 0 && f.kx * n.x + f.kz * n.z > 0) slam(n.x * ARENA, n.z * ARENA)
    }
    for (const q of [...this.rocks]) {
      const g = dist(f, q)
      if (g >= q.r + r) continue
      const n = norm(f.x - q.x, f.z - q.z)
      f.x = q.x + n.x * (q.r + r); f.z = q.z + n.z * (q.r + r)
      if (k > 6) { slam(q.x, q.z); this.hurtRock(q, 999) }
    }
  }

  /** 날아가던 기술끼리 부딪히거나 광선에 휘말리는 경우 */
  private crossShots() {
    const gone = new Set<Projectile>(), power = (p: Projectile) => p.skill.damage * p.power
    for (const p of this.projectiles) for (const q of this.projectiles) {
      if (p.owner !== 0 || q.owner !== 1 || gone.has(p) || gone.has(q) || dist(p, q) > p.skill.radius + q.skill.radius + .35) continue
      const el = [p.skill.spec.element, q.skill.spec.element] as const, r = power(p) / power(q) * (beats(el[0], el[1]) ? 1.15 : beats(el[1], el[0]) ? .87 : 1), draw = r < 1.35 && r > 1 / 1.35
      if (draw || r < 1) gone.add(p); else p.power *= 1 - .6 / r
      if (draw || r > 1) gone.add(q); else q.power *= 1 - .6 * r
      this.events.push({ type: 'trade', winner: draw ? null : r > 1 ? 0 : 1, x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, a: el[0], b: el[1] })
    }
    for (const f of this.f) {
      const a = f.act
      if (a?.kind !== 'skill' || a.phase !== 'active' || a.skill.spec.form !== 'beam') continue
      for (const p of this.projectiles) if (p.owner !== f.id && !gone.has(p) && segDist(p, f, a.dx, a.dz, a.skill.range) < a.skill.radius + p.skill.radius && power(p) < a.skill.damage * a.power * 1.2) { gone.add(p); this.events.push({ type: 'fizzle', x: p.x, z: p.z, element: p.skill.spec.element }) }
    }
    for (const p of gone) this.resolve(this.f[p.owner], p.skill, true)
    if (gone.size) this.projectiles = this.projectiles.filter(p => !gone.has(p))
  }

  private tickProjectiles() {
    this.crossShots()
    this.projectiles = this.projectiles.filter(p => {
      const f = this.f[p.owner], e = this.foe(f), v = p.skill.speed * DT
      p.px = p.x; p.pz = p.z
      p.x += p.dx * v; p.z += p.dz * v; p.dist += v
      if (dist(p, e) <= p.skill.radius + e.c.stats.radius) {
        const guarding = e.act?.kind === 'skill' && e.act.skill.spec.form === 'counter' && e.act.phase === 'active'
        if (this.hit(f, e, p.skill.damage * p.power, { dx: p.dx, dz: p.dz, stun: p.skill.stun, knock: p.skill.knock, heavy: p.skill.ult ? 2 : 1, element: p.skill.spec.element, melee: false, ranged: true, form: 'projectile' })) {
          this.resolve(f, p.skill, true)
          return false
        }
        if (guarding) { this.resolve(f, p.skill, false); return false }
      }
      const rock = this.rocks.find(r => dist(p, r) <= p.skill.radius * .7 + r.r)
      if (rock) this.hurtRock(rock, p.skill.damage)
      if (rock || p.dist >= p.skill.range || Math.hypot(p.x, p.z) > ARENA + 1) {
        this.events.push({ type: 'fizzle', x: p.x, z: p.z, element: p.skill.spec.element })
        this.resolve(f, p.skill, false)
        return false
      }
      return true
    })
  }

  private tickZones() {
    this.zones = this.zones.filter(z => {
      const f = this.f[z.owner], e = this.foe(f), s = z.skill
      z.t += DT
      const inside = dist(z, e) <= s.radius + e.c.stats.radius * .6
      if (z.kind === 'meteor') {
        if (z.t < z.dur) return true
        this.events.push({ type: 'land', skill: s, x: z.x, z: z.z, owner: z.owner })
        const landed = inside && this.skillHit(f, e, s, z.power, z, 1)
        for (const r of [...this.rocks]) if (dist(z, r) <= s.radius + r.r) this.hurtRock(r, s.damage)
        this.resolve(f, s, landed)
        return false
      }
      while (z.tick < s.hits && z.t >= (z.tick + 1) * z.dur / s.hits) {
        z.tick++
        if (inside && this.hit(f, e, s.damage * z.power / s.hits, { dx: 0, dz: 0, stun: 0, knock: 0, heavy: 0, element: s.spec.element, melee: false, form: 'field' })) {
          z.landed = true
          e.slow = Math.max(e.slowT > 0 ? e.slow : 0, .22); e.slowT = Math.max(e.slowT, .5)
        }
      }
      if (z.t < z.dur) return true
      this.resolve(f, s, z.landed)
      return false
    })
  }
}
