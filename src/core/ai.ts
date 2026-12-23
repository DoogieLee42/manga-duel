import { BEATS, canPush, clashForce, edge, lead } from './clash'
import { makeRng, type Rng } from './rng'
import { ARENA, DT, dist, inCone, norm, segDist, type Fighter, type Intent, type World } from './sim'
import type { Skill, V2 } from './types'

export type Level = 'dummy' | 'easy' | 'normal' | 'hard'
export interface Assist { dodge: boolean; aim: boolean; skill: boolean }

const LEVELS = {
  easy: { think: .42, aim: 1.7, lead: .25, dodge: .22, pause: 1.5, wise: .3, beat: .45, off: .15 },
  normal: { think: .24, aim: .8, lead: .65, dodge: .55, pause: .65, wise: .7, beat: .72, off: .11 },
  hard: { think: .12, aim: .3, lead: .95, dodge: .88, pause: .2, wise: 1, beat: .92, off: .08 },
}

/** 지금 피하지 않으면 곧 맞는 공격. key 는 같은 공격을 두 번 판단하지 않기 위한 것이다. */
export function threat(w: World, me: Fighter): { key: string; away: V2; t: number } | null {
  const foe = w.foe(me), r = me.c.stats.radius
  for (const p of w.projectiles) {
    if (p.owner === me.id) continue
    const rx = me.x - p.x, rz = me.z - p.z
    const along = rx * p.dx + rz * p.dz
    if (along < -.3) continue
    const side = rx * p.dz - rz * p.dx
    if (Math.abs(side) > r + p.skill.radius + .15) continue
    const t = Math.max(0, along - r - p.skill.radius) / p.skill.speed
    if (t < .3) { const s = side >= 0 ? 1 : -1; return { key: 'p' + p.id, away: { x: p.dz * s, z: -p.dx * s }, t } }
  }
  for (const z of w.zones) {
    if (z.owner === me.id || z.kind !== 'meteor') continue
    if (dist(z, me) <= z.skill.radius + r && z.dur - z.t < .34) return { key: 'z' + z.id, away: norm(me.x - z.x, me.z - z.z), t: z.dur - z.t }
  }
  const a = foe.act
  if (a?.kind === 'skill' && a.phase === 'cast') {
    const s = a.skill, left = s.cast - a.t, key = 'c' + s.slot + Math.round((w.time - a.t) * 20)
    if (left > .2) return null
    const rx = me.x - foe.x, rz = me.z - foe.z, side = rx * a.dz - rz * a.dx, sg = side >= 0 ? 1 : -1
    const perp = { x: a.dz * sg, z: -a.dx * sg }, back = norm(rx, rz)
    switch (s.spec.form) {
      case 'strike': case 'beam': case 'dash':
        if (segDist(me, foe, a.dx, a.dz, s.range) <= s.radius + r + .2) return { key, away: perp, t: left }
        break
      case 'nova': if (dist(me, foe) <= s.radius + r) return { key, away: back, t: left }; break
      case 'barrage': if (inCone(me, foe, a.dx, a.dz, s.range, r)) return { key, away: norm(back.x + perp.x, back.z + perp.z), t: left }
    }
  }
  return null
}

const locked = (e: Fighter) => e.stun > .15 || (e.act?.kind === 'skill' && e.act.phase === 'cast' && e.act.skill.cast - e.act.t > .1) || (e.act?.kind === 'skill' && e.act.phase === 'recover')

/** 기술이 상대에게 닿기까지 걸리는 시간만큼 앞을 겨냥한다. */
export function leadPoint(me: Fighter, e: Fighter, s: Skill, factor: number): V2 {
  const d = dist(me, e)
  const t = s.cast + (s.speed ? d / s.speed : 0) + (s.spec.form === 'meteor' ? s.delay : 0)
  const k = e.stun > t ? 0 : Math.min(t, .9) * factor
  return { x: e.x + e.vx * k, z: e.z + e.vz * k }
}

export class Brain {
  private rng: Rng
  private p: (typeof LEVELS)['easy']
  private nextThink = 0
  private pauseUntil = 0
  private judged = new Map<string, boolean>()
  private strafe = 1
  private strafeUntil = 0
  private plan: number[] | null = null

  constructor(readonly id: 0 | 1, readonly level: Level, seed = 1) {
    this.rng = makeRng(seed * 7919 + id * 104729)
    this.p = LEVELS[level === 'dummy' ? 'easy' : level]
  }

  think(w: World): Intent {
    if (this.level === 'dummy' || w.over) return {}
    const me = w.f[this.id]
    const out: Intent = {}
    if (w.clash) return this.struggle(w, me)
    this.plan = null
    const brave = this.meetCheck(w, me)
    if (brave) return brave
    const dodge = this.dodgeCheck(w, me, this.p.dodge)
    if (dodge) return dodge
    if (w.time < this.nextThink) return out
    this.nextThink = w.time + this.p.think * (.7 + this.rng() * .6)
    if (w.canAwaken(me) && (me.stun > 0 || this.rng() < .35)) return { awaken: true }
    if (me.stun > 0 || (me.act && me.act.kind !== 'attack')) return out
    if (w.time > this.pauseUntil) {
      const cast = this.chooseSkill(w, me)
      if (cast) { this.pauseUntil = w.time + this.p.pause * (.5 + this.rng()); return cast }
    }
    if (me.act?.kind === 'attack' && !me.act.hit) return out
    return this.move(w, me)
  }

  /** 사람이 맡긴 부분만 대신한다. 사람의 입력이 있으면 그쪽을 우선한다. */
  assist(w: World, human: Intent, on: Assist): Intent {
    const me = w.f[this.id], out = { ...human }
    if (w.over) return out
    if (w.clash) return on.skill ? { ...this.struggle(w, me), awaken: human.awaken } : { push: human.push, awaken: human.awaken }
    this.plan = null
    if (on.aim && out.cast) {
      const s = me.c.skills[out.cast.slot], e = w.foe(me)
      // 뒤로 빠지는 돌진처럼 일부러 다른 곳을 겨눈 입력은 바꾸지 않는다.
      const want = norm(out.cast.aim.x - me.x, out.cast.aim.z - me.z), to = norm(e.x - me.x, e.z - me.z)
      const near = dist(out.cast.aim, e) < 3.5 || want.x * to.x + want.z * to.z > .8
      if (near) out.cast = { slot: out.cast.slot, aim: leadPoint(me, e, s, .95) }
    }
    if (on.dodge && !out.dodge && !out.cast) {
      const d = this.dodgeCheck(w, me, .8)
      if (d) return { ...out, ...d, move: undefined }
    }
    if (on.skill && !out.cast && !out.dodge && me.stun <= 0 && me.act?.kind !== 'skill' && me.act?.kind !== 'dodge' && w.time > this.nextThink && w.time > this.pauseUntil) {
      this.nextThink = w.time + this.p.think
      const c = this.chooseSkill(w, me)
      if (c) { this.pauseUntil = w.time + .6; out.cast = c.cast }
    }
    return out
  }

  /** 격돌: 박자마다 실력만큼 벗어나게 누르고, 밀리면 각성한다. */
  private struggle(w: World, me: Fighter): Intent {
    const c = w.clash!, p = this.p
    this.plan ??= BEATS.filter(() => this.rng() < p.beat).map(b => b + (this.rng() + this.rng() - 1) * p.off)
    if (w.canAwaken(me) && c.t > BEATS[1] - .3 && lead(c) * (me.id ? -1 : 1) < .12) return { awaken: true }
    if (this.plan.length && c.t >= this.plan[0]) { this.plan.shift(); return { push: true } }
    return {}
  }
  /** 상대의 필살기를 피할지 맞받을지 한 번만 정한다. 불리할수록 피한다. */
  private meetCheck(w: World, me: Fighter): Intent | null {
    if (!w.canMeet(me)) return null
    const e = w.foe(me), a = e.act
    if (a?.kind !== 'skill' || a.t < this.p.think * .6 + .06) return null
    const mine = me.c.skills.find(s => s.ult && canPush(s))!, key = 'm' + a.skill.slot + Math.round((w.time - a.t) * 20)
    let go = this.judged.get(key)
    if (go === undefined) {
      const k = edge(clashForce(mine, w.damageScale(me), a.skill, me.hp / me.c.stats.maxHp, me.energy - mine.energy), clashForce(a.skill, w.damageScale(e), mine, e.hp / e.c.stats.maxHp, e.energy))
      go = this.rng() < Math.max(.08, Math.min(.95, .62 + k * 1.1 * this.p.wise + (w.canAwaken(me) ? .25 : 0))); this.judged.set(key, go)
    }
    return go ? { cast: { slot: mine.slot, aim: { x: e.x, z: e.z } } } : null
  }

  private dodgeCheck(w: World, me: Fighter, chance: number): Intent | null {
    if (me.stun > 0 || (me.act?.kind === 'skill' && me.act.phase !== 'recover') || me.act?.kind === 'dodge') return null
    const t = threat(w, me)
    if (!t) { if (this.judged.size > 40) this.judged.clear(); return null }
    let go = this.judged.get(t.key)
    if (go === undefined) { go = this.rng() < chance; this.judged.set(t.key, go) }
    if (!go) return null
    const i = me.c.skills.findIndex((s, n) => s.spec.form === 'counter' && !w.blocked(me, n))
    if (i >= 0 && this.level !== 'easy' && t.t < .16 && t.key[0] !== 'z') { const e = w.foe(me); return { cast: { slot: i, aim: { x: e.x, z: e.z } } } }
    if (me.dodgeCd > 0) return null
    let d = t.away
    if (Math.hypot(me.x + d.x * 4, me.z + d.z * 4) > w.ring - .5 && t.key[0] !== 'z') d = { x: -d.x, z: -d.z }
    return { dodge: d }
  }

  private chooseSkill(w: World, me: Fighter): { cast: { slot: number; aim: V2 } } | null {
    const e = w.foe(me), d = dist(me, e) - e.c.stats.radius, hold = locked(e), p = this.p
    let best = .5, res: { slot: number; aim: V2 } | null = null
    me.c.skills.forEach((s, slot) => {
      if (w.blocked(me, slot)) return
      let v = 0
      switch (s.spec.form) {
        case 'barrage': v = d < s.range * .8 ? .85 : 0; break
        case 'strike': v = d < s.range * .88 ? .72 : 0; break
        case 'dash': v = d < s.range * .92 && d > 1.2 ? .68 : 0; break
        case 'projectile': v = d < s.range * .85 ? .74 : 0; break
        case 'nova': v = d < s.radius * .82 ? .88 : 0; break
        case 'meteor': v = d < s.range ? .52 : 0; break
        case 'beam': v = d < s.range * .85 ? .55 : 0; break
        case 'field': v = d < s.range * .9 ? .66 : 0; break
        case 'counter': v = d < s.range * .8 && e.act && e.act.kind !== 'dodge' && !hold ? .6 : 0; break
        case 'boost': v = d < 7 ? .78 : 0; break
      }
      if (!v) return
      if (hold && s.spec.form !== 'counter' && s.spec.form !== 'boost') v += .4 * p.wise
      // 대가가 큰 기술은 확실할 때까지 아낀다.
      if (!hold && s.spec.vows.includes('whiff')) v -= .14 * p.wise
      if (!hold && (s.spec.vows.includes('once') || s.ult)) v -= .2 * p.wise
      if (s.spec.vows.includes('blood') && me.hp < me.c.stats.maxHp * .14) v -= .5
      if (e.dodgeCd > .5) v += .1 * p.wise
      v += (this.rng() - .5) * .35
      if (v <= best) return
      const a = leadPoint(me, e, s, p.lead * (.8 + this.rng() * .4)), err = hold ? .3 : 1
      best = v
      res = { slot, aim: { x: a.x + (this.rng() - .5) * 2 * p.aim * err, z: a.z + (this.rng() - .5) * 2 * p.aim * err } }
    })
    return res ? { cast: res } : null
  }

  private move(w: World, me: Fighter): Intent {
    const e = w.foe(me), d = dist(me, e), st = me.c.stats
    const safe = w.ring - 1.2
    if (Math.hypot(me.x, me.z) > safe) { const n = norm(-me.x, -me.z); return { move: { x: me.x + n.x * 4, z: me.z + n.z * 4 } } }
    for (const z of w.zones) {
      if (z.owner !== me.id && dist(z, me) < z.skill.radius + st.radius + .2 && this.rng() < .3 + p2(this.p.wise)) {
        const n = norm(me.x - z.x, me.z - z.z), k = z.skill.radius + st.radius + 1
        return { move: { x: z.x + n.x * k, z: z.z + n.z * k } }
      }
    }
    if (w.time > this.strafeUntil) { this.strafe = this.rng() < .5 ? 1 : -1; this.strafeUntil = w.time + .6 + this.rng() * 1.2 }
    const n = norm(me.x - e.x, me.z - e.z), side = { x: -n.z * this.strafe, z: n.x * this.strafe }
    const near = st.atkRange + e.c.stats.radius
    const go = (r: number, s: number): Intent => {
      const q = { x: e.x + n.x * r + side.x * s, z: e.z + n.z * r + side.z * s }, l = Math.hypot(q.x, q.z)
      if (l > safe) { q.x *= safe / l; q.z *= safe / l }
      return { move: q }
    }
    const reach = me.c.skills.map(s => s.spec.form === 'projectile' || s.spec.form === 'beam' || s.spec.form === 'meteor' || s.spec.form === 'field' ? s.range : 0)
    const ranged = reach.filter(r => r > 5).length >= 2
    const soon = me.c.skills.some((_, i) => reach[i] > 5 && me.cds[i] < 2.5 && !me.used[i])
    if (hittable(e) && d < near + 1.5) return { attack: true }
    // 원거리형은 거리를 벌리되, 쫓아온 상대를 계속 피하기만 하지는 않는다.
    if (ranged && soon && w.time < 70) {
      if (d < 4 && Math.hypot(me.x, me.z) < ARENA - 4 && this.rng() < .6 * this.p.wise) return go(6.8, 3)
      if (d > near + 1 && d < 7.5) return go(6.5, 2.5)
    }
    const guard = e.act?.kind === 'skill' && e.act.skill.spec.form === 'counter'
    if (guard && this.rng() < this.p.wise) return go(d + 1, 2)
    if (d < near + 3.2 || this.rng() < .35) return { attack: true }
    return go(near + .5, 1.6)
  }
}
const hittable = (e: Fighter) => e.stun > .1 || e.act?.kind === 'skill'
const p2 = (x: number) => x * .7

/** 화면 없이 AI끼리 끝까지 싸운다. */
export function autoFight(w: World, a: Brain, b: Brain, maxTime = 200) {
  while (!w.over && w.time < maxTime) w.step([a.think(w), b.think(w)])
  return { winner: w.winner, time: w.time, ticks: Math.round(w.time / DT) }
}
