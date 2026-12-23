import * as THREE from 'three'
import { ARENA, DODGE_TIME, segDist, type Fighter, type GameEvent, type World } from '../core/sim'
import type { Element, Skill, V2 } from '../core/types'
import { AWAKE, Fx, Kind, Mark, PALS, PLAIN, palOf, type Pal } from './fx'
import { Model, POSES, pose, type Pose } from './model'
import { makeLight } from './paint'
import { Post } from './post'
import { BEATS, CLASH_TIME, lead } from '../core/clash'
import { Sky } from './sky'
import { Stage } from './stage'
import type { Shot } from '../director'

const HEAVY = ['콰앙', '쾅', '빠각', '퍼억']
const FLAVOR: Record<Element, string> = { fire: '화르륵', steel: '까앙', ice: '쩌적', wind: '휘이잉', thunder: '파지직', shadow: '스으윽' }
export const SFX_WORDS = [...HEAVY, ...Object.values(FLAVOR), '콰과광!!', '쿠웅', '쿠과광', '간파', '두두두두', '챙', '비틀', '쩌엉', '콰드득', '0123456789'].join('')
const any = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)], TAU = Math.PI * 2, rnd = (n: number) => (Math.random() - .5) * 2 * n
const BLUE = '#3fa2ff', RED = '#ff3a30'

interface Duel { g: THREE.Group; own: THREE.Mesh[]; arms: THREE.Mesh[][]; orbs: THREE.Mesh[]; p: [Pal, Pal]; m: THREE.Vector3; kick: [number, number]; alive: { v: boolean }; lamp: { p: THREE.Vector3 }[]; acc: number; calm: number }
interface Body { m: Model; x: number; z: number; yaw: number; gait: number; mark: Mark | null; markSkill: Skill | null; punch: number; trail: number; ghost: number; koT: number; kvx: number; kvz: number; koY: number; koVy: number; foot: THREE.Mesh; swung: boolean }

export function markFor(s: Skill, color: string, strength = 1): Mark | null {
  switch (s.spec.form) {
    case 'barrage': return new Mark('cone', s.range, 0, color, strength)
    case 'strike': case 'beam': case 'dash': case 'projectile': return new Mark('line', s.range, s.radius, color, strength)
    case 'nova': case 'meteor': case 'field': return new Mark('circle', s.radius, 0, color, strength)
    default: return null
  }
}

export class View {
  readonly cam = new THREE.PerspectiveCamera(36, 1, .5, 160)
  /** 조작에 쓰는 평소 시점. 연출 중에도 마우스 위치는 이 시점으로 읽는다. */
  private play = new THREE.PerspectiveCamera(36, 1, .5, 160)
  shake = 1
  /** 화면 움직임을 줄이는 설정이면 시점을 바꾸지 않는다. */
  still = false
  zoom = 1
  /** 화질. 느린 컴퓨터에서는 스스로 낮춘다. */
  quality = 1
  private r: THREE.WebGLRenderer
  private post: Post
  private scene = new THREE.Scene()
  private light = makeLight()
  private sun = new THREE.DirectionalLight('#fff', 1)
  private stage: Stage
  private sky = new Sky(this.light)
  private duel: Duel | null = null
  private duskTo = 0
  private fx = new Fx(this.light)
  private bodies: [Body, Body]
  private shots = new Map<number, { o: THREE.Object3D; tick: (dt: number) => void; end: () => void }>()
  private zones = new Map<number, { mark: Mark | null; tick: (k: number, dt: number) => void; end: () => void }>()
  private aim: { slot: number; mark: Mark | null; range: Mark | null } | null = null
  private trauma = 0
  private t = 0
  private look = new THREE.Vector3()
  private hover: THREE.Mesh
  private v = new THREE.Vector3()
  private ro: ResizeObserver
  private ray = new THREE.Raycaster()
  private slowFrames = 0
  private frames = 0

  constructor(private canvas: HTMLCanvasElement, private w: World, private me: 0 | 1 | null) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap
    this.r.setClearColor('#16324a')
    this.post = new Post(this.r); this.stage = new Stage(this.r, this.light)
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); Object.assign(this.sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 5, far: 70 }); this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .025; this.sun.shadow.radius = 1.6
    this.scene.add(this.sky.mesh, this.sun, this.sun.target, this.stage.group, this.fx.group)
    for (const q of w.rocks) this.stage.addRock(q.id, q.x, q.z, q.r)
    this.bodies = w.f.map((f): Body => {
      const m = new Model(f.c.spec, { light: this.light }); m.warm(); this.scene.add(m.root)
      const foot = this.ringMesh(me === null ? (f.id ? RED : BLUE) : f.id === me ? BLUE : RED, f.c.stats.radius * 1.5); m.root.add(foot)
      return { m, x: f.x, z: f.z, yaw: f.face, gait: 0, mark: null, markSkill: null, punch: 0, trail: 0, ghost: 0, koT: 0, kvx: 0, kvz: 0, koY: 0, koVy: 0, foot, swung: false }
    }) as [Body, Body]
    this.hover = this.ringMesh('#ff8a80', 1); this.hover.visible = false; this.scene.add(this.hover)
    this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(canvas); this.fit()
    this.focus(1); this.warm()
  }
  private held: THREE.Mesh[] = []
  private warm() {
    this.held = this.fx.samples(); this.ghost(this.bodies[0], PLAIN, .01)
    const marks = [new Mark('circle', 1, 0, BLUE), new Mark('line', 1, 1, BLUE), new Mark('cone', 1, 0, BLUE)], box = new THREE.Group(), g = this.bodies[0].m.ghost(ghostMat(PLAIN)); this.held.push(g, ...marks.map(m => m.root.children[0] as THREE.Mesh))
    box.position.z = 500; box.add(...this.held); this.scene.add(box); this.r.setRenderTarget(this.post.target); this.r.compile(this.scene, this.cam); this.r.setRenderTarget(null); box.visible = false
  }
  private ringMesh(color: string, r: number) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { c: { value: new THREE.Color(color) }, uTime: this.light.uTime }, vertexShader: 'varying vec2 u; void main(){ u = (uv * 2. - 1.) * 1.2; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float uTime; void main(){ float r = length(u), a = atan(u.y, u.x); float g = smoothstep(.045, .0, abs(r - 1.)) * 1.1 + exp(-abs(r - .97) * 9.) * .4 + smoothstep(.06, .02, abs(r - .86)) * step(.0, sin(a * 3. + uTime * .8)) * .6; gl_FragColor = vec4(c * g, 1.); }' }))
    m.position.y = .035; m.scale.setScalar(r); m.renderOrder = 2; return m
  }
  private fit() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1, k = Math.min(1.5, devicePixelRatio, Math.sqrt(1.8e6 / (w * h))) * this.quality
    this.r.setPixelRatio(1); this.r.setSize(Math.round(w * k), Math.round(h * k), false); this.post.size(Math.round(w * k), Math.round(h * k)); this.cam.aspect = this.play.aspect = w / h; this.cam.updateProjectionMatrix(); this.play.updateProjectionMatrix()
  }
  /** 프레임이 계속 늦으면 해상도를 한 단계씩 낮춘다. */
  private pace(real: number) {
    if (++this.frames < 40 || document.hidden) return
    if (real > .021) this.slowFrames++; else this.slowFrames = Math.max(0, this.slowFrames - .5)
    if (this.slowFrames > 50 && this.quality > .6) { this.quality = Math.max(.6, this.quality - .15); this.slowFrames = 0; this.frames = 0; this.fit() }
  }

  /** 화면 좌표를 바닥 좌표로 바꾸고, 상대를 가리키는지도 알려준다. */
  pick(px: number, py: number): { ground: V2; foe: boolean } {
    const b = this.canvas.getBoundingClientRect()
    this.ray.setFromCamera(new THREE.Vector2((px - b.left) / b.width * 2 - 1, -(py - b.top) / b.height * 2 + 1), this.play)
    const { origin: o, direction: d } = this.ray.ray, k = d.y < -.01 ? -o.y / d.y : 60
    const ground = { x: o.x + d.x * k, z: o.z + d.z * k }, e = this.bodies[this.me === 0 ? 1 : 0]
    const p0 = new THREE.Vector3(e.x, .1, e.z), p1 = new THREE.Vector3(e.x, e.m.height, e.z)
    return { ground, foe: this.ray.ray.distanceSqToSegment(p0, p1) < (this.w.f[this.me === 0 ? 1 : 0].c.stats.radius + .25) ** 2 }
  }
  screen(id: 0 | 1, up = .35): { x: number; y: number } {
    const b = this.bodies[id]
    this.v.set(b.x, b.m.height + up, b.z).project(this.cam)
    return { x: (this.v.x + 1) / 2 * this.canvas.clientWidth, y: (1 - this.v.y) / 2 * this.canvas.clientHeight }
  }
  setHover(on: boolean) { this.hover.visible = on }
  click(p: V2, attack: boolean) { const c: Pal = attack ? RED_PAL : BLUE_PAL; this.fx.decal('ring', c, p.x, p.z, .75, .35, { power: 1.1 }); this.fx.decal('pool', c, p.x, p.z, .4, .35) }
  setAim(slot: number | null, at?: V2) {
    if (slot === null || this.me === null) { this.aim?.mark?.free(); this.aim?.range?.free(); this.aim = null; return }
    const f = this.w.f[this.me], s = f.c.skills[slot]
    if (this.aim?.slot !== slot) {
      this.setAim(null)
      const placed = s.spec.form === 'meteor' || s.spec.form === 'field'
      this.aim = { slot, mark: markFor(s, BLUE, .75), range: placed ? new Mark('circle', s.range, 0, BLUE, .3) : null }
      if (this.aim.mark) this.scene.add(this.aim.mark.root)
      if (this.aim.range) this.scene.add(this.aim.range.root)
    }
    if (!at || !this.aim) return
    const b = this.bodies[this.me], dx = at.x - b.x, dz = at.z - b.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, s.range / d)
    if (this.aim.range) { this.aim.range.set(b.x, b.z, 0, 0); this.aim.mark?.set(b.x + dx * k, b.z + dz * k, 0, 0) }
    else this.aim.mark?.set(b.x, b.z, Math.atan2(dx, dz), 0)
  }


  /** 연출용 시점. 가려지지 않는 각도를 골라 바로 잘라 들어간다. */
  private cine: { kind: Shot; who: 0 | 1; ang: number; t: number; on: boolean } | null = null
  private cineW = 0
  private dimTo = 0
  private inkT = 0
  shoot(kind: Shot | null, who: 0 | 1 = 0) {
    if (this.still) return
    if (!kind) { if (this.cine) this.cine.on = false; return }
    const side = who ? -1 : 1, wide = kind === 'clash' || kind === 'duel' ? [0, .3, -.3, .6, -.6, Math.PI] : kind === 'fall' ? [.6, -.6, .95, -.95, 1.3, -1.3] : [.5, .85, 1.2, -.5, -.85, -1.2].map(a => a * side)
    const pos = new THREE.Vector3(), at = new THREE.Vector3(); let best = 1e9, ang = wide[0]
    wide.forEach((a, i) => {
      this.frame(kind, who, a, 0, pos, at)
      const l = Math.hypot(at.x - pos.x, at.z - pos.z) || 1, dx = (at.x - pos.x) / l, dz = (at.z - pos.z) / l, other = this.bodies[1 - who]
      let bad = i * .12 + Math.max(0, Math.hypot(pos.x, pos.z) - ARENA + .5) * .6
      for (const r of this.w.rocks) bad += Math.max(0, r.r + .25 - segDist(r, pos, dx, dz, l)) * 4
      if (kind !== 'clash' && kind !== 'fall' && kind !== 'duel') bad += Math.max(0, .8 - segDist(other, pos, dx, dz, l)) * 3
      if (bad < best) { best = bad; ang = a }
    })
    this.cine = { kind, who, ang, t: 0, on: true }; this.cineW = 1
  }
  /** 구도마다 카메라의 자리와 바라보는 곳. 돌려주는 값은 화각과 기울기 */
  private frame(kind: Shot, who: 0 | 1, ang: number, t: number, pos: THREE.Vector3, at: THREE.Vector3): [number, number] {
    const a = this.bodies[who], b = this.bodies[1 - who], h = a.m.height, gap = Math.hypot(b.x - a.x, b.z - a.z), to = Math.atan2(b.x - a.x, b.z - a.z), side = who ? -1 : 1
    const put = (yaw: number, d: number, y: number) => pos.set(a.x + Math.sin(yaw) * d, y, a.z + Math.cos(yaw) * d)
    if (kind === 'face') { put(a.yaw + ang, h * (1.5 - t * .16), h * .72); at.set(a.x, h * .84, a.z); this.beside(pos, at, side * h * .3); return [32, side * .05] }
    if (kind === 'rise') { put(a.yaw + ang, h * (2.5 - t * .2), h * .16); at.set(a.x, h * .72, a.z); this.beside(pos, at, side * h * .5); return [40, -side * .06] }
    if (kind === 'stand') { put(a.yaw + ang * .8, h * (2.3 - t * .1), h * .2); at.set(a.x, h * .66, a.z); this.beside(pos, at, side * h * .42); return [36, 0] }
    if (kind === 'fall') { const y = b.m.height; pos.set(b.x + Math.sin(to + ang) * y * 1.9, y * .3, b.z + Math.cos(to + ang) * y * 1.9); at.set(b.x + (a.x - b.x) * .25, y * .5 + b.koY * .6, b.z + (a.z - b.z) * .25); return [46, side * .09] }
    if (kind === 'duel') { const c = this.duel, g = Math.max(3.4, gap), n = to + Math.PI / 2, s = Math.cos(n) >= 0 ? 0 : Math.PI, d = g * .66 + 2.9 - Math.min(t, 4) * .2, m = c ? c.m : pos.clone().set((a.x + b.x) / 2, 0, (a.z + b.z) / 2); pos.set(m.x + Math.sin(n + s + ang) * d, .75, m.z + Math.cos(n + s + ang) * d); at.set((a.x + b.x) * .3 + m.x * .4, 1.28, (a.z + b.z) * .3 + m.z * .4); return [40, Math.sin(t * .9) * .03] }
    // 부딪힌 순간은 두 사람을 잇는 선의 옆에서 본다. 멀면 맞은 쪽을 가운데 둔다.
    const k = gap < 6 ? .55 : .9, cx = a.x + (b.x - a.x) * k, cz = a.z + (b.z - a.z) * k, n = to + Math.PI / 2, s = Math.cos(n) >= 0 ? 0 : Math.PI, d = 3.7 + Math.min(gap, 6) * .5 - t * .25
    pos.set(cx + Math.sin(n + s + ang) * d, h * .5, cz + Math.cos(n + s + ang) * d); at.set(cx, h * .58, cz); return [38, .07]
  }
  /** 주인공이 화면의 한쪽에 서도록 바라보는 곳을 옆으로 민다. */
  private beside(pos: THREE.Vector3, at: THREE.Vector3, m: number) { const dx = at.x - pos.x, dz = at.z - pos.z, l = Math.hypot(dx, dz) || 1; at.x -= dz / l * m; at.z += dx / l * m }
  dim(k: number) { this.dimTo = k }
  /** 승부가 끝난 뒤 노을이 진다. */
  sunset() { this.duskTo = 1 }
  ink(color: string, s: number) { this.post.paper.value.set(color).lerp(WHITE, .55).convertLinearToSRGB(); this.inkT = s }

  bump(k: number) { this.trauma = Math.min(1, this.trauma + k) }

  event(e: GameEvent) {
    const fx = this.fx
    if (e.type === 'cast') {
      const b = this.bodies[e.who], p = palOf(e.skill.spec.element), u = e.skill.ult
      fx.lamp(p, b.x, 1.4, b.z, 6, u ? .3 : .4, Math.max(.3, e.skill.cast)); fx.emit(Kind.glow, p.mid, b.x, .4, b.z, u ? 14 : 9, { around: 1, up: u ? 5 : 3, s: .14, life: .6 })
      if (e.skill.cast > .4 || u) { fx.decal('seal', p, b.x, b.z, u ? 2.4 : 1.7, Math.max(.5, e.skill.cast + .25), { power: .9, spin: .02 }); fx.decal('ring', p, b.x, b.z, 2.6, .4) }
      if (u) fx.shock(b.x, 1, b.z, 5, .7)
    } else if (e.type === 'release') this.release(e)
    else if (e.type === 'hit') {
      const p = palOf(e.element), y = this.bodies[e.who].m.height * .58, b = this.bodies[e.who], px = e.x - e.dx * .25, pz = e.z - e.dz * .25
      b.m.hit(e.heavy ? 1 : .6)
      if (e.form === 'clash') { fx.sparks(p, px, y, pz, 30, { v: 9, up: 6 }); this.bump(.5) } else if (e.form !== 'field' || Math.random() < .5) fx.burst(e.element, px + rnd(.15), y + rnd(.2), pz, e.heavy === 2 ? 2.1 : e.heavy === 1 ? 1.25 : e.form === 'field' ? .3 : .55, e.dx * (2 + e.heavy * 3), e.dz * (2 + e.heavy * 3))
      if (e.heavy && e.form === 'meteor') this.bump(.4)
      else if (e.heavy && e.form !== 'clash') {
        const side = Math.random() < .5 ? -1 : 1
        if (e.heavy === 2 || Math.random() < .55) fx.word(e.heavy === 2 ? '콰과광!!' : e.element && Math.random() < .5 ? FLAVOR[e.element] + '!' : any(HEAVY) + '!', p.css, px + side * (e.heavy === 2 ? 2.4 : 1.6), y + (e.heavy === 2 ? 2.5 : 1.7), pz, e.heavy === 2 ? 1.6 : .95, e.heavy === 2 ? 1 : .65, 1.1)
        fx.shock(e.x, y, e.z, e.heavy === 2 ? 11 : 6, e.heavy === 2 ? 1.6 : .9); fx.decal('ring', p, e.x, e.z, e.heavy === 2 ? 4.6 : 2.6, .4); fx.dust(e.x, e.z, e.heavy === 2 ? 12 : 5, { v: 4 + e.heavy * 2 })
        if (e.heavy === 2) fx.decal('crack', p, e.x, e.z, 2.6, 6)
        this.bump(e.heavy === 2 ? .85 : .42)
      } else this.bump(.06)
      const mine = e.who === this.me
      fx.word(String(Math.round(e.dmg)), e.matchup > 1 ? '#ffb52e' : mine ? '#ff5a4f' : '#fff1d6', e.x + rnd(.9), y + .9 + Math.random() * .7, e.z, e.heavy ? .74 : .44, .8, 0, 1.2)
    } else if (e.type === 'land') this.land(e.skill, e.x, e.z)
    else if (e.type === 'dodge') { const b = this.bodies[e.who]; fx.dust(b.x, b.z, 7); fx.sparks(BLUE_PAL, b.x, .5, b.z, 6, { v: 2, up: 2, g: 2 }) }
    else if (e.type === 'perfect') { const b = this.bodies[e.who]; fx.word('간파!', '#58d0ff', b.x, b.m.height + .7, b.z, .95, .8, .7); fx.decal('ring', BLUE_PAL, b.x, b.z, 2.8, .45); fx.flare(BLUE_PAL, b.x, 1.3, b.z, 3, .25); fx.shock(b.x, 1, b.z, 5, .8) }
    else if (e.type === 'counter') { const b = this.bodies[e.who]; fx.word('챙!', '#ffd75a', b.x, b.m.height + .8, b.z, 1.4, .7); fx.burst('steel', b.x, 1.4, b.z, 1.7); fx.shock(b.x, 1.3, b.z, 8, 1.3); this.bump(.35) }
    else if (e.type === 'whiff') { const b = this.bodies[e.who]; fx.word('비틀', '#b9b4c9', b.x, b.m.height + .5, b.z, .8, .8, .8) }
    else if (e.type === 'wall') { fx.word('쿠웅!', '#ffe9c9', e.x, 2.6, e.z, 1.5, .8); fx.burst(null, e.x, 1, e.z, 1.5); fx.dust(e.x, e.z, 12, { v: 5 }); this.rubble(e.x, e.z, 10); fx.shock(e.x, 1, e.z, 7, 1); this.bump(.45) }
    else if (e.type === 'rock') { this.stage.removeRock(e.id); this.rubble(e.x, e.z, 24); fx.dust(e.x, e.z, 14, { v: 5, up: 2.4, s: 1.1 }); fx.decal('burn', PLAIN, e.x, e.z, 1.9, 9, { power: 0 }); this.bump(.28) }
    else if (e.type === 'boost') { const b = this.bodies[e.who], p = palOf(e.element); fx.decal('seal', p, b.x, b.z, 2.2, .9, { spin: .05 }); this.pillar(p, b.x, b.z, 1.3, 4.5, .7); fx.burst(e.element, b.x, .4, b.z, .7); fx.shock(b.x, 1, b.z, 6, .9) }
    else if (e.type === 'awaken') {
      const b = this.bodies[e.who]
      if (this.still) fx.word('두두두두', '#ffd75a', b.x, b.m.height + 1.2, b.z, 1.8, 1.3, 1.3)
      for (const r of [3.4, 5.6, 8]) fx.decal('ring', AWAKE, b.x, b.z, r, .35 + r * .06); fx.decal('crack', AWAKE, b.x, b.z, 3.8, 8); this.pillar(AWAKE, b.x, b.z, 1.7, 9, 1.1, .4)
      fx.shock(b.x, 1, b.z, 14, 2, .5); fx.lamp(AWAKE, b.x, 2, b.z, 12, .6, 1); fx.sparks(AWAKE, b.x, .5, b.z, 40, { v: 7, up: 12, g: 6, life: .9 }); this.rubble(b.x, b.z, 16); fx.dust(b.x, b.z, 9, { v: 11 }); this.bump(.9)
    } else if (e.type === 'clash') this.openDuel(e.x, e.z)
    else if (e.type === 'push') { const d = this.duel, b = this.bodies[e.who]; if (d && e.q > 0) { const p = d.p[e.who]; d.kick[e.who] = .5 + e.q * .7; b.m.hand(this.v); fx.flare(p, this.v.x, this.v.y, this.v.z, 1 + e.q * 1.6, .16); fx.sparks(p, this.v.x, this.v.y, this.v.z, 8 + e.q * 14, { v: 4, up: 3 }); if (e.q > .9) { fx.decal('ring', p, b.x, b.z, 2.6, .35); fx.shock(b.x, 1, b.z, 5, .7) } this.bump(.12 + e.q * .22) } }
    else if (e.type === 'clashEnd') this.closeDuel(e.winner, e.margin)
    else if (e.type === 'trade') { fx.burst(e.a, e.x, 1.15, e.z, .9); fx.burst(e.b, e.x, 1.15, e.z, .9); fx.shock(e.x, 1.1, e.z, 8, 1.2); fx.decal('ring', palOf(e.a), e.x, e.z, 2.6, .35); fx.word(e.winner === null ? '쩌엉!' : '콰드득!', '#ffe9c9', e.x, 2.7, e.z, 1.15, .7); this.bump(.35) }
    else if (e.type === 'fizzle') fx.burst(e.element, e.x, 1.1, e.z, .7)
    else if (e.type === 'over') this.w.f.forEach((f, i) => {
      if (f.hp > 0) return
      const b = this.bodies[i], o = this.bodies[1 - i], d = Math.hypot(b.x - o.x, b.z - o.z) || 1
      b.koT = .001; b.kvx = (b.x - o.x) / d * 9; b.kvz = (b.z - o.z) / d * 9; b.koVy = 7.5; b.yaw = Math.atan2(-b.kvx, -b.kvz)
    })
  }
  /** 두 기운이 맞닿은 자리. 힘이 기우는 쪽으로 밀려간다. */
  private openDuel(x: number, z: number) {
    const c = this.w.clash!, fx = this.fx, p = c.side.map(s => palOf(s.skill.spec.element)) as [Pal, Pal], g = new THREE.Group(), own: THREE.Mesh[] = []
    const add = (geo: THREE.BufferGeometry, q: Pal, o: Parameters<Fx['flow']>[2], n: number, pw: number) => { const m = fx.flow(geo, q, { ...o, power: pw }); m.renderOrder = n; m.userData.pw = pw; g.add(m); own.push(m); return m }
    const tube = (q: Pal, r: number, o: Parameters<Fx['flow']>[2], n: number, pw: number) => add(new THREE.CylinderGeometry(r * 1.7, r * .5, 1, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5), q, { front: true, ...o }, n, pw)
    const arms = p.map(q => [tube(q, .36, { scale: [3, 1.4], flow: [.5, -2.8], erode: .4, rim: -.8 }, 8, .5), tube(q, .2, { scale: [2, .8], flow: [0, -4.5], erode: .12, soft: .6, rim: -1.3 }, 10, .7)])
    const orbs = p.map((q, i) => add(new THREE.SphereGeometry(.62, 26, 18), q, { scale: [3, 2], flow: [i ? -.9 : .9, i ? .7 : -.7], erode: .3, rim: i ? 1.1 : .5 }, 11 + i, i ? .5 : .42))
    const alive = { v: true }, m = new THREE.Vector3(x, 1.25, z), lamp = p.map(q => fx.lamp(q, x, 1.3, z, 8, .6, 1, () => alive.v))
    this.scene.add(g); this.duel = { g, own, arms, orbs, p, m, kick: [0, 0], alive, lamp, acc: 0, calm: 0 }
    p.forEach(q => { fx.shock(x, 1.2, z, 13, 1.6, .5); fx.decal('ring', q, x, z, 5, .5) }); fx.decal('crack', p[0], x, z, 3.4, 12); fx.decal('crack', p[1], x, z, 2.6, 12)
    fx.burst(c.side[0].skill.spec.element, x, 1.25, z, 1.5); fx.burst(c.side[1].skill.spec.element, x, 1.25, z, 1.5); this.rubble(x, z, 20); fx.dust(x, z, 18, { v: 9 }); this.bump(.9)
  }
  private drawDuel(dt: number) {
    const d = this.duel, c = this.w.clash; if (!d) return
    if (!c) { this.endDuel(); return }
    const fx = this.fx, [a, b] = this.bodies, k = lead(c), gap = Math.hypot(b.x - a.x, b.z - a.z), hush = Math.max(0, Math.min(1, (c.t - BEATS[3] - .2) / (CLASH_TIME - BEATS[3] - .25)))
    d.calm = hush
    const s = .5 + Math.max(-.27, Math.min(.27, k * .5)) + Math.sin(this.t * 31) * .012 * (1 - hush)
    d.m.set(a.x + (b.x - a.x) * s, 1.25, a.z + (b.z - a.z) * s)
    d.arms.forEach((arm, i) => {
      const o = this.bodies[i].m.hand(this.v).clone(), l = o.distanceTo(d.m); d.kick[i] = Math.max(0, d.kick[i] - dt * 3)
      arm.forEach(t => { t.position.copy(o); t.lookAt(d.m); const w = (1 + d.kick[i] * .8 + Math.sin(this.t * 44 + i) * .06 + (i ? -k : k) * .35) * (1 - hush * .8); t.scale.set(w, w, Math.max(.05, l)); (t.material as THREE.ShaderMaterial).uniforms.power.value = t.userData.pw * (1 + d.kick[i] * .5) })
    })
    const r = (.72 + c.t * .1 + Math.max(...d.kick) * .16) * (1 - hush * .86); d.orbs.forEach((o, i) => { o.position.copy(d.m); o.scale.setScalar(r * (i ? 1.18 : 1)); o.rotation.y += dt * (i ? -3 : 3) })
    d.lamp.forEach((l, i) => l.p.set(d.m.x + (i ? 1 : -1) * c.dx * .7, 1.5, d.m.z + (i ? 1 : -1) * c.dz * .7))
    d.acc += dt * (1 - hush); while (d.acc > .03) {
      d.acc -= .03; const i = Math.random() < .5 ? 0 : 1, q = d.p[i], an = Math.random() * TAU, side = i ? 1 : -1
      fx.sparks(q, d.m.x, d.m.y, d.m.z, 2, { v: 7, up: 4, g: 8 }); if (Math.random() < .5) this.wake(c.side[i].skill.spec.element, d.m.x + side * c.dx * .4 + rnd(.3), d.m.y + rnd(.4), d.m.z + side * c.dz * .4 + rnd(.3), 1)
      if (Math.random() < .22) fx.bolt(q, d.m.clone(), new THREE.Vector3(d.m.x + Math.cos(an) * 2.4, Math.random() * 2.6, d.m.z + Math.sin(an) * 2.4), .05, .13)
      if (Math.random() < .3) fx.emit(Kind.shard, STONE, d.m.x + rnd(gap * .5), .1, d.m.z + rnd(2), 1, { up: 3.5, v: .4, s: .16, s1: .6, g: -1, life: .9, cover: 1, to: STONE_DARK })
      if (Math.random() < .1) { const f = this.bodies[i]; fx.dust(f.x + side * .4, f.z, 1, { v: 1.5, s: .5 }) }
    }
    this.trauma = Math.max(this.trauma, .34 * (1 - hush))
  }
  private endDuel() { const d = this.duel; if (!d) return; this.duel = null; d.alive.v = false; d.g.removeFromParent(); d.own.forEach(m => { m.geometry.dispose(); (m.material as THREE.Material).dispose() }) }
  private closeDuel(winner: 0 | 1 | null, margin: number) {
    const d = this.duel, fx = this.fx; if (!d) return
    const m = d.m.clone(), [a, b] = this.bodies, p = winner === null ? d.p : [d.p[winner]]
    p.forEach(q => { fx.flare(q, m.x, m.y, m.z, 2.6, .2); fx.sparks(q, m.x, m.y, m.z, 50, { v: 12, up: 9, life: .9 }) }); fx.shock(m.x, 1.2, m.z, 18, 2.2, .6); fx.lamp(p[0], m.x, 1.5, m.z, 12, 1, .7); fx.dust(m.x, m.z, 20, { v: 11 }); this.rubble(m.x, m.z, 26); this.bump(1)
    if (winner !== null) {
      // 이긴 쪽의 기운이 진 쪽을 그대로 꿰뚫고 지나간다.
      const w = this.bodies[winner], l = this.bodies[1 - winner], n = Math.hypot(l.x - w.x, l.z - w.z) || 1, dx = (l.x - w.x) / n, dz = (l.z - w.z) / n, q = d.p[winner], L = n + 9, g = new THREE.Group(), h = 1.25, big = .8 + margin * .7
      const tube = (r: number, o: Parameters<Fx['flow']>[2], order: number) => { const t = fx.flow(new THREE.CylinderGeometry(r, r * .7, L, 26, 1, true).rotateX(Math.PI / 2).translate(0, 0, L / 2), q, { front: true, ...o }); t.renderOrder = order; t.userData.pw = o?.power ?? 1; g.add(t); return t }
      const parts = [tube(.95, { scale: [3, 1.6], flow: [.5, -2.6], erode: .46, rim: -.8, ends: .03, power: .4 }, 8), tube(.5, { scale: [2, .8], flow: [-.4, -5], erode: .2, soft: .6, rim: -1.2, ends: .02, power: .65 }, 10)]
      g.position.set(w.x + dx * .8, h, w.z + dz * .8); g.rotation.y = Math.atan2(dx, dz)
      fx.add(g, .42, k => { const s = big * (k < .15 ? k / .15 : 1 - (k - .15) / .85 * .9); g.scale.set(s, s, Math.min(1, k * 9 + .1)); parts.forEach(t => { (t.material as THREE.ShaderMaterial).uniforms.power.value = t.userData.pw * (1 - k * k) }) }, () => parts.forEach(t => (t.material as THREE.Material).dispose()))
      l.koVy = 5.5 + margin * 2; l.koY = .02
      for (let i = 0; i < 5; i++) fx.decal('burn', q, m.x + dx * i * 1.5, m.z + dz * i * 1.5, 1.5, 7)
    } else { fx.word('쩌엉!!', '#fff1d6', m.x, 2.9, m.z, 1.8, 1); for (const o of [a, b]) fx.dust(o.x, o.z, 10, { v: 5 }) }
    this.endDuel()
  }

  private rubble(x: number, z: number, n: number) { this.fx.emit(Kind.shard, STONE, x, .6, z, n, { v: 6, up: 9, s: .3, s1: .7, g: 20, life: 1.1, cover: 1, around: .7, drag: .4, to: STONE_DARK }) }
  /** 하늘로 솟는 빛기둥 */
  private pillar(p: Pal, x: number, z: number, r: number, h: number, life: number, dim = 1) {
    for (const [k, w, pw] of [[1, .34, .6], [.45, .3, .55]] as const) {
      const m = this.fx.flow(new THREE.CylinderGeometry(r * k * 1.25, r * k, h, 28, 1, true).translate(0, h / 2, 0), p, { scale: [3, .5], flow: [.1, -1.4], erode: .34, rim: -1.2, power: pw, fade: .8 }); m.position.set(x, 0, z)
      this.fx.put(m, life, (q, o, u) => { const s = q < .12 ? q / .12 : 1 + (q - .12) * .25; o.scale.set(s, 1, s); u.erode.value = w + q * q * .8; u.power.value = pw * dim * (1 - q ** 3) * 1.1 })
    }
  }

  private release(e: Extract<GameEvent, { type: 'release' }>) {
    const s = e.skill, p = palOf(s.spec.element), el = s.spec.element, fx = this.fx, b = this.bodies[e.who], yaw = Math.atan2(e.dx, e.dz), big = s.ult ? 1.35 : 1, y = b.m.height * .55, form = s.spec.form
    if (form === 'strike') {
      const r = s.radius * 1.15, life = s.active + .24, g = new THREE.Group(), fist = fx.fist(p, r * 1.25); g.position.set(e.x, y, e.z); g.rotation.y = yaw; g.add(fist)
      const tube = (q: number, o: Parameters<Fx['flow']>[2]) => { const m = fx.flow(new THREE.CylinderGeometry(q, q * .45, 1, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5), p, o); m.renderOrder = 8; g.add(m); return m }
      const arm = [tube(r * .55, { scale: [2, .8], flow: [0, -3], erode: .1, soft: .5, rim: -.6 }), tube(r * .95, { scale: [2, 1.2], flow: [.3, -4], erode: .5, rim: .8 })]
      const lamp = fx.lamp(p, e.x, y, e.z, 5, 1.1, life, () => alive); let alive = true
      fx.add(g, life, k => {
        const t = k * life, l = Math.max(.05, s.range * (t < s.active ? 1 - (1 - Math.min(1, t / s.active)) ** 2 : 1 - ((t - s.active) / .24) ** 2)); fist.position.z = l; arm.forEach(a => { a.scale.z = l; (a.material as THREE.ShaderMaterial).uniforms.power.value = t < s.active ? 1.2 : 1.2 * (1 - (t - s.active) / .24) }); lamp.p.set(e.x + e.dx * l, y, e.z + e.dz * l)
        if (t < s.active) { fx.sparks(p, lamp.p.x, y, lamp.p.z, 2, { v: 3, up: 2, dx: -e.dx * 5, dz: -e.dz * 5, g: 4 }); this.wake(el, lamp.p.x, y, lamp.p.z, 1) }
      }, () => { alive = false; arm.forEach(a => (a.material as THREE.Material).dispose()) })
      fx.decal('ring', p, e.x + e.dx * .8, e.z + e.dz * .8, 1.9, .3); fx.flare(p, e.x + e.dx * .9, y, e.z + e.dz * .9, 2.6, .16); fx.dust(e.x, e.z, 7, { dx: -e.dx * 3, dz: -e.dz * 3 }); this.bump(.12)
    } else if (form === 'nova') this.nova(s, e.x, e.z, big)
    else if (form === 'dash') { fx.dust(e.x, e.z, 14, { dx: -e.dx * 5, dz: -e.dz * 5 }); fx.decal('ring', p, e.x, e.z, 2.2, .3); fx.burst(el, e.x, .8, e.z, .8, -e.dx * 6, -e.dz * 6); fx.decal('burn', p, e.x + e.dx, e.z + e.dz, 1.3, 3) }
    else if (form === 'beam') this.beam(s, e, b, y, yaw, big)
    else if (form === 'projectile') { fx.flare(p, e.x + e.dx * .9, 1.1, e.z + e.dz * .9, 2.2, .14); fx.sparks(p, e.x + e.dx * .8, 1.1, e.z + e.dz * .8, 10, { dx: e.dx * 7, dz: e.dz * 7, v: 3 }) }
    else if (form === 'barrage') { fx.flare(p, e.x + e.dx * .8, y, e.z + e.dz * .8, 1.6, .12); fx.decal('ring', p, e.x, e.z, 2, .3) }
    else if (form === 'counter') this.shield(p, b, s.active)
  }
  /** 지나간 자리에 남는 속성의 흔적 */
  private wake(e: Element, x: number, y: number, z: number, n: number) {
    const fx = this.fx, p = PALS[e]
    if (e === 'fire') { fx.flames(p, x, y - .2, z, n, { up: 1.2, s: .6, around: .2 }); if (Math.random() < .4) fx.smoke(p.dark, x, y, z, 1, { s: .5, up: 1.5, v: .4, life: .6 }) }
    else if (e === 'ice') { fx.smoke(MIST, x, y, z, n, { s: .45, v: .4, up: .2, cover: .15, life: .5 }); if (Math.random() < .5) fx.emit(Kind.shard, p.mid, x, y, z, 1, { v: 1.5, up: 1, s: .13, g: 6, life: .5, cover: .5 }) }
    else if (e === 'thunder') { if (Math.random() < .55) fx.bolt(p, new THREE.Vector3(x + rnd(.4), y + rnd(.4), z + rnd(.4)), new THREE.Vector3(x + rnd(1), y + rnd(.9), z + rnd(1)), .035, .12) }
    else if (e === 'shadow') { fx.smoke(p.dark, x, y, z, n, { s: .6, v: .5, up: .4, cover: .9, life: .6 }); fx.emit(Kind.flame, p.edge, x, y, z, n, { s: .5, up: .8, life: .35, around: .2 }) }
    else if (e === 'wind') { if (Math.random() < .35) fx.arc(p, x, y, z, Math.random() * TAU, .6, { roll: rnd(1.5), pitch: rnd(1.5), life: .2, w: .3, power: .7 }) }
    else fx.sparks(p, x, y, z, n * 2, { v: 2, up: 2, g: 12 })
  }

  private nova(s: Skill, x: number, z: number, big: number) {
    const fx = this.fx, e = s.spec.element, p = PALS[e], R = s.radius
    for (const [q, rim, er, life] of [[1, 1.6, .3, .42], [.72, .9, .42, .3]] as const) { const m = fx.flow(new THREE.SphereGeometry(1, 40, 18, 0, TAU, 0, Math.PI / 2), p, { scale: [5, 1.2], flow: [.2, -.8], erode: er, rim }); m.position.set(x, 0, z); fx.put(m, life, (k, o, u) => { const d = R * q * (1 - (1 - k) ** 3); o.scale.set(d, d * .7, d); u.power.value = 1.5 * (1 - k); u.erode.value = er + k * .5 }) }
    fx.decal('ring', p, x, z, R * 1.15, .5, { power: 1 }); fx.decal('pool', p, x, z, R * 1.1, .5); fx.decal(e === 'fire' || e === 'steel' || e === 'thunder' ? 'crack' : 'burn', p, x, z, R, 5); fx.shock(x, .8, z, R * 2.6, 1.6, .42); fx.lamp(p, x, 1.5, z, R * 2.6, 1.6, .5); fx.flare(p, x, 1, z, 3 * big, .16)
    fx.sparks(p, x, .6, z, 34, { v: R * 4, up: 7, g: 14, life: .6 }); fx.dust(x, z, 12, { v: R * 3 })
    if (e === 'ice' || e === 'steel') for (let ring = 0; ring < 3; ring++) { const n = 7 + ring * 4; for (let i = 0; i < n; i++) { const a = i / n * TAU + rnd(.15), d = R * (.32 + ring * .28); fx.spike(p, x + Math.sin(a) * d, z + Math.cos(a) * d, (.75 + ring * .28 + Math.random() * .35) * big, .75, [Math.sin(a) * .45, Math.cos(a) * .45], ring * .035) } }
    if (e === 'fire') for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; fx.flames(p, x + Math.sin(a) * R * .4, .4, z + Math.cos(a) * R * .4, 1, { v: .5, dx: Math.sin(a) * R * 3, dz: Math.cos(a) * R * 3, up: 3, s: 1.1, life: .5, drag: 2.5 }) }
    if (e === 'thunder') for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + rnd(.2); fx.bolt(p, new THREE.Vector3(x, 1.2, z), new THREE.Vector3(x + Math.sin(a) * R, .05, z + Math.cos(a) * R), .08, .32); if (i % 3 === 0) fx.bolt(p, new THREE.Vector3(x + rnd(R), 8, z + rnd(R)), new THREE.Vector3(x + Math.sin(a) * R * .6, 0, z + Math.cos(a) * R * .6), .11, .3) }
    if (e === 'wind') { fx.swirl(p, x, z, R, 2.6, .5, 6) }
    if (e === 'shadow') { fx.smoke(p.dark, x, .5, z, 30, { v: R * 2.4, up: 1, s: 1.4, s1: 1.9, life: 1.1, cover: .95 }); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; fx.spike(p, x + Math.sin(a) * R * .7, z + Math.cos(a) * R * .7, 1.1 * big, .6, [Math.sin(a) * -.5, Math.cos(a) * -.5], Math.random() * .08) } }
    this.bump(.4)
  }
  private beam(s: Skill, e: { x: number; z: number; dx: number; dz: number }, b: Body, y: number, yaw: number, big: number) {
    const fx = this.fx, el = s.spec.element, p = PALS[el], r = s.radius, g = new THREE.Group(), life = s.active + .18, L = s.range
    const tube = (q: number, o: Parameters<Fx['flow']>[2], order: number) => { const m = fx.flow(new THREE.CylinderGeometry(q, q * .8, L, 26, 1, true).rotateX(Math.PI / 2).translate(0, 0, L / 2), p, o); m.renderOrder = order; m.userData.pw = o?.power ?? 1; g.add(m); return m }
    const parts = [tube(r * 1.5, { front: true, scale: [3, 1.6], flow: [.5, -2.6], erode: .46, rim: -.8, ends: .03, power: .6 }, 8), tube(r * 1.05, { front: true, scale: [2, 1.1], flow: [-.4, -4], erode: .22, soft: .6, rim: -1.1, cover: .5, ends: .02, power: .75 }, 9), tube(r * .62, { front: true, scale: [2, .6], flow: [0, -5], erode: .05, soft: .6, rim: -1.4, power: 1.3, ends: .015 }, 10)]
    g.position.set(e.x + e.dx * .95, y, e.z + e.dz * .95); g.rotation.y = yaw; let alive = true
    const lamps = [.08, .4, .75].map(k => fx.lamp(p, e.x + e.dx * L * k, y, e.z + e.dz * L * k, 6, 1.2, 1, () => alive)); void lamps
    for (let i = 1; i < 6; i++) fx.decal('burn', p, e.x + e.dx * L * i / 6, e.z + e.dz * L * i / 6, r * 2, 4.5)
    let t = 0
    fx.add(g, life, (k, _o, dt) => {
      const w = (k < .07 ? k / .07 * 1.25 : k < .16 ? 1.25 - (k - .07) * 2.7 : k > .82 ? Math.max(.01, (1 - k) / .18) : 1) * (1 + Math.sin(k * 80) * .06) * big; g.scale.set(Math.max(.01, w), Math.max(.01, w), Math.min(1, k * 13 + .06)); parts.forEach(m => { (m.material as THREE.ShaderMaterial).uniforms.power.value = m.userData.pw * (k > .82 ? (1 - k) / .18 : 1) })
      t += dt; while (t > .016) { t -= .016; const d = Math.random() * L, x = e.x + e.dx * d, z = e.z + e.dz * d; this.wake(el, x + rnd(r), y + rnd(r), z + rnd(r), 1); fx.sparks(p, x, y, z, 1, { v: 4, up: 3, dx: e.dx * 9, dz: e.dz * 9, g: 3 }); if (Math.random() < .5) fx.emit(Kind.flare, p.mid, g.position.x, y, g.position.z, 1, { s: 2.4 * big, s1: .8, life: .08 }); if (Math.random() < .3) fx.emit(Kind.glow, p.edge, x, .15, z, 1, { s: 1.6, life: .2 }) }
      this.trauma = Math.max(this.trauma, .3)
    }, () => { alive = false; parts.forEach(m => (m.material as THREE.Material).dispose()) })
    if (el === 'thunder' || el === 'steel') for (let i = 0; i < 6; i++) fx.bolt(p, new THREE.Vector3(e.x + e.dx, y, e.z + e.dz), new THREE.Vector3(e.x + e.dx * L + rnd(.6), y + rnd(.6), e.z + e.dz * L + rnd(.6)), .06, s.active * (.5 + Math.random() * .5), .1)
    fx.shock(b.x + e.dx, y, b.z + e.dz, 9, 1.3); fx.decal('ring', p, b.x, b.z, 3.2, .4); fx.dust(b.x, b.z, 12, { v: 4, dx: -e.dx * 4, dz: -e.dz * 4 })
  }
  private shield(p: Pal, b: Body, life: number) { const m = this.fx.flow(new THREE.SphereGeometry(1, 32, 20), p, { scale: [4, 2], flow: [.3, .2], erode: .32, rim: 1.4, power: .9 }); this.fx.put(m, life, (k, o, u) => { o.position.set(b.x, b.m.height * .52, b.z); o.scale.setScalar(b.m.height * .66 * (k < .1 ? .6 + k * 4 : 1)); u.power.value = k > .85 ? (1 - k) * 6 : .9; if (this.w.f[this.bodies.indexOf(b)].act?.kind !== 'skill') o.visible = false }) }

  private land(s: Skill, x: number, z: number) {
    const fx = this.fx, e = s.spec.element, p = PALS[e], R = s.radius
    fx.burst(e, x, .9, z, 1.8); fx.decal('ring', p, x, z, R * 1.9, .55, { power: 1.05 }); fx.decal('crack', p, x, z, R * 1.4, 8, { power: 1.3 }); fx.decal('burn', p, x, z, R * 1.3, 9); fx.decal('pool', p, x, z, R * 2, .6); fx.shock(x, .6, z, R * 4, 2, .5); fx.lamp(p, x, 1.4, z, R * 4, 2, .6)
    this.pillar(p, x, z, R * .7, 5, .45); fx.sparks(p, x, .5, z, 46, { v: 11, up: 11, life: .9 }); this.rubble(x, z, 24); fx.dust(x, z, 16, { v: 11, s: .9 })
    if (e === 'ice' || e === 'steel') for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + rnd(.1); fx.spike(p, x + Math.sin(a) * R * .75, z + Math.cos(a) * R * .75, 1 + Math.random() * .6, 1.1, [Math.sin(a) * .55, Math.cos(a) * .55], Math.random() * .05) }
    if (e === 'thunder') for (let i = 0; i < 6; i++) fx.bolt(p, new THREE.Vector3(x + rnd(2), 11, z + rnd(2)), new THREE.Vector3(x + rnd(R), 0, z + rnd(R)), .16, .35)
    if (e === 'wind') fx.swirl(p, x, z, R * 1.2, 4, .6, 7)
    fx.word('쿠과광!', p.css, x, 3, z, s.ult ? 2.1 : 1.35, .9, 1.2); this.bump(s.ult ? .75 : .5)
  }

  private poseFor(f: Fighter, b: Body, speed: number): { p: Pose; rate: number } {
    if (b.koT > 0) return { p: POSES.ko, rate: 9 }
    if (this.w.over) return { p: POSES.proud, rate: 6 }
    if (b.koY > .15) return { p: POSES.ko, rate: 12 }
    if (f.stun > .3 && Math.hypot(f.kx, f.kz) < 1) return { p: POSES.slump, rate: 12 }
    if (f.stun > 0) return { p: POSES.hurt, rate: 32 }
    const a = f.act
    if (this.w.clash) {
      // 밀리는 쪽은 몸이 뒤로 젖혀지고, 미는 쪽은 앞으로 파고든다.
      const k = lead(this.w.clash) * (f.id ? -1 : 1), s = Math.sin(this.t * 62 + f.id * 2) * .02, far = this.w.clash.side[f.id].skill.spec.form
      return { p: { ...(far === 'beam' || far === 'projectile' || far === 'meteor' ? POSES.blast : POSES.punch), tx: .2 + Math.max(-.45, Math.min(.35, k * .8)), roll: s, y: -.05 + Math.min(0, k) * .1 }, rate: 24 }
    }
    if (a?.kind === 'dodge') return { p: { ...POSES.tuck, spin: a.t / DODGE_TIME * TAU }, rate: 60 }
    if (a?.kind === 'attack') {
      const left = b.punch % 2
      if (a.t < a.windup) return { p: left ? { ...POSES.wind, ty: -.95, la: 1.0, le: -2.1, lz: .65, ra: -1.25, re: -.45, hy: .75, ll: .6, lk: .45, rl: -.75, rk: .85 } : POSES.wind, rate: 26 }
      return { p: left ? POSES.punchL : POSES.punch, rate: 60 }
    }
    if (a?.kind === 'skill') {
      const form = a.skill.spec.form
      if (a.phase === 'cast') {
        const p = { barrage: POSES.wind, strike: POSES.wind, dash: POSES.charge, projectile: POSES.wind, nova: POSES.charge, meteor: POSES.raise, beam: POSES.charge, field: POSES.raise, counter: POSES.guard, boost: POSES.charge }[form]
        const shake = a.skill.ult || a.skill.cast > .5 ? Math.sin(this.t * 70) * .025 : 0
        return { p: { ...p, roll: shake }, rate: 20 }
      }
      switch (form) {
        case 'barrage': return { p: Math.floor(this.t * 20) % 2 ? POSES.punch : POSES.punchL, rate: 65 }
        case 'strike': case 'projectile': return { p: POSES.punch, rate: 60 }
        case 'dash': return { p: POSES.fly, rate: 40 }
        case 'nova': return { p: POSES.spread, rate: 45 }
        case 'meteor': case 'field': return { p: { ...POSES.punch, tx: .75, ra: -.9, la: -.9, le: -.1 }, rate: 34 }
        case 'beam': return { p: { ...POSES.blast, roll: Math.sin(this.t * 60) * .018 }, rate: 40 }
        case 'counter': return { p: a.triggered ? POSES.spread : POSES.guard, rate: 40 }
        case 'boost': return { p: POSES.spread, rate: 30 }
      }
    }
    if (speed > .6) {
      // 다리는 뒤로 찬 뒤 무릎을 접어 앞으로 가져온다.
      const g = b.gait, s = Math.sin(g), k = Math.min(1, speed / 5), leg = (q: number): [number, number] => [(-.35 - .95 * Math.sin(q)) * k, (.3 + 1.35 * Math.max(0, Math.cos(q + .35)) ** 1.3) * k], [ll, lk] = leg(g), [rl, rk] = leg(g + Math.PI)
      return { p: pose({ tx: .34 * k, ty: s * .34 * k, tz: -s * .05, la: (.1 + s * 1.1) * k, ra: (.1 - s * 1.1) * k, le: -1.35 - s * .35, re: -1.35 + s * .35, lz: .26, rz: .26, ll, lk, rl, rk, sp: .07, y: Math.abs(Math.cos(g)) * .07 * k, hx: -.2 * k, hy: -s * .2 * k }), rate: 34 }
    }
    const s = Math.sin(this.t * 3.4 + f.id * 2)
    return { p: { ...POSES.stand, lk: POSES.stand.lk + s * .05, rk: POSES.stand.rk + s * .05, ll: POSES.stand.ll - s * .025, rl: POSES.stand.rl - s * .025, la: POSES.stand.la + s * .05, ra: POSES.stand.ra - s * .05 }, rate: 13 }
  }

  /** dt 는 연출 시간(느려질 수 있음), alpha 는 두 계산 시점 사이의 위치 */
  render(dt: number, alpha: number, real: number) {
    this.t += dt; this.pace(real)
    const w = this.w
    w.f.forEach((f, i) => this.drawFighter(f, this.bodies[i], dt, alpha))
    this.drawDuel(dt); this.drawShots(alpha, dt); this.drawZones(dt)
    this.stage.update(this.t, dt, w.ring)
    if (this.hover.visible) { const e = this.bodies[this.me === 0 ? 1 : 0]; this.hover.position.set(e.x, .05, e.z); this.hover.scale.setScalar(w.f[this.me === 0 ? 1 : 0].c.stats.radius * 1.85) }
    this.trauma = Math.max(0, this.trauma - real * 1.9)
    this.focus(1 - Math.exp(-real * 7)); this.direct(real); this.fx.update(dt, this.cam, this.post.waves)
    this.post.render(this.scene, this.cam)
  }

  private focus(k: number) {
    const [a, b] = this.bodies, me = this.me === null ? null : this.bodies[this.me], foe = this.me === null ? null : this.bodies[1 - this.me]
    const gap = Math.hypot(a.x - b.x, a.z - b.z)
    let x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, d = 11.6 + gap * .55
    if (me && foe) { const p = Math.min(.4, 5.6 / Math.max(1, gap)); x = me.x + (foe.x - me.x) * p; const dz = foe.z - me.z; /* 상대가 위쪽에 있어도 내 캐릭터가 아래 표시창에 가리지 않게 한다. */ z = me.z + Math.max(-1.5, dz * p) + .5; d = 14.9 + Math.max(0, gap - 9) * .4 + Math.max(0, -dz - 4) * .75 }
    this.v.set(x, 0, z); this.look.lerp(this.v, k)
    d *= this.zoom
    const s = this.trauma ** 2 * this.shake * .5, t = this.t * 45 + performance.now() * .03
    this.cam.fov = 36; this.cam.updateProjectionMatrix(); this.cam.position.set(this.look.x + Math.sin(t) * s, d * .78 + Math.sin(t * 1.3 + 2) * s, this.look.z + d * .65 + Math.sin(t * 1.7 + 4) * s)
    this.cam.lookAt(this.look.x, .9, this.look.z)
    this.cam.rotateZ(Math.sin(t * 1.1) * s * .035); this.cam.updateMatrixWorld()
    // 그림자 지도는 화면 가운데만 촘촘히 덮고, 한 칸 단위로 옮겨 떨림을 막는다.
    const u = this.light.uSun.value, step = 26 / 2048, R = this.v.set(u.z, 0, -u.x).normalize().clone(), U = new THREE.Vector3().crossVectors(u, R), c = this.look, i = Math.round(c.dot(R) / step) * step - c.dot(R), j = Math.round(c.dot(U) / step) * step - c.dot(U)
    this.sun.target.position.copy(c).addScaledVector(R, i).addScaledVector(U, j); this.sun.position.copy(this.sun.target.position).addScaledVector(u, 34)
  }

  /** 평소 시점 위에 연출 시점을 겹치고, 어둠과 흑백 한 컷을 넣는다. */
  private direct(real: number) {
    const { cam, play, post } = this, c = this.cine
    play.position.copy(cam.position); play.quaternion.copy(cam.quaternion); play.updateMatrixWorld()
    if (c) {
      c.t += real; if (!c.on) this.cineW = Math.max(0, this.cineW - real / .38)
      if (this.cineW <= 0) this.cine = null
      else {
        const pos = new THREE.Vector3(), at = new THREE.Vector3(), [fov, roll] = this.frame(c.kind, c.who, c.ang, c.t, pos, at), w = this.cineW ** 2 * (3 - 2 * this.cineW), s = this.trauma ** 2 * this.shake * .1, q = this.t * 50 + performance.now() * .04
        pos.x += Math.sin(q) * s; pos.y = Math.max(.25, pos.y + Math.sin(q * 1.3) * s)
        cam.position.lerpVectors(play.position, pos, w); at.lerp(this.v.set(this.look.x, .9, this.look.z), 1 - w); cam.lookAt(at); cam.rotateZ(roll * w)
        cam.fov = 36 + (fov - 36) * w; cam.updateProjectionMatrix(); cam.updateMatrixWorld()
      }
    }
    const d = post.dim.value; d.w += (this.dimTo - d.w) * (1 - Math.exp(-real * 14)); const b = this.bodies[c?.who ?? this.me ?? 0]
    if (this.duel) this.v.copy(this.duel.m).project(cam); else this.v.set(b.x, b.m.height * (c ? .7 : .5), b.z).project(cam); d.x = (this.v.x + 1) / 2; d.y = (this.v.y + 1) / 2; d.z = c ? .3 : .14
    this.sky.dusk.value += (this.duskTo - this.sky.dusk.value) * (1 - Math.exp(-real * 1.5)); const e = this.sky.dusk.value; this.light.uSunC.value.setRGB(1.5 + e * .35, 1.24 - e * .28, .92 - e * .45); this.light.uSky.value.setRGB(.36 + e * .12, .43 - e * .1, .64 - e * .12)
    this.inkT -= real; post.ink.value = this.inkT > 0 ? 1 : 0
  }

  /** 움직이는 순간의 모습을 빛으로 남긴다. */
  private ghost(b: Body, p: Pal, life = .28) {
    const mat = ghostMat(p), m = b.m.ghost(mat)
    m.userData.keep = true; m.renderOrder = 7; this.fx.add(m, life, k => { mat.uniforms.a.value = (1 - k) ** 1.5 }, () => { mat.dispose(); m.skeleton.dispose() })
  }

  private drawFighter(f: Fighter, b: Body, dt: number, alpha: number) {
    const m = b.m, fx = this.fx, live = dt > 0
    if (b.koT > 0) {
      b.koT += dt; b.koVy -= 20 * dt; b.koY = Math.max(0, b.koY + b.koVy * dt)
      if (b.koY <= 0) { if (b.koVy < -3) { fx.dust(b.x, b.z, 14, { v: 4 }); this.bump(.3) } b.koVy = b.koVy < -3 ? -b.koVy * .3 : 0; b.kvx *= .9; b.kvz *= .9 }
      b.x += b.kvx * dt; b.z += b.kvz * dt
      const l = Math.hypot(b.x, b.z); if (l > ARENA - .6) { b.x *= (ARENA - .6) / l; b.z *= (ARENA - .6) / l }
    } else { if (b.koY > 0) { b.koVy -= 17 * dt; b.koY = Math.max(0, b.koY + b.koVy * dt); if (b.koY <= 0) { b.koVy = 0; fx.dust(b.x, b.z, 12, { v: 4 }); this.bump(.25) } } b.x = f.px + (f.x - f.px) * alpha; b.z = f.pz + (f.z - f.pz) * alpha }
    const speed = f.stun > 0 || f.act ? 0 : Math.hypot(f.vx, f.vz)
    b.gait += speed * dt * 2.05 / Math.max(.75, m.f.leg)
    if (b.koT <= 0) { let d = f.face - b.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); b.yaw += d * (1 - Math.exp(-dt * 20)) }
    m.root.position.set(b.x, b.koY, b.z); m.root.rotation.y = b.yaw; b.foot.rotation.y = -b.yaw; b.foot.visible = b.koT <= 0 && this.cineW < .5
    const { p, rate } = this.poseFor(f, b, speed)
    if (f.act?.kind === 'dodge') m.snap({ ...p }); else m.toward(p, rate, dt)
    m.setMood(b.koT > 0 ? 'ko' : f.stun > 0 ? 'hurt' : f.awakenT > 0 ? 'awake' : f.act?.kind === 'skill' || this.w.clash ? 'shout' : 'calm')
    const boost = f.boostT > 0 && f.c.skills.find(s => s.spec.form === 'boost')
    m.glow(b.koT > 0 ? null : f.awakenT > 0 ? '#ffb52e' : boost ? palOf(boost.spec.element).css : null, (f.awakenT > 0 ? 1 : .6) * (1 - Math.min(1, this.cineW) * .72))
    m.update(this.t, dt, Math.hypot(f.vx, f.vz))
    const chance = (n: number) => live && Math.random() < dt * n
    if (speed > 3 && chance(8)) fx.dust(b.x, b.z, 1, { v: .6, s: .4, life: .5, cover: .35 })
    if (f.awakenT > 0 && b.koT <= 0) { if (chance(26)) fx.emit(Kind.glow, AWAKE.core, b.x, .2, b.z, 1, { around: .8, up: 4.5, s: .1, life: .7 }); if (chance(5)) fx.bolt(AWAKE, new THREE.Vector3(b.x + rnd(.6), .1, b.z + rnd(.6)), new THREE.Vector3(b.x + rnd(.9), m.height * Math.random() * 1.1, b.z + rnd(.9)), .03, .14) }
    if (f.burnT > 0 && chance(22)) fx.flames(PALS.fire, b.x, .5 + Math.random() * m.height * .6, b.z, 1, { around: .3, up: 2.2, s: .5, life: .4 })
    if (f.slowT > 0 && chance(10)) { fx.smoke(MIST, b.x, .3, b.z, 1, { s: .55, v: .5, up: .2, cover: .15 }); fx.emit(Kind.shard, PALS.ice.mid, b.x, .3, b.z, 1, { around: .5, up: 1.5, s: .1, life: .5, cover: .5 }) }
    if (f.exhaustT > 0 && chance(5)) fx.smoke(DULL, b.x, m.height, b.z, 1, { s: .3, up: 1, cover: .4 })

    // 예고 범위
    const a = f.act, casting = a?.kind === 'skill' && a.phase === 'cast' ? a : null
    if (b.mark && (!casting || casting.skill !== b.markSkill)) { b.mark.free(); b.mark = null; b.markSkill = null }
    if (casting && !b.mark) { b.mark = markFor(casting.skill, this.me === f.id ? BLUE : RED, .85); b.markSkill = casting.skill; if (b.mark) this.scene.add(b.mark.root) }
    if (casting) {
      const s = casting.skill, form = s.spec.form, at = form === 'meteor' || form === 'field', q = palOf(s.spec.element)
      b.mark?.set(at ? casting.aim.x : b.x, at ? casting.aim.z : b.z, Math.atan2(casting.dx, casting.dz), Math.min(1, casting.t / s.cast))
      // 손끝으로 기운이 모여든다.
      m.hand(this.v); const h = this.v
      if (chance(60)) { const r = Math.random() * TAU, d = 1.1 + Math.random() * .6; fx.emit(Kind.spark, q.mid, h.x + Math.cos(r) * d, h.y + rnd(.6), h.z + Math.sin(r) * d, 1, { dx: -Math.cos(r) * d * 3.4, dz: -Math.sin(r) * d * 3.4, s: .07, life: .3, stretch: .2, drag: 0 }) }
      if (chance(30)) fx.emit(Kind.glow, q.edge, h.x, h.y, h.z, 1, { s: .4 + casting.t / s.cast * .7, life: .12 })
      if (s.cast > .4 && chance(24)) this.wake(s.spec.element, h.x, h.y, h.z, 1)
    }
    if (a?.kind === 'attack') {
      if (a.t < dt * 1.5) { b.punch++; b.swung = false }
      if (a.t >= a.windup && !b.swung && live) { b.swung = true; const left = b.punch % 2, y = m.height * .56; fx.arc(palOf(null), b.x, y, b.z, b.yaw, f.c.stats.atkRange * .92, { span: 2.1, dir: left ? -1 : 1, roll: rnd(.25), pitch: .12, w: .34, life: .2, power: .75 }) }
    }
    if (a?.kind === 'dodge' && live && (b.ghost += dt) > .05) { b.ghost = 0; this.ghost(b, BLUE_PAL, .2) }
    if (a?.kind === 'skill' && a.phase === 'active' && live) {
      const s = a.skill, e = s.spec.element, c = PALS[e]
      b.trail += dt
      if (s.spec.form === 'barrage') while (b.trail > .042) {
        b.trail -= .042
        const g = fx.fist(c, .3 * (s.ult ? 1.5 : 1) * (m.spec.features.includes('fist') ? 1.35 : 1)), q = rnd(.55), dx = Math.sin(b.yaw + q), dz = Math.cos(b.yaw + q), y = m.height * (.32 + Math.random() * .42), x = b.x, z = b.z, L = s.range; g.rotation.set(0, b.yaw + q, rnd(1.6), 'YXZ')
        fx.add(g, .15, k => { const d = .6 + (L - .6) * (1 - (1 - k) ** 2); g.position.set(x + dx * d, y, z + dz * d); g.scale.multiplyScalar(k > .7 ? .86 : 1) })
        fx.emit(Kind.spark, c.mid, x + dx, y, z + dz, 1, { dx: dx * 17, dz: dz * 17, s: .15, life: .14, stretch: .14, drag: 0 }); if (Math.random() < .5) fx.arc(c, b.x, y, b.z, b.yaw + q * .5, L * (.6 + Math.random() * .35), { span: 1.3, dir: Math.random() < .5 ? -1 : 1, roll: rnd(.9), life: .15, w: .3, power: .8 }); if (Math.random() < .5) this.wake(e, x + dx * L * .8, y, z + dz * L * .8, 1)
      }
      if (s.spec.form === 'dash') {
        if ((b.ghost += dt) > .035) { b.ghost = 0; this.ghost(b, c, .32) }
        while (b.trail > .014) { b.trail -= .014; const y = .3 + Math.random() * m.height * .8, x = b.x + rnd(.5), z = b.z + rnd(.5); this.wake(e, x, y, z, 1); fx.emit(Kind.spark, c.mid, x, y, z, 1, { dx: Math.sin(b.yaw) * 9, dz: Math.cos(b.yaw) * 9, s: .1, s1: .1, life: .25, stretch: .28, drag: 3 }) }
        fx.emit(Kind.glow, c.mid, b.x, m.height * .5, b.z, 1, { s: 2.2, life: .1 })
      }
    } else b.trail = 0
  }

  private drawShots(alpha: number, dt: number) {
    const seen = new Set<number>(), fx = this.fx
    for (const q of this.w.projectiles) {
      seen.add(q.id)
      const e = q.skill.spec.element, p = PALS[e], r = q.skill.radius
      let o = this.shots.get(q.id)
      if (!o) {
        const g = new THREE.Group(), ms: THREE.Mesh[] = [], put = (m: THREE.Mesh, n: number) => { m.renderOrder = n; g.add(m); ms.push(m) }; let alive = true, acc = 0
        put(fx.flow(new THREE.SphereGeometry(r * .8, 22, 16), p, { scale: [2, 1.4], flow: [.6, -.9], erode: -.4, soft: .5, rim: -.7, power: 1.5 }), 10); put(fx.flow(new THREE.SphereGeometry(r * 1.2, 22, 16), p, { scale: [3, 2], flow: [-.5, -1.2], erode: .34, rim: .9, power: 1.1 }), 9)
        put(fx.flow(new THREE.ConeGeometry(r * 1.15, r * 6.5, 22, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -r * 3), p, { scale: [2, .6], flow: [.2, 2.4], erode: .34, rim: -.8, power: 1 }), 8)
        if (e === 'ice' || e === 'steel') { const c = new THREE.Mesh(new THREE.OctahedronGeometry(r * .85, 0).scale(.6, .6, 1.7), fx.glass(p)); c.userData.keep = false; for (const n of ['color', 'aux']) c.geometry.setAttribute(n, new THREE.Float32BufferAttribute(new Float32Array(c.geometry.attributes.position.count * (n === 'aux' ? 4 : 3)).map((_, i) => n === 'aux' ? [1, 0, 9, 0][i % 4] : .8), n === 'aux' ? 4 : 3)); g.add(c) }
        g.rotation.y = Math.atan2(q.dx, q.dz); const lamp = fx.lamp(p, q.x, 1.1, q.z, 5, 1, 1, () => alive)
        this.shots.set(q.id, o = { o: g, tick: d => { lamp.p.copy(g.position); acc += d; while (acc > .014) { acc -= .014; this.wake(e, g.position.x + rnd(r * .5), g.position.y + rnd(r * .5), g.position.z + rnd(r * .5), 1); fx.emit(Kind.glow, p.mid, g.position.x, g.position.y, g.position.z, 1, { s: r * 2.6, life: .16 }) } }, end: () => { alive = false; g.removeFromParent(); g.traverse(x => (x as THREE.Mesh).geometry?.dispose()); ms.forEach(x => (x.material as THREE.Material).dispose()) } })
        this.scene.add(g)
      }
      o.o.position.set(q.px + (q.x - q.px) * alpha, 1.1, q.pz + (q.z - q.pz) * alpha); o.o.children[0].rotation.z += dt * 9; o.o.scale.setScalar(1 + Math.sin(this.t * 40) * .06); o.tick(dt)
    }
    for (const [id, o] of this.shots) if (!seen.has(id)) { o.end(); this.shots.delete(id) }
  }

  private drawZones(dt: number) {
    const seen = new Set<number>()
    for (const z of this.w.zones) {
      seen.add(z.id); let v = this.zones.get(z.id)
      if (!v) this.zones.set(z.id, v = z.kind === 'meteor' ? this.meteor(z) : this.field(z))
      v.tick(z.t / z.dur, dt)
    }
    for (const [id, v] of this.zones) if (!seen.has(id)) { v.end(); v.mark?.free(); this.zones.delete(id) }
  }
  private meteor(z: World['zones'][number]) {
    const fx = this.fx, s = z.skill, e = s.spec.element, p = PALS[e], R = s.radius, enemy = this.me === null || z.owner !== this.me, mark = new Mark('circle', R, 0, enemy ? RED : BLUE, .9); this.scene.add(mark.root); mark.set(z.x, z.z, 0, 0)
    const rock = fx.rock(p, R * .78), fire = fx.flow(new THREE.ConeGeometry(R * .95, R * 5.5, 26, 1, true).translate(0, R * 2.1, 0), p, { scale: [3, .7], flow: [.2, -2.6], front: true, erode: .3, rim: -1, power: .9 }), g = new THREE.Group(); fire.renderOrder = 9; g.add(rock, fire); g.rotation.set(-.2, 0, .12); this.scene.add(g)
    let alive = true, acc = 0; const lamp = fx.lamp(p, z.x, 6, z.z, 11, 1.3, 1, () => alive)
    return { mark, tick: (k: number, dt: number) => {
      mark.set(z.x, z.z, 0, k); const y = R * .5 + (1 - k) ** 1.15 * 15; g.position.set(z.x + (1 - k) * 1.8, y, z.z - (1 - k) * 3); rock.rotation.x = this.t * 4; rock.rotation.z = this.t * 2.6; lamp.p.set(g.position.x, Math.max(1, y - R), g.position.z)
      acc += dt; while (acc > .02) { acc -= .02; this.wake(e, g.position.x + rnd(R * .5), y + R * .8, g.position.z + rnd(R * .5), 1); fx.sparks(p, g.position.x + rnd(R * .5), y, g.position.z + rnd(R * .5), 1, { v: 2, up: 5, g: 6 }) }
    }, end: () => { alive = false; g.removeFromParent(); fire.geometry.dispose(); (fire.material as THREE.Material).dispose(); (rock.userData.mat as THREE.Material).dispose() } }
  }
  private field(z: World['zones'][number]) {
    const fx = this.fx, s = z.skill, e = s.spec.element, p = PALS[e], R = s.radius, seal = fx.decal('seal', p, z.x, z.z, R * 1.05, 1, { hold: true, power: 1 }), g = new THREE.Group(); seal.m.renderOrder = 2; g.add(seal.m); this.scene.add(g)
    const wall = fx.flow(new THREE.CylinderGeometry(R, R, 1.5, 44, 1, true).translate(0, .75, 0), p, { scale: [6, .5], flow: [.08, -.7], erode: .36, power: .6, fade: 1 }); wall.position.set(z.x, 0, z.z); wall.renderOrder = 7; g.add(wall)
    let alive = true, acc = 0, slow = 0; const lamp = fx.lamp(p, z.x, 1.2, z.z, R * 2.2, .7, 1, () => alive), left = z.dur
    if (e === 'ice' || e === 'steel' || e === 'shadow') for (let i = 0; i < 13; i++) { const a = i / 13 * TAU, d = R * (.82 + Math.random() * .14); fx.spike(p, z.x + Math.sin(a) * d, z.z + Math.cos(a) * d, .55 + Math.random() * .5, left, [Math.sin(a) * (e === 'shadow' ? -.4 : .35), Math.cos(a) * (e === 'shadow' ? -.4 : .35)], i * .012) }
    return { mark: null, tick: (k: number, dt: number) => {
      const w = Math.min(1, z.t * 5, Math.max(0, (z.dur - z.t) * 4)); seal.u.k.value = .5; seal.u.power.value = w; const u = (wall.material as THREE.ShaderMaterial).uniforms; u.power.value = .6 * w; wall.scale.y = .3 + .7 * w; lamp.c.copy(p.mid).multiplyScalar(.6 * w); void k
      acc += dt; slow += dt
      while (acc > .035) {
        acc -= .035; const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * R * .95, x = z.x + Math.cos(a) * d, y = z.z + Math.sin(a) * d
        if (e === 'fire') fx.flames(p, x, .3, y, 1, { up: 3.4, s: 1, life: .6 }); else if (e === 'ice') fx.smoke(MIST, x, .25, y, 1, { s: 1, v: .3, up: .3, cover: .2, life: 1 }); else if (e === 'shadow') fx.smoke(p.dark, x, .25, y, 1, { s: 1, v: .3, up: .7, cover: .85, life: .9 })
        fx.emit(Kind.glow, p.core, x, .1, y, 1, { up: 3.5, s: .09, life: .8 })
      }
      if (slow > .16) { slow = 0; const a = Math.random() * TAU, d = Math.random() * R; if (e === 'thunder') { fx.bolt(p, new THREE.Vector3(z.x + rnd(1), 7, z.z + rnd(1)), new THREE.Vector3(z.x + Math.cos(a) * d, 0, z.z + Math.sin(a) * d), .08, .2); fx.decal('pool', p, z.x + Math.cos(a) * d, z.z + Math.sin(a) * d, .9, .25) } if (e === 'wind') fx.swirl(p, z.x, z.z, R * .95, 2.6, .5, 2); if (e === 'steel') fx.sparks(p, z.x + Math.cos(a) * d, .2, z.z + Math.sin(a) * d, 8, { v: 3, up: 6 }) }
    }, end: () => { alive = false; g.removeFromParent(); for (const m of [seal.m, wall]) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } } }
  }

  free() {
    this.ro.disconnect(); this.setAim(null); this.endDuel()
    for (const o of this.shots.values()) o.end(); for (const v of this.zones.values()) { v.end(); v.mark?.free() }
    this.bodies.forEach(b => { b.mark?.free(); b.m.free() }); this.fx.free(); this.stage.free(); this.post.free()
    this.held.forEach(m => (m.material as THREE.Material).dispose()); this.scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose() }); (this.sky.mesh.material as THREE.Material).dispose()
    // 브라우저가 허용하는 그래픽 장치 수가 적어, 다 쓴 것은 바로 돌려준다.
    this.r.dispose(); this.r.forceContextLoss()
  }
}
const WHITE = new THREE.Color(1, 1, 1)
const flat = (mid: [number, number, number]): Pal => ({ core: new THREE.Color(...mid).multiplyScalar(1.3).addScalar(.5), mid: new THREE.Color(...mid), edge: new THREE.Color(...mid).multiplyScalar(.4), dark: new THREE.Color('#111'), css: '#fff' })
const BLUE_PAL = flat([.35, 1.2, 2.4]), RED_PAL = flat([2.4, .35, .25]), MIST = new THREE.Color(.7, .85, 1), DULL = new THREE.Color(.4, .38, .45), STONE = new THREE.Color(.36, .33, .37), STONE_DARK = new THREE.Color(.2, .18, .22)
/** 잔상의 재질 */
const ghostMat = (p: Pal) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: p.mid }, a: { value: 1 } }, vertexShader: 'varying float f;\n#include <common>\n#include <skinning_pars_vertex>\nvoid main(){\n#include <beginnormal_vertex>\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <defaultnormal_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\n#include <project_vertex>\n f = 1. - min(.999, abs(dot(normalize(transformedNormal), normalize(-mvPosition.xyz)))); }', fragmentShader: 'varying float f; uniform vec3 c; uniform float a; void main(){ gl_FragColor = vec4(c * (f * f * .9 + .06) * a, 1.); }' })
