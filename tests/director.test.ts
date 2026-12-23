import { describe, expect, it } from 'vitest'
import { Brain } from '../src/core/ai'
import { compile } from '../src/core/build'
import { RIVALS } from '../src/core/presets'
import { DT, World } from '../src/core/sim'
import { Director, awakenScene, endScene, hitScene, slipScene, ultAgain, ultScene } from '../src/director'

const no = () => {}
describe('연출', () => {
  it('장면이 끝나면 시간과 시점이 평소로 돌아온다', () => {
    for (const s of [ultScene(0, no), ultAgain(1, no), hitScene(0, no, no), slipScene(1), awakenScene(0, no, no)]) {
      const d = new Director(); d.play(s); expect(d.k).toBeLessThan(1)
      for (let t = 0; t < s.len + .1; t += 1 / 60) d.tick(1 / 60)
      expect([d.k, d.shot, d.bars, d.dim, d.busy]).toEqual([1, null, false, 0, false])
    }
  })
  it('덜 중요한 장면은 끼어들지 못하고, 밀려난 장면의 남은 일은 처리된다', () => {
    const d = new Director(); let burst = 0
    d.play(awakenScene(0, no, () => burst++))
    expect(d.play(hitScene(1, no, no))).toBe(false)
    expect(burst).toBe(0)
    expect(d.play(endScene(1, no, no, no))).toBe(true)
    expect([burst, d.who, d.shot]).toEqual([1, 1, 'clash'])
    d.tick(3); expect([burst, d.shot, d.k]).toEqual([1, 'stand', 1])
  })
  it('한 판에서 시점이 바뀌는 시간은 짧게 유지된다', () => {
    let cine = 0, real = 0, most = 0
    for (let n = 0; n < 24; n++) {
      const a = RIVALS[n % RIVALS.length], b = RIVALS[(n * 3 + 1) % RIVALS.length], w = new World(compile(a), compile(b)), br = [new Brain(0, 'hard', n), new Brain(1, 'hard', n + 50)], d = new Director(), seen = new Set<number>(); let acc = 0, mine = 0, all = 0
      while (!w.over && w.time < 130) {
        d.tick(DT); all += DT; if (d.shot) mine += DT
        for (acc += DT * d.k; acc >= DT && !w.over; acc -= DT) {
          w.step([br[0].think(w), br[1].think(w)])
          for (const e of w.events) {
            if (e.type === 'cast' && e.skill.ult) { if (!seen.has(e.who) && d.rested) { d.play(ultScene(e.who, no)); seen.add(e.who) } else d.play(ultAgain(e.who, no)) }
            if (e.type === 'awaken') d.play(awakenScene(e.who, no, no))
            if (e.type === 'hit' && e.heavy === 2 && d.rested) d.play(hitScene(e.by, no, no))
          }
        }
      }
      cine += mine; real += all; most = Math.max(most, mine / all)
    }
    console.log(`시점이 바뀐 시간: 평균 ${(cine / real * 100).toFixed(1)}%, 가장 많은 판 ${(most * 100).toFixed(1)}%`)
    expect(cine / real).toBeLessThan(.12); expect(most).toBeLessThan(.25)
  }, 60000)
})
