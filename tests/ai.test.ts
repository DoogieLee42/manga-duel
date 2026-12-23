import { describe, expect, it } from 'vitest'
import { autoFight, Brain, type Level } from '../src/core/ai'
import { compile, defaultSpec, randomSpec } from '../src/core/build'
import { makeRng } from '../src/core/rng'
import { DT, World, type GameEvent, type Intent } from '../src/core/sim'
import type { Rank } from '../src/core/types'

/** 양쪽 자리를 바꿔 가며 싸운 첫 번째 쪽의 승률 */
function rate(n: number, la: Level, lb: Level, ra: Rank, rb: Rank) {
  const rng = makeRng(42); let win = 0, longest = 0
  for (let i = 0; i < n; i++) {
    const a = compile(randomSpec(rng, ra)), b = compile(randomSpec(rng, rb)), flip = i % 2 === 1
    const w = flip ? new World(b, a) : new World(a, b)
    const r = autoFight(w, new Brain(0, flip ? lb : la, i + 1), new Brain(1, flip ? la : lb, i + 1))
    if (r.winner === (flip ? 1 : 0)) win++
    longest = Math.max(longest, r.time)
  }
  return { win: win / n, longest }
}

describe('AI 대전', () => {
  it('모든 경기가 끝난다', () => expect(rate(80, 'normal', 'normal', 1, 1).longest).toBeLessThan(150))
  it('어려움은 쉬움을 확실히 이긴다', () => expect(rate(80, 'hard', 'easy', 1, 1).win).toBeGreaterThan(.75))
  it('높은 등급이 유리하지만, 두 등급 아래도 이길 수 있다', () => {
    const r = rate(160, 'normal', 'normal', 1, 3).win
    expect(r).toBeLessThan(.45); expect(r).toBeGreaterThan(.08)
  })
  it('실력이 좋으면 두 등급 차이를 뒤집을 수 있다', () => {
    expect(rate(120, 'hard', 'easy', 1, 3).win).toBeGreaterThan(.5)
  })
  it('허수아비는 움직이지 않는다', () => {
    const w = new World(compile(defaultSpec()), compile(defaultSpec()))
    expect(new Brain(1, 'dummy').think(w)).toEqual({})
  })
})

describe('AI 도움', () => {
  const OFF = { dodge: false, aim: false, skill: false }
  function play(on: typeof OFF, human: (w: World, n: number) => Intent, foe: (w: World, n: number) => Intent, t = 6) {
    const w = new World(compile(defaultSpec()), compile(defaultSpec())); w.rocks = []
    const b = new Brain(0, 'hard', 3), log: GameEvent[] = []
    for (let n = 0; n < t / DT; n++) { w.step([b.assist(w, human(w, n), on), foe(w, n)]); log.push(...w.events) }
    return { w, log }
  }
  const attackFoe = (w: World, n: number): Intent => n % 60 === 0 ? { cast: { slot: 0, aim: w.f[0] } } : { attack: true }
  it('모두 끄면 사람의 입력을 그대로 둔다', () => {
    const { log } = play(OFF, () => ({}), attackFoe)
    expect(log.some(e => (e.type === 'dodge' || e.type === 'cast') && e.who === 0)).toBe(false)
  })
  it('회피를 맡기면 대신 피한다', () => expect(play({ ...OFF, dodge: true }, () => ({}), attackFoe, 16).log.some(e => e.type === 'dodge' && e.who === 0)).toBe(true))
  it('기술을 맡기면 대신 쓴다', () => expect(play({ ...OFF, skill: true }, (_, n) => n ? {} : { attack: true }, () => ({})).log.some(e => e.type === 'cast' && e.who === 0)).toBe(true))
  it('조준을 맡기면 빗나간 조준을 고치되, 반대쪽 조준은 그대로 둔다', () => {
    const w = new World(compile(defaultSpec()), compile(defaultSpec())), b = new Brain(0, 'hard')
    const fix = b.assist(w, { cast: { slot: 0, aim: { x: 5, z: 3 } } }, { ...OFF, aim: true })
    expect(fix.cast!.aim).toEqual({ x: 6, z: 0 })
    const keep = b.assist(w, { cast: { slot: 2, aim: { x: -12, z: 0 } } }, { ...OFF, aim: true })
    expect(keep.cast!.aim).toEqual({ x: -12, z: 0 })
  })
})
