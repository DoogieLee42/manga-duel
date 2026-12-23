import '@fontsource/black-han-sans'
import '@fontsource/ibm-plex-sans-kr/400.css'
import '@fontsource/ibm-plex-sans-kr/600.css'
import '@fontsource/ibm-plex-sans-kr/700.css'
import './ui/style.css'
import { audio } from './audio'
import { Battle, type Result } from './battle'
import { defaultSpec, isLegal, randomSpec } from './core/build'
import { RIVALS } from './core/presets'
import type { CharacterSpec, Rank } from './core/types'
import { POSES } from './render/model'
import { portrait, scenery } from './render/studio'
import { mine, persist, save } from './store'
import { builder } from './ui/builder'
import { $, bodyElement, esc, josa, pageVars } from './ui/dom'
import { home } from './ui/home'

const app = $('#app')
let battle: Battle | null = null
let wild: CharacterSpec = randomSpec(Math.random, 1, 'wild')
const rivals = () => [...RIVALS, wild]
const rival = () => rivals().find(r => r.id === save.rival) ?? RIVALS[1]

function clear() { battle?.free(); battle = null; app.onclick = app.oninput = null; app.innerHTML = '' }

function showHome() {
  clear()
  home(app, {
    get rivals() { return rivals() }, rival, fight, edit: id => edit(save.chars.find(c => c.id === id)!),
    create: () => edit({ ...defaultSpec(), id: 'c' + Date.now().toString(36), name: '새 얼굴', epithet: '아직 아무도 모르는' }),
    reroll: () => { wild = randomSpec(Math.random, Math.min(4, Math.max(0, mine().rank + Math.floor(Math.random() * 3) - 1)) as Rank, 'wild'); save.rival = 'wild' },
  })
}
function edit(c: CharacterSpec) {
  clear()
  builder(app, c, r => {
    if (r) { const i = save.chars.findIndex(q => q.id === r.id); if (i >= 0) save.chars[i] = r; else save.chars.push(r); save.selected = r.id; persist() }
    showHome()
  })
}
function fight() {
  const me = mine(); if (!isLegal(me)) return showHome()
  audio.wake(); audio.mute(save.muted); clear()
  const s = { me: structuredClone(me), foe: structuredClone(rival()), control: save.control, level: save.level, assist: save.assist, calm: save.calm, seed: Math.floor(Math.random() * 1e6) }
  battle = new Battle(app, s, r => result(r, s.me, s.foe), showHome)
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).battle = battle
}
function result(r: Result, me: CharacterSpec, foe: CharacterSpec) {
  persist()
  const c = r.winner === 1 ? foe : me, gap = foe.rank - me.rank
  const title = r.winner === null ? '무승부' : save.control === 'ai' || r.winner === 0 ? '승리' : '패배'
  const beaten = esc(josa(foe.name, '을', '를'))
  const line = r.winner === null ? '둘 다 끝까지 물러서지 않았습니다.' : save.control === 'ai' ? `${esc(josa(c.name, '이', '가'))} ${esc(josa(c === me ? foe.name : me.name, '을', '를'))} 쓰러뜨렸습니다.` : r.winner === 0 ? gap > 0 ? `${gap}등급 위의 ${beaten} 쓰러뜨렸습니다.` : `${beaten} 쓰러뜨렸습니다.` : `${esc(foe.name)}에게 쓰러졌습니다. 캐릭터를 고치거나 바로 다시 붙어보세요.`
  const d = document.createElement('div'); d.className = 'result'; d.setAttribute('style', pageVars(bodyElement(c)))
  d.innerHTML = `<div class="scene"></div><div class="lit"></div><img alt="" src="${portrait(c, { w: 720, h: 860, full: true, pose: POSES.proud, mood: r.winner === null ? 'hurt' : 'calm', yaw: -.3 })}">
    <div class="res${title === '패배' ? ' lost' : ''}"><h1>${title}</h1><p>${line}</p><table><tr><th></th><th>${esc(me.name)}</th><th>${esc(foe.name)}</th></tr><tr><th>준 피해</th><td>${Math.round(r.dealt[0])}</td><td>${Math.round(r.dealt[1])}</td></tr><tr><th>맞힌 횟수</th><td>${r.hits[0]}</td><td>${r.hits[1]}</td></tr></table><p>경기 시간 ${Math.round(r.time)}초</p>
    <button class="big" data-a="again">다시 붙기</button><button data-a="edit">캐릭터 고치기</button><button data-a="home">대전 준비로</button></div>`
  app.append(d); $('[data-a=again]', d).focus()
  d.onclick = e => { const a = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.a; if (a === 'again') fight(); if (a === 'edit') edit(mine()); if (a === 'home') showHome() }
}

audio.mute(save.muted)
void Promise.allSettled([document.fonts.load('40px "Black Han Sans"', '서약난투'), document.fonts.load('16px "IBM Plex Sans KR"', '가')]).then(() => { showHome(); scenery() })
if (import.meta.hot) import.meta.hot.dispose(() => location.reload())
