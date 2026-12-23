import * as THREE from 'three'
import { ARENA } from '../core/sim'
import { makeRng } from '../core/rng'
import { Cloth } from './cloth'
import { LIGHT_GLSL, noiseTex, paint, type Light } from './paint'
import { Mat, Sculpt, carve, occluder, shape, tint, toGeometry, type P3, type Shape } from './sculpt'

const RIM = 17.4, GOLD = '#b98a3a', STONE = '#8d8790', TAU = Math.PI * 2

/** 이어지는 3차원 얼룩. 바위 표면을 울퉁불퉁하게 만든다. */
const lump = (() => {
  const h = (x: number, y: number, z: number) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
  return (x: number, y: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), l = (a: number, b: number, t: number) => a + (b - a) * t
    return l(l(l(h(i, j, k), h(i + 1, j, k), u), l(h(i, j + 1, k), h(i + 1, j + 1, k), u), v), l(l(h(i, j, k + 1), h(i + 1, j, k + 1), u), l(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w) - .5
  }
})()
const chip = (a: number, f: number, o = 0) => (x: number, y: number, z: number) => a * (lump(x * f + o, y * f, z * f) + .5 * lump(x * f * 2.3, y * f * 2.3 + o, z * f * 2.3))

const made = new Map<string, Shape>()
function solid(key: string, h: number, build: (part: (color: string, mat: Mat, fine?: number) => Sculpt) => void) {
  let s = made.get(key)
  if (!s) {
    const parts: Sculpt[] = []; build((c, m, fine = 1) => { const p = new Sculpt(c, m, fine); parts.push(p); return p })
    s = shape(); const occ = occluder(parts, h * 3); for (const p of parts) carve(p, h, s, occ); made.set(key, s)
  }
  const g = toGeometry(s, false); g.setAttribute('color', tint(s)); return g
}
/** 여러 겹으로 갈라진 바위 */
const rock = (key: string, seed: number, h: number) => solid(key, h, part => {
  const rng = makeRng(seed), p = part('#8c8492', Mat.stone)
  p.box([0, .62, 0], [.62, .78, .56], .16, { k: .1, rot: [rng() * .3, rng() * 3, rng() * .3 - .15] })
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + rng(), s = .3 + rng() * .24; p.box([Math.cos(a) * .55, s * .75, Math.sin(a) * .55], [s, s * (.8 + rng() * .7), s * .9], .1, { k: .06, rot: [rng() * .5 - .25, rng() * 3, rng() * .5 - .25] }) }
  p.box([.1, 1.25, -.05], [.4, .38, .36], .1, { k: .06, rot: [.2, rng() * 3, .15] })
  const c = chip(.11, 3.4, seed), f = chip(.03, 11, seed); p.disp = (x, y, z) => c(x, y * .7, z) + f(x, y, z) - .012 * Math.abs(Math.sin(y * 9 + lump(x * 2, y, z * 2) * 7)); p.dispMax = .1
})

const GROUND = `
uniform vec4 props[24];
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec4 nz(vec2 p){ return texture2D(uNoise, p); }
const float TAU = 6.2831853;
/** x 틈까지의 거리, y 돌마다의 난수, z 고리 번호, w 빠진 돌 */
vec4 stones(vec2 p){
  p += (vec2(nz(p * .09).r, nz(p * .09 + .37).r) - .5) * .34;
  float r = length(p), a = atan(p.y, p.x) / TAU + .5, r0 = 0., r1 = 2.7, n = 1., id = 0.;
  if (r > 2.7) { r0 = 2.7; r1 = 4.5; n = 13.; id = 1.; } if (r > 4.5) { r0 = 4.5; r1 = 6.7; n = 18.; id = 2.; } if (r > 6.7) { r0 = 6.7; r1 = 8.7; n = 26.; id = 3.; }
  if (r > 8.7) { r0 = 8.7; r1 = 11.; n = 31.; id = 4.; } if (r > 11.) { r0 = 11.; r1 = 12.8; n = 42.; id = 5.; } if (r > 12.8) { r0 = 12.8; r1 = 13.7; n = 58.; id = 6.; } if (r > 13.7) { r0 = 13.7; r1 = 40.; n = 1.; id = 7.; }
  float c = a * n + id * .37, k = floor(c) - n * step(n - .5, floor(c)), q = min(fract(c), 1. - fract(c)) * TAU * r / n, h = hash(vec2(k, id));
  float d = min(r - r0, r1 - r); if (n > 1.) d = min(d, q);
  // 큰 돌 일부는 한 번 더 갈라진다.
  if (id > 1. && id < 6. && h > .55) d = min(d, abs(r - mix(r0, r1, .35 + .3 * hash(vec2(k, id + 9.)))));
  float gone = id > 6.5 ? 1. : step(id < 4. ? .985 : id < 5. ? .9 : id < 6. ? .74 : .55, hash(vec2(k + 5., id * 3.)));
  return vec4(d, h, id, gone);
}
float star(vec2 p, float n, float r, float k){ float a = atan(p.y, p.x), s = TAU / n; a = abs(mod(a + s * .5, s) - s * .5); vec2 q = length(p) * vec2(cos(a), sin(a)); vec2 e0 = vec2(r, 0.), e1 = r * k * vec2(cos(s * .5), sin(s * .5)), e = e1 - e0, w = q - e0; float t = clamp(dot(w, e) / dot(e, e), 0., 1.); return length(w - e * t) * sign(e.x * w.y - e.y * w.x); }
/** 가운데 문양의 새긴 홈 */
float seal(vec2 p){
  float r = length(p); if (r > 2.7) return 0.;
  float g = smoothstep(.05, .02, abs(r - 2.42)) + smoothstep(.04, .015, abs(r - 1.92));
  g += smoothstep(.045, .015, abs(star(p, 8., 1.8, .5))) + smoothstep(.04, .012, abs(star(p, 4., 1.15, .42)));
  g += smoothstep(.05, .02, abs(r - .3)) + smoothstep(.035, .012, abs(r - .95));
  float a = atan(p.y, p.x) / TAU * 32.; float k = hash(vec2(floor(a), 3.)); g += smoothstep(.2, .1, abs(fract(a) - .5)) * step(2.04, r) * step(r, 2.3) * step(.25, abs(fract(r * (3. + k * 5.) + k) - .5) + k * .25);
  return min(1., g);
}
float crack(vec2 p){ float n = nz(p * .11 + .2).r, m = nz(p * .23 + .6).g; return smoothstep(.018, .0, abs(n - .5 + (m - .5) * .12)) * smoothstep(.52, .62, nz(p * .05 + .1).r); }
float grassy(vec2 p, vec4 s){ float r = length(p), n = nz(p * .07).r * .7 + nz(p * .3).g * .3; return smoothstep(-.06, .1, n - .5 + (r - 13.9) * .13 + (s.w > .5 ? .12 : -.1) - (r < 11. ? .25 : 0.)); }
float height(vec2 p){
  vec4 s = stones(p); float g = grassy(p, s), up = 1. - s.w;
  float h = (smoothstep(-.005, .085, s.x) * .75 + (s.y - .5) * .28 + dot(p, vec2(hash(vec2(s.y, 1.)) - .5, hash(vec2(s.y, 2.)) - .5)) * .02 * step(.5, s.z)) * up;
  h += (nz(p * .55).g - .5) * .3 + (nz(p * 1.9).a - .5) * .1 - crack(p) * .5 * up - seal(p) * .38;
  h += (1. - up) * (nz(p * 1.1).b * .35 + nz(p * .6).g * .3 - .45);
  h = mix(h, .35 + nz(p * .4).g * .9 + nz(p * vec2(2.6, 1.5)).a * .7, g);
  return h;
}`

export class Stage {
  group = new THREE.Group()
  private sea: THREE.ShaderMaterial
  private ground: THREE.ShaderMaterial
  private wall: THREE.Mesh
  private rocks = new Map<number, THREE.Object3D>()
  private own: { dispose(): void }[] = []
  private stoneMat: THREE.ShaderMaterial
  private leafMat: THREE.ShaderMaterial
  private flags: Cloth[] = []
  private rockGeo: THREE.BufferGeometry[]

  constructor(r: THREE.WebGLRenderer, private light: Light) {
    const g = this.group, rng = makeRng(17), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), C = new THREE.Color()
    this.stoneMat = paint({ light, moss: 1, glow: new THREE.Color(3.4, 1.5, .5) }); this.leafMat = paint({ light, sway: .09, double: true }); this.own.push(this.stoneMat, this.leafMat)
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, at: [number, number, number, number, number, number?][], tone?: () => THREE.Color) => {
      const m = new THREE.InstancedMesh(geo, mat, at.length); at.forEach(([x, y, z, yaw, s, sy], i) => { m.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(0, yaw, 0)), new THREE.Vector3(s, sy ?? s, s))); if (tone) m.setColorAt(i, tone()) })
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); this.own.push(geo, m); return m
    }
    const polar = (a: number, d: number): [number, number] => [Math.cos(a) * d, Math.sin(a) * d]

    // 기둥, 석등, 문, 주먹 석상
    const pillar = solid('pillar', .05, part => {
      const p = part(STONE, Mat.stone); p.box([0, .16, 0], [.62, .16, .62], .05, { k: .02 }).box([0, .4, 0], [.5, .1, .5], .04, { k: .02 }).limb([0, .4, 0], [0, 2.7, 0], .4, .36, { k: .03 }).box([.25, 3.1, .1], [.7, .42, .7], .05, { cut: true, k: .05, rot: [.35, .4, -.4] })
      const c = chip(.05, 5); p.disp = (x, y, z) => c(x, y, z) + (y > .55 ? .018 * Math.cos(Math.atan2(z, x) * 12) : 0); p.dispMax = .06
      const b = part(GOLD, Mat.metal); b.path(Array.from({ length: 9 }, (_, i) => [Math.cos(i / 8 * TAU) * .43, 1.75, Math.sin(i / 8 * TAU) * .43] as P3), .045)
    })
    const lantern = solid('lantern', .035, part => {
      const p = part(STONE, Mat.stone); p.box([0, .1, 0], [.36, .1, .36], .04).limb([0, .2, 0], [0, .92, 0], .13, .1, { k: .06 }).box([0, .98, 0], [.27, .07, .27], .03, { k: .03 })
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) p.limb([x * .19, 1.02, z * .19], [x * .19, 1.42, z * .19], .042, .042, { k: .01 })
      p.box([0, 1.5, 0], [.37, .06, .37], .05, { k: .03 }).box([0, 1.61, 0], [.23, .07, .23], .05, { k: .08 }).ball([0, 1.76, 0], .08, { k: .04 }); p.disp = chip(.02, 9); p.dispMax = .02
      part('#ffb35a', Mat.crystal).ball([0, 1.22, 0], [.12, .17, .12])
    })
    // 홍살문: 붉은 기둥 둘에 가로대를 걸고 화살 모양 살을 세운다.
    const gate = solid('gate', .06, part => {
      const w = part('#9c2f22', Mat.leather), s = part(STONE, Mat.stone), e = part(GOLD, Mat.metal), hoop = (x: number, y: number, r: number) => e.path(Array.from({ length: 11 }, (_, i) => [x + Math.cos(i / 10 * TAU) * r, y, Math.sin(i / 10 * TAU) * r] as P3), .05)
      for (const x of [-2.6, 2.6]) { w.limb([x, .3, 0], [x, 6.5, 0], .27, .2); s.box([x, .28, 0], [.52, .32, .52], .08, { k: .05 }); hoop(x, .8, .28); hoop(x, 4.35, .245); hoop(x, 5.5, .23); e.limb([x, 6.45, 0], [x, 6.75, 0], .2, .04) }
      w.box([0, 4.65, 0], [3.0, .11, .11], .04).box([0, 5.25, 0], [3.0, .11, .11], .04)
      for (let i = -6; i <= 6; i++) { const x = i * .37, h = 6.35 + (i ? 0 : .55) - Math.abs(i) * .035; w.limb([x, 4.25, 0], [x, h, 0], .055, .045); e.limb([x, h - .02, 0], [x, h + .3, 0], .075, .008) }
      e.path(Array.from({ length: 17 }, (_, i) => [Math.cos(i / 16 * TAU) * .5, 4.98 + Math.sin(i / 16 * TAU) * .5, .1] as P3), .055); const c = part('#2b3f86', Mat.leather); c.limb([0, 4.98, .08], [0, 4.98, .15], .44, .44); const r = part('#c23a26', Mat.leather)
      r.path([[-.36, 5.0, .17], [-.2, 5.2, .17], [.1, 5.24, .17], [.3, 5.1, .17]], [.07, .16, .15, .05], { k: .1 })
    })
    const statue = solid('statue', .075, part => {
      const p = part('#8f8a96', Mat.stone), a = (x: number, y: number, z: number): P3 => [x * 14, 3.3 - y * 14, z * 14]
      p.limb([0, -.5, 0], [0, 2.6, 0], .95, .62, { k: .2 }).limb(a(.006, -.055 + .05, .03), a(.006, -.005, -.03), .5, .47, { k: .3 }).box([0, .1, 0], [1.5, .3, 1.5], .1, { k: .05 })
      p.limb([0, 2.7, .1], [0, 3.5, .1], .66, .66, { k: .3 })
      for (let i = 0; i < 4; i++) { const z = (i - 1.5) * .39; p.limb([.18, 3.75, z], [.1, 4.22, z], .24, .23, { k: .06 }).limb([.1, 4.22, z], [-.52, 4.22, z], .23, .22, { k: .06 }).limb([-.52, 4.22, z], [-.58, 3.62, z], .22, .2, { k: .06 }) }
      p.limb([-.2, 3.0, .75], [-.62, 3.45, .7], .27, .24, { k: .08 }).limb([-.62, 3.45, .7], [-.82, 3.55, .1], .24, .19, { k: .08 })
      const c = chip(.1, 2.6), f = chip(.03, 8); p.disp = (x, y, z) => c(x, y, z) + f(x, y, z); p.dispMax = .09
      const e = part(GOLD, Mat.metal); for (const y of [1.5, 1.85]) e.path(Array.from({ length: 13 }, (_, i) => [Math.cos(i / 12 * TAU) * .82, y, Math.sin(i / 12 * TAU) * .82] as P3), .06)
    })
    const lampAt = [-2.62, -2.08, -1.06, -.52, .35, 2.79].map(a => polar(a, 14.75)), pillarAt = [-2.35, -.79, -.12, 3.26, 1.0, 2.14].map(a => polar(a, 15.6))
    mesh(lantern, this.stoneMat, lampAt.map(([x, z]) => [x, -.02, z, rng() * 3, 1.05])); mesh(pillar, this.stoneMat, pillarAt.map(([x, z], i) => [x, -.05, z, rng() * 6, 1.05, .55 + (i * 37 % 10) / 10 * .75]))
    mesh(gate, this.stoneMat, [[0, -.05, -16.1, 0, 1.12]]); mesh(statue, this.stoneMat, [[-9.4, -.1, -14.2, 1.15, .95], [9.4, -.1, -14.2, -1.99, .95]])

    // 벼랑과 먼 바위섬
    this.rockGeo = [rock('r1', 3, .07), rock('r2', 8, .07)]; const cliffs: [number, number, number, number, number, number?][][] = [[], []]
    for (let i = 0; i < 44; i++) { const a = i / 44 * TAU + rng() * .06, s = 1.5 + rng() * .9, [x, z] = polar(a, RIM + .35 + rng() * .5); cliffs[i % 2].push([x, -1.15 * s - rng() * .5, z, rng() * 6, s, s * 1.05]); const [u, v] = polar(a + .07, RIM + .3); cliffs[(i + 1) % 2].push([u, -6.6, v, rng() * 6, 2.5, 3.4]) }
    for (let i = 0; i < 18; i++) { const [x, z] = polar(i / 18 * TAU + rng() * .3, 27 + rng() * 18), s = 1.6 + rng() * 3.4; cliffs[i % 2].push([x, -6.2, z, rng() * 6, s, s * (.7 + rng() * .9)]) }
    // 멀리 있는 바위는 성기게 빚고 그림자를 만들지 않는다.
    ;[rock('far1', 3, .15), rock('far2', 8, .15)].forEach((geo, i) => { mesh(geo, this.stoneMat, cliffs[i], () => C.setScalar(.62 + rng() * .3)).castShadow = false })

    // 붉은 단풍나무
    const trunk = solid('trunk', .06, part => {
      const p = part('#5d4236', Mat.leather); p.path([[0, -.3, 0], [.12, .9, .05], [-.12, 1.9, -.05], [.1, 2.9, .05]], [.36, .22, .19, .12], { k: .1 })
      for (const [x, y, z, h] of [[1.25, 3.2, .4, 1.5], [-1.2, 3.4, -.3, 1.75], [.2, 3.7, -1.15, 2.1], [-.3, 3.3, 1.15, 1.9], [.5, 4.1, 0, 2.5]]) p.path([[0, h, 0], [x * .5, h + (y - h) * .45, z * .5], [x, y, z]], [.12, .085, .035], { k: .08 })
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; p.limb([0, .1, 0], [Math.cos(a) * .7, -.15, Math.sin(a) * .7], .17, .06, { k: .15 }) }
      const c = chip(.05, 4); p.disp = (x, y, z) => c(x * 1.6, y * .5, z * 1.6); p.dispMax = .05
    })
    const trees = [-2.86, -2.2, -.97, -.33, .12, 3.5, .72, 2.44].map((a, i) => { const [x, z] = polar(a, 16.7 + (i % 3) * .3); return { x, z, s: (z > 3 ? .72 : 1.02) + rng() * .22, yaw: rng() * 6, tone: i % 3 } })
    mesh(trunk, this.stoneMat, trees.map(t => [t.x, -.05, t.z, t.yaw, t.s]))
    const leaf = this.blades(5, () => { const a = rng() * TAU, d = .06 + rng() * .14, y = (rng() - .5) * .1; return { o: [Math.cos(a) * d, y, Math.sin(a) * d], dir: [Math.cos(a), .25 + rng() * .3, Math.sin(a)], len: .19, w: .08 } })
    const spots: { p: THREE.Vector3; n: THREE.Vector3; s: number; c: THREE.Color }[] = [], hue = [['#c9361f', '#f08a2c'], ['#d9502a', '#ffb648'], ['#a92a2c', '#e8662e']]
    for (const t of trees) for (const [bx, by, bz, br] of [[1.25, 3.4, .4, .85], [-1.2, 3.6, -.3, .9], [.2, 3.95, -1.15, .8], [-.3, 3.5, 1.15, .85], [.4, 4.5, 0, 1.0], [0, 3.7, 0, .9]]) for (let i = 0; i < 58; i++) {
      const n = new THREE.Vector3().randomDirection(); n.set(rng() * 2 - 1, rng() * 1.6 - .5, rng() * 2 - 1).normalize()
      const p = new THREE.Vector3(bx, by, bz).add(n.clone().multiply(new THREE.Vector3(br, br * .62, br)).multiplyScalar(.8 + rng() * .3)).multiplyScalar(t.s).applyAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); p.x += t.x; p.z += t.z
      spots.push({ p, n, s: (1.15 + rng() * .8) * t.s, c: new THREE.Color(hue[t.tone][0]).lerp(new THREE.Color(hue[t.tone][1]), Math.max(0, Math.min(1, n.y * .55 + .25 + rng() * .4))) })
    }
    const crown = new THREE.InstancedMesh(leaf, this.leafMat, spots.length), Y = new THREE.Vector3(0, 1, 0)
    spots.forEach((q, i) => { crown.setMatrixAt(i, M.compose(q.p, Q.setFromUnitVectors(Y, q.n), new THREE.Vector3().setScalar(q.s))); crown.setColorAt(i, q.c) })
    crown.castShadow = crown.receiveShadow = true; crown.frustumCulled = false; g.add(crown); this.own.push(leaf, crown)

    // 풀
    const tuft = this.blades(7, () => { const a = rng() * TAU, l = .16 + rng() * .16; return { o: [Math.cos(a) * .05, 0, Math.sin(a) * .05], dir: [Math.cos(a) * .55, 1, Math.sin(a) * .55], len: l, w: .022 } })
    const turf: [number, number, number, number, number, number?][] = []
    for (let i = 0; i < 2600; i++) { const a = rng() * TAU, d = 12.9 + Math.sqrt(rng()) * 4.4; if (d < 13.8 && rng() < .75) continue; if (Math.sin(a * 5 + d) + rng() < -.1) continue; const [x, z] = polar(a, d); turf.push([x, 0, z, rng() * 6, .8 + rng() * .9]) }
    const grass = mesh(tuft, this.leafMat, turf, () => C.set('#5c7f2c').lerp(new THREE.Color(rng() < .12 ? '#d8b24a' : '#93a83c'), rng())); grass.castShadow = false

    // 바닥은 한 번만 자세히 그려 두고 계속 쓴다.
    const blots = [...lampAt.map(([x, z]) => new THREE.Vector4(x, z, .5, 1)), ...pillarAt.map(([x, z]) => new THREE.Vector4(x, z, .85, 0)), ...trees.map(t => new THREE.Vector4(t.x, t.z, .8, 0)), new THREE.Vector4(-9.4, -14.2, 1.7, 0), new THREE.Vector4(9.4, -14.2, 1.7, 0), new THREE.Vector4(-2.9, -16.1, .8, 0), new THREE.Vector4(2.9, -16.1, .8, 0)]
    const [map, norm] = this.bake(r, blots)
    this.ground = new THREE.ShaderMaterial({
      lights: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), map: { value: map }, norm: { value: norm }, ring: { value: 99 }, uNoise: { value: noiseTex }, size: { value: RIM } },
      vertexShader: `varying vec3 vW; varying vec2 vP; \n#include <common>\n#include <shadowmap_pars_vertex>\nvoid main(){ vP = position.xy;\n#include <beginnormal_vertex>\n#include <defaultnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>\n#include <shadowmap_vertex>\n vW = (modelMatrix * vec4(position, 1.)).xyz; }`,
      fragmentShader: `varying vec3 vW; varying vec2 vP; uniform sampler2D map, norm; uniform float ring, size;
        #include <common>
        #include <packing>
        #include <bsdfs>
        #include <lights_pars_begin>
        #include <shadowmap_pars_fragment>
        #include <shadowmask_pars_fragment>
        ${LIGHT_GLSL}
        void main(){
          vec2 p = vW.xz, u = p / (2. * size) + .5; vec4 c = texture2D(map, u), n = texture2D(norm, u); vec3 base = pow(c.rgb * c.rgb, vec3(1.18)) * .92, N = normalize(vec3(n.x * 2. - 1., .62, n.y * 2. - 1.)), V = normalize(cameraPosition - vW);
          float sh = getShadowMask(), cloud = smoothstep(.34, .62, texture2D(uNoise, p * .016 + uTime * vec2(.006, .0025)).r); sh *= mix(.5, 1., cloud);
          float lit = smoothstep(.1, .95, dot(N, uSun)) * sh;
          vec3 col = base * (mix(uEarth, uSky, .8) * n.b + uSunC * lit * mix(.6, 1., n.b));
          col += base * uSunC * pow(max(0., dot(N, normalize(uSun + V))), 34.) * sh * .55 * c.a;
          col += (base + .015) * lamps(vW, N);
          float inlay = n.a, pulse = .55 + .45 * sin(uTime * 1.3 - length(p) * 1.6); col += inlay * vec3(1.0, .52, .16) * (.35 + pulse * .55);
          float r = length(p);
          if (ring < 90.) {
            float k = texture2D(uNoise, p * .12 + uTime * vec2(.03, .05)).r * .6 + texture2D(uNoise, p * .33 - uTime * .07).g * .4, out_ = smoothstep(ring - .05, ring + .5, r);
            col = mix(col, base * vec3(.5, .1, .16), out_ * .75); col += out_ * vec3(1.5, .16, .14) * smoothstep(.5, .66, k) * .9; col += vec3(3., .5, .25) * exp(-abs(r - ring) * 7.);
          }
          gl_FragColor = vec4(col, 1.);
        }`,
    })
    Object.assign(this.ground.uniforms, light, { uNoise: { value: noiseTex } })
    const top = new THREE.Mesh(new THREE.CircleGeometry(RIM + .25, 80), this.ground); top.rotation.x = -Math.PI / 2; top.receiveShadow = true; g.add(top); this.own.push(top.geometry, this.ground)

    this.sea = new THREE.ShaderMaterial({
      uniforms: { ...light, uNoise: { value: noiseTex } },
      vertexShader: 'varying vec2 p; varying vec3 w; void main(){ p = (modelMatrix * vec4(position, 1.)).xz; w = vec3(p.x, -5.6, p.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 p; varying vec3 w; ${LIGHT_GLSL}
        void main(){
          float t = uTime, r = length(p); vec2 q = p * .05; float a = texture2D(uNoise, q + t * vec2(.008, .012)).b, b = texture2D(uNoise, q * 1.7 - t * vec2(.011, .006)).b, n = texture2D(uNoise, q * .4 + t * .004).r;
          float wave = abs(a - b), shore = r - 18.6 - (n - .5) * 5.; vec3 c = mix(vec3(.10, .42, .44), vec3(.012, .09, .17), smoothstep(-1., 11., shore)); c += vec3(.05, .16, .18) * smoothstep(.2, .0, wave) * .8 + (n - .5) * .06;
          float foam = smoothstep(.55, .95, sin(shore * 2.2 - t * 1.1) * .5 + .5 + (a - .4) * .7) * smoothstep(4.5, 0., shore) + smoothstep(.9, 0., shore);
          c = mix(c, vec3(.75, .88, .9), clamp(foam, 0., 1.) * .8); c += vec3(1.7, 1.5, 1.1) * smoothstep(.035, .0, wave) * smoothstep(.62, .75, a + b * .4) * .5; c += lamps(w, vec3(0., 1., 0.)) * .1;
          c = mix(c, vec3(.16, .28, .4), smoothstep(26., 70., r) * .8); gl_FragColor = vec4(c, 1.);
        }`,
    })
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), this.sea); sea.rotation.x = -Math.PI / 2; sea.position.y = -5.6; g.add(sea); this.own.push(sea.geometry, this.sea)

    this.wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 96, 1, true).translate(0, .5, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: light.uTime, uNoise: { value: noiseTex } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 u; uniform float uTime; uniform sampler2D uNoise; void main(){ float n = texture2D(uNoise, vec2(u.x * 9., u.y * .3 - uTime * .35)).r * .6 + texture2D(uNoise, vec2(u.x * 21., u.y * .5 - uTime * .8)).g * .4, e = smoothstep(.3 + u.y * .5, .6 + u.y * .5, n + .1); gl_FragColor = vec4(mix(vec3(1.6, .12, .1), vec3(2.6, 1.1, .35), e * (1. - u.y)) * e * .9, 1.); }`,
    })); this.wall.visible = false; g.add(this.wall); this.own.push(this.wall.geometry, this.wall.material as THREE.Material)

    // 바람에 날리는 잎
    const n = 70, fly = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(.11, .07); fly.index = base.index; fly.setAttribute('position', base.attributes.position); fly.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n * 4 }, () => rng())), 4)); fly.instanceCount = n
    const drift = new THREE.Mesh(fly, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: light.uTime }, vertexShader: `attribute vec4 seed; uniform float uTime; varying float k; void main(){ float t = uTime * (.35 + seed.w * .3) + seed.x * 40.; vec3 o = vec3(mod(seed.x * 34. + t * 1.6, 34.) - 17., mod(seed.y * 7. - t * .45, 7.), mod(seed.z * 34. + t * .8 + sin(t) * .8, 34.) - 17.); float a = t * 2.3 + seed.w * 6., b = t * 1.7; vec3 p = position; p.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xy; p.yz = mat2(cos(b), -sin(b), sin(b), cos(b)) * p.yz; k = .5 + .5 * sin(b); p *= smoothstep(6., 9., distance(o, cameraPosition)); gl_Position = projectionMatrix * viewMatrix * vec4(o + p, 1.); }`, fragmentShader: 'varying float k; void main(){ gl_FragColor = vec4(mix(vec3(.42, .05, .03), vec3(1.05, .38, .1), k), 1.); }' }))
    drift.frustumCulled = false; g.add(drift); this.own.push(fly, base, drift.material as THREE.Material)

    // 문에 걸린 깃발
    const cloth = paint({ light, double: true }); this.own.push(cloth)
    for (const x of [-1.55, 1.55]) { const o = new THREE.Object3D(); o.position.set(x * 1.12, 4.6, -15.92); g.add(o); o.updateMatrixWorld(true); const c = new Cloth(Array.from({ length: 6 }, (_, i) => ({ bone: o, p: new THREE.Vector3((i / 5 - .5) * 1.1, 0, 0) })), 9, 2.3, .05, '#8f1d22', cloth, [], new THREE.Vector3(0, 0, 1), o); g.add(c.mesh); this.flags.push(c) }
  }
  /** 잎이나 풀잎 몇 장을 묶은 작은 다발 */
  private blades(n: number, make: () => { o: number[]; dir: number[]; len: number; w: number }) {
    const g = new THREE.BufferGeometry(), P: number[] = [], N: number[] = [], C: number[] = [], A: number[] = [], U: number[] = [], I: number[] = [], d = new THREE.Vector3(), s = new THREE.Vector3()
    for (let i = 0; i < n; i++) {
      const b = make(), k = P.length / 3; d.set(b.dir[0], b.dir[1], b.dir[2]).normalize(); s.crossVectors(d, new THREE.Vector3(.3, .9, .2)).normalize()
      for (const [t, w] of [[0, .35], [.5, 1], [1, 0]]) for (const e of w ? [-1, 1] : [0]) { P.push(b.o[0] + d.x * b.len * t + s.x * e * w * b.w, b.o[1] + d.y * b.len * t + s.y * e * w * b.w - t * t * b.len * .15, b.o[2] + d.z * b.len * t + s.z * e * w * b.w); N.push(0, 1, 0); C.push(1, 1, 1); A.push(.35 + .65 * t, 0, Mat.leaf, t); U.push(0, 0) }
      I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4)
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aux', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I)
    return g
  }
  private bake(r: THREE.WebGLRenderer, blots: THREE.Vector4[]) {
    const S = 3072, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad)
    const props = { value: Array.from({ length: 24 }, (_, i) => blots[i] ?? new THREE.Vector4(99, 99, 1, 0)) }
    const shot = (main: string) => {
      const t = new THREE.WebGLRenderTarget(S, S, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }), m = new THREE.ShaderMaterial({ depthTest: false, uniforms: { uNoise: { value: noiseTex }, props }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `varying vec2 u; uniform sampler2D uNoise; ${GROUND} void main(){ vec2 p = (u - .5) * ${(RIM * 2).toFixed(2)}; ${main} }` })
      quad.material = m; r.setRenderTarget(t); r.render(scene, cam); r.setRenderTarget(null); m.dispose(); this.own.push(t); return t.texture
    }
    const color = shot(`
      vec4 s = stones(p); float r = length(p), g = grassy(p, s), up = 1. - s.w, big = nz(p * .06).r, mid = nz(p * .31).g, fine = nz(p * 1.3).a;
      vec3 stone = mix(vec3(.235, .215, .245), vec3(.47, .425, .385), clamp(s.y * .55 + (big - .5) * 1.3 + .25, 0., 1.)); stone = mix(stone, stone * vec3(.8, .92, 1.12), step(.7, hash(vec2(s.y, 4.))) * .7);
      stone *= .74 + mid * .34 + fine * .2; stone *= mix(.68, 1., smoothstep(.0, .2, s.x)); stone += .055 * smoothstep(.16, .05, s.x) * smoothstep(.02, .06, s.x);
      vec3 dirt = mix(vec3(.115, .078, .062), vec3(.27, .19, .13), nz(p * .42).g * .8 + fine * .35 - .1); dirt = mix(dirt, vec3(.36, .33, .31), smoothstep(.16, .07, nz(p * 1.1).b) * .8);
      vec3 grass = mix(vec3(.05, .115, .035), vec3(.225, .29, .06), clamp(nz(p * .16).r * 1.5 - .3 + (nz(p * vec2(2.6, 1.5)).a - .5) * .9, 0., 1.)); grass = mix(grass, vec3(.42, .36, .1), smoothstep(.6, .8, nz(p * .1 + .5).r) * .5);
      float gap = smoothstep(.055, .01, s.x), moss = smoothstep(.5, .72, big * .55 + mid * .5 + (r - 9.) * .02) * (.35 + gap);
      vec3 c = mix(dirt, stone, up); c = mix(c, mix(vec3(.06, .045, .055), vec3(.07, .1, .035), smoothstep(3., 11., r)), gap * up * .85); c = mix(c, vec3(.13, .185, .05) * (.6 + mid), clamp(moss, 0., 1.) * up * .75);
      c *= 1. - crack(p) * .72 * up; c = mix(c, grass, g);
      float e = seal(p); if (r < 2.7) { c = mix(c, c * vec3(1.08, .98, .86), .7); c = mix(c, vec3(.42, .24, .07) * (.7 + mid * .6), e * .9); }
      c *= 1. - .3 * smoothstep(.045, .0, abs(r - 2.7)); c *= mix(.8, 1.06, smoothstep(.3, .65, nz(p * .035 + .3).r));
      for (int i = 0; i < 24; i++) { float d = length(p - props[i].xy); c *= mix(.3, 1., smoothstep(props[i].z * .55, props[i].z * 1.55, d)); c += c * vec3(2.4, 1.15, .4) * props[i].w * exp(-d * 1.15); }
      gl_FragColor = vec4(sqrt(clamp(c, 0., 1.)), (1. - g) * up * smoothstep(.35, .7, mid));`)
    const normal = shot(`
      float e = .014, h = height(p), hx = height(p + vec2(e, 0.)), hy = height(p + vec2(0., e)); vec2 n = vec2(h - hx, h - hy) / e * .052; vec4 s = stones(p); float g = grassy(p, s);
      float ao = mix(mix(.4, 1., smoothstep(-.02, .16, s.x)), .85, max(s.w, g)); ao *= 1. - crack(p) * .4;
      gl_FragColor = vec4(clamp(n, -1., 1.) * .5 + .5, ao, seal(p) * smoothstep(.35, .6, nz(p * .5).r) * .8);`)
    quad.geometry.dispose(); return [color, normal]
  }
  addRock(id: number, x: number, z: number, r: number) {
    const m = new THREE.Mesh(this.rockGeo[id % 2], this.stoneMat); m.castShadow = m.receiveShadow = true; m.position.set(x, -.06, z); m.rotation.y = id * 2.4; m.scale.setScalar(r * 1.02); m.scale.y *= 1.12
    this.rocks.set(id, m); this.group.add(m)
  }
  removeRock(id: number) { const g = this.rocks.get(id); if (g) { g.removeFromParent(); this.rocks.delete(id) } }
  update(t: number, dt: number, ring: number) {
    this.light.uTime.value = t; const on = ring < ARENA - .02
    this.ground.uniforms.ring.value = on ? ring : 99; this.wall.visible = on; this.wall.scale.set(ring, 1.15, ring); for (const f of this.flags) f.update(t, dt, 1.4)
  }
  free() { for (const o of this.own) o.dispose(); this.rockGeo.forEach(g => g.dispose()); this.flags.forEach(f => f.free()) }
}
