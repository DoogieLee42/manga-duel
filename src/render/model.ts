import * as THREE from 'three'
import type { CharacterSpec } from '../core/types'
import { B, TAIL, buildBody, frame, skeleton, type Frame } from './body'
import { Cloth, type Hit, type Pin } from './cloth'
import { drawFace, type Mood } from './face'
import { makeLight, noiseTex, paint, type Light } from './paint'
import { tint, toGeometry } from './sculpt'

/** 관절 각도의 묶음. x 회전은 음수일 때 팔다리가 앞으로 나간다. 발은 저절로 땅에 맞춰지고, y 와 lift 는 거기서 더 뜨는 높이다. */
export interface Pose {
  y: number; lift: number; pitch: number; yaw: number; roll: number; spin: number
  tx: number; ty: number; tz: number; hx: number; hy: number
  la: number; lz: number; le: number; ra: number; rz: number; re: number
  ll: number; lk: number; rl: number; rk: number; sp: number
}
const REST: Pose = { y: 0, lift: 0, pitch: 0, yaw: 0, roll: 0, spin: 0, tx: 0, ty: 0, tz: 0, hx: 0, hy: 0, la: 0, lz: .2, le: -.35, ra: 0, rz: .2, re: -.35, ll: 0, lk: .05, rl: 0, rk: .05, sp: .1 }
export const pose = (p: Partial<Pose>): Pose => ({ ...REST, ...p })

export const POSES = {
  stand: pose({ tx: .14, ty: -.42, la: -.75, le: -1.45, lz: .38, ra: -.2, re: -1.75, rz: .42, ll: -.5, lk: .55, rl: .32, rk: .5, sp: .2, hx: -.08, hy: .4 }),
  proud: pose({ la: .12, lz: .62, le: -1.5, ra: .12, rz: .62, re: -1.5, ll: -.12, lk: .06, rl: .1, rk: .06, sp: .2, tx: -.1, hx: .04 }),
  hero: pose({ tx: .1, ty: -.3, la: -.35, lz: .5, le: -1.2, ra: .25, rz: .5, re: -1.15, ll: -.42, lk: .35, rl: .28, rk: .28, sp: .2, hx: -.02, hy: .32 }),
  wind: pose({ ty: .95, tx: .15, ra: 1.0, re: -2.1, rz: .65, la: -1.25, le: -.45, ll: -.75, lk: .85, rl: .6, rk: .45, sp: .16, hy: -.75 }),
  punch: pose({ ty: -1.0, tx: .32, ra: -1.6, re: -.02, rz: -.05, la: .8, le: -1.9, lz: .35, ll: -1.0, lk: 1.0, rl: .8, rk: .12, sp: .14, hy: .85 }),
  punchL: pose({ ty: .9, tx: .32, la: -1.6, le: -.02, lz: -.05, ra: .7, re: -1.9, rz: .35, rl: -1.0, rk: 1.0, ll: .8, lk: .12, sp: .14, hy: -.75 }),
  charge: pose({ tx: .28, la: .45, le: -1.9, lz: .75, ra: .45, re: -1.9, rz: .75, ll: -.95, lk: 1.3, rl: .1, rk: 1.05, sp: .34, hx: -.25 }),
  blast: pose({ tx: .16, la: -1.55, le: -.1, lz: -.16, ra: -1.55, re: -.1, rz: -.16, ll: -.85, lk: .85, rl: .62, rk: .25, sp: .2 }),
  raise: pose({ tx: -.2, la: -2.85, le: -.2, lz: .22, ra: -2.85, re: -.2, rz: .22, hx: -.35, ll: -.2, lk: .15, rl: .2, rk: .2, sp: .22 }),
  spread: pose({ tx: -.22, la: -.35, lz: 1.45, le: -.2, ra: -.35, rz: 1.45, re: -.2, hx: -.3, ll: -.5, lk: .6, rl: .35, rk: .5, sp: .35 }),
  guard: pose({ tx: .16, la: -1.35, le: -1.75, lz: -.3, ra: -1.15, re: -1.55, rz: -.3, ll: -.75, lk: .95, rl: .45, rk: .75, sp: .2 }),
  fly: pose({ lift: .35, pitch: .85, ra: -2.6, re: 0, la: .5, le: -.3, ll: .3, rl: .1, rk: .7, hx: -.65 }),
  tuck: pose({ tx: 1.0, hx: .6, la: -1.5, le: -1.8, ra: -1.5, re: -1.8, ll: -2.0, lk: 2.2, rl: -1.9, rk: 2.2, sp: .12 }),
  hurt: pose({ pitch: -.25, tx: -.4, hx: .35, la: -.95, lz: .85, le: -.5, ra: -.95, rz: .85, re: -.5, ll: -.55, lk: .45, rl: .05, rk: .6 }),
  slump: pose({ tx: .65, hx: .55, la: -.3, le: -.15, lz: .1, ra: -.3, re: -.15, rz: .1, ll: -.6, lk: 1.15, rl: -.2, rk: 1.1, sp: .16 }),
  ko: pose({ lift: .16, pitch: -1.5, la: -.4, lz: 1.3, le: -.3, ra: -.4, rz: 1.2, re: -.4, ll: -.2, lk: .35, rl: .1, rk: .6, sp: .2 }),
}

export interface ModelOpts { light?: Light; direct?: boolean; grain?: number }

export class Model {
  root = new THREE.Group()
  readonly height: number
  readonly f: Frame
  private b: THREE.Bone[]
  private lean = new THREE.Group()
  private mat: THREE.ShaderMaterial
  private clothMat: THREE.ShaderMaterial
  private skin: THREE.SkinnedMesh
  private cloths: Cloth[] = []
  private faces = new Map<Mood, THREE.CanvasTexture>()
  private mood: Mood | null = null
  private cur: Pose = { ...POSES.stand }
  private aura: THREE.Mesh | null = null
  private flash = 0
  private sway = { x: 0, v: 0, yaw: NaN }

  constructor(readonly spec: CharacterSpec, o: ModelOpts = {}) {
    const light = o.light ?? makeLight(), f = this.f = frame(spec), k = spec.look, has = (n: string) => spec.features.includes(n as never)
    this.height = f.height
    const b = this.b = skeleton(f), shape = buildBody(spec, o.grain ?? .019)
    const geo = toGeometry(shape, true)
    geo.setAttribute('color', tint(shape, { skin: k.skin, main: k.main, accent: k.accent, hair: k.hairColor, dark: '#2d2733' }))
    let seed = 0; for (const c of spec.name) seed = (seed * 31 + c.charCodeAt(0)) % 97
    this.mat = paint({ light, direct: o.direct, height: this.height, seed: seed / 97, glow: new THREE.Color(2.2, .3, .35) })
    this.clothMat = paint({ light, direct: o.direct, double: true, seed: seed / 97 })
    this.skin = new THREE.SkinnedMesh(geo, this.mat); this.skin.castShadow = this.skin.receiveShadow = true; this.skin.frustumCulled = false
    this.root.add(this.lean, this.skin); this.lean.add(b[B.hips]); this.root.updateMatrixWorld(true)
    this.skin.bind(new THREE.Skeleton(b), new THREE.Matrix4())
    const head = b[B.head].localToWorld(new THREE.Vector3(0, f.hr * .93, f.hr * .1)); this.mat.uniforms.uHead.value.set(head.x, head.y, f.hr); this.mat.uniforms.uHasFace.value = 1

    // 흔들리는 천
    const g = f.g, hit = (a: number, c: number, r: number): Hit => ({ a: b[a], b: b[c], r }), legs = [hit(B.LT, B.LS, .125 * g), hit(B.RT, B.RS, .125 * g), hit(B.LS, B.LFt, .095 * g), hit(B.RS, B.RFt, .095 * g)]
    const add = (pins: Pin[], rows: number, len: number, flare: number, color: string, hits: Hit[], out: [number, number, number], ref: number) => { const c = new Cloth(pins, rows, len, flare, color, this.clothMat, hits, new THREE.Vector3(...out), b[ref]); this.cloths.push(c); this.root.add(c.mesh) }
    const arc = (bone: number, n: number, a0: number, a1: number, rx: number, rz: number, y: number, z = 0, dip = 0): Pin[] => Array.from({ length: n }, (_, i) => { const a = a0 + (a1 - a0) * i / (n - 1); return { bone: b[bone], p: new THREE.Vector3(Math.sin(a) * rx, y + dip * Math.cos(a), Math.cos(a) * rz + z) } })
    if (k.outfit === 'coat') add(arc(B.hips, 17, .42, Math.PI * 2 - .42, .182 * g, .15 * g, f.torso * .06), 11, f.leg * .74, .3, k.main, legs, [0, 0, -1], B.hips)
    if (k.outfit === 'gi') for (const [x, l] of [[.03, .5], [.1, .42]]) add([{ bone: b[B.hips], p: new THREE.Vector3(x, f.torso * .07, .175 * g) }, { bone: b[B.hips], p: new THREE.Vector3(x + .075, f.torso * .07, .165 * g) }], 8, l * f.H, .1, k.accent, legs, [0, 0, 1], B.hips)
    if (k.outfit === 'vest') add(arc(B.hips, 6, -.5, .5, .175 * g, .158 * g, 0), 8, f.leg * .42, .12, k.main, legs, [0, 0, 1], B.hips)
    if (has('cape')) add(arc(B.chest, 13, Math.PI * .56, Math.PI * 1.44, f.sw * 1.12, .16 * g, f.torso * .43, 0), 14, (f.leg + f.torso) * .86, .34, k.accent, [...legs, hit(B.hips, B.chest, .19 * g), hit(B.LU, B.LF, .1 * g), hit(B.RU, B.RF, .1 * g)], [0, 0, -1], B.chest)

    if (!o.direct) {
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: light.uTime, uNoise: { value: noiseTex }, c: { value: new THREE.Color() }, a: { value: 0 } },
        vertexShader: 'varying vec2 u; varying float f; void main(){ u = uv; vec4 p = modelViewMatrix * vec4(position, 1.); f = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }',
        fragmentShader: `varying vec2 u; varying float f; uniform float uTime, a; uniform vec3 c; uniform sampler2D uNoise;
          void main(){ float n = texture2D(uNoise, vec2(u.x * 2., u.y * .55 - uTime * .9)).r * .6 + texture2D(uNoise, vec2(u.x * 5., u.y * 1.1 - uTime * 1.7)).g * .4;
            float e = smoothstep(.36 + u.y * .42, .62 + u.y * .42, n + .12) * smoothstep(0., .12, u.y) * smoothstep(.05, .7, f);
            gl_FragColor = vec4((c * 1.5 + vec3(1.) * smoothstep(.6, 1., e) * .5) * e * a, 1.); }`,
      })
      this.aura = new THREE.Mesh(new THREE.CylinderGeometry(.72, .5, 1, 28, 1, true), m); this.aura.scale.set(f.sw * 3.1, this.height * 1.5, f.sw * 3.1); this.aura.position.y = this.height * .74; this.aura.visible = false; this.aura.renderOrder = 6; this.root.add(this.aura)
    }
    this.setMood('calm'); this.apply(); this.root.updateMatrixWorld(true)
  }

  setMood(m: Mood) {
    if (m === this.mood) return
    this.mood = m
    let t = this.faces.get(m)
    if (!t) this.faces.set(m, t = drawFace(this.spec, m))
    this.mat.uniforms.uFace.value = t; this.mat.uniforms.uGlowEye.value = m === 'awake' ? 1 : 0
  }
  /** 표정 그림을 미리 만들어 싸움 도중에 멈칫하지 않게 한다. */
  warm() { for (const m of ['shout', 'hurt', 'ko', 'awake', 'calm'] as const) this.setMood(m) }
  hit(k = 1) { this.flash = k }
  glow(color: string | null, power = 1) {
    const c = this.mat.uniforms.uAura.value as THREE.Color
    if (color) c.set(color).multiplyScalar(power * .85); else c.setRGB(0, 0, 0)
    ;(this.clothMat.uniforms.uAura.value as THREE.Color).copy(c).multiplyScalar(.5)
    if (this.aura) { this.aura.visible = !!color; if (color) { const u = (this.aura.material as THREE.ShaderMaterial).uniforms; u.c.value.set(color); u.a.value = power } }
  }
  /** 관절을 목표 자세로 부드럽게 옮긴다. rate 가 클수록 빠르다. */
  toward(p: Pose, rate: number, dt: number) {
    const k = 1 - Math.exp(-rate * dt)
    for (const n of Object.keys(p) as (keyof Pose)[]) this.cur[n] += (p[n] - this.cur[n]) * k
  }
  snap(p: Pose) { this.cur = { ...p } }
  /** 정지 그림을 뽑기 전에 천이 자연스럽게 늘어지도록 미리 흔들어 둔다. */
  settle(t = .3) { this.apply(); this.root.updateMatrixWorld(true); for (let i = 0; i < 45; i++) for (const c of this.cloths) c.update(t + i / 60, 1 / 60, .5) }

  update(t: number, dt: number, speed = 0) {
    const { b, sway } = this
    this.apply(t)
    let turn = this.root.rotation.y - (Number.isNaN(sway.yaw) ? this.root.rotation.y : sway.yaw); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); sway.yaw = this.root.rotation.y
    const want = Math.min(.9, speed * .09) + Math.sin(t * 2.3) * .05
    sway.v += ((want - sway.x) * 90 - sway.v * 9) * dt; sway.x += sway.v * dt
    const side = Math.max(-.6, Math.min(.6, -turn * 2.5)) + Math.sin(t * 1.7) * .03
    for (const [i, k] of [[B.h1, .45], [B.h2, .6], [B.h3, .7]]) b[i].rotation.set(sway.x * k, 0, side * k)
    const flap = Math.sin(t * (speed > 3 ? 9 : 2.6)) * (speed > 3 ? .3 : .12)
    b[B.wl1].rotation.set(0, .15 + flap + speed * .02, .12 + flap * .5); b[B.wr1].rotation.set(0, -.15 - flap - speed * .02, -.12 - flap * .5); b[B.wl2].rotation.y = flap * .8; b[B.wr2].rotation.y = -flap * .8
    for (let i = 0; i < TAIL; i++) b[B.t0 + i].rotation.set(i ? .16 + (i > 3 ? .2 : -.1) + Math.sin(t * 2.1 - i * .5) * .07 : .75 + Math.min(.5, speed * .06), 0, Math.sin(t * 2.7 - i * .6) * .16 + side * .2)
    this.root.updateMatrixWorld(true)
    for (const c of this.cloths) c.update(t, dt, 1 + speed * .12)
    this.flash = Math.max(0, this.flash - dt * 9)
    this.mat.uniforms.uFlash.value = this.clothMat.uniforms.uFlash.value = this.flash > .05 ? Math.min(1, this.flash) * .8 : 0
  }
  private apply(t = 0) {
    const c = this.cur, b = this.b, f = this.f, L = (f.leg - .02 - f.ankle) / 2, breath = Math.sin(t * 2.4) * .018
    this.lean.rotation.set(c.pitch, c.yaw, c.roll); this.lean.position.y = c.lift
    const deep = (a: number, k: number) => (Math.cos(a) + Math.cos(a + k)) * L * Math.cos(c.sp)
    b[B.hips].position.y = Math.max(deep(c.ll, c.lk), deep(c.rl, c.rk)) + f.ankle + .02 + c.y; b[B.hips].rotation.set(c.spin, c.ty * .28, 0)
    b[B.spine].rotation.set(c.tx * .5, c.ty * .3, c.tz * .5); b[B.chest].rotation.set(c.tx * .5 - breath, c.ty * .42, c.tz * .5); b[B.head].rotation.set(c.hx + breath, c.hy, 0)
    b[B.LU].rotation.set(c.la, 0, c.lz + breath); b[B.RU].rotation.set(c.ra, 0, -c.rz - breath); b[B.LF].rotation.x = c.le; b[B.RF].rotation.x = c.re
    // 허리를 틀어도 다리는 제자리에 남는다.
    const y = -c.ty * .28
    b[B.LT].rotation.set(c.ll, y, c.sp); b[B.RT].rotation.set(c.rl, y, -c.sp); b[B.LS].rotation.x = c.lk; b[B.RS].rotation.x = c.rk
    const foot = (a: number, k: number) => Math.max(-.6, Math.min(.75, -(a + k) * (c.lift > .1 || c.spin ? .2 : a > .2 ? .72 : 1)))
    b[B.LFt].rotation.set(foot(c.ll, c.lk), .3, -c.sp * .8); b[B.RFt].rotation.set(foot(c.rl, c.rk), -.3, c.sp * .8)
  }
  /** 오른손의 월드 위치 */
  hand(out: THREE.Vector3) { return this.b[B.RH].localToWorld(out.set(0, -.08, 0)) }
  headPos(out: THREE.Vector3) { return this.b[B.head].localToWorld(out.set(0, this.f.hr * .9, 0)) }
  /** 빠르게 움직일 때 남기는 잔상용으로 지금 자세를 굳힌다. */
  ghost(mat: THREE.Material) {
    const m = new THREE.SkinnedMesh(this.skin.geometry, mat), s = this.skin.skeleton, copy = new THREE.Skeleton(s.bones, s.boneInverses)
    s.update(); copy.computeBoneTexture(); copy.boneMatrices!.set(s.boneMatrices!.subarray(0, copy.boneMatrices!.length)); copy.boneTexture!.needsUpdate = true; copy.update = () => {}
    m.bind(copy, new THREE.Matrix4()); m.frustumCulled = false; return m
  }
  free() {
    this.root.removeFromParent(); this.skin.geometry.dispose(); this.skin.skeleton.dispose(); for (const c of this.cloths) c.free()
    if (this.aura) { this.aura.geometry.dispose(); (this.aura.material as THREE.Material).dispose() }
    for (const t of this.faces.values()) t.dispose()
    this.mat.dispose(); this.clothMat.dispose()
  }
}
