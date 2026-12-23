import * as THREE from 'three'
import type { CharacterSpec } from '../core/types'
import { makeRng } from '../core/rng'
import { headMesh } from './head'
import { Mat, Sculpt, carve, lock, occluder, shape, type Opt, type P3, type Shape } from './sculpt'

export const B = { hips: 0, spine: 1, chest: 2, head: 3, LU: 4, LF: 5, LH: 6, RU: 7, RF: 8, RH: 9, LT: 10, LS: 11, LFt: 12, RT: 13, RS: 14, RFt: 15, h1: 16, h2: 17, h3: 18, wl1: 19, wl2: 20, wr1: 21, wr2: 22, t0: 23 } as const
export const TAIL = 8, BONES = B.t0 + TAIL
const GOLD = '#c9973f', STEEL = '#8e99a8'

/** 체형 수치에서 나온 뼈대 치수 */
export function frame(spec: CharacterSpec) {
  const { height: h, bulk: b, arm: a, leg: l, head: d } = spec.body
  const H = 1 + .15 * h, g = (1 + .34 * b) * (1 + .07 * h), leg = 1.02 * (1 + .26 * l) * H, torso = .66 * H, sw = .275 * (1 + .36 * b) * (1 + .08 * h), arm = .9 * (1 + .42 * a) * H, hr = .205 * (1 + .24 * d)
  return { H, g, leg, torso, sw, arm, hr, neck: .07 * H, ankle: .085, height: leg + torso + .07 * H + hr * 2.05 }
}
export type Frame = ReturnType<typeof frame>

/** 뼈를 만들고 조각할 때의 자세(팔을 벌리고 선 모습)로 세워 둔다. */
export function skeleton(f: Frame) {
  const o: THREE.Bone[] = Array.from({ length: BONES }, () => new THREE.Bone())
  const put = (i: number, p: number, x = 0, y = 0, z = 0) => { o[i].position.set(x, y, z); if (p >= 0) o[p].add(o[i]) }
  put(B.hips, -1, 0, f.leg); put(B.spine, B.hips); put(B.chest, B.spine, 0, f.torso * .46); put(B.head, B.chest, 0, f.torso * .54 + f.neck, .01)
  put(B.LU, B.chest, f.sw, f.torso * .38); put(B.RU, B.chest, -f.sw, f.torso * .38)
  put(B.LF, B.LU, 0, -f.arm * .5); put(B.RF, B.RU, 0, -f.arm * .5); put(B.LH, B.LF, 0, -f.arm * .47); put(B.RH, B.RF, 0, -f.arm * .47)
  const hw = Math.max(.085, f.sw * .38)
  put(B.LT, B.hips, hw, -.02); put(B.RT, B.hips, -hw, -.02)
  const half = (f.leg - .02 - f.ankle) / 2
  put(B.LS, B.LT, 0, -half); put(B.RS, B.RT, 0, -half); put(B.LFt, B.LS, 0, -half); put(B.RFt, B.RS, 0, -half)
  put(B.h1, B.head, 0, f.hr * .7, -f.hr * .75); put(B.h2, B.h1, 0, -f.hr * 1.3, -f.hr * .15); put(B.h3, B.h2, 0, -f.hr * 1.3)
  for (const [s, a, b] of [[1, B.wl1, B.wl2], [-1, B.wr1, B.wr2]]) { put(a, B.chest, s * .1, f.torso * .28, -.13 * f.g); put(b, a, s * .52, .4, -.16) }
  put(B.t0, B.hips, 0, .02, -.1 * f.g); for (let i = 1; i < TAIL; i++) put(B.t0 + i, B.t0 + i - 1, 0, -.17 * f.H)
  o[B.LU].rotation.z = .8; o[B.RU].rotation.z = -.8; o[B.LF].rotation.x = o[B.RF].rotation.x = -.2
  o[B.LT].rotation.z = .1; o[B.RT].rotation.z = -.1; o[B.t0].rotation.x = 1.1
  return o
}

const cache = new Map<string, Shape>()
/** 몸, 옷, 머리카락을 조각한다. 색은 나중에 입히므로 같은 모양은 다시 쓴다. */
export function buildBody(spec: CharacterSpec, h: number): Shape {
  const key = JSON.stringify([spec.body, [...spec.features].sort(), spec.look.hair, spec.look.outfit, spec.look.eyes, h]), old = cache.get(key)
  if (old) { cache.delete(key); cache.set(key, old); return old }
  const made = make(spec, h)
  cache.set(key, made)
  if (cache.size > 36) cache.delete(cache.keys().next().value!)
  return made
}

function make(spec: CharacterSpec, h: number): Shape {
  const f = frame(spec), bones = skeleton(f), k = spec.look, has = (n: string) => spec.features.includes(n as never), { g, sw, torso, hr } = f
  bones[B.hips].updateMatrixWorld(true)
  const v = new THREE.Vector3(), at = (i: number, x = 0, y = 0, z = 0): P3 => bones[i].localToWorld(v.set(x, y, z)).toArray() as P3
  const mix = (a: P3, b: P3, t: number, d: P3 = [0, 0, 0]): P3 => [a[0] + (b[0] - a[0]) * t + d[0], a[1] + (b[1] - a[1]) * t + d[1], a[2] + (b[2] - a[2]) * t + d[2]]
  const parts: Sculpt[] = [], part = (c: string, m: Mat, fine = 1) => { const s = new Sculpt(c, m, fine); parts.push(s); return s }
  const hips = at(B.hips), chest = at(B.chest), neck = at(B.chest, 0, torso * .54), y0 = hips[1], T = (t: number) => y0 + torso * t
  const S = [1, -1] as const, U = (s: number) => s > 0 ? B.LU : B.RU, Fo = (s: number) => s > 0 ? B.LF : B.RF, Ha = (s: number) => s > 0 ? B.LH : B.RH, Th = (s: number) => s > 0 ? B.LT : B.RT, Sh = (s: number) => s > 0 ? B.LS : B.RS, Ft = (s: number) => s > 0 ? B.LFt : B.RFt
  const open = k.outfit === 'vest', coat = k.outfit === 'coat', gi = k.outfit === 'gi'
  const ring = (p: Sculpt, c: P3, rx: number, rz: number, r: number, o: Opt, tilt = 0, from = 0, to = Math.PI * 2, n = 12) => p.path(Array.from({ length: n + 1 }, (_, i) => { const a = from + (to - from) * i / n; return [c[0] + Math.sin(a) * rx, c[1] + Math.cos(a) * tilt, c[2] + Math.cos(a) * rz] as P3 }), r, { k: .004, ...o })
  /** 팔다리를 감는 고리. 뼈의 길이 방향에 수직으로 두른다. */
  const cuff = (p: Sculpt, bone: number, y: number, r: number, t: number, o: Opt = {}) => p.path(Array.from({ length: 11 }, (_, i) => { const a = i / 10 * Math.PI * 2; return at(bone, Math.sin(a) * r, y, Math.cos(a) * r) }), t, { k: .004, bone, ...o })

  const trunk = (p: Sculpt, e: number, blend = .06) => p
    .ball([0, y0 + .01, 0], [.165 * g + e, .13 + e, .128 * g + e], { bone: B.hips, k: blend })
    .limb([0, y0 + .04, 0], [0, T(.5), .005], .118 * g + e, .125 * g + e, { bone: B.spine, k: blend, flat: [1.14, .9] })
    .ball([0, T(.68), 0], [sw * .8 + e, torso * .29 + e, .15 * g + e], { bone: B.chest, k: blend + .02 })
    .limb([-sw * .72, T(.84), -.012], [sw * .72, T(.84), -.012], .072 * g + e, .072 * g + e, { bone: B.chest, k: .06 })

  // 맨살
  const skin = part('skin', Mat.skin)
  skin.limb(mix(neck, chest, .12, [0, 0, -.012]), at(B.head, 0, .05, .01), .066 * (.7 + .3 * g), .058 * (.7 + .3 * g), { bone: B.chest, k: .05 }).limb(at(B.head, 0, -.02, .005), at(B.head, 0, .08, .015), .058 * (.7 + .3 * g), .06, { bone: B.head, k: .05 })
  for (const s of S) skin.limb([s * sw * .7, T(.9), -.03], [s * .035, T(1.02), -.025], .05 * g, .035 * g, { bone: B.chest, k: .07 })
  if (!coat) {
    trunk(skin, gi || has('armor') ? -.012 : 0)
    if (gi || has('armor')) skin.ball([0, T(.74), .09 * g], [sw * .62, torso * .2, .05 * g], { bone: B.chest, k: .06 })
    else for (const s of S) {
      skin.ball([s * sw * .4, T(.74), .098 * g], [sw * .4, torso * .15, .055 * g], { bone: B.chest, k: .035, rot: [-.12, s * .22, s * .1] })
      skin.limb([s * sw * .8, T(.72), -.045 * g], [s * .11 * g, T(.3), -.015], .072 * g, .05 * g, { bone: B.chest, k: .06 })
      skin.limb([s * .04, T(.5), .118 * g], [s * .055, T(.14), .102 * g], .012, .012, { bone: B.spine, k: .05 })
      if (open) for (let i = 0; i < 3; i++) skin.ball([s * .046 * g, T(.46 - i * .135), .106 * g - i * .003], [.04 * g, torso * .058, .022], { bone: B.spine, k: .014 })
    }
    skin.limb([0, T(.86), .16 * g], [0, T(.62), .165 * g], .008, .006, { bone: B.chest, k: .035, cut: true })
    if (has('scars')) for (const s of S) skin.limb([s * sw * .42, T(.82), .165 * g], [-s * sw * .3, T(.5), .15 * g], .011, .008, { cut: true, k: .012 })
  }
  for (const s of S) {
    const u = U(s), fo = Fo(s), L = f.arm * .5, q = .064 * g
    if (!coat) {
      skin.ball(at(u, -s * .004, -.012, 0), [.088 * g, .1 * g, .092 * g], { bone: u, k: .05, rot: [0, 0, s * .8] })
      skin.limb(at(u, 0, -.03), at(u, 0, -L), q * 1.06, q * .78, { bone: u, k: .035 })
      skin.ball(at(u, 0, -L * .52, .024 * g), [q * .8, L * .26, q * .72], { bone: u, k: .03, rot: [0, 0, s * .8] })
      skin.ball(at(u, 0, -L * .46, -.028 * g), [q * .78, L * .28, q * .66], { bone: u, k: .03, rot: [0, 0, s * .8] })
      skin.limb(at(fo, 0, .005), at(fo, 0, -L * .94), q * .8, q * .58, { bone: fo, k: .035 })
      skin.ball(at(fo, s * .012, -L * .28, .004), [q * .92, L * .27, q * .86], { bone: fo, k: .035, rot: [-.2, 0, s * .8] })
    }
  }
  const fist = (p: Sculpt, s: number, z: number, o: Opt = {}) => {
    const b = Ha(s), a = (x: number, y: number, w: number) => at(b, s * x * z, y * z, w * z), q = { bone: b, k: .008 * z, ...o }
    p.limb(a(0, .01, 0), a(0, -.06, .004), .036 * z, .046 * z, { ...q, k: .03 }).limb(a(.006, -.055, .03), a(.006, -.055, -.03), .034 * z, .032 * z, { ...q, k: .03 })
    for (let i = 0; i < 4; i++) { const w = .043 - i * .028, r = (i === 3 ? .0165 : .019) * z; p.limb(a(.014, -.07, w), a(.008, -.115, w * 1.06), r * 1.12, r, q).limb(a(.008, -.115, w * 1.06), a(-.034, -.12, w * 1.04), r, r * .95, q).limb(a(-.034, -.12, w * 1.04), a(-.042, -.078, w), r * .95, r * .85, q) }
    p.limb(a(-.012, -.03, .046), a(-.036, -.075, .062), .022 * z, .019 * z, q).limb(a(-.036, -.075, .062), a(-.056, -.106, .034), .019 * z, .016 * z, q)
  }
  const big = has('fist')
  for (const s of S) {
    const z = 1.12 * (.75 + .25 * g) * (1 + .1 * spec.body.height), fo = Fo(s), L = f.arm * .5
    if (s < 0 && big) {
      const m = part(STEEL, Mat.metal, .8), e = part(GOLD, Mat.metal, .7)
      fist(m, s, 2.15); m.limb(at(fo, 0, -L * .22), at(fo, 0, -L * .88), .088 * g, .125, { bone: fo, k: .02 })
      for (const y of [.24, .5, .86]) cuff(e, fo, -L * y, .09 * g + (y - .2) * .06, .015)
      e.limb(at(fo, .1, -L * .3), at(fo, .15, -L * .62), .03, .008, { bone: fo }).limb(at(fo, .12, -L * .55), at(fo, .18, -L * .9), .03, .008, { bone: fo })
      for (let i = 0; i < 4; i++) e.ball(at(Ha(s), -.03, -.255, (.043 - i * .028) * 2.15), .032, { bone: Ha(s), k: .004 })
      continue
    }
    const hand = part(coat ? 'dark' : 'skin', coat ? Mat.leather : Mat.skin, .62); fist(hand, s, z)
    const wr = part(gi ? '#d9cdb4' : coat ? 'dark' : STEEL, gi ? Mat.cloth : coat ? Mat.leather : Mat.metal, .8), tr = part(gi ? 'accent' : GOLD, gi ? Mat.cloth : Mat.metal, .62), a0 = at(fo, 0, -L * .34), a1 = at(fo, 0, -L * .93), q = .064 * g
    if (gi) {
      wr.limb(a0, a1, q * .98, q * .72, { bone: fo }); const d = new THREE.Vector3(...a1).sub(new THREE.Vector3(...a0)).normalize()
      wr.disp = (x, y, w) => { const t = (x - a0[0]) * d.x + (y - a0[1]) * d.y + (w - a0[2]) * d.z; return -.007 * Math.abs(Math.sin(t * 62 + (x + w) * 9)) }; wr.dispMax = .008
      cuff(tr, fo, -L * .34, q * .98, .011); cuff(tr, fo, -L * .9, q * .8, .011)
    } else if (coat) {
      wr.limb(at(fo, 0, -L * .66), a1, q * 1.14, q * .8, { bone: fo }); cuff(tr, fo, -L * .66, q * 1.2, .011)
    } else {
      wr.limb(at(fo, 0, -L * .3), at(fo, 0, -L * .86), q * 1.1, q * .86, { bone: fo }).ball(at(fo, s * .05 * g, -L * .5, 0), [.02, L * .24, .045], { bone: fo, k: .01, rot: [-.2, 0, s * .8] })
      cuff(tr, fo, -L * .3, q * 1.12, .012); cuff(tr, fo, -L * .86, q * .92, .012); tr.ball(at(fo, s * .072 * g, -L * .48, 0), [.012, .03, .02], { bone: fo, k: .004, rot: [-.2, 0, s * .8] })
    }
  }

  // 바지와 신발
  const wave = (a: number, fx: number, fy: number) => (x: number, y: number, z: number) => { const m = Math.sin(y * 6.5 + x * 7 + z * 4 + 1), q = y * fy + 1.9 * Math.sin(x * fx + z * 6 + y * 5) + 1.4 * Math.sin(z * fx * 1.4 - y * 8 + x * 5); return a * (.25 + .9 * m * m) * (Math.abs(Math.sin(q)) - .5) + a * .4 * Math.sin(x * 23 + y * 11 + z * 19) }
  const pants = part(gi ? 'main:.62' : 'dark', Mat.cloth); pants.disp = wave(gi ? .017 : .009, 9, gi ? 24 : 32); pants.dispMax = .024
  pants.ball([0, y0, 0], [.172 * g, .135, .137 * g], { bone: B.hips, k: .05 })
  const boot = part(gi ? '#2b2430' : 'dark:.8', Mat.leather, .85), trim = part(GOLD, Mat.metal, .62), wrap = part('#d9cdb4', Mat.cloth, .85)
  for (const s of S) {
    const t = Th(s), c = Sh(s), q = .084 * (.55 + .45 * g), L = (f.leg - .02 - f.ankle) / 2, wide = gi ? 1.5 : open ? 1.25 : 1
    pants.limb(at(t, 0, -.02), at(t, 0, -L), q * 1.28 * (gi ? 1.12 : 1), q * .9 * wide, { bone: t, k: .035 }).ball(at(t, 0, -L * .45, .018), [q * 1.1, L * .38, q * 1.1], { bone: t, k: .03 })
    if (gi || open) pants.limb(at(c, 0, .01), at(c, 0, -L * (gi ? .5 : .42)), q * .9 * wide, q * 1.02 * wide, { bone: c, k: .035 }).limb(at(c, 0, -L * (gi ? .5 : .42)), at(c, 0, -L * .62), q * 1.02 * wide, q * .72, { bone: c, k: .02 })
    else pants.limb(at(c, 0, .01), at(c, 0, -L * .5), q * .88, q * .8, { bone: c, k: .035 })
    const fo = Ft(s), fz = 1 + .25 * spec.body.leg * .4 + .14 * spec.body.bulk, foot = (p: Sculpt, e: number) => p.limb(at(fo, 0, -.03, -.035), at(fo, 0, -.045, .1 * fz), .046 + e, .046 + e, { bone: fo, k: .03, flat: [1.04, 1] }).limb(at(fo, 0, -.045, .1 * fz), at(fo, s * .006, -.055, .185 * fz), .047 + e, .031 + e, { bone: fo, k: .03, flat: [1.18, 1] })
    if (gi) {
      wrap.limb(at(c, 0, -L * .55), at(c, 0, -L * .97), q * .74, q * .55, { bone: c }); wrap.disp = (_x, y) => -.007 * Math.abs(Math.sin(y * 58)); wrap.dispMax = .008
      foot(boot, .004); boot.limb(at(fo, 0, .01, -.01), at(fo, 0, -.03, 0), .046, .05, { bone: fo, k: .03 })
    } else {
      const top = coat ? .16 : .42
      boot.limb(at(c, 0, -L * top), at(c, 0, -L * .55), q * 1.08, q * .92, { bone: c, k: .03 }).limb(at(c, 0, -L * .55), at(fo, 0, 0, 0), q * .92, q * .7, { bone: c, k: .03 }).ball(at(c, 0, -L * .36, -.03), [q * .85, L * .22, q * .8], { bone: c, k: .03 })
      foot(boot, .008)
      cuff(trim, c, -L * top, q * 1.14, .013); cuff(trim, c, -L * .8, q * .8, .01)
      trim.limb(at(fo, 0, -.02, .165 * fz), at(fo, 0, -.05, .222 * fz), .026, .018, { bone: fo, k: .01, flat: [1.35, 1] })
      if (coat) trim.limb(at(c, 0, -L * .1, q * 1.02), at(c, 0, -L * .34, q * 1.0), .022, .006, { bone: c, k: .01 })
    }
    const sole = part('#17131a', Mat.leather, .9); sole.box(at(fo, 0, -.078, .07 * fz), [.055, .012, .135 * fz], .01, { bone: fo })
  }

  // 윗옷
  const top = part('main', Mat.cloth), edge = part('accent', Mat.cloth, .7), gold = trim
  if (gi) {
    trunk(top, .03, .05); top.ball([0, T(.74), .07 * g], [sw * .78, torso * .26, .105 * g], { bone: B.chest, k: .07 }); top.disp = wave(.011, 13, 26); top.dispMax = .017
    top.limb([0, y0 + .02, 0], [0, y0 - .13, 0], .155 * g, .19 * g, { bone: B.hips, k: .04, flat: [1.12, .92] })
    for (const s of S) { const u = U(s), L = f.arm * .5; top.ball(at(u, 0, -.01), [.108 * g, .115 * g, .112 * g], { bone: u, k: .05 }).limb(at(u, 0, -.02), at(u, 0, -L * .55), .098 * g, .118 * g, { bone: u, k: .04 }) }
    top.ball([0, T(.97), .19 * g], [sw * .4, torso * .42, .16 * g], { cut: true, k: .012 }).box([0, T(1.12), 0], [.13, torso * .16, .13], .05, { cut: true, k: .012 })
    top.box([0, y0 - .4, 0], [.6, .3, .6], .01, { cut: true, k: .006 })
    for (const s of S) { const u = U(s), L = f.arm * .5; top.ball(at(u, 0, -L * .57 - .17 * g), .172 * g, { cut: true, k: .008, bone: u }).limb(at(u, 0, -L * .5), at(u, 0, -L * .7), .09 * g, .1 * g, { cut: true, k: .01, bone: u }); cuff(edge, u, -L * .555, .112 * g, .017) }
    edge.path([[-sw * .3, T(1.0), -.06], [-sw * .47, T(1.0), .05 * g], [-sw * .47, T(.88), .135 * g], [-sw * .4, T(.75), .172 * g], [-sw * .1, T(.5), .186 * g], [.07, T(.3), .16 * g], [.12, T(.17), .145 * g]], .027, { bone: B.chest, k: .02, flat: [1, .8] }).path([[sw * .3, T(1.0), -.06], [sw * .47, T(1.0), .05 * g], [sw * .47, T(.88), .135 * g], [sw * .4, T(.75), .172 * g], [sw * .14, T(.52), .186 * g]], .027, { bone: B.chest, k: .02, flat: [1, .8] }).path([[-sw * .3, T(1.0), -.05], [0, T(1.03), -.1], [sw * .3, T(1.0), -.05]], .03, { bone: B.chest, k: .02 })
    const belt = part('accent', Mat.cloth, .8); belt.limb([0, T(.04), 0], [0, T(.16), 0], .164 * g, .156 * g, { bone: B.hips, k: .01, flat: [1.17, .98] }); belt.disp = (x, y, z) => -.008 * Math.abs(Math.sin(y * 62 + Math.sin(x * 9 + z * 6) * 1.2)); belt.dispMax = .01
    belt.ball([.07, T(.09), .17 * g], [.05, .042, .035], { bone: B.hips, k: .02 })
    ring(gold, [0, T(.2), 0], .186 * g, .152 * g, .009, { bone: B.spine })
  } else if (coat) {
    const shirt = part('#e9e4da', Mat.cloth); trunk(shirt, .008); shirt.disp = wave(.006, 14, 40); shirt.dispMax = .01
    shirt.limb([0, T(.98), .05], [0, T(.72), .16 * g], .05, .03, { bone: B.chest, k: .02 }).ball([0, T(.98), 0], [.08, .05, .085], { bone: B.chest, k: .02 })
    trunk(top, .03, .05); top.disp = wave(.008, 12, 22); top.dispMax = .013
    for (const s of S) { const u = U(s), fo = Fo(s), L = f.arm * .5; top.ball(at(u, 0, -.01), [.104 * g, .112 * g, .106 * g], { bone: u, k: .05 }).limb(at(u, 0, -.02), at(u, 0, -L), .09 * g, .076 * g, { bone: u, k: .035 }).limb(at(fo, 0, 0), at(fo, 0, -L * .64), .076 * g, .082 * g, { bone: fo, k: .035 }) }
    top.limb([0, T(1.1), .19 * g], [0, T(.16), .22 * g], .15, .035, { cut: true, k: .012, flat: [.8, .8] }).box([0, T(1.18), 0], [.13, torso * .16, .14], .05, { cut: true, k: .012 })
    // 세운 깃과 금빛 가장자리
    const col = part('accent', Mat.cloth, .75)
    for (const s of S) {
      col.path([[s * .03, T(1.14), -.13], [s * .12, T(1.13), -.085], [s * .155, T(1.04), .03], [s * .13, T(.9), .13 * g]], [.05, .05, .045, .028], { bone: B.chest, k: .03, flat: [.62, .62] })
      gold.path([[s * .02, T(1.235), -.105], [s * .1, T(1.215), -.07], [s * .135, T(1.11), .035], [s * .13, T(.93), .145 * g], [s * .085, T(.6), .185 * g], [s * .05, T(.2), .165 * g]], .011, { bone: B.chest, k: .006 })
      const u = U(s); gold.ball(at(u, s * .012, .06 * g, 0), [.092 * g, .022, .09 * g], { bone: u, k: .01, rot: [0, 0, s * .15] })
      for (let i = 0; i < 9; i++) { const a = -1.9 + i * .475; gold.limb(at(u, s * .012 + s * Math.cos(a) * .088 * g, .055 * g, Math.sin(a) * .086 * g), at(u, s * .02 + s * Math.cos(a) * .1 * g, -.012, Math.sin(a) * .098 * g), .011, .008, { bone: u, k: .004 }) }
      for (let i = 0; i < 3; i++) gold.ball([s * (.115 - i * .014) * g, T(.56 - i * .14), .172 * g], [.016, .016, .01], { bone: B.spine, k: .004 })
    }
    const belt = part('dark', Mat.leather, .8); belt.limb([0, T(.03), 0], [0, T(.11), 0], .158 * g, .15 * g, { bone: B.hips, k: .01, flat: [1.14, .95] }); gold.box([0, T(.07), .165 * g], [.045, .036, .012], .008, { bone: B.hips }); gold.box([0, T(.07), .172 * g], [.026, .019, .02], .006, { bone: B.hips, cut: true, k: .004 })
  } else {
    trunk(top, .026, .05); top.disp = wave(.007, 11, 24); top.dispMax = .012
    for (const s of S) top.limb([s * sw * .95, T(.9), 0], [s * sw * 1.25, T(.7), 0], .1 * g, .13 * g, { cut: true, k: .012 })
    top.box([0, T(.7), .2 * g], [sw * .46, torso * .8, .2 * g], .06, { cut: true, k: .012 }).box([0, T(1.12), 0], [.14, torso * .16, .14], .05, { cut: true, k: .012 }).box([0, y0 - .24, 0], [.6, .24, .6], .01, { cut: true, k: .006 })
    if (!has('armor')) for (const s of S) {
      gold.path([[s * sw * .52, T(.98), -.03], [s * sw * .58, T(.9), .085 * g], [s * sw * .49, T(.7), .165 * g], [s * sw * .47, T(.4), .14 * g], [s * sw * .47, T(.04), .13 * g]], .012, { bone: B.chest, k: .006 })
      edge.path([[s * .015, T(1.02), -.12], [s * sw * .4, T(1.03), -.075], [s * sw * .6, T(.96), .04]], [.045, .05, .036], { bone: B.chest, k: .03 })
    }
    const belt = part('accent', Mat.cloth, .8); belt.limb([0, T(.02), 0], [0, T(.12), 0], .16 * g, .154 * g, { bone: B.hips, k: .01, flat: [1.18, .98] }); belt.disp = (_x, y, z) => -.009 * Math.abs(Math.sin(y * 55 + z * 4)); belt.dispMax = .01
    gold.ball([0, T(.07), .162 * g], [.058, .058, .022], { bone: B.hips, k: .006 }).ball([0, T(.07), .182 * g], [.032, .032, .02], { bone: B.hips, k: .006, cut: true })
    if (!has('armor')) { const beads = part('#5a2f22', Mat.leather, .7); for (let i = 0; i < 15; i++) { const a = -1.25 + i * 2.5 / 14; beads.ball([Math.sin(a) * sw * .5, T(.98) - Math.cos(a) ** 2 * torso * .2, .02 + Math.cos(a) * .15 * g], .021, { bone: B.chest, k: .002 }) } }
  }

  if (has('armor')) {
    const m = part(STEEL, Mat.metal, .85), e = part(GOLD, Mat.metal, .6)
    trunk(m, .046, .03); m.box([0, T(.05), 0], [.6, torso * .36, .6], .01, { cut: true, k: .01 }).box([0, T(1.18), 0], [.15, torso * .24, .3], .06, { cut: true, k: .012 })
    for (const s of S) m.limb([s * .02, T(.8), .215 * g], [s * sw * .62, T(.7), .17 * g], .008, .006, { cut: true, k: .02 })
    e.path([[0, T(.9), .19 * g], [0, T(.7), .212 * g], [0, T(.42), .185 * g]], [.012, .022, .01], { bone: B.chest, k: .01 })
    for (const s of S) e.path([[0, T(.42), .19 * g], [s * .11 * g, T(.44), .168 * g], [s * sw * .84, T(.5), .05]], .013, { bone: B.spine, k: .006 }).path([[0, T(.93), .185 * g], [s * .13, T(.98), .115 * g], [s * .16, T(1.05), -.02]], .013, { bone: B.chest, k: .006 })
    for (const s of S) {
      const u = U(s)
      for (let i = 0; i < 3; i++) {
        const y = .05 * g - i * .066 * g, z = 1 - i * .1
        m.ball(at(u, s * (.03 + i * .012), y, 0), [.158 * g * z, .1 * g, .15 * g * z], { bone: u, k: .005, rot: [0, 0, s * (.1 + i * .14)] })
        const o = at(u, s * (.03 + i * .012), y, 0), r = s * (.1 + i * .14), low = -.062 * g, wide = .8; e.path(Array.from({ length: 13 }, (_, j) => { const a = j / 12 * 6.2832, X = Math.cos(a) * .163 * g * z * wide, Z = Math.sin(a) * .155 * g * z * wide; return [o[0] + X * Math.cos(r) - low * Math.sin(r), o[1] + X * Math.sin(r) + low * Math.cos(r), o[2] + Z] as P3 }), .0125, { bone: u, k: .004 })
      }
      m.limb(at(u, 0, -.13 * g, 0), at(u, 0, -.3 * g, 0), .12 * g, .1 * g, { bone: u, k: .02, cut: true })
      e.path([at(u, s * .07, .12 * g, 0), at(u, s * .15, .22 * g, 0), at(u, s * .2, .34 * g, -.01)], [.036, .024, .005], { bone: u, k: .02 })
    }
  }

  // 머리
  const C = at(B.head, 0, hr * .93, hr * .1), hp = (x: number, y: number, z: number): P3 => [C[0] + x * hr, C[1] + y * hr, C[2] + z * hr], O = (n = .1): Opt => ({ bone: B.head, k: n * hr })
  // 두상은 따로 빚고, 여기서는 귀와 (틈의 어둠을 재기 위한) 대강의 덩어리만 만든다.
  const face = part('skin', Mat.skin, .62), rough = new Sculpt('skin', Mat.skin).ball(hp(0, .16, -.1), [.8 * hr, .85 * hr, .92 * hr], O()).limb(hp(0, -.1, .1), hp(0, -.68, .42), .6 * hr, .22 * hr, O(.2))
  for (const s of S) face.ball(hp(s * .8, -.06, -.1), [.06 * hr, .2 * hr, .13 * hr], { ...O(.05), rot: [.12, s * -.42, s * -.1] }).ball(hp(s * .775, -.2, -.05), [.045 * hr, .075 * hr, .065 * hr], O(.06)).ball(hp(s * .86, -.035, -.055), [.045 * hr, .125 * hr, .07 * hr], { ...O(.035), cut: true })
  if (has('eye')) { const gem = part('#c22338', Mat.crystal, .5); gem.ball(hp(0, .52, .74), [.085 * hr, .19 * hr, .07 * hr], { bone: B.head }); const e = part(GOLD, Mat.metal, .5); e.path([hp(0, .8, .68), hp(.14, .53, .77), hp(0, .27, .84), hp(-.14, .53, .77), hp(0, .8, .68)], .035 * hr, { bone: B.head, k: .004 }); e.path([hp(.14, .53, .77), hp(.55, .62, .52), hp(.86, .6, -.05)], .028 * hr, { bone: B.head, k: .004 }).path([hp(-.14, .53, .77), hp(-.55, .62, .52), hp(-.86, .6, -.05)], .028 * hr, { bone: B.head, k: .004 }) }
  const out = shape()
  if (has('horns')) {
    const iv = part('#d8c69a', Mat.ivory, .7), e = part(GOLD, Mat.metal, .6)
    for (const s of S) { iv.path([hp(s * .55, .66, .3), hp(s * .95, .98, .22), hp(s * 1.2, 1.42, .3), hp(s * 1.12, 1.95, .5), hp(s * .92, 2.35, .72)], [.21 * hr, .185 * hr, .14 * hr, .09 * hr, .02 * hr], { bone: B.head, k: .03 }); e.path(Array.from({ length: 9 }, (_, i) => { const a = i / 8 * 6.283; return hp(s * (.8 + Math.cos(a) * .13), .87 - Math.cos(a) * .15, .25 + Math.sin(a) * .2) }), .032 * hr, { bone: B.head, k: .004 }) }
  }
  if (has('tail')) {
    const t = part('hair', Mat.cloth, .9)
    for (let i = 0; i < TAIL - 1; i++) t.limb(at(B.t0 + i), at(B.t0 + i + 1), (.072 - i * .0055) * (.7 + .3 * g), (.0665 - i * .0055) * (.7 + .3 * g), { bone: B.t0 + i, k: .03 })
    t.disp = (x, y, z) => .006 * Math.sin(x * 60 + y * 34) * Math.sin(z * 55 - y * 20); t.dispMax = .008
  }

  // 머리카락 밑바탕
  const flat = k.hair !== 'bald' && k.hair !== 'crest'
  if (flat || k.hair === 'crest') {
    const cap = part(k.hair === 'crest' ? 'hair:.45' : 'hair:.62', Mat.hair, .8), e = k.hair === 'crest' ? .035 : .07
    cap.ball(hp(0, .17, -.12), [(.81 + e) * hr, (.86 + e) * hr, (.93 + e) * hr], { bone: B.head })
    cap.ball(hp(0, -.42, 1.02), [.8 * hr, 1.12 * hr, .92 * hr], { ...O(.05), cut: true }).box(hp(0, -1.3, 0), [3 * hr, .98 * hr, 3 * hr], .02, { ...O(.05), cut: true })
    for (const s of S) { cap.ball(hp(s * .95, -.14, .04), [.34 * hr, .36 * hr, .3 * hr], { ...O(.05), cut: true }); if (flat) cap.ball(hp(s * .86, -.06, .56), [.33 * hr, .4 * hr, .42 * hr], { ...O(.08), cut: true }) }
    if (flat) { cap.disp = (x, y, z) => .0045 * Math.sin(Math.atan2(x - C[0], z - C[2] + .3 * hr) * 52 + y * 9); cap.dispMax = .006 }
  }
  if (k.hair === 'puff') {
    const p = part('hair', Mat.hair, .9), rng = makeRng(9)
    for (let i = 0; i < 46; i++) { const y = 1 - i / 45 * 1.45, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.4; const x = Math.sin(a) * r, z = Math.cos(a) * r; if (z > .35 && y < .52) continue; p.ball(hp(x * 1.02, .2 + y * 1.0, -.12 + z * 1.02), (.24 + rng() * .12) * hr, O(.07)) }
    p.disp = (x, y, z) => .011 * Math.sin((x * 1.1 + y) * 95 + Math.sin(z * 70) * 2) * Math.cos((z - y * .6) * 80); p.dispMax = .012
  }

  const occ = occluder([...parts.filter(p => p.prims.length), rough], h > .02 ? .1 : .08)
  for (const p of parts) if (p.prims.length) carve(p, h, out, occ)
  headMesh(out, spec, C, hr, B.head, occ, h > .02)
  hairLocks(out, spec, C, hr)
  if (has('tail')) { const tip = at(B.t0 + TAIL - 1), dir = new THREE.Vector3(...tip).sub(new THREE.Vector3(...at(B.t0 + TAIL - 2))).normalize(), o = new THREE.Vector3(...tip); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28, q = new THREE.Vector3(Math.cos(a), Math.sin(a) * .7, Math.sin(a) * .7); lock(out, [o.clone().addScaledVector(dir, -.12), o.clone().addScaledVector(q, .055), o.clone().addScaledVector(dir, .14).addScaledVector(q, .07), o.clone().addScaledVector(dir, .3).addScaledVector(q, .01)], .036, .02, q, 'accent', Mat.hair, () => [B.t0 + TAIL - 1, 0, 0]) } }
  if (has('wings')) wings(out, at)
  if (has('cape')) fur(out, at, f)
  return out
}

function hairLocks(out: Shape, spec: CharacterSpec, C: P3, r: number) {
  const { hair } = spec.look; if (hair === 'bald' || hair === 'puff') return
  const rng = makeRng(21), c = new THREE.Vector3(...C), j = (n: number) => (rng() - .5) * 2 * n
  /** 두피의 (좌우각, 위아래각)에서 나와 flow 쪽으로 휘는 가닥. 길이와 폭은 머리 크기 기준. */
  const strand = (yaw: number, el: number, len: number, w: number, flow: P3, lift = .35, o: { long?: boolean; thick?: number; tone?: string } = {}) => {
    const n = new THREE.Vector3(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el)), root = new THREE.Vector3(n.x * .87, .16 + n.y * .88, -.11 + n.z * .95), d = new THREE.Vector3(...flow).normalize()
    const p1 = root.clone().addScaledVector(n, len * lift * .55).addScaledVector(d, len * .18), p2 = p1.clone().addScaledVector(n, len * lift * .22).addScaledVector(d, len * .4), p3 = p2.clone().addScaledVector(d, len * .42)
    // 두개골 안으로 파고들지 않게 밀어낸다.
    for (const p of [p1, p2, p3]) { const e = Math.hypot(p.x / .92, (p.y - .16) / .94, (p.z + .11) / 1.0); if (e < 1) { p.x /= e; p.y = .16 + (p.y - .16) / e; p.z = -.11 + (p.z + .11) / e } }
    const top = C[1] + r * .5
    lock(out, [root, p1, p2, p3].map(p => p.multiplyScalar(r).add(c)), w * r, (o.thick ?? .5) * w * r, n, o.tone ?? 'hair', Mat.hair, o.long ? t => { const y = (top - (root.y + (p3.y - root.y) * t)) / (r * 1.5); return y < 1 ? [B.head, B.h1, Math.max(0, y) * .7] : y < 2 ? [B.h1, B.h2, y - 1] : [B.h2, B.h3, Math.min(1, y - 2)] } : t => [B.head, B.h1, t * t * .35], t => .5 + .5 * Math.min(1, t * 1.6), t => (.85 + .15 * Math.min(1, t * 6)) * Math.max(0, 1 - Math.max(0, (t - .15) / .85) ** 1.45))
  }
  const fringe = (n: number, len: number, part_: number, w = .24) => { for (let i = 0; i < n; i++) { const u = i / (n - 1) * 2 - 1, a = u * .95; strand(a * .8, .92 + j(.05), len * (1 + j(.18)) * (1 - .1 * Math.abs(u - part_)), w, [(u - part_) * .75 + j(.15), -1, .28 - Math.abs(u) * .1], .62) } }
  /** 이마와 관자놀이의 머리 난 자리를 덮는 잔머리 */
  const hairline = (len: number, flow: (s: number, i: number) => P3, lift: number, o = {}) => { for (const s of [-1, 1]) for (let i = 0; i < 6; i++) strand(s * (.72 + i * .13), .82 - i * .1, len * (1 + j(.1)), .19, flow(s, i), lift, { thick: .32, ...o }) }
  if (hair === 'spiky') {
    hairline(.95, (s, i) => [s * (.75 + i * .05), .25 - i * .1, -.75 + j(.1)], .3)
    for (let row = 0; row < 5; row++) { const el = 1.35 - row * .37, n = 6 + row * 2; for (let i = 0; i < n; i++) { const a = (i + (row % 2) * .5) / n * 6.283; if (Math.cos(a) > .45 && el < .75) continue; const up = 1.05 - row * .28; strand(a + j(.12), el + j(.06), (1.22 - row * .08) * (1 + j(.28)), .25 + j(.06), [Math.sin(a) * .85, up + j(.12), Math.cos(a) * .7 - .55], .8) } }
    fringe(7, .86, .2, .25); for (const s of [-1, 1]) strand(s * 1.35, .3, .85, .19, [s * .15, -1, .3], .3)
  } else if (hair === 'long') {
    hairline(1.5, s => [s * .22, -1, -.32 + j(.06)], .16)
    for (let row = 0; row < 4; row++) { const n = 9 + row, el = 1.25 - row * .42; for (let i = 0; i < n; i++) { const a = 1.15 + (i + (row % 2) * .5) / n * (6.283 - 2.3); strand(a, el, 3.7 - row * .22 + j(.35), .33, [Math.sin(a) * .16 + j(.05), -1, Math.cos(a) * .1 - .1], .24, { long: true, thick: .36 }) } }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) strand(s * (1.02 + i * .17), .55 - i * .12, 2.25 - i * .15, .2, [s * .1, -1, .2 - i * .08], .28, { long: true })
    fringe(7, .92, -.25, .23)
  } else if (hair === 'knot') {
    hairline(1.0, s => [-s * .12, .75, -1], .08, { thick: .26 })
    for (let row = 0; row < 3; row++) for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283 + row * .2; if (Math.cos(a) > .62 && row > 1) continue; const el = .95 - row * .42; strand(a, el, 1.1 + row * .24, .27, [-Math.sin(a) * .8, 1.05, -Math.cos(a) * .75 - .12], .08, { thick: .3 }) }
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, q = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), o = new THREE.Vector3(0, 1.08, -.3), up = new THREE.Vector3(0, .8, -.6); lock(out, [o.clone().addScaledVector(q, .12), o.clone().addScaledVector(up, .3).addScaledVector(q, .3), o.clone().addScaledVector(up, .75 + j(.1)).addScaledVector(q, .42), o.clone().addScaledVector(up, 1.15 + j(.3)).addScaledVector(q, .75 + j(.2)).add(new THREE.Vector3(0, -.25, -.1))].map(p => p.multiplyScalar(r).add(c)), .2 * r, .1 * r, q, 'hair', Mat.hair, t => [B.head, B.h1, t * .6]) }
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, b = a + .75, p = (t: number) => new THREE.Vector3(Math.sin(t) * .22, 1.12 + Math.cos(t) * .06, -.33 + Math.cos(t) * .2).multiplyScalar(r).add(c); lock(out, [p(a), p((a + b) / 2), p(b)], .07 * r, .05 * r, new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), 'accent', Mat.cloth, () => [B.head, 0, 0], undefined, () => 1) }
    for (const s of [-1, 1]) { strand(s * .5, .85, 1.15, .15, [s * .5, -1, .35], .6); strand(s * 1.3, .3, 1.0, .15, [s * .1, -1, .2], .2) }
  } else {
    for (let i = 0; i < 15; i++) { const u = i / 14, el = .62 + u * 2.15; for (const s of [-1, 0, 1]) { const yaw = el > Math.PI / 2 ? Math.PI + s * .2 : s * .2, e = el > Math.PI / 2 ? Math.PI - el : el; strand(yaw, e, (1.28 - Math.abs(u - .35) * .7) * (s ? .8 : 1) * (1 + j(.12)), .25, [s * .28 + j(.08), 1 - u * .75, .12 - u * 1.25], .95, { thick: .42 }) } }
  }
}

function wings(out: Shape, at: (i: number, x?: number, y?: number, z?: number) => P3) {
  for (const [s, a, b] of [[1, B.wl1, B.wl2], [-1, B.wr1, B.wr2]] as const) {
    const R = new THREE.Vector3(...at(a)), E = new THREE.Vector3(...at(b)), T = E.clone().add(new THREE.Vector3(s * .62, -.02, -.16)), face = new THREE.Vector3(s * .15, .1, -1).normalize()
    const spot = (t: number) => t < .5 ? R.clone().lerp(E, t * 2) : E.clone().lerp(T, t * 2 - 1), w = (t: number): [number, number, number] => t < .5 ? [a, b, Math.max(0, t * 2 - .75) * 2] : [b, 0, 0]
    const tier = (n: number, len: (t: number) => number, wd: number, off: number, tone: string) => {
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1), o = spot(t).addScaledVector(face, off), ang = -.25 + t * 1.55, d = new THREE.Vector3(s * Math.sin(ang), -Math.cos(ang), -.1), l = len(t), q = w(t)
        lock(out, [o, o.clone().addScaledVector(d, l * .35).addScaledVector(face, .02), o.clone().addScaledVector(d, l * .72), o.clone().addScaledVector(d, l).add(new THREE.Vector3(0, .05, -.03))], wd, .014, face, tone, Mat.hair, () => q, k => .5 + .5 * k, k => k < .82 ? .72 + .28 * k : Math.max(.02, 1 - ((k - .82) / .18) ** 2))
      }
    }
    tier(17, t => .5 + t * .62, .066, 0, 'accent:.75'); tier(14, t => .32 + t * .34, .056, .028, 'accent'); tier(12, t => .18 + t * .16, .046, .05, 'accent:1.25')
    lock(out, [R, R.clone().lerp(E, .5).add(new THREE.Vector3(0, .05, 0)), E, E.clone().lerp(T, .5), T], .055, .05, face, 'accent:1.1', Mat.hair, t => w(t), undefined, k => 1 - k * .65)
  }
}
function fur(out: Shape, at: (i: number, x?: number, y?: number, z?: number) => P3, f: Frame) {
  const rng = makeRng(4)
  for (let row = 0; row < 3; row++) for (let i = 0; i < 34; i++) {
    const a = (i + row * .33) / 34 * 6.283, rx = f.sw * (.78 + row * .2), rz = (.13 + row * .035) * f.g, n = new THREE.Vector3(Math.sin(a), .35, Math.cos(a)).normalize(), front = Math.max(0, Math.cos(a))
    const o = new THREE.Vector3(...at(B.chest, Math.sin(a) * rx, f.torso * (.56 - row * .06) - front * .1, Math.cos(a) * rz - .02)), d = new THREE.Vector3(Math.sin(a) * .7, -.75, Math.cos(a) * .7), l = .13 + rng() * .06
    lock(out, [o, o.clone().addScaledVector(n, .045).addScaledVector(d, l * .4), o.clone().addScaledVector(n, .04).addScaledVector(d, l)], .032, .018, n, row === 0 ? '#e8e2da' : '#c9c0b8', Mat.hair, () => [B.chest, 0, 0])
  }
}

let fistShape: Shape | null = null
/** 앞(+z)으로 뻗은 주먹 하나. 늘어나는 일격과 난타의 잔상에 쓴다. */
export function fistShapeOf(): Shape {
  if (fistShape) return fistShape
  const p = new Sculpt('skin', Mat.crystal), a = (x: number, y: number, z: number): P3 => [z * 9, -x * 9, -y * 9 - .55], q = { k: .07 }
  p.limb(a(0, .05, 0), a(0, -.06, .004), .3, .4, { k: .25 }).limb(a(.006, -.055, .03), a(.006, -.055, -.03), .31, .29, { k: .25 })
  for (let i = 0; i < 4; i++) { const w = .043 - i * .028, r = i === 3 ? .15 : .172; p.limb(a(.014, -.07, w), a(.008, -.115, w * 1.06), r * 1.12, r, q).limb(a(.008, -.115, w * 1.06), a(-.034, -.12, w * 1.04), r, r * .95, q).limb(a(-.034, -.12, w * 1.04), a(-.042, -.078, w), r * .95, r * .85, q) }
  p.limb(a(-.012, -.03, .046), a(-.036, -.075, .062), .2, .17, q).limb(a(-.036, -.075, .062), a(-.056, -.106, .034), .17, .145, q)
  fistShape = shape(); carve(p, .05, fistShape, null); return fistShape
}
