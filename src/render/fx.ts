import * as THREE from 'three'
import type { Element } from '../core/types'
import { fistShapeOf } from './body'
import { LAMPS, noiseTex, paint, type Light } from './paint'
import { Mat, Sculpt, carve, shape, tint, toGeometry, type Shape } from './sculpt'

export const FONT = '"Black Han Sans"'
const TAU = Math.PI * 2, INK = '#140d18'

/** 속성마다 심, 몸, 가장자리, 어둠의 네 색. 1보다 큰 값은 빛이 번진다. */
export interface Pal { core: THREE.Color; mid: THREE.Color; edge: THREE.Color; dark: THREE.Color; css: string }
const pal = (core: number[], mid: number[], edge: number[], dark: string, css: string): Pal => ({ core: new THREE.Color(...core as [number, number, number]).multiplyScalar(.52), mid: new THREE.Color(...mid as [number, number, number]).multiplyScalar(.5), edge: new THREE.Color(...edge as [number, number, number]).multiplyScalar(.5), dark: new THREE.Color(dark), css })
export const PALS: Record<Element, Pal> = {
  fire: pal([3.4, 2.3, 1.0], [2.6, .75, .1], [1.1, .1, .02], '#22100e', '#ff8a2a'),
  steel: pal([3.0, 2.8, 2.4], [1.5, 1.35, 1.1], [.45, .5, .62], '#23262e', '#d6dde6'),
  ice: pal([2.0, 2.9, 3.4], [.4, 1.35, 2.5], [.05, .3, 1.05], '#18304a', '#7fdcff'),
  wind: pal([2.1, 3.0, 2.3], [.35, 1.9, 1.0], [.04, .55, .36], '#12382c', '#7dffb8'),
  thunder: pal([3.4, 3.1, 2.0], [2.7, 1.75, .3], [.85, .35, .9], '#241a33', '#ffe066'),
  shadow: pal([2.6, 1.6, 3.4], [1.2, .3, 2.5], [.3, .04, .8], '#0b0612', '#b06bff'),
}
export const PLAIN = pal([3.0, 2.7, 2.1], [1.7, 1.25, .6], [.7, .35, .12], '#3a332f', '#ffffff')
const GOLD = pal([3.4, 2.8, 1.5], [2.7, 1.6, .3], [1.1, .4, .04], '#2a1a0c', '#ffd75a')
export const AWAKE = GOLD
export const palOf = (e: Element | null) => e ? PALS[e] : PLAIN

// 빛은 더하고 연기는 덮도록, 색과 덮는 정도를 따로 내보낸다.
const BLEND = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation } as const

/** 글자를 하나씩 비틀어 만화 효과음처럼 그린다. */
function wordTexture(text: string, color: string, wild: number) {
  const px = 110, c = document.createElement('canvas'), g = c.getContext('2d')!
  g.font = `${px}px ${FONT}, sans-serif`
  const ws = [...text].map(ch => g.measureText(ch).width), w = ws.reduce((a, b) => a + b, 0)
  c.width = w + 90; c.height = px * 1.75
  g.font = `${px}px ${FONT}, sans-serif`; g.textBaseline = 'middle'; g.lineJoin = 'round'
  const pass = (f: (ch: string) => void) => {
    let x = 45
    ;[...text].forEach((ch, i) => {
      g.save(); g.translate(x + ws[i] / 2, c.height / 2 + (i % 2 ? 1 : -1) * wild * 9)
      g.rotate((i % 2 ? 1 : -1) * wild * .11); const s = 1 + (i % 3 - .5) * wild * .1; g.scale(s, s); g.translate(-ws[i] / 2, 0); f(ch); g.restore()
      x += ws[i]
    })
  }
  g.shadowColor = color; g.shadowBlur = wild ? 26 : 0; pass(ch => { g.lineWidth = wild ? 20 : 15; g.strokeStyle = INK; g.strokeText(ch, 0, 0) }); g.shadowBlur = 0
  const fill = g.createLinearGradient(0, -px * .5, 0, px * .5); fill.addColorStop(.1, '#ffffff'); fill.addColorStop(.62, color); fill.addColorStop(1, color)
  pass(ch => { g.fillStyle = fill; g.fillText(ch, 0, 0) })
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return { t, ratio: c.width / c.height }
}

export const enum Kind { glow, spark, smoke, shard, flame, flare, ring }
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; drag: number; s0: number; s1: number; t: number; life: number; a: THREE.Color; b: THREE.Color; cover: number; kind: Kind; rot: number; spin: number; stretch: number; seed: number }
export interface Spray { v?: number; up?: number; s?: number; s1?: number; life?: number; dx?: number; dy?: number; dz?: number; g?: number; drag?: number; stretch?: number; cover?: number; around?: number; to?: THREE.Color }

const FLOW_VS = `varying vec2 u; varying float f;
#include <common>
#include <skinning_pars_vertex>
void main(){
  u = uv;
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  f = clamp(abs(dot(normalize(transformedNormal), normalize(-mvPosition.xyz))), .001, .999);
}`
export interface Flow { front?: boolean; scale?: [number, number]; flow?: [number, number]; erode?: number; power?: number; rim?: number; soft?: number; cover?: number; ends?: number; fade?: number }

interface Live { o: THREE.Object3D; t: number; life: number; tick: (k: number, o: THREE.Object3D, dt: number) => void; end?: () => void }

export class Fx {
  group = new THREE.Group()
  private live: Live[] = []
  private bits: Bit[] = []
  private geo = new THREE.InstancedBufferGeometry()
  private buf: Record<'pos' | 'vel' | 'col' | 'mis', THREE.InstancedBufferAttribute>
  private lampsOn: { p: THREE.Vector3; c: THREE.Color; r: number; t: number; life: number; hold?: () => boolean }[] = []
  readonly shocks: { p: THREE.Vector3; t: number; life: number; r: number; k: number }[] = []
  private words = new Map<string, { t: THREE.Texture; ratio: number }>()
  private crystal = new Map<Pal, THREE.ShaderMaterial>()
  private spikeGeo: THREE.BufferGeometry[]
  private boulder: THREE.BufferGeometry
  private fistGeo: THREE.BufferGeometry
  private shared: { dispose(): void }[] = []
  private static MAX = 1400

  constructor(private light: Light) {
    const q = new THREE.PlaneGeometry(1, 1); this.geo.index = q.index; this.geo.setAttribute('position', q.attributes.position); this.geo.setAttribute('uv', q.attributes.uv)
    const at = (n: string, k: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(Fx.MAX * k), k); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(n, a); return a }
    this.buf = { pos: at('pos', 4), vel: at('vel', 4), col: at('col', 4), mis: at('mis', 4) }
    const m = new THREE.ShaderMaterial({
      ...BLEND, uniforms: { uNoise: { value: noiseTex } },
      vertexShader: `attribute vec4 pos, vel, col, mis; varying vec2 u; varying vec4 c; varying vec4 m;
        void main(){ u = uv * 2. - 1.; c = col; m = mis; vec4 p = viewMatrix * vec4(pos.xyz, 1.); vec2 q = position.xy * pos.w;
          if (vel.w > 0.) { vec3 v = (viewMatrix * vec4(vel.xyz, 0.)).xyz; float l = length(v.xy); vec2 d = l > .001 ? v.xy / l : vec2(0., 1.); q = d * q.y * (1. + l * vel.w) + vec2(d.y, -d.x) * q.x; }
          else { float a = mis.y; q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q; }
          p.xy += q; p.z += min(.6, pos.w * .3); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec2 u; varying vec4 c; varying vec4 m; uniform sampler2D uNoise;
        void main(){ float r = length(u), k = m.z, a = 0.; vec3 col = c.rgb; int t = int(m.x + .5);
          vec4 n = texture2D(uNoise, u * .16 + m.w);
          if (t == 0) { a = exp(-r * r * 4.5) - .011; }
          else if (t == 1) { float w = abs(u.x) * (1.2 + max(0., -u.y) * 2.2); a = smoothstep(1., 0., w) * smoothstep(1., .55, abs(u.y)); col += c.rgb * smoothstep(.35, 0., w) * 1.4; }
          else if (t == 2) { float d = n.r * .75 + texture2D(uNoise, u * .33 + m.w * 1.7 + k * .06).g * .5; a = smoothstep(.36 + k * .42, .66 + k * .42, d + .55 - r * .62) * smoothstep(1., .7, r); col *= .65 + smoothstep(-.6, .8, u.y - u.x * .5) * .7; }
          else if (t == 3) { float d = abs(u.x) * 2.1 + abs(u.y); a = smoothstep(1., .93, d); col *= .55 + step(0., u.x) * .75 + smoothstep(.25, 0., abs(u.x)) * .6; }
          else if (t == 4) { vec2 q = vec2(u.x, u.y * .8 + .1); float d = texture2D(uNoise, vec2(u.x * .22 + m.w, u.y * .16 - k * .5 + m.w)).r; a = smoothstep(.0, .3, d + .2 - length(q) * .75 - k * .35); col = mix(col, col * 1.35 + .08, smoothstep(.25, .75, a * (1. - r))); }
          else if (t == 5) { float x = abs(u.x), y = abs(u.y); a = exp(-r * r * 9.) + .5 * exp(-y * 26. - x * 2.6) * (1. - x) + .5 * exp(-x * 26. - y * 2.6) * (1. - y); a *= smoothstep(1., .6, r); }
          else { a = smoothstep(.16, 0., abs(r - .82)) + .25 * smoothstep(.4, .82, r) * step(r, .82); }
          a = clamp(a, 0., 1.5); if (a < .003) discard; gl_FragColor = vec4(col * a, min(1., a) * c.a); }`,
    })
    const p = new THREE.Mesh(this.geo, m); p.frustumCulled = false; p.renderOrder = 12; this.group.add(p); this.shared.push(this.geo, m, q)
    const made = shapes(); this.spikeGeo = made.spikes.map(s => plain(s)); this.boulder = plain(made.boulder); this.fistGeo = plain(fistShapeOf()); this.shared.push(...this.spikeGeo, this.boulder, this.fistGeo)
  }

  /** 효과마다 하나씩 미리 만들어 쥐고 있는다. 처음 쓸 때 셰이더를 만드느라 멈칫하지 않는다. */
  samples() {
    const p = PLAIN, out: THREE.Mesh[] = [], o = new THREE.Vector3(0, 0, 500), last = () => this.live[this.live.length - 1].o as THREE.Mesh, copy = (m: THREE.Mesh) => new THREE.Mesh(m.geometry.clone(), (m.material as THREE.Material).clone())
    for (const front of [true, false]) out.push(this.flow(new THREE.SphereGeometry(1, 6, 4), p, { front }))
    for (const k of ['ring', 'crack', 'burn', 'seal', 'pool'] as const) out.push(this.decal(k, p, 0, 500, 1, 1, { hold: true }).m)
    this.bolt(p, o, new THREE.Vector3(1, 1, 500), .01, .01); out.push(copy(last())); this.arc(p, 0, 0, 500, 0, 1, { life: .01 }); out.push(copy(last()))
    this.word('0', '#fff1d6', 0, 0, 500, .01, .01, 0); const r = this.rock(p, 1); out.push(new THREE.Mesh(new THREE.BufferGeometry().copy(this.boulder), r.userData.mat as THREE.Material)); out.push(new THREE.Mesh(this.spikeGeo[0].clone(), paint({ light: this.light, glow: p.mid })))
    return out
  }

  add(o: THREE.Object3D, life: number, tick: Live['tick'], end?: () => void) { this.group.add(o); tick(0, o, 0); this.live.push({ o, t: 0, life, tick, end }) }

  // ── 알갱이 ─────────────────────────────
  emit(kind: Kind, a: THREE.Color, x: number, y: number, z: number, n: number, o: Spray = {}) {
    for (let i = 0; i < n && this.bits.length < Fx.MAX; i++) {
      const q = Math.random() * TAU, v = (o.v ?? 0) * (.25 + Math.random() * .75), r = (o.around ?? 0) * Math.sqrt(Math.random()), s = (o.s ?? .3) * (.6 + Math.random() * .8)
      this.bits.push({ x: x + Math.cos(q) * r, y, z: z + Math.sin(q) * r, vx: Math.cos(q) * v + (o.dx ?? 0) * (.5 + Math.random() * .8), vy: (o.up ?? 0) * (.3 + Math.random() * .9) + (o.dy ?? 0), vz: Math.sin(q) * v + (o.dz ?? 0) * (.5 + Math.random() * .8), g: o.g ?? 0, drag: o.drag ?? 1.5, s0: s, s1: s * (o.s1 ?? .2), t: 0, life: (o.life ?? .5) * (.65 + Math.random() * .7), a, b: o.to ?? a, cover: o.cover ?? 0, kind, rot: kind === Kind.flare ? (Math.random() - .5) * .7 : kind === Kind.flame ? (Math.random() - .5) * .6 : Math.random() * TAU, spin: kind === Kind.shard ? (Math.random() - .5) * 14 : (Math.random() - .5) * 1.4, stretch: o.stretch ?? 0, seed: Math.random() })
    }
  }
  sparks(p: Pal, x: number, y: number, z: number, n: number, o: Spray = {}) { this.emit(Kind.spark, p.core, x, y, z, n, { v: 7, up: 5, s: .09, life: .45, g: 15, stretch: .16, to: p.mid, ...o }) }
  smoke(c: THREE.Color, x: number, y: number, z: number, n: number, o: Spray = {}) { this.emit(Kind.smoke, c, x, y, z, n, { v: 1.4, up: 1, s: .9, s1: 1.8, life: .9, drag: 2.5, cover: .75, ...o }) }
  flames(p: Pal, x: number, y: number, z: number, n: number, o: Spray = {}) { this.emit(Kind.flame, p.mid, x, y, z, n, { v: .8, up: 3, s: .75, s1: .5, life: .5, to: p.edge, ...o }) }
  flare(p: Pal, x: number, y: number, z: number, s: number, life = .18) { this.emit(Kind.flare, s < 2 ? p.mid : p.core, x, y, z, 1, { s, s1: .55, life }); this.emit(Kind.glow, p.mid, x, y, z, 1, { s: s * 1.1, s1: 1.2, life: life * 1.4 }) }
  dust(x: number, z: number, n: number, o: Spray = {}) { this.smoke(DUST, x, .2, z, n, { v: 3, up: .7, s: .7, s1: 2, life: .7, cover: .55, ...o }) }

  // ── 빛과 충격파 ──────────────────────────
  lamp(p: Pal | THREE.Color, x: number, y: number, z: number, r: number, k: number, life: number, hold?: () => boolean) { const c = (p instanceof THREE.Color ? p : p.mid).clone().multiplyScalar(k * 1.5), l = { p: new THREE.Vector3(x, y, z), c, r, t: 0, life, hold }; this.lampsOn.push(l); return l }
  shock(x: number, y: number, z: number, r: number, k = 1, life = .35) { this.shocks.push({ p: new THREE.Vector3(x, y, z), t: 0, life, r, k }) }

  // ── 흐르는 기운 ──────────────────────────
  flow(geo: THREE.BufferGeometry, p: Pal, o: Flow = {}) {
    const m = new THREE.ShaderMaterial({
      ...BLEND, side: o.front ? THREE.FrontSide : THREE.DoubleSide, uniforms: { uNoise: { value: noiseTex }, uTime: this.light.uTime, core: { value: p.core }, mid: { value: p.mid }, edge: { value: p.edge }, scale: { value: new THREE.Vector2(...(o.scale ?? [2, 1])) }, fl: { value: new THREE.Vector2(...(o.flow ?? [0, -1])) }, erode: { value: o.erode ?? .3 }, power: { value: o.power ?? 1 }, rim: { value: o.rim ?? 0 }, soft: { value: o.soft ?? .3 }, cover: { value: o.cover ?? 0 }, ends: { value: o.ends ?? 0 }, fade: { value: o.fade ?? 0 }, seed: { value: Math.random() } }, vertexShader: FLOW_VS,
      fragmentShader: `varying vec2 u; varying float f; uniform sampler2D uNoise; uniform float uTime, erode, power, rim, soft, cover, ends, fade, seed; uniform vec3 core, mid, edge; uniform vec2 scale, fl;
        void main(){ float f = clamp(f, .001, .999); vec2 q = u * scale + fl * uTime + seed; float n = texture2D(uNoise, q).r * .62 + texture2D(uNoise, q * 2.3 + fl * uTime * .7).g * .38; n = (n - .5) * 1.7 + .5;
          float fr = rim > 0. ? pow(1. - f, rim) : rim < 0. ? pow(f, -rim) : 1., e = ends > 0. ? smoothstep(0., ends, u.y) * smoothstep(1., 1. - ends, u.y) : 1.; e *= mix(1., (1. - u.y) * (1. - u.y), fade);
          float a = smoothstep(erode, erode + soft, n * .75 + fr * .5) * fr * e; vec3 c = mix(edge, mid, smoothstep(.05, .5, a)); c = mix(c, core, smoothstep(.5, 1., a)); a *= power; gl_FragColor = vec4(c * a, clamp(a, 0., 1.) * cover); }`,
    })
    return new THREE.Mesh(geo, m)
  }
  /** 흐르는 기운을 띄우고 수명이 다하면 치운다. */
  put(m: THREE.Mesh, life: number, tick: (k: number, m: THREE.Mesh, u: Record<string, THREE.IUniform>) => void, order = 8) { m.renderOrder = order; const u = (m.material as THREE.ShaderMaterial).uniforms; this.add(m, life, k => tick(k, m, u), () => (m.material as THREE.Material).dispose()) }

  /** 바닥에 새겨지는 자국. ring 충격파, crack 갈라진 틈, burn 그을음, seal 문양, pool 고인 빛 */
  decal(kind: 'ring' | 'crack' | 'burn' | 'seal' | 'pool', p: Pal, x: number, z: number, r: number, life: number, o: { yaw?: number; power?: number; y?: number; spin?: number; hold?: boolean } = {}) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), id = ['ring', 'crack', 'burn', 'seal', 'pool'].indexOf(kind)
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...BLEND, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { uNoise: { value: noiseTex }, uTime: this.light.uTime, k: { value: 0 }, core: { value: p.core }, mid: { value: p.mid }, edge: { value: p.edge }, power: { value: o.power ?? 1 }, seed: { value: Math.random() } }, defines: { KIND: id },
      vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 u; uniform sampler2D uNoise; uniform float uTime, k, power, seed; uniform vec3 core, mid, edge;
        void main(){ float r = length(u), a = atan(u.y, u.x) / 6.28318, dark = 0., g = 0.; if (r > 1.) discard; vec4 n = texture2D(uNoise, u * .4 + seed); vec4 w = texture2D(uNoise, vec2(a * 3., r * .3 - k * .5) + seed);
          #if KIND == 0
          float e = 1. - pow(1. - k, 3.), d = (r - e * .93) / (.05 + .1 * k); g = exp(-d * d) * (1. - k) + smoothstep(e * .55, e * .93, r) * step(r, e * .93) * .35 * w.g * (1. - k) * 1.6; dark = g * .2;
          #elif KIND == 1
          float s = a * 11., h = fract(sin(floor(s) * 91.7 + seed * 40.) * 4375.); float path = (texture2D(uNoise, vec2(r * .35 + h, h)).r - .5) * 1.5 + (texture2D(uNoise, vec2(r * 1.4 + h, h * 2.)).g - .5) * .5;
          float len = .45 + h * .5, l = abs(fract(s) - .5 - path * .8) / 11. * 6.283 * r, wd = .035 * (1. - r / len); float v = smoothstep(wd, wd * .3, l) * step(r, len); float cells = smoothstep(.05, .0, abs(n.b - .62)) * smoothstep(.45, .1, r) * .7; v = max(v, cells);
          float cool = 1. - smoothstep(.0, .55, k); g = v * cool * (1.2 - r); dark = max(v * .85, smoothstep(.6, .0, r) * .35) * smoothstep(1., .75, k) * smoothstep(0., .04, k);
          #elif KIND == 2
          float b = smoothstep(.95, .2, r + (n.r - .5) * .9); dark = b * .72 * smoothstep(1., .6, k); g = b * smoothstep(.56, .7, n.g + n.r * .3 - .1) * (1. - smoothstep(0., .5, k)) * .8;
          #elif KIND == 3
          float t = uTime * .35, a1 = a + t * .16, a2 = a - t * .1; g = smoothstep(.022, .0, abs(r - .95)) + smoothstep(.014, .0, abs(r - .8)) * .8 + smoothstep(.014, .0, abs(r - .5)) * .7;
          float s = fract(a1 * 28.), h = fract(sin(floor(a1 * 28.) * 37.7) * 453.); g += step(.83, r) * step(r, .92) * smoothstep(.38, .3, abs(s - .5)) * step(.4, fract(r * (22. + h * 26.) + h)) * .9;
          float q = abs(fract(a2 * 6.) - .5) * 2.; float ray = r * cos((fract(a2 * 6. + .5) - .5) / 6. * 6.283); g += smoothstep(.012, .0, abs(ray - .45 - .33 * q * .5)) * step(r, .8) * .8; g += .12 + .3 * smoothstep(.5, .75, texture2D(uNoise, u * .3 + uTime * .03).r) * r; g *= smoothstep(0., .08, k) * smoothstep(1., .9, k); dark = .22 * smoothstep(0., .08, k) * smoothstep(1., .9, k);
          #else
          g = (exp(-r * r * 4.) - .018) * (1. - k);
          #endif
          g = clamp(g, 0., 1.6) * power; vec3 c = mix(edge, mid, smoothstep(0., .5, g)); c = mix(c, core, smoothstep(.65, 1.3, g)); gl_FragColor = vec4(c * g, clamp(dark, 0., 1.)); }`,
    }))
    m.position.set(x, o.y ?? .03, z); m.scale.setScalar(r); m.rotation.y = o.yaw ?? Math.random() * TAU; m.renderOrder = kind === 'burn' || kind === 'crack' ? 1 : 2
    const u = (m.material as THREE.ShaderMaterial).uniforms
    if (!o.hold) this.add(m, life, k => { u.k.value = k; if (o.spin) m.rotation.y += o.spin }, () => (m.material as THREE.Material).dispose())
    return { m, u }
  }

  /** 이리저리 꺾이는 번개 줄기 */
  bolt(p: Pal, a: THREE.Vector3, b: THREE.Vector3, w = .09, life = .22, wild = .28) {
    const N = 15, geo = new THREE.BufferGeometry(), P = new Float32Array(N * 6), U = new Float32Array(N * 4), I: number[] = []
    for (let i = 0; i < N; i++) { U.set([0, i / (N - 1), 1, i / (N - 1)], i * 4); if (i < N - 1) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) }
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2)); geo.setIndex(I)
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...BLEND, side: THREE.DoubleSide, uniforms: { core: { value: p.core }, mid: { value: p.mid }, a: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform vec3 core, mid; uniform float a; void main(){ float d = abs(u.x - .5) * 2.; gl_FragColor = vec4((core * smoothstep(.3, .05, d) * 1.5 + mid * exp(-d * d * 7.) * .7) * a * smoothstep(1., .9, d), 0.); }' }))
    m.frustumCulled = false; const d = b.clone().sub(a), len = d.length(), up = new THREE.Vector3(.2, .62, .76), side = new THREE.Vector3().crossVectors(d, up).normalize(), q = new THREE.Vector3(), off = new THREE.Vector3(); let next = 0
    const reshape = () => { off.set(0, 0, 0); for (let i = 0; i < N; i++) { const t = i / (N - 1), e = Math.sin(t * Math.PI); q.copy(a).addScaledVector(d, t).add(off.set((Math.random() - .5), (Math.random() - .5), (Math.random() - .5)).multiplyScalar(wild * Math.min(2, len) * e)); const s = w * (1.2 - t * .6) * 2; P.set([q.x - side.x * s, q.y - side.y * s, q.z - side.z * s, q.x + side.x * s, q.y + side.y * s, q.z + side.z * s], i * 6) } geo.attributes.position.needsUpdate = true }
    let t = 0
    this.add(m, life, (k, _o, dt) => { t += dt; if (t >= next) { next = t + .045; reshape() } (m.material as THREE.ShaderMaterial).uniforms.a.value = (1 - k) * (.7 + Math.random() * .5) }, () => (m.material as THREE.Material).dispose())
  }

  glass(p: Pal) { let m = this.crystal.get(p); if (!m) { m = paint({ light: this.light, glow: p.mid.clone().multiplyScalar(1.1) }); this.crystal.set(p, m); this.shared.push(m) } return m }
  /** 바닥에서 솟았다 사라지는 결정이나 바위 가시 */
  spike(p: Pal, x: number, z: number, h: number, life: number, lean: [number, number] = [0, 0], delay = 0) {
    const m = new THREE.Mesh(this.spikeGeo[Math.floor(Math.random() * this.spikeGeo.length)], this.glass(p)); m.castShadow = true; m.position.set(x, 0, z); m.rotation.set(lean[1], Math.random() * TAU, -lean[0], 'XZY'); m.userData.keep = true
    this.add(m, life + delay, (_k, _o) => { const t = _k * (life + delay) - delay, s = t < 0 ? .001 : t < .09 ? 1.15 * Math.sqrt(t / .09) : t < .16 ? 1.15 - (t - .09) * 2.1 : t > life - .22 ? Math.max(.001, (life - t) / .22) : 1; m.scale.set(h * (.5 + .5 * s), h * s, h * (.5 + .5 * s)); m.visible = t > 0 })
  }
  /** 기운으로 된 주먹 */
  fist(p: Pal, s: number) { const m = new THREE.Mesh(this.fistGeo, this.glass(p)); m.scale.setScalar(s); m.userData.keep = true; m.castShadow = true; return m }
  rock(p: Pal, s: number) { const mat = paint({ light: this.light, glow: p.mid.clone().multiplyScalar(2) }), m = new THREE.Mesh(this.boulder, mat); m.scale.setScalar(s); m.castShadow = true; m.userData.keep = true; m.userData.mat = mat; return m }

  /** 휘두른 궤적 */
  arc(p: Pal, x: number, y: number, z: number, yaw: number, r: number, o: { roll?: number; pitch?: number; span?: number; life?: number; dir?: number; w?: number; power?: number } = {}) {
    const span = o.span ?? 2.6, w = o.w ?? .5, N = 28, P: number[] = [], U: number[] = [], I: number[] = [], NN: number[] = []
    for (let i = 0; i <= N; i++) { const t = i / N, a = (t - .5) * span * (o.dir ?? 1), k = Math.sin(t * Math.PI) ** .6 * w; for (const q of [1, 1 - k]) { P.push(Math.sin(a) * r * q, 0, Math.cos(a) * r * q); U.push(q === 1 ? 1 : 0, t); NN.push(0, 1, 0) } if (i < N) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(NN, 3)); g.setIndex(I)
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...BLEND, side: THREE.DoubleSide, uniforms: { uNoise: { value: noiseTex }, k: { value: 0 }, core: { value: p.core }, mid: { value: p.mid }, edge: { value: p.edge }, pw: { value: o.power ?? 1 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 u; uniform sampler2D uNoise; uniform float k, pw; uniform vec3 core, mid, edge; void main(){ float head = k * 1.9, t = head - u.y; float a = smoothstep(0., .06, t) * smoothstep(.95, .1, t); a *= smoothstep(.1, 1., u.x + (texture2D(uNoise, vec2(u.x * .5, u.y * .7 - k * .4)).r - .5) * 1.1); vec3 c = mix(edge, mid, smoothstep(0., .45, a)); c = mix(c, core, smoothstep(.55, .95, a * u.x + .1)); gl_FragColor = vec4(c * a * pw * (1.15 - k), a * .15); }` }))
    m.position.set(x, y, z); m.rotation.set(o.pitch ?? 0, yaw, o.roll ?? 0, 'YXZ')
    this.put(m, o.life ?? .24, (k, _m, u) => { u.k.value = k; m.scale.setScalar(1 + k * .14) }, 10)
  }
  /** 회오리치는 바람 고리 */
  swirl(p: Pal, x: number, z: number, r: number, h: number, life: number, n = 3) {
    for (let i = 0; i < n; i++) { const y = .2 + h * i / n; for (const s of [0, Math.PI]) this.arc(p, x, y + Math.random() * .2, z, Math.random() * 2 + s, r * (.65 + .4 * i / n), { span: 3, life: life * (.7 + Math.random() * .5), w: .22, roll: (Math.random() - .5) * .35, pitch: (Math.random() - .5) * .35, power: .8 }) }
  }

  /** 속성마다 다른 폭발. s 는 크기 */
  burst(e: Element | null, x: number, y: number, z: number, s: number, dx = 0, dz = 0) {
    const p = palOf(e), v = new THREE.Vector3(x, y, z)
    this.flare(p, x, y, z, (.45 + 1.4 * s), .1 + s * .04); this.lamp(p, x, y + .3, z, 3.5 + s * 2.6, .8 * Math.min(2, s), .3)
    if (e === 'fire') { this.flames(p, x, y - .2, z, 4 + 4 * s, { v: 3 * s, up: 2.6, s: .4 * s + .25, dx, dz, drag: 3, life: .42 }); this.smoke(p.dark, x, y, z, 2 + 2 * s, { v: 1.6, up: 2, s: .6 * s, life: .8 }); this.sparks(p, x, y, z, 6 + 9 * s, { v: 5 * s, dx, dz, g: 5 }) }
    else if (e === 'steel') { this.sparks(p, x, y, z, 14 + 18 * s, { v: 10, up: 7, dx: dx * 1.4, dz: dz * 1.4, s: .08, stretch: .22 }); this.emit(Kind.shard, p.edge, x, y, z, 4 * s, { v: 5, up: 6, s: .2, s1: .8, g: 18, life: .7, cover: 1, dx, dz }); this.emit(Kind.ring, p.mid, x, y, z, 1, { s: 1.4 * s, s1: 2.4, life: .16 }) }
    else if (e === 'ice') { this.emit(Kind.shard, p.mid, x, y, z, 7 + 8 * s, { v: 5 * s, up: 5, s: .22, s1: .5, g: 14, life: .65, cover: .5, dx, dz, to: p.edge }); this.smoke(FROST, x, y, z, 3 + 2 * s, { v: 1.8, up: .5, s: .75 * s, life: .75, cover: .28 }); this.emit(Kind.glow, p.core, x, y, z, 6 * s, { v: 4, up: 3, s: .1, life: .5 }) }
    else if (e === 'wind') { for (let i = 0; i < 2 + s; i++) this.arc(p, x, y, z, Math.random() * TAU, .7 + s * .55, { roll: Math.random() * 3, pitch: Math.random() * 3, span: 2.8, life: .26, w: .35 }); this.sparks(p, x, y, z, 8 + 6 * s, { v: 8, up: 4, g: 0, dx, dz, s: .07, drag: 4 }) }
    else if (e === 'thunder') { for (let i = 0; i < 3 + 2 * s; i++) { const a = Math.random() * TAU, l = (.8 + Math.random()) * s + .4; this.bolt(p, v, new THREE.Vector3(x + Math.cos(a) * l, Math.max(.05, y + (Math.random() - .55) * l), z + Math.sin(a) * l), .055, .2 + Math.random() * .1) } this.sparks(p, x, y, z, 8 + 8 * s, { v: 8, up: 6, dx, dz, s: .07 }) }
    else if (e === 'shadow') { this.smoke(p.dark, x, y, z, 4 + 4 * s, { v: 2.4 * s, up: 1.4, s: .8 * s, life: .8, cover: .95 }); this.emit(Kind.flame, p.mid, x, y, z, 4 + 4 * s, { v: 2.5 * s, up: 1.6, s: .6 * s, life: .45, to: p.edge }); this.sparks(p, x, y, z, 6 + 6 * s, { v: 5, up: 3, g: -3, dx, dz }) }
    else { this.sparks(p, x, y, z, 6 + 9 * s, { v: 7, dx, dz }); this.emit(Kind.ring, p.mid, x, y, z, 1, { s: .9 * s, s1: 2.6, life: .16 }) }
  }

  word(text: string, color: string, x: number, y: number, z: number, size = 1, life = .7, wild = 1, rise = .5) {
    const key = text + color + wild; let w = this.words.get(key)
    if (!w) { if (this.words.size > 160) { this.words.forEach(q => q.t.dispose()); this.words.clear() } this.words.set(key, w = wordTexture(text, color, wild)) }
    const mat = new THREE.SpriteMaterial({ map: w.t, depthTest: false, transparent: true, rotation: (Math.random() - .5) * .3 * wild }), o = new THREE.Sprite(mat), ratio = w.ratio; o.position.set(x, y, z); o.renderOrder = wild ? 30 : 31
    if (!wild) mat.color.setScalar(.92)
    this.add(o, life, k => { const p = k < .1 ? .5 + k / .1 * .75 : k < .22 ? 1.25 - (k - .1) * 2.1 : 1; o.scale.set(size * ratio * p, size * p, 1); o.position.y = y + (1 - (1 - k) ** 2) * rise; mat.opacity = k > .7 ? (1 - k) / .3 : 1 }, () => mat.dispose())
  }

  update(dt: number, cam: THREE.Camera, waves: THREE.Vector4[]) {
    this.live = this.live.filter(l => {
      l.t += dt; if (l.t < l.life) { l.tick(l.t / l.life, l.o, dt); return true }
      l.o.removeFromParent(); l.o.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.keep) m.geometry.dispose() }); l.end?.(); return false
    })
    const { pos, vel, col, mis } = this.buf; let n = 0
    this.bits = this.bits.filter(b => {
      b.t += dt; if (b.t >= b.life) return false
      const d = Math.exp(-b.drag * dt); b.vx *= d; b.vz *= d; b.vy = b.vy * (b.g > 6 ? 1 : d) - b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rot += b.spin * dt
      if (b.g > 0 && b.y < .04) { b.y = .04; b.vy *= -.35; b.vx *= .6; b.vz *= .6; b.spin *= .5 }
      const k = b.t / b.life, s = b.kind === Kind.smoke || b.kind === Kind.ring || b.kind === Kind.glow ? b.s0 + (b.s1 - b.s0) * (1 - (1 - k) ** 2) : b.s0 + (b.s1 - b.s0) * k, f = b.kind === Kind.smoke ? Math.min(1, k * 9) * (1 - k * k * .5) : b.kind === Kind.shard ? Math.min(1, (1 - k) * 4) : 1 - k * k, i = n++
      pos.setXYZW(i, b.x, b.y, b.z, s); vel.setXYZW(i, b.vx, b.vy, b.vz, b.stretch); mis.setXYZW(i, b.kind, b.rot, k, b.seed)
      const l = b.kind === Kind.smoke ? f * b.cover : f; col.setXYZW(i, (b.a.r + (b.b.r - b.a.r) * k) * l, (b.a.g + (b.b.g - b.a.g) * k) * l, (b.a.b + (b.b.b - b.a.b) * k) * l, b.cover * f); return true
    })
    this.geo.instanceCount = n; for (const a of [pos, vel, col, mis]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true }
    // 가장 밝은 빛 몇 개만 실제로 주변을 비춘다.
    this.lampsOn = this.lampsOn.filter(l => l.hold ? l.hold() : (l.t += dt) < l.life)
    const now = this.lampsOn.map(l => ({ l, k: l.hold ? 1 : (1 - l.t / l.life) ** 1.5 })).sort((a, b) => b.k * b.l.r * (b.l.c.r + b.l.c.g + b.l.c.b) - a.k * a.l.r * (a.l.c.r + a.l.c.g + a.l.c.b))
    for (let i = 0; i < LAMPS; i++) { const q = now[i]; if (q) { this.light.uLampP.value[i].set(q.l.p.x, q.l.p.y, q.l.p.z, q.l.r); this.light.uLampC.value[i].copy(q.l.c).multiplyScalar(q.k) } else this.light.uLampC.value[i].setRGB(0, 0, 0) }
    for (let i = this.shocks.length - 1; i >= 0; i--) if ((this.shocks[i].t += dt) >= this.shocks[i].life) this.shocks.splice(i, 1)
    waves.forEach((w, i) => { const s = this.shocks[this.shocks.length - 1 - i]; if (!s) { w.w = 0; return } const k = s.t / s.life; V.copy(s.p).project(cam); w.set((V.x + 1) / 2, (V.y + 1) / 2, s.r * (1 - (1 - k) ** 2) * .055, s.k * (1 - k)) })
  }
  free() { this.words.forEach(w => w.t.dispose()); this.live.forEach(l => { l.end?.(); l.o.traverse(o => (o as THREE.Mesh).geometry?.dispose()) }); this.shared.forEach(s => s.dispose()) }
}
const V = new THREE.Vector3(), DUST = new THREE.Color(.4, .335, .29), FROST = new THREE.Color(.5, .68, .85)
const plain = (s: Shape) => { const g = toGeometry(s, false); g.setAttribute('color', tint(s, { skin: '#ffffff' })); return g }

let cached: { spikes: Shape[]; boulder: Shape } | null = null
function shapes() {
  if (cached) return cached
  const one = (f: (p: Sculpt) => void, mat: Mat, h: number) => { const p = new Sculpt('#d8e4f0', mat), s = shape(); f(p); carve(p, h, s, null); return s }
  const spikes = [0, 1, 2].map(i => one(p => { const k = i * 1.7; p.box([0, .35, 0], [.13, .62, .13], .012, { k: .01, rot: [.05, k, .06] }).box([.03, 1.02, .01], [.3, .3, .3], .01, { cut: true, k: .008, rot: [.7, k, .75] }).box([.17, .2, .05], [.085, .4, .08], .01, { k: .01, rot: [.12, k, -.38] }).box([-.15, .16, -.06], [.075, .34, .08], .01, { k: .01, rot: [-.15, k, .42] }) }, Mat.crystal, .034))
  const boulder = one(p => { for (let i = 0; i < 7; i++) { const a = i * 2.4, y = 1 - i / 3; p.box([Math.cos(a) * .35, y * .35, Math.sin(a) * .35], [.55, .5, .52], .1, { k: .08, rot: [a, a * 1.7, a * .6] }) } p.disp = (x, y, z) => .035 * Math.sin(x * 9 + y * 7) * Math.sin(z * 8 - y * 5); p.dispMax = .035 }, Mat.molten, .075)
  for (let i = 0; i < boulder.tint.length; i++) boulder.tint[i][2] = '#4a3a3c'
  return cached = { spikes, boulder }
}

/** 시전 중인 기술이 닿는 자리. 앞쪽(+z)을 향한 모양을 바닥에 깐다. */
export class Mark {
  root = new THREE.Group()
  private u: Record<string, THREE.IUniform>
  constructor(kind: 'circle' | 'line' | 'cone', a: number, b: number, color: string, strength = 1) {
    const id = kind === 'circle' ? 0 : kind === 'line' ? 1 : 2, w = kind === 'line' ? b + .3 : a + .3, l0 = kind === 'line' ? -.3 : kind === 'cone' ? -.3 : -a - .3, l1 = a + .3
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat = new THREE.ShaderMaterial({
      ...BLEND, polygonOffset: true, polygonOffsetFactor: -3, uniforms: { c: { value: new THREE.Color(color) }, k: { value: 0 }, s: { value: strength }, a: { value: a }, b: { value: b }, uNoise: { value: noiseTex } }, defines: { KIND: id },
      vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 p; uniform vec3 c; uniform float k, s, a, b; uniform sampler2D uNoise;
        void main(){ float d, f; 
          #if KIND == 0
          d = length(p) - a; f = length(p) / a;
          #elif KIND == 1
          vec2 q = abs(vec2(p.x, p.y - a * .5)) - vec2(b, a * .5); d = max(q.x, q.y); f = p.y / a;
          #else
          float r = length(p); vec2 q = vec2(abs(p.x), p.y); d = max(r - a, dot(q, vec2(cos(.78), -sin(.78)))); f = r / a;
          #endif
          float in_ = smoothstep(.02, -.02, d), line = smoothstep(.05, .015, abs(d + .04)), halo = exp(-max(0., -d) * 3.2) * in_ + exp(-max(0., d) * 16.) * (1. - in_) * .5, fill = step(f, k) * in_, front = exp(-abs(f - k) * 26.) * in_ * step(.01, k);
          float n = texture2D(uNoise, p * .22).r; vec3 col = c * (line * 1.9 + halo * .5 + in_ * (.1 + .1 * n) + fill * .3 + front * .9) + vec3(1.) * line * .28; gl_FragColor = vec4(col * s, (in_ * .2 + line * .3) * s); }`,
    })
    g.scale(w * 2, 1, l1 - l0); g.translate(0, 0, (l0 + l1) / 2)
    const m = new THREE.Mesh(g, mat); m.position.y = .045; m.renderOrder = 3; this.u = mat.uniforms; this.root.add(m)
  }
  set(x: number, z: number, yaw: number, k: number) { this.root.position.set(x, 0, z); this.root.rotation.y = yaw; this.u.k.value = k }
  free() { this.root.removeFromParent(); this.root.traverse(o => { const m = o as THREE.Mesh; if (m.geometry) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } }) }
}
