import { Brain, type Assist, type Level } from './core/ai'
import { compile } from './core/build'
import { ELEMENT_INFO } from './core/data'
import { AWAKEN_TIME, DT, World, type GameEvent, type Intent } from './core/sim'
import type { CharacterSpec, V2 } from './core/types'
import { audio } from './audio'
import { BEATS, BEAT_WINDOW } from './core/clash'
import { Director, END, SKIP, answerScene, awakenScene, breakScene, endScene, hitScene, meetScene, slipScene, ultAgain, ultScene, type Shot } from './director'
import { portrait } from './render/studio'
import { SFX_WORDS, View } from './render/view'
import { FONT } from './render/fx'
import { POSES } from './render/model'
import type { Control } from './store'
import { GLOW } from './ui/dom'
import { Hud } from './ui/hud'

export interface Setup { me: CharacterSpec; foe: CharacterSpec; control: Control; level: Level; assist: Assist; calm: boolean; seed: number }
export interface Result { winner: 0 | 1 | null; time: number; dealt: [number, number]; hits: [number, number] }

const CODES: Record<string, number> = { KeyQ: 0, KeyW: 1, KeyE: 2, KeyR: 3 }

const cutImage = (c: CharacterSpec, who: 0 | 1) => portrait(c, { w: 900, h: 420, mood: 'shout', pose: POSES.charge, yaw: who ? -.4 : .4 })

export class Battle {
  readonly w: World
  readonly view: View
  private hud: Hud
  private brains: [Brain, Brain]
  private raf = 0
  private last = 0
  private acc = 0
  private freeze = 0
  private slow = { k: 1, t: 0 }
  private dir = new Director()
  private shot: Shot | null = null
  private intro = 2.1
  private paused = false
  private done = false
  private overT = 0
  private order: Intent = {}
  private mouse = { x: innerWidth / 2, y: innerHeight / 2 }
  private rightHeld = false
  private rightT = 0
  private aiming: number | null = null
  private cut = new Set<number>()
  private off: (() => void)[] = []
  private lastFlash = 0

  constructor(root: HTMLElement, readonly s: Setup, private onEnd: (r: Result) => void, private onQuit: () => void) {
    this.w = new World(compile(s.me), compile(s.foe))
    this.hud = new Hud(root, this.w, s, { resume: () => this.pause(false), quit: () => this.onQuit(), toggle: k => this.toggle(k) })
    this.view = new View(this.hud.canvas, this.w, s.control === 'ai' ? null : 0)
    if (s.calm) { this.view.shake = .15; this.view.still = true }
    // 관전할 때도 양쪽이 같은 실력으로 싸운다.
    this.brains = [new Brain(0, s.control === 'ai' ? (s.level === 'dummy' ? 'normal' : s.level) : 'hard', s.seed), new Brain(1, s.level, s.seed + 1)]
    void document.fonts.load(`80px ${FONT}`, SFX_WORDS)
    this.listen()
    audio.wake(); audio.tick()
    this.hud.intro(s)
    // 싸우는 도중에 끊기지 않도록 컷인 그림은 소개 화면이 나오는 동안 미리 그린다.
    ;[s.me, s.foe].forEach((c, i) => setTimeout(() => cutImage(c, i as 0 | 1), 450 + i * 160))
    this.raf = requestAnimationFrame(t => { this.last = t; this.loop(t) })
  }

  private get human() { return this.s.control !== 'ai' }

  private listen() {
    const on = <K extends keyof WindowEventMap>(k: K, f: (e: WindowEventMap[K]) => void) => { window.addEventListener(k, f); this.off.push(() => window.removeEventListener(k, f)) }
    const c = this.hud.canvas
    c.oncontextmenu = e => e.preventDefault()
    c.onpointerdown = e => {
      this.mouse = { x: e.clientX, y: e.clientY }
      this.skip()
      if (!this.human || this.paused || this.w.over) return
      if (this.w.clash) { this.order.push = true; return }
      if (e.button === 2) { this.aim(null); this.rightHeld = true; this.rightT = 0; this.rightClick(true) }
      if (e.button === 0 && this.aiming === null) { this.order.attack = true; delete this.order.move; const f = this.w.f[1]; this.view.click(f, true) }
    }
    on('pointerup', e => { if (e.button === 2) this.rightHeld = false })
    on('pointermove', e => { this.mouse = { x: e.clientX, y: e.clientY } })
    on('wheel', e => { this.view.zoom = Math.min(1.35, Math.max(.7, this.view.zoom + Math.sign(e.deltaY) * .06)) })
    on('blur', () => { this.aim(null); this.rightHeld = false; if (!this.w.over && this.human && this.intro <= 0) this.pause(true) })
    on('keydown', e => {
      // 한글 입력 상태에서도 동작하도록 글자가 아닌 자판 위치로 판단한다.
      if (e.code === 'Escape') { if (!this.w.over) this.pause(!this.paused); return }
      if (this.paused) return
      if (['Space', 'Enter'].includes(e.code) && !e.repeat) this.skip()
      if (['Space', 'Tab'].includes(e.code)) e.preventDefault()
      if (e.repeat || !this.human || this.w.over || e.ctrlKey || e.metaKey || e.altKey) return
      const slot = CODES[e.code], foe = this.w.f[1]
      if (this.w.clash) { if (e.code === 'KeyF') this.order.awaken = true; else if (slot !== undefined || e.code === 'Space') this.order.push = true; return }
      // 맞받아치기는 조준할 틈이 없으므로 누르는 즉시 상대를 향해 쓴다.
      if (slot !== undefined && this.w.f[0].c.skills[slot].ult && this.w.canMeet(this.w.f[0])) { this.aim(null); this.order.cast = { slot, aim: { x: foe.x, z: foe.z } } }
      else if (slot !== undefined) this.aim(slot)
      else if (e.code === 'Space') { const me = this.w.f[0], g = this.view.pick(this.mouse.x, this.mouse.y).ground; this.order.dodge = { x: g.x - me.x, z: g.z - me.z } }
      else if (e.code === 'KeyF') this.order.awaken = true
      else if (e.code === 'KeyA') { this.order.attack = true; delete this.order.move }
      else if (e.code === 'KeyS') this.order.stop = true
      else if (e.code === 'Digit1') this.toggle('dodge')
      else if (e.code === 'Digit2') this.toggle('aim')
      else if (e.code === 'Digit3') this.toggle('skill')
    })
    on('keyup', e => {
      const slot = CODES[e.code]
      if (slot === undefined || slot !== this.aiming) return
      this.aim(null)
      if (!this.paused && this.intro <= 0) this.order.cast = { slot, aim: this.view.pick(this.mouse.x, this.mouse.y).ground }
    })
  }
  private toggle(k: keyof Assist) { if (this.s.control !== 'assist') return; this.s.assist[k] = !this.s.assist[k]; this.hud.assist(this.s.assist); audio.ui() }
  private aim(slot: number | null) { this.aiming = slot; if (slot === null) this.view.setAim(null) }
  private rightClick(first: boolean) {
    const p = this.view.pick(this.mouse.x, this.mouse.y)
    if (p.foe && first) { this.order.attack = true; delete this.order.move; this.rightHeld = false; this.view.click(this.w.f[1], true) }
    else { this.order.move = p.ground; delete this.order.attack; if (first) this.view.click(p.ground, false) }
  }
  private pause(on: boolean) { this.paused = on; this.aim(null); this.rightHeld = false; this.hud.pause(on); if (on) audio.stopMusic(); else if (this.intro <= 0 && !this.w.over) audio.startMusic() }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    const real = Math.min(.05, Math.max(0, (now - this.last) / 1000)); this.last = now
    if (this.paused) return
    if (this.intro > 0) {
      const before = this.intro; this.intro -= real
      if (before > .5 && this.intro <= .5) { this.hud.start(); audio.go(); audio.startMusic() }
      this.order = {}
    }
    this.dir.tick(real); this.stageScene()
    let dt = 0
    if (this.freeze > 0) this.freeze -= real
    else {
      if (this.slow.t > 0) this.slow.t -= real
      dt = real * (this.slow.t > 0 ? this.slow.k : 1) * this.dir.k
      if (this.intro <= 0) this.acc += dt
    }
    if (this.human) this.controls(real)
    while (this.acc >= DT && this.freeze <= 0) {
      this.acc -= DT
      const h = this.order; this.order = {}
      const a = this.s.control === 'human' ? h : this.s.control === 'ai' ? this.brains[0].think(this.w) : this.brains[0].assist(this.w, h, this.s.assist)
      this.w.step([a, this.brains[1].think(this.w)])
      for (const e of this.w.events) this.handle(e)
    }
    this.stageScene()
    // 끝난 뒤에는 계산이 멈추므로 마지막 위치에 세워 둔다.
    this.view.render(dt, this.w.over ? 1 : Math.min(1, this.acc / DT), real)
    this.hud.update(this.view, real); this.hud.struggle(this.w.canAwaken(this.w.f[0]))
    if (this.w.over && !this.done) {
      this.overT += real
      if (this.overT > END) { this.done = true; const f = this.w.f; this.onEnd({ winner: this.w.winner, time: this.w.time, dealt: [f[0].dealt, f[1].dealt], hits: [f[0].landedHits, f[1].landedHits] }) }
    }
  }
  private controls(real: number) {
    const p = this.view.pick(this.mouse.x, this.mouse.y)
    this.view.setHover(p.foe && !this.w.over)
    if (this.w.clash && this.aiming !== null) this.aim(null)
    if (this.aiming !== null) this.view.setAim(this.aiming, p.ground)
    if (this.rightHeld && !this.w.clash && (this.rightT += real) > .1) { this.rightT = 0; this.rightClick(false) }
  }

  /** 결과 화면으로 바로 넘어간다. 결정타 자체는 끝까지 보여준다. */
  private skip() { if (this.w.over && this.overT > SKIP) this.overT = END }
  private stageScene() {
    const d = this.dir
    // 격돌하는 동안은 옆에서 본 구도가 기본이다.
    const c = this.w.clash, shot = d.shot ?? (c ? 'duel' : null), quiet = c && c.t > BEATS[3] + BEAT_WINDOW ? 1 : 0
    if (shot !== this.shot) { this.shot = shot; this.view.shoot(shot, d.shot ? d.who : 0) }
    this.hud.cine((d.bars || !!c) && !this.s.calm); this.view.dim(Math.max(d.dim, quiet * .85))
    if (c) {
      const i = BEATS.filter(b => c.t >= b).length
      if (i > this.beat) { this.beat = i; audio.drum(i) }
      if (quiet && !this.quiet) { this.quiet = true; audio.hush(.62, .4) }
    } else { this.beat = 0; this.quiet = false }
    this.hud.meet(this.human && this.w.canMeet(this.w.f[0]))
  }
  /** 흑백 한 컷. 번쩍임은 초당 두 번을 넘기지 않는다. */
  private ink(color: string, s: number) {
    const now = performance.now()
    if (this.s.calm || now - this.lastFlash < 500) return
    this.lastFlash = now; this.view.ink(color, s)
  }
  private beat = 0
  private quiet = false
  private burst(k: number) { this.hud.lines(innerWidth / 2, innerHeight / 2, k) }
  /** 상대가 지금 필살기를 쓰고 있거나 날려 보낸 참인가 */
  private underUlt(who: 0 | 1) {
    const f = this.w.f[1 - who], by = f.id
    return (f.act?.kind === 'skill' && f.act.phase === 'active' && f.act.skill.ult) || [...this.w.projectiles, ...this.w.zones].some(q => q.owner === by && q.skill.ult)
  }

  private handle(e: GameEvent) {
    // 각성의 폭발은 정적이 지나간 뒤에 터뜨린다.
    if (e.type !== 'awaken') { this.view.event(e); audio.event(e) }
    this.hud.event(e)
    if (e.type === 'hit') {
      this.freeze = Math.max(this.freeze, e.heavy === 2 ? .17 : e.heavy === 1 ? .08 : .022)
      const p = this.view.screen(e.who, -1)
      if (e.heavy) this.hud.lines(p.x, p.y, e.heavy === 2 ? 1 : .55)
      if (e.heavy === 2 && e.form !== 'clash') {
        const c = e.element ? GLOW[e.element].spot : '#ffffff', stop = () => { this.ink(c, .1); this.burst(1.2); audio.hush(.55, .5) }
        if (!(this.dir.rested && this.dir.play(hitScene(e.by, stop, () => { this.view.bump(.5); this.burst(.7); audio.after() })))) this.ink(c, .07)
      }
    }
    if (e.type === 'counter') this.freeze = Math.max(this.freeze, .15)
    if (e.type === 'perfect' && this.underUlt(e.who) && this.dir.play(slipScene(e.who))) audio.hush(.4, .5)
    else if (e.type === 'perfect' && e.who === 0 && this.human) this.slow = { k: .35, t: .22 }
    if (e.type === 'wall') this.freeze = Math.max(this.freeze, .07)
    if (e.type === 'awaken') {
      const name = this.w.f[e.who].c.spec.name
      this.dir.play(awakenScene(e.who, () => { audio.hush(.85, 1); audio.heart() }, () => {
        this.view.event(e); audio.event(e); audio.hero(AWAKEN_TIME)
        this.ink('#ffcf5a', .07); this.burst(1.2); this.hud.call(e.who, '각성', name, '#ffb52e', 700)
      }))
    }
    if (e.type === 'cast' && e.skill.ult) {
      const c = this.w.f[e.who].c.spec, el = e.skill.spec.element, title = e.skill.spec.name, sub = `${ELEMENT_INFO[el].name} 필살기`
      // 캐릭터마다 한 번만 크게 보여주고, 다음부터는 흐름을 끊지 않는다.
      const o = this.w.f[1 - e.who].act
      if (o?.kind === 'skill' && o.phase === 'cast' && o.skill.ult && this.w.f[e.who].act?.kind === 'skill') this.dir.play(answerScene(e.who, () => { this.hud.call(e.who, title, c.name, GLOW[el].spot, 520); audio.hush(.5, .3) }))
      else if (!this.cut.has(e.who) && this.dir.rested) { this.cut.add(e.who); this.dir.play(ultScene(e.who, () => { this.hud.call(e.who, title, c.name, GLOW[el].spot, 720); audio.hush(.7, .5) })) }
      else { this.dir.play(ultAgain(e.who, () => {})); this.hud.cutIn(e.who, cutImage(c, e.who), title, sub, GLOW[el].spot, 620) }
    }
    if (e.type === 'clash') {
      this.aim(null); this.slow.t = 0; delete this.order.cast
      const c = this.w.clash!, ult = c.side.map(s => GLOW[s.skill.spec.element].spot)
      this.dir.play(meetScene(e.first, () => { this.ink('#ffffff', .12); this.burst(1.3); audio.clash() }, () => { this.hud.duel(ult, this.view.screen(0).x > this.view.screen(1).x) }))
    }
    if (e.type === 'push' && e.who === 0 && this.human) this.hud.judge(e.q)
    if (e.type === 'clashEnd') {
      const w = e.winner, f = this.w.f[w ?? 0], ult = f.c.skills.find(s => s.ult)!
      this.hud.duelEnd()
      this.dir.play(breakScene(w, () => { this.ink(w === null ? '#ffffff' : GLOW[ult.spec.element].spot, .15); this.burst(1.4); audio.hush(.5, .4) }, () => {
        this.view.bump(.6); this.burst(.8); audio.after()
        this.hud.call(w ?? 0, w === null ? '상쇄' : ult.spec.name, w === null ? '한 치도 밀리지 않았다' : `${f.c.spec.name}, 격돌 승리`, w === null ? '#ffe9c9' : GLOW[ult.spec.element].spot, 800)
      }))
    }
    if (e.type === 'trade') this.freeze = Math.max(this.freeze, .1)
    if (e.type === 'over') {
      this.aim(null); this.slow.t = 0
      const w = e.winner, won = w !== null && (w === 0 || !this.human), name = w === null ? '' : this.w.f[w].c.spec.name
      this.dir.play(endScene(w, () => { audio.stopMusic(); audio.hush(.9, .4); this.ink('#ffffff', .13); this.burst(1.3) }, () => { this.view.bump(.45); this.burst(.6); audio.after() }, () => {
        audio.ending(won); this.view.sunset(); this.hud.call(w ?? 0, w === null ? '무승부' : '승부 끝', w === null ? '동시에 쓰러졌다' : name, won ? '#ffb52e' : '#7fa4d8', 2300)
      }))
    }
  }
  /** 개발 중 확인용 */
  debugOrder(o: Intent & { aim?: V2 }) { Object.assign(this.order, o) }

  free() { cancelAnimationFrame(this.raf); this.off.forEach(f => f()); audio.stopMusic(); this.view.free(); this.hud.free() }
}
