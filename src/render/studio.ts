import * as THREE from 'three'
import type { CharacterSpec } from '../core/types'
import type { Mood } from './face'
import { Model, POSES, type Pose } from './model'
import { makeLight } from './paint'
import { Post } from './post'
import { Stage } from './stage'

/** 초상화용 조명. 싸움터보다 옆빛과 뒤빛이 강하다. */
const studioLight = () => makeLight({ sun: new THREE.Vector3(-.75, .8, .85), sunC: new THREE.Color(1.22, 1.02, .8), sky: new THREE.Color(.25, .29, .46), earth: new THREE.Color(.2, .13, .17), rim: new THREE.Color(1.1, 1.45, 2.1) })
const shine = studioLight()

export function lights(scene: THREE.Scene, shadow = false) {
  const sun = new THREE.DirectionalLight('#fff6e8', 2.6)
  sun.position.set(-5, 11, 7)
  scene.add(sun, new THREE.HemisphereLight('#e9f1ff', '#8a7f9c', 1.5))
  if (shadow) {
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 1, far: 50 })
    sun.shadow.bias = -.0004; sun.shadow.normalBias = .03
  }
  return sun
}

let shared: { r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera } | null = null
const cache = new Map<string, string>()

export interface Shot { zoom?: number; w: number; h: number; mood?: Mood; pose?: Pose; full?: boolean; yaw?: number; glow?: string }
const keyOf = (spec: CharacterSpec, o: Shot) => JSON.stringify([spec.body, spec.look, spec.features, o])
const queue: { key: string; id: string; spec: CharacterSpec; o: Shot }[] = []
let busy = false, count = 0
function drain() {
  const q = queue.shift(); if (!q) { busy = false; return }
  const seen = document.querySelectorAll<HTMLImageElement>(`img[data-pic="${q.id}"]`)
  // 이미 화면에서 사라진 그림은 그리지 않는다.
  if (seen.length) { const url = portrait(q.spec, q.o); seen.forEach(i => { i.src = url; delete i.dataset.pic; i.classList.add('come') }) }
  setTimeout(drain, 0)
}
/** 화면이 멈추지 않도록, 아직 없는 그림은 하나씩 나중에 채운다. */
export function pic(spec: CharacterSpec, o: Shot, first = false) {
  const key = keyOf(spec, o), old = cache.get(key); if (old) return `src="${old}"`
  const q = { key, id: 'p' + ++count, spec: structuredClone(spec), o }; if (first) queue.splice(queue.filter(x => x.o.full).length, 0, q); else queue.push(q)
  if (!busy) { busy = true; setTimeout(drain, 30) }
  return `data-pic="${q.id}"`
}
/** 메뉴 뒤에 깔 전장의 풍경을 한 번만 그린다. */
export function scenery() {
  if (busy) { setTimeout(scenery, 200); return }
  const r = new THREE.WebGLRenderer({ antialias: false }), light = makeLight({ sun: new THREE.Vector3(-.85, .62, .5) }), scene = new THREE.Scene(), sun = lights(scene, true), stage = new Stage(r, light), post = new Post(r), cam = new THREE.PerspectiveCamera(38, 16 / 9, .5, 200)
  sun.position.copy(light.uSun.value).multiplyScalar(32); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setClearColor('#7fa2b8'); r.setSize(1600, 900, false); post.size(1600, 900)
  const u = light.uLampP.value; [[-1.5, 1.5, -14], [1.5, 1.5, -14], [-7, 1.4, -13], [7, 1.4, -13]].forEach(([x, y, z], i) => { u[i].set(x, y, z, 7); light.uLampC.value[i].setRGB(1.5, .7, .25) })
  scene.add(stage.group); for (let i = 0; i < 40; i++) stage.update(2 + i / 60, 1 / 60, 99)
  cam.position.set(0, 2.5, 10.5); cam.lookAt(0, 2.7, -10); cam.updateMatrixWorld(); post.render(scene, cam)
  r.domElement.toBlob(b => { if (b) document.documentElement.style.setProperty('--scene', `url("${URL.createObjectURL(b)}")`); post.free(); stage.free(); r.dispose(); r.forceContextLoss() }, 'image/jpeg', .9)
}

/** 캐릭터를 투명 배경의 그림으로 뽑는다. */
export function portrait(spec: CharacterSpec, o: Shot): string {
  const key = keyOf(spec, o)
  const old = cache.get(key)
  if (old) return old
  if (!shared) {
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
    const scene = new THREE.Scene(); lights(scene)
    shared = { r, scene, cam: new THREE.PerspectiveCamera(24, 1, .1, 50) }
  }
  const { r, scene, cam } = shared
  const m = new Model(spec, { light: shine, direct: true, grain: o.w > 400 ? .0145 : .028 })
  m.snap(o.pose ?? (o.full ? POSES.hero : POSES.stand)); m.setMood(o.mood ?? 'calm'); m.glow(o.glow ?? null)
  m.root.rotation.y = o.yaw ?? .35
  scene.add(m.root); m.update(.3, 0); m.settle(); scene.updateMatrixWorld(true)
  const c = m.headPos(new THREE.Vector3())
  cam.aspect = o.w / o.h
  if (o.full) { const y = m.height * .52; cam.position.set(0, y + .35, Math.max(m.height * 3.05, 5.6 / cam.aspect)); cam.lookAt(0, y, 0) }
  else { const n = 1 / (o.zoom ?? 1); cam.position.set(c.x, c.y + .1 * n, c.z + 3.3 * n); cam.lookAt(c.x, c.y - .06 * n, c.z) }
  cam.updateProjectionMatrix()
  r.setSize(o.w, o.h, false); r.render(scene, cam)
  const url = r.domElement.toDataURL()
  m.free()
  if (cache.size > 60) cache.clear()
  cache.set(key, url)
  return url
}

/** 제작 화면에서 돌려볼 수 있는 실시간 모델 */
export class Preview {
  private r: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(26, 1, .1, 50)
  private model: Model | null = null
  private yaw = .45
  private raf = 0
  private last = 0
  private act: { pose: Pose[]; t: number } | null = null
  private ro: ResizeObserver

  constructor(private canvas: HTMLCanvasElement) {
    this.r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
    this.r.setPixelRatio(Math.min(2, devicePixelRatio))
    lights(this.scene)
    let drag: number | null = null
    canvas.onpointerdown = e => { drag = e.clientX; canvas.setPointerCapture(e.pointerId) }
    canvas.onpointermove = e => { if (drag !== null) { this.yaw += (e.clientX - drag) * .011; drag = e.clientX } }
    canvas.onpointerup = canvas.onpointercancel = () => { drag = null }
    this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(canvas)
    this.raf = requestAnimationFrame(this.loop)
  }
  set(spec: CharacterSpec) { this.model?.free(); this.model = new Model(spec, { light: shine, direct: true, grain: .019 }); this.scene.add(this.model.root) }
  play(...p: Pose[]) { this.act = { pose: p, t: 0 } }
  private fit() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight
    if (!w || !h) return
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix()
  }
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now
    const m = this.model; if (!m) return
    let p: Pose = POSES.stand
    if (this.act) {
      this.act.t += dt
      const i = Math.floor(this.act.t / .32)
      if (i >= this.act.pose.length + 1) this.act = null
      else p = this.act.pose[Math.min(i, this.act.pose.length - 1)]
    }
    m.setMood(this.act ? 'shout' : 'calm')
    m.toward({ ...p, y: p.y + Math.sin(now / 420) * .018 }, this.act ? 26 : 9, dt)
    m.root.rotation.y = this.yaw
    m.update(now / 1000, dt)
    // 키 차이가 눈에 보이도록 거리는 고정한다.
    this.cam.position.set(0, 1.95, 7.2 / Math.min(1, this.cam.aspect * 1.25)); this.cam.lookAt(0, 1.46, 0)
    this.r.render(this.scene, this.cam)
  }
  free() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.model?.free(); this.r.dispose(); this.r.forceContextLoss() }
}
