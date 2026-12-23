import type { Assist, Level } from '../core/ai'
import { budgetOf, isLegal, spent } from '../core/build'
import { beats, ELEMENT_INFO, FEATURES, FORMS, RANKS, SLOTS, VOWS } from '../core/data'
import type { CharacterSpec } from '../core/types'
import { pic } from '../render/studio'
import { mine, persist, save, type Control } from '../store'
import { audio } from '../audio'
import { $, GLOW, bodyElement, esc, icon, josa, pageVars } from './dom'

export interface HomeActions { fight(): void; edit(id: string): void; create(): void; reroll(): void; rivals: CharacterSpec[]; rival(): CharacterSpec }

const CONTROL: Record<Control, [string, string]> = { human: ['나 혼자', '모든 조작을 직접 합니다'], assist: ['나 + AI', '맡긴 부분만 AI가 도와줍니다'], ai: ['AI에게', '만든 캐릭터의 싸움을 구경합니다'] }
const LEVEL: Record<Level, string> = { dummy: '허수아비', easy: '쉬움', normal: '보통', hard: '어려움' }

function sheet(c: CharacterSpec) {
  return `<ul class="moves">${c.skills.map((s, i) => `<li style="--spot:${GLOW[s.element].spot}"><kbd>${SLOTS[i]}</kbd>${icon(s.form, s.element)}<div><b>${esc(s.name)}</b><span>${ELEMENT_INFO[s.element].name} ${FORMS[s.form].name}${s.vows.length ? `, ${s.vows.map(v => VOWS[v].name).join('·')}` : ''}</span></div></li>`).join('')}</ul>`
}
function side(c: CharacterSpec, i: number) {
  return `<section class="page page${i}" style="${pageVars(bodyElement(c))}">
    <div class="lit"></div>
    <img class="hero" alt="${esc(c.name)}의 모습" ${pic(c, { w: 720, h: 860, full: true, yaw: i ? -.55 : .55 }, true)}>
    <div class="who"><p>${esc(c.epithet)}</p><h1>${esc(c.name)}</h1><div class="bounty">${RANKS[c.rank].name} <b>현상금 ${RANKS[c.rank].bounty}</b></div>
      <p class="traits">${c.features.map(f => FEATURES[f].name).join(', ') || '특징 없음'}</p>${sheet(c)}</div></section>`
}
function odds(me: CharacterSpec, foe: CharacterSpec) {
  const a = bodyElement(me), b = bodyElement(foe), out: string[] = [], gap = foe.rank - me.rank
  if (gap > 0) out.push(`상대가 ${gap}등급 위입니다. 대신 체력 ${35 + gap * 5}%부터 더 강하게 각성합니다.`)
  if (gap < 0) out.push(`내가 ${-gap}등급 위입니다. 상대는 체력 ${35 - gap * 5}%부터 더 강하게 각성합니다.`)
  if (beats(a, b)) out.push(`내 ${ELEMENT_INFO[a].name} 기술이 상대의 ${ELEMENT_INFO[b].name} 몸에 15% 더 아픕니다.`)
  if (beats(b, a)) out.push(`상대의 ${ELEMENT_INFO[b].name} 기술이 내 ${ELEMENT_INFO[a].name} 몸에 15% 더 아픕니다.`)
  return out.join(' ')
}

export function home(root: HTMLElement, act: HomeActions) {
  const draw = () => {
    const me = mine(), foe = act.rival(), ok = isLegal(me)
    const thumb = (c: CharacterSpec, on: boolean, attr: string) => `<button class="thumb${on ? ' on' : ''}" ${attr} aria-pressed="${on}" style="${pageVars(bodyElement(c))}" title="${esc(c.epithet)} ${esc(c.name)}"><img alt="" ${pic(c, { w: 150, h: 150 })}><span>${esc(c.name)}</span></button>`
    root.innerHTML = `<main class="home">
      <div class="spread"><div class="scene"></div>${side(me, 0)}${side(foe, 1)}</div>
      <header class="logo"><b>서약난투</b></header>
      <div class="opts"><button data-a="mute">${save.muted ? '소리 켜기' : '소리 끄기'}</button><button data-a="calm" aria-pressed="${save.calm}">${save.calm ? '번쩍임·흔들림 켜기' : '번쩍임·흔들림 줄이기'}</button></div>
      <div class="desk">
        <div class="col"><h2>내 캐릭터</h2><div class="thumbs">${save.chars.map(c => thumb(c, c.id === me.id, `data-me="${esc(c.id)}"`)).join('')}<button class="thumb new" data-a="create"><i>+</i><span>새로 만들기</span></button></div>
          <div class="row"><button data-a="edit">${esc(me.name)} 고치기</button>${save.chars.length > 1 ? '<button data-a="delete" class="quiet">지우기</button>' : ''}</div></div>
        <div class="col mid">
          <div class="seg" role="group" aria-label="누가 조종하나요">${(Object.keys(CONTROL) as Control[]).map(k => `<button data-control="${k}" aria-pressed="${save.control === k}">${CONTROL[k][0]}</button>`).join('')}</div>
          ${save.control === 'assist' ? `<div class="chips" role="group" aria-label="AI에게 맡길 부분">${([['dodge', '회피'], ['aim', '조준'], ['skill', '기술 사용']] as const).map(([k, n]) => `<button data-assist="${k}" aria-pressed="${save.assist[k]}">${n}</button>`).join('')}</div>` : `<p class="note">${CONTROL[save.control][1]}</p>`}
          <button class="fight" data-a="fight" ${ok ? '' : 'disabled'}>대전 시작</button>
          <p class="note strong">${ok ? odds(me, foe) : `포인트를 ${spent(me) - budgetOf(me.rank)} 초과했습니다. 캐릭터를 고쳐야 싸울 수 있습니다.`}</p></div>
        <div class="col"><h2>상대</h2><div class="thumbs">${act.rivals.map(c => thumb(c, c.id === foe.id, `data-foe="${esc(c.id)}"`)).join('')}<button class="thumb new" data-a="reroll"><i>?</i><span>무작위</span></button></div>
          <div class="seg small" role="group" aria-label="상대 AI의 실력">${(Object.keys(LEVEL) as Level[]).map(k => `<button data-level="${k}" aria-pressed="${save.level === k}">${LEVEL[k]}</button>`).join('')}</div></div>
      </div></main>`
  }
  root.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return
    const d = b.dataset
    if (d.a === 'fight') return act.fight()
    audio.ui()
    if (d.a === 'edit') return act.edit(mine().id)
    if (d.a === 'create') return act.create()
    if (d.a === 'reroll') act.reroll()
    if (d.a === 'mute') { save.muted = !save.muted; audio.mute(save.muted) }
    if (d.a === 'calm') save.calm = !save.calm
    if (d.a === 'delete') { if (!confirm(`${josa(mine().name, '을', '를')} 지울까요? 되돌릴 수 없습니다.`)) return; save.chars = save.chars.filter(c => c.id !== mine().id); save.selected = save.chars[0].id }
    if (d.me) save.selected = d.me
    if (d.foe) save.rival = d.foe
    if (d.control) save.control = d.control as Control
    if (d.level) save.level = d.level as Level
    if (d.assist) save.assist[d.assist as keyof Assist] = !save.assist[d.assist as keyof Assist]
    persist()
    const strips = [...root.querySelectorAll('.thumbs')].map(t => t.scrollLeft), again = Object.entries(d)[0]
    draw()
    root.querySelectorAll('.thumbs').forEach((t, i) => { t.scrollLeft = strips[i] })
    if (again) $(`[data-${again[0]}="${CSS.escape(again[1]!)}"]`, root)?.focus({ preventScroll: true })
  }
  draw()
}
