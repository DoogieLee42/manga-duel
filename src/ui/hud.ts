import type { Assist } from '../core/ai'
import { RANKS, SLOTS, VOWS } from '../core/data'
import { RING_START, type GameEvent, type World } from '../core/sim'
import { portrait } from '../render/studio'
import type { View } from '../render/view'
import type { Setup } from '../battle'
import { BEATS, BEAT_WINDOW, CLASH_TIME, lead } from '../core/clash'
import { $, GLOW, esc, icon, pageVars, bodyElement } from './dom'

const WHY = { cd: '아직 쓸 수 없습니다', energy: '기력이 부족합니다', hp: '지금 체력으로는 쓸 수 없습니다', used: '이번 경기에는 이미 썼습니다', awaken: '더 몰려야 각성할 수 있습니다' }

export class Hud {
  root: HTMLElement
  canvas: HTMLCanvasElement
  private ink: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  private line = { x: 0, y: 0, k: 0, seed: 0 }
  private lag = [1, 1]
  private combo = [{ n: 0, t: 0 }, { n: 0, t: 0 }]
  private el: { hp: HTMLElement[]; lag: HTMLElement[]; num: HTMLElement[]; over: HTMLElement[]; overHp: HTMLElement[]; overLag: HTMLElement[]; life: HTMLElement | null; lifeN: HTMLElement | null; energyN: HTMLElement | null; skill: HTMLElement[]; cd: HTMLElement[]; cdn: HTMLElement[]; energy: HTMLElement | null; dodge: HTMLElement | null; awaken: HTMLElement | null; timer: HTMLElement; combo: HTMLElement[]; msg: HTMLElement }
  private msgT = 0
  private cooling = [false, false, false, false]

  constructor(parent: HTMLElement, private w: World, s: Setup, cb: { resume(): void; quit(): void; toggle(k: keyof Assist): void }) {
    const human = s.control !== 'ai'
    const tick = (i: number) => (25000 / w.f[i].c.stats.maxHp).toFixed(3) + '%'
    const bar = (i: number) => {
      const c = w.f[i].c.spec
      return `<div class="bar bar${i}" style="${pageVars(bodyElement(c))}">
        <div class="face"><img alt="" src="${portrait(c, { w: 220, h: 220, yaw: i ? -.45 : .45 })}"></div>
        <div class="bar-main"><div class="bar-name"><b>${esc(c.name)}</b><span>${RANKS[c.rank].name}, 현상금 ${RANKS[c.rank].bounty}</span></div>
        <div class="hp" style="--tick:${tick(i)}"><i class="lag"></i><i class="now"></i><em></em></div></div></div>`
    }
    const me = w.f[0].c
    const skills = me.skills.map((k, i) => `<div class="sk" style="--spot:${GLOW[k.spec.element].spot}" title="${esc(k.spec.vows.map(v => VOWS[v].name).join(', '))}">
      ${icon(k.spec.form, k.spec.element)}<i class="cd"></i><b class="cdn"></b><kbd>${SLOTS[i]}</kbd><span>${esc(k.spec.name)}</span></div>`).join('')
    this.root = document.createElement('div'); this.root.className = 'battle'
    this.root.innerHTML = `<canvas class="world"></canvas><canvas class="lines"></canvas>
      <div class="top">${bar(0)}<div class="timer">${RING_START}</div>${bar(1)}</div>
      ${[0, 1].map(i => `<div class="over over${i}"><span>${esc(w.f[i].c.spec.name)}</span><div style="--tick:${tick(i)}"><i class="lag"></i><i class="now"></i></div></div>`).join('')}
      <div class="combo combo0"></div><div class="combo combo1"></div>
      <div class="msg" role="status"></div>
      ${human ? `<div class="dock"><div class="life" title="체력" style="--tick:${tick(0)}"><i class="now"></i><em></em></div><div class="energy" title="기력"><i></i><em></em></div><div class="keys">${skills}
        <div class="sk small dodge"><i class="cd"></i><b class="word">회피</b><kbd>Space</kbd></div>
        <div class="sk small awaken"><b class="word">각성</b><kbd>F</kbd></div></div></div>` : '<div class="watch">AI끼리의 대전을 관전하고 있습니다</div>'}
      ${s.control === 'assist' ? `<div class="helper"><b>AI에게 맡기기</b>${(['dodge', 'aim', 'skill'] as const).map((k, i) => `<button data-k="${k}"><kbd>${i + 1}</kbd>${{ dodge: '회피', aim: '조준', skill: '기술' }[k]}</button>`).join('')}</div>` : ''}
      <div class="hint">${human ? '우클릭 이동·공격 <kbd>Q</kbd><kbd>W</kbd><kbd>E</kbd><kbd>R</kbd> 누르고 있으면 범위 표시, 떼면 사용 <kbd>Esc</kbd> 멈춤' : '<kbd>Esc</kbd> 멈춤'}</div>
      <div class="pause" hidden><div><h2>잠시 멈춤</h2><button class="big" data-a="resume">계속하기</button><button data-a="quit">대전 그만두기</button></div></div>`
    parent.append(this.root)
    this.canvas = $('.world', this.root); this.ink = $('.lines', this.root); this.g = this.ink.getContext('2d')!
    const all = (q: string) => [...this.root.querySelectorAll<HTMLElement>(q)]
    this.el = {
      hp: all('.hp .now'), lag: all('.hp .lag'), num: all('.hp em'), over: all('.over'), overHp: all('.over .now'), overLag: all('.over .lag'), life: $('.life .now', this.root), lifeN: $('.life em', this.root), energyN: $('.energy em', this.root), skill: all('.keys .sk:not(.small)'), cd: all('.keys .sk:not(.small) .cd'), cdn: all('.cdn'),
      energy: $('.energy i', this.root), dodge: $('.dodge .cd', this.root), awaken: $('.awaken', this.root), timer: $('.timer', this.root), combo: all('.combo'), msg: $('.msg', this.root),
    }
    this.root.querySelectorAll<HTMLElement>('.helper button').forEach(b => b.onclick = () => { cb.toggle(b.dataset.k as keyof Assist); b.blur() })
    $('[data-a=resume]', this.root).onclick = () => cb.resume(); $('[data-a=quit]', this.root).onclick = () => cb.quit()
    this.assist(s.assist)
  }
  assist(a: Assist) { this.root.querySelectorAll<HTMLElement>('.helper button').forEach(b => { const on = a[b.dataset.k as keyof Assist]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)) }) }
  pause(on: boolean) { const p = $('.pause', this.root); p.hidden = !on; if (on) $('[data-a=resume]', p).focus() }

  intro(s: Setup) {
    const side = (c: Setup['me'], i: number) => `<div class="vs${i}" style="${pageVars(bodyElement(c))}"><div class="scene"></div><div class="lit"></div><img alt="" src="${portrait(c, { w: 620, h: 700, mood: 'shout', yaw: i ? -.5 : .5 })}"><p>${esc(c.epithet)}</p><h2>${esc(c.name)}</h2></div>`
    const d = document.createElement('div'); d.className = 'vs'; d.innerHTML = side(s.me, 0) + side(s.foe, 1); this.root.append(d)
    setTimeout(() => d.classList.add('out'), 1450); setTimeout(() => d.remove(), 1900)
  }
  start() { this.shout('시작!') }
  private shout(t: string, cls = '') { const d = document.createElement('div'); d.className = 'shout ' + cls; d.textContent = t; this.root.append(d); setTimeout(() => d.remove(), cls ? 3200 : 800) }

  cutIn(who: number, img: string, title: string, sub: string, color: string, ms = 1000) {
    this.root.querySelectorAll('.cut').forEach(c => c.remove())
    const d = document.createElement('div'); d.className = `cut slim cut${who}`; d.style.setProperty('--spot', color); d.style.animationDuration = ms + 'ms'
    d.innerHTML = `<div class="cut-in"><img alt="" src="${img}"><div><p>${esc(sub)}</p><h2>${esc(title)}</h2></div></div>`
    this.root.append(d); setTimeout(() => d.remove(), ms)
  }
  private tug: { root: HTMLElement; fill: HTMLElement; ring: HTMLElement | null; pips: HTMLElement[][]; turn: HTMLElement | null; judge: HTMLElement | null; flip: boolean } | null = null
  private meetOn = false
  /** 상대의 필살기를 맞받을 수 있는 짧은 순간을 알린다. */
  meet(on: boolean) {
    if (on === this.meetOn) return
    this.meetOn = on; this.root.querySelector('.meet')?.remove()
    if (on) { const d = document.createElement('div'); d.className = 'meet'; d.innerHTML = '<kbd>R</kbd> 맞받아치기'; this.root.append(d) }
  }
  /** 격돌 표시: 힘의 기울기와, 다음 박자에 맞춰 줄어드는 고리 */
  duel(colors: string[], flip: boolean) {
    this.duelEnd()
    const d = document.createElement('div'), human = !!this.el.energy, order = flip ? [1, 0] : [0, 1]; d.className = 'duel'
    d.style.setProperty('--l', colors[order[0]]); d.style.setProperty('--r', colors[order[1]])
    d.innerHTML = `<div class="tug">${order.map(i => `<span class="pips">${BEATS.map(() => '<i></i>').join('')}</span>`).join('<div class="rope"><i></i></div>')}</div>${human ? '<div class="beat"><i></i><b>R</b></div><p class="how">고리가 겹칠 때 <kbd>R</kbd> 또는 클릭</p><p class="turn" hidden><kbd>F</kbd> 각성으로 뒤집기</p><p class="judge"></p>' : ''}`
    this.root.append(d); const pips = [...d.querySelectorAll('.pips')].map(p => [...p.children] as HTMLElement[])
    this.tug = { root: d, fill: $('.rope i', d), ring: d.querySelector('.beat i'), pips: flip ? [pips[1], pips[0]] : pips, turn: d.querySelector('.turn'), judge: d.querySelector('.judge'), flip }
  }
  duelEnd() { this.tug?.root.remove(); this.tug = null }
  judge(q: number) { const j = this.tug?.judge; if (!j) return; j.textContent = q > .9 ? '완벽!' : q > 0 ? '좋아!' : '빗나감'; j.className = 'judge ' + (q > .9 ? 'best' : q > 0 ? 'ok' : 'miss'); void j.offsetWidth; j.classList.add('pop') }
  struggle(canTurn: boolean) {
    const t = this.tug, c = this.w.clash; if (!t || !c) return
    t.fill.style.width = `${50 + Math.max(-.92, Math.min(.92, lead(c) * 1.25)) * (t.flip ? -50 : 50)}%`
    c.side.forEach((s, i) => s.marks.forEach((m, n) => { t.pips[i][n].className = m === null ? '' : m > .9 ? 'best' : 'ok' }))
    const next = BEATS.find(b => c.t < b + BEAT_WINDOW), left = next === undefined ? -1 : next - c.t
    if (t.ring) { t.ring.style.transform = `scale(${left < 0 ? 1 : 1 + left * 2.6})`; t.ring.style.opacity = next === undefined || left > .75 ? '0' : String(Math.min(1, (.75 - left) * 3)); t.ring.parentElement!.classList.toggle('now', Math.abs(left) < .07); t.ring.parentElement!.style.opacity = next === undefined ? '0' : '1' }
    if (t.turn) t.turn.hidden = !canTurn || c.t >= BEATS[3]
    t.root.classList.toggle('quiet', c.t > CLASH_TIME - .55)
  }
  /** 큰 장면에서는 위아래를 검은 띠로 좁히고 표시창을 숨긴다. */
  cine(on: boolean) { this.root.classList.toggle('cine', on) }
  /** 기술 이름을 한 글자씩 내려친다. */
  call(who: number, title: string, sub: string, color: string, ms: number) {
    this.root.querySelectorAll('.call').forEach(c => c.remove())
    const d = document.createElement('div'); d.className = `call call${who}`; d.style.setProperty('--spot', color); d.style.setProperty('--n', String(Math.max(4, title.length)))
    d.innerHTML = `<p>${esc(sub)}</p><h2>${[...title].map((c, i) => `<i style="animation-delay:${.1 + i * .055}s">${esc(c)}</i>`).join('')}</h2>`
    this.root.append(d); setTimeout(() => d.classList.add('out'), ms); setTimeout(() => d.remove(), ms + 220)
  }
  lines(x: number, y: number, k: number) { this.line = { x, y, k: Math.max(k, this.line.k), seed: Math.random() * 99 } }

  event(e: GameEvent) {
    if (e.type === 'denied' && e.who === 0 && this.el.energy) { this.say(WHY[e.why]) }
    if (e.type === 'hit') { const c = this.combo[e.by]; c.n++; c.t = 1.3; this.combo[e.who].t = 0; const el = this.el.combo[e.by]; if (c.n > 1) { el.innerHTML = `<b>${c.n}</b>연타`; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop') } }
    if (e.type === 'cast' && e.skill.spec.vows.includes('shout') && !e.skill.ult) {
      const d = document.createElement('div'); d.className = `bubble b${e.who}`; d.textContent = e.skill.spec.name + '!!'; this.root.append(d); d.dataset.who = String(e.who); setTimeout(() => d.remove(), 1100)
    }
    if (e.type === 'ring') this.say('경기장이 무너집니다. 가운데로!', 3)
    if (e.type === 'whiff' && e.who === 0) this.say('빈틈! 빗나가서 굳었습니다')
  }
  private say(t: string, s = 1.2) { this.el.msg.textContent = t; this.el.msg.classList.add('on'); this.msgT = s }

  update(v: View, dt: number) {
    const { w, el } = this
    w.f.forEach((f, i) => {
      const k = f.hp / f.c.stats.maxHp
      this.lag[i] = k > this.lag[i] ? k : f.stun > 0 ? this.lag[i] : Math.max(k, this.lag[i] - dt * .35)
      el.hp[i].style.transform = `scaleX(${k})`; el.lag[i].style.transform = `scaleX(${this.lag[i]})`
      el.num[i].textContent = String(Math.ceil(f.hp))
      const p = v.screen(f.id); el.over[i].hidden = f.hp <= 0; el.over[i].style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-100%)`; el.overHp[i].style.transform = `scaleX(${k})`; el.overLag[i].style.transform = `scaleX(${this.lag[i]})`
      const c = this.combo[i]; c.t -= dt; if (c.t <= 0 && c.n) { c.n = 0; el.combo[i].innerHTML = '' }
      this.root.querySelectorAll<HTMLElement>(`.bubble.b${i}`).forEach(b => { b.style.left = p.x + 'px'; b.style.top = p.y - 26 + 'px' })
    })
    const left = RING_START - w.time
    el.timer.textContent = left > 0 ? String(Math.ceil(left)) : '난전'; el.timer.classList.toggle('hot', left <= 10)
    if (el.energy) {
      const f = w.f[0]
      el.energy.style.transform = `scaleX(${f.energy / 100})`; el.energyN!.textContent = `${Math.floor(f.energy)} / 100`
      el.life!.style.transform = `scaleX(${f.hp / f.c.stats.maxHp})`; el.lifeN!.textContent = `${Math.ceil(f.hp)} / ${Math.ceil(f.c.stats.maxHp)}`
      f.c.skills.forEach((s, i) => {
        const why = w.blocked(f, i), cd = f.cds[i]
        el.cd[i].style.setProperty('--k', `${cd > 0 ? cd / s.cooldown * 360 : 0}deg`); if (cd > 0) this.cooling[i] = true; else if (this.cooling[i]) { this.cooling[i] = false; const b = el.skill[i]; b.classList.remove('fresh'); void b.offsetWidth; b.classList.add('fresh') } el.cdn[i].textContent = why === 'used' ? '끝' : cd > 0 ? (cd < 1 ? cd.toFixed(1) : String(Math.ceil(cd))) : ''
        el.skill[i].classList.toggle('no', !!why); el.skill[i].classList.toggle('dry', why === 'energy'); el.skill[i].classList.toggle('lock', why === 'hp')
      })
      el.dodge!.style.setProperty('--k', `${Math.max(0, f.dodgeCd / f.c.stats.dodgeCd) * 360}deg`)
      el.awaken!.classList.toggle('ready', w.canAwaken(f)); el.awaken!.classList.toggle('no', !w.canAwaken(f)); el.awaken!.classList.toggle('live', f.awakenT > 0)
    }
    if (this.msgT > 0 && (this.msgT -= dt) <= 0) el.msg.classList.remove('on')
    this.drawLines(dt)
  }
  private drawLines(dt: number) {
    const { ink, g, line } = this
    if (line.k <= 0) { if (ink.width) ink.width = 0; return }
    const W = ink.clientWidth, H = ink.clientHeight; ink.width = W; ink.height = H
    const n = 90, R = Math.hypot(W, H); let s = Math.floor(line.seed * 1000 + performance.now() / 45)
    const rnd = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296 }
    g.fillStyle = '#ffe9c8'; g.globalAlpha = Math.min(.5, line.k * .6)
    for (let i = 0; i < n; i++) {
      const a = (i + rnd()) / n * Math.PI * 2, r = Math.min(W, H) * (.42 + rnd() * .35 + (1 - Math.min(1, line.k)) * .3), q = .004 + rnd() * .013
      g.beginPath(); g.moveTo(line.x + Math.cos(a) * r, line.y + Math.sin(a) * r); g.lineTo(line.x + Math.cos(a - q) * R, line.y + Math.sin(a - q) * R); g.lineTo(line.x + Math.cos(a + q) * R, line.y + Math.sin(a + q) * R); g.fill()
    }
    line.k -= dt * 2.6
  }
  free() { this.root.remove() }
}
