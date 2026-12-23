import { CLOTHES, EYES, HAIRS, HAIR_COLORS, OUTFITS, SKINS, budgetOf, compile, randomSpec, skillCost, skillName, spent } from '../core/build'
import { AXIS_COST, BODY, BODY_LIST, ELEMENTS, ELEMENT_INFO, FEATURES, FEATURE_LIST, FORMS, FORM_LIST, MAX_FEATURES, MAX_VOWS, RANKS, SLOTS, TRAIN, TRAIN_COST, TRAIN_LIST, VOWS } from '../core/data'
import type { CharacterSpec, Element, Form, Rank, SkillSpec, Stats } from '../core/types'
import { audio } from '../audio'
import { POSES, type Pose } from '../render/model'
import { Preview } from '../render/studio'
import { $, GLOW, bodyElement, esc, icon, pageVars } from './dom'

const HAIR = { spiky: '삐죽', long: '장발', knot: '상투', puff: '뭉게', crest: '벼슬', bald: '민머리' }
const EYE = { sharp: '날카로운', round: '동그란', calm: '무심한', wild: '사나운' }
const OUT = { gi: '도복', coat: '긴 코트', vest: '조끼' }
const TRY: Record<Form, Pose[]> = {
  barrage: [POSES.wind, POSES.punch, POSES.punchL, POSES.punch], strike: [POSES.wind, POSES.punch], dash: [POSES.charge, POSES.fly], projectile: [POSES.wind, POSES.blast], nova: [POSES.charge, POSES.spread],
  meteor: [POSES.raise, POSES.blast], beam: [POSES.charge, POSES.blast, POSES.blast], field: [POSES.raise, POSES.spread], counter: [POSES.guard, POSES.spread], boost: [POSES.charge, POSES.spread],
}
/** [이름, 값, 표시, 막대의 최솟값/최댓값, 클수록 좋은가] */
const METERS: [string, (s: Stats) => number, (n: number) => string, number, number, boolean][] = [
  ['최대 체력', s => s.maxHp, n => n.toFixed(0), 1300, 3900, true],
  ['받는 피해', s => s.taken * (s.meleeTaken + s.projTaken) / 2, n => Math.round(n * 100) + '%', .72, 1.15, false],
  ['이동 속도', s => s.move, n => n.toFixed(1), 4.4, 7.4, true],
  ['초당 기본 공격', s => s.atkDmg / s.atkPeriod, n => n.toFixed(0), 25, 145, true],
  ['공격 거리', s => s.atkRange, n => n.toFixed(1), 1.4, 3.5, true],
  ['회피 거리', s => s.dodgeDist, n => n.toFixed(1), 3.6, 6.8, true],
  ['기력 회복', s => s.regen, n => n.toFixed(1), 6.5, 10.5, true],
  ['경직 시간', s => s.stunTaken, n => Math.round(n * 100) + '%', .45, 1.35, false],
]

export function builder(root: HTMLElement, start: CharacterSpec, done: (c: CharacterSpec | null) => void) {
  let c = structuredClone(start), tab: 'skill' | 'body' | 'look' = 'skill', slot = 0
  root.onclick = root.oninput = null
  root.innerHTML = `<main class="maker"><section class="figure"><div class="scene"></div><div class="lit"></div>
      <div class="ident"><input class="epi" maxlength="16" aria-label="이명" placeholder="이명"><input class="nm" maxlength="12" aria-label="이름" placeholder="이름"></div>
      <canvas aria-label="캐릭터 미리보기. 끌면 돌아갑니다"></canvas>
      <div class="meters"></div></section>
    <section class="work"><header class="budget"></header><nav class="tabs" role="tablist"></nav><div class="pane"></div>
      <footer><button data-a="random" class="quiet">무작위로 채우기</button><span class="gap"></span><button data-a="cancel" class="quiet">취소</button><button data-a="save" class="big">저장하고 돌아가기</button></footer></section></main>`
  const main = $('.maker', root), pv = new Preview($('canvas', root) as HTMLCanvasElement), nm = $<HTMLInputElement>('.nm', root), epi = $<HTMLInputElement>('.epi', root)

  const meters = () => {
    const st = compile(c).stats, plain = compile({ ...c, body: { height: 0, bulk: 0, arm: 0, leg: 0, head: 0 }, features: [], train: { hp: 0, str: 0, ki: 0 } }).stats
    $('.meters', root).innerHTML = METERS.map(([n, get, show, lo, hi, up]) => {
      const v = get(st), b = get(plain), at = (x: number) => Math.min(100, Math.max(0, (x - lo) / (hi - lo) * 100)), d = (v - b) * (up ? 1 : -1), cls = Math.abs(v - b) < Math.abs(b) * .004 ? '' : d > 0 ? 'good' : 'bad'
      const l = Math.min(at(v), at(b)), w = Math.abs(at(v) - at(b))
      return `<div class="meter ${cls}"><span>${n}</span><i><u style="width:${at(v)}%"></u><s style="left:${l}%;width:${w}%"></s><em style="left:${at(b)}%"></em></i><b>${show(v)}</b></div>`
    }).join('') + '<p class="legend">세로선은 평범한 몸의 기준입니다</p>'
  }
  const budget = () => {
    const use = spent(c), max = budgetOf(c.rank), over = use > max
    $('.budget', root).innerHTML = `<div class="ranks" role="group" aria-label="현상금 등급">${RANKS.map((r, i) => `<button data-rank="${i}" aria-pressed="${c.rank === i}"><b>${r.name}</b><span>${r.bounty}</span></button>`).join('')}</div>
      <div class="pts${over ? ' over' : ''}"><b>${over ? use - max : max - use}</b><span>${over ? '포인트 초과' : `포인트 남음 (전체 ${max})`}</span></div>`
    $<HTMLButtonElement>('[data-a=save]', root).textContent = over ? '초과한 채로 저장하기' : '저장하고 돌아가기'
  }
  const steps = (label: string, key: string, v: number, cost: number[], note = '') => `<div class="axis"><span>${label}</span><div class="pips" role="group" aria-label="${label}">
      <button data-step="${key}" data-d="-1" aria-label="${label} 낮추기" ${v ? '' : 'disabled'}>-</button>${cost.slice(1).map((_, i) => `<i class="${i < v ? 'on' : ''}"></i>`).join('')}<button data-step="${key}" data-d="1" aria-label="${label} 높이기" ${v < cost.length - 1 ? '' : 'disabled'}>+</button></div>
      <em>${v < cost.length - 1 ? `다음 단계 ${cost[v + 1] - cost[v]}포인트` : '최대'}</em>${note ? `<small>${note}</small>` : ''}</div>`

  const skillPane = () => {
    const s = c.skills[slot], f = FORMS[s.form], k = compile(c).skills[slot], el = ELEMENT_INFO[s.element], boost = s.form === 'boost'
    const facts: [string, string][] = [
      boost ? ['공격 강화', `+${Math.round(k.damage * 100)}%`] : ['피해', String(Math.round(k.damage))],
      [f.rangeLabel, boost ? k.range.toFixed(1) + '초' : (s.form === 'nova' ? k.radius : k.range).toFixed(1)],
      ['시전', k.cast.toFixed(2) + '초'], ['재사용', k.cooldown.toFixed(1) + '초'], ['기력', String(k.energy)],
    ]
    const vow = Math.round(s.vows.reduce((n, v) => n + VOWS[v].gain, 0) * 100)
    return `<div class="slots" role="tablist" aria-label="기술 칸">${c.skills.map((q, i) => `<button data-slot="${i}" role="tab" aria-selected="${i === slot}" style="--spot:${GLOW[q.element].spot}"><kbd>${SLOTS[i]}</kbd>${icon(q.form, q.element)}<b>${esc(q.name)}</b></button>`).join('')}</div>
      <div class="skname"><input class="sn" maxlength="12" aria-label="기술 이름" value="${esc(s.name)}"><button data-a="rename">이름 뽑기</button><button data-a="try">자세 보기</button></div>
      <p class="tip">${slot === 3 ? '필살기 칸입니다. 피해가 60% 크지만 재사용 대기도 2.2배입니다.' : slot === 0 ? '이 기술의 속성이 곧 몸의 속성입니다. 상성에 영향을 줍니다.' : f.desc + '.'}</p>
      <h3>형태</h3><div class="forms" role="group">${FORM_LIST.map(q => `<button data-form="${q}" aria-pressed="${q === s.form}" title="${FORMS[q].desc}">${icon(q, s.element)}<span>${FORMS[q].name}</span></button>`).join('')}</div>
      <h3>속성</h3><div class="elems" role="group">${ELEMENTS.map(q => `<button data-elem="${q}" aria-pressed="${q === s.element}" style="--spot:${GLOW[q].spot}">${ELEMENT_INFO[q].name}</button>`).join('')}</div>
      ${boost ? '<p class="trade">강화는 자신에게 쓰는 기술이라 속성의 이득과 대가가 없습니다.</p>' : `<p class="trade"><span class="up">${el.gain}</span><span class="down">${el.loss}</span></p>`}
      <h3>강화</h3>${steps('위력', 'power', s.power, AXIS_COST)}${steps(f.rangeLabel, 'range', s.range, AXIS_COST)}${steps('속도', 'speed', s.speed, AXIS_COST, '시전, 재사용, 날아가는 속도')}
      <h3>제약 <small>${MAX_VOWS}개까지. 스스로를 묶을수록 강해집니다${vow ? `. 지금 위력 +${vow}%` : ''}</small></h3>
      <div class="vows">${f.vows.map(v => { const on = s.vows.includes(v); return `<button data-vow="${v}" aria-pressed="${on}" ${!on && s.vows.length >= MAX_VOWS ? 'disabled' : ''}><b>${VOWS[v].name}</b><span>${VOWS[v].desc}</span><em>위력 +${Math.round(VOWS[v].gain * 100)}%</em></button>` }).join('')}</div>
      <dl class="facts">${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}<div><dt>쓴 포인트</dt><dd>${skillCost(s)}</dd></div></dl>`
  }
  const bodyPane = () => `<h3>체형 <small>포인트가 들지 않습니다. 얻는 만큼 잃습니다</small></h3>${BODY_LIST.map(k => `<label class="slide"><span>${BODY[k].name}</span><small>${BODY[k].low}</small><input type="range" min="-1" max="1" step="0.1" value="${c.body[k]}" data-body="${k}"><small>${BODY[k].high}</small></label>`).join('')}
      <h3>신체 특징 <small>${MAX_FEATURES}개까지</small></h3><div class="feats">${FEATURE_LIST.map(k => { const on = c.features.includes(k); return `<button data-feat="${k}" aria-pressed="${on}" ${!on && c.features.length >= MAX_FEATURES ? 'disabled' : ''}><b>${FEATURES[k].name}</b><span class="up">${FEATURES[k].gain}</span><span class="down">${FEATURES[k].loss}</span></button>` }).join('')}</div>
      <h3>단련 <small>포인트로 순수하게 강해집니다</small></h3>${TRAIN_LIST.map(k => steps(TRAIN[k].name, 'train-' + k, c.train[k], TRAIN_COST, TRAIN[k].desc)).join('')}`
  const sw = (k: string, list: string[], v: string) => `<div class="sw" role="group">${list.map(q => `<button data-look="${k}" data-v="${q}" aria-pressed="${q === v}" style="background:${q}" aria-label="${q}"></button>`).join('')}</div>`
  const opt = (k: string, m: Record<string, string>, list: readonly string[], v: string) => `<div class="chips" role="group">${list.map(q => `<button data-look="${k}" data-v="${q}" aria-pressed="${q === v}">${m[q]}</button>`).join('')}</div>`
  const lookPane = () => { const l = c.look; return `<p class="tip">여기 있는 것은 성능에 영향을 주지 않습니다.</p><h3>머리 모양</h3>${opt('hair', HAIR, HAIRS, l.hair)}<h3>머리 색</h3>${sw('hairColor', HAIR_COLORS, l.hairColor)}<h3>눈매</h3>${opt('eyes', EYE, EYES, l.eyes)}<h3>피부</h3>${sw('skin', SKINS, l.skin)}<h3>옷</h3>${opt('outfit', OUT, OUTFITS, l.outfit)}<h3>옷 색</h3>${sw('main', CLOTHES, l.main)}<h3>포인트 색</h3>${sw('accent', CLOTHES, l.accent)}` }

  const draw = (model = true) => {
    main.setAttribute('style', pageVars(bodyElement(c)))
    if (document.activeElement !== nm) nm.value = c.name
    if (document.activeElement !== epi) epi.value = c.epithet
    $('.tabs', root).innerHTML = ([['skill', '기술'], ['body', '몸과 단련'], ['look', '겉모습']] as const).map(([k, n]) => `<button data-tab="${k}" role="tab" aria-selected="${tab === k}">${n}</button>`).join('')
    $('.pane', root).innerHTML = tab === 'skill' ? skillPane() : tab === 'body' ? bodyPane() : lookPane()
    budget(); meters()
    if (model) pv.set(c)
  }
  const autoNamed = (s: SkillSpec) => ELEMENTS.some(e => ELEMENT_INFO[e].words.some(w => FORM_LIST.some(f => w + FORMS[f].word === s.name)))
  const rename = (s: SkillSpec) => { s.name = skillName(Math.random, s.form, s.element) }

  root.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return
    const d = b.dataset, s = c.skills[slot]; audio.ui()
    if (d.a === 'cancel') { pv.free(); return done(null) }
    if (d.a === 'save') { c.name = c.name.trim() || '이름 없는 자'; pv.free(); return done(c) }
    let model = false
    if (d.a === 'random') { const keep = { id: c.id }; c = { ...randomSpec(Math.random, c.rank), ...keep }; model = true }
    if (d.a === 'rename') rename(s)
    if (d.a === 'try') { pv.play(...TRY[s.form]); return }
    if (d.tab) tab = d.tab as typeof tab
    if (d.slot) slot = Number(d.slot)
    if (d.rank) c.rank = Number(d.rank) as Rank
    if (d.form) { const auto = autoNamed(s); s.form = d.form as Form; s.vows = s.vows.filter(v => FORMS[s.form].vows.includes(v)); if (auto) rename(s); pv.play(...TRY[s.form]) }
    if (d.elem) { const auto = autoNamed(s); s.element = d.elem as Element; if (auto) rename(s) }
    if (d.vow) { const v = d.vow as SkillSpec['vows'][number]; s.vows = s.vows.includes(v) ? s.vows.filter(q => q !== v) : [...s.vows, v].slice(0, MAX_VOWS) }
    if (d.feat) { const f = d.feat as CharacterSpec['features'][number]; c.features = c.features.includes(f) ? c.features.filter(q => q !== f) : [...c.features, f].slice(0, MAX_FEATURES); model = true }
    if (d.step) {
      const n = Number(d.d)
      if (d.step.startsWith('train-')) { const k = d.step.slice(6) as keyof CharacterSpec['train']; c.train[k] = Math.min(8, Math.max(0, c.train[k] + n)) }
      else { const k = d.step as 'power'; s[k] = Math.min(5, Math.max(0, s[k] + n)) }
    }
    if (d.look) { (c.look as Record<string, string>)[d.look] = d.v!; model = true }
    const pane = $('.pane', root), y = pane.scrollTop, sel = Object.entries(d).map(([k, v]) => `[data-${k}="${CSS.escape(v!)}"]`).join('')
    draw(model); if (!d.tab) pane.scrollTop = y
    if (sel) $(sel, root)?.focus({ preventScroll: true })
  }
  root.oninput = e => {
    const t = e.target as HTMLInputElement
    if (t === nm) c.name = t.value
    else if (t === epi) c.epithet = t.value
    else if (t.classList.contains('sn')) { c.skills[slot].name = t.value.trim() ? t.value : '이름 없는 기술'; const b = root.querySelector(`[data-slot="${slot}"] b`); if (b) b.textContent = c.skills[slot].name }
    else if (t.dataset.body) { c.body[t.dataset.body as keyof CharacterSpec['body']] = Number(t.value); pv.set(c); meters() }
  }
  draw()
  return () => pv.free()
}
