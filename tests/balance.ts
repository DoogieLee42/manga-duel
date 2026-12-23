/** 무작위 캐릭터를 AI끼리 싸우게 해, 선택지마다의 승률과 등급 차이의 영향을 잰다. */
import { autoFight, Brain } from '../src/core/ai'
import { compile, randomSpec } from '../src/core/build'
import { BODY_LIST, ELEMENTS, FEATURE_LIST, FORM_LIST, VOW_LIST } from '../src/core/data'
import { makeRng } from '../src/core/rng'
import { World } from '../src/core/sim'
import type { CharacterSpec, Rank } from '../src/core/types'

const N = Number(process.argv[2] ?? 3000), rng = makeRng(99)
const tally = new Map<string, [number, number]>()
const add = (k: string, win: boolean) => { const t = tally.get(k) ?? [0, 0]; t[0] += win ? 1 : 0; t[1]++; tally.set(k, t) }
const keys = (s: CharacterSpec) => {
  const out: string[] = []
  for (const f of FORM_LIST) if (s.skills.some(k => k.form === f)) out.push('형태 ' + f)
  for (const e of ELEMENTS) if (s.skills.filter(k => k.element === e).length >= 2) out.push('속성 ' + e)
  for (const v of VOW_LIST) if (s.skills.some(k => k.vows.includes(v))) out.push('제약 ' + v)
  for (const f of FEATURE_LIST) if (s.features.includes(f)) out.push('특징 ' + f)
  for (const b of BODY_LIST) { if (s.body[b] > .4) out.push(`체형 ${b}+`); if (s.body[b] < -.4) out.push(`체형 ${b}-`) }
  for (const k of ['hp', 'str', 'ki'] as const) if (s.train[k] >= 3) out.push('단련 ' + k)
  return out
}
const times: number[] = []
for (let i = 0; i < N; i++) {
  const r = (1 + i % 3) as Rank, a = randomSpec(rng, r), b = randomSpec(rng, r)
  const res = autoFight(new World(compile(a), compile(b)), new Brain(0, 'hard', i), new Brain(1, 'hard', i + 5))
  times.push(res.time)
  if (res.winner === null) continue
  for (const k of keys(a)) add(k, res.winner === 0)
  for (const k of keys(b)) add(k, res.winner === 1)
}
times.sort((a, b) => a - b)
console.log(`경기 시간: 중앙값 ${times[N >> 1].toFixed(1)}초, 10% ${times[N / 10 | 0].toFixed(1)}초, 90% ${times[N * .9 | 0].toFixed(1)}초`)
let line = ''
for (const [k, [w, n]] of [...tally].sort((a, b) => a[0] < b[0] ? -1 : 1)) line += `${k.padEnd(14)} ${(w / n * 100).toFixed(1)}% (${n})\n`
console.log(line)
for (const gap of [1, 2, 3, 4]) {
  let w = 0; const n = N / 6 | 0
  for (let i = 0; i < n; i++) {
    const lo = (i % (5 - gap)) as Rank
    const res = autoFight(new World(compile(randomSpec(rng, lo)), compile(randomSpec(rng, (lo + gap) as Rank))), new Brain(0, 'hard', i), new Brain(1, 'hard', i + 9))
    if (res.winner === 0) w++
  }
  console.log(`등급 ${gap}단계 아래의 승률 ${(w / n * 100).toFixed(0)}%`)
}
