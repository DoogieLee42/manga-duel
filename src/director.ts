/** 연출의 순서와 빈도를 정한다. 화면도 소리도 모르고, 지금 시간이 얼마나 느린지와 어떤 구도인지만 안다. */
export type Shot = 'face' | 'rise' | 'clash' | 'fall' | 'stand' | 'duel'
export interface Cue {
  /** 장면이 시작된 뒤 몇 초 */
  at: number
  /** 시간이 흐르는 빠르기. 1 이 평소, 0 이 정지 */
  k?: number
  /** null 이면 평소 시점으로 돌아간다 */
  shot?: Shot | null
  /** 위아래 검은 띠. 켜지면 표시창도 숨는다 */
  bars?: boolean
  /** 주인공 바깥을 얼마나 어둡게 할지 */
  dim?: number
  run?: () => void
}
export interface Scene { rank: number; who: 0 | 1; len: number; cues: Cue[] }

/** 필살기를 쓰거나 맞혀도 앞의 큰 장면이 끝난 지 이만큼 지나야 크게 보여준다. */
export const REST = 9

export class Director {
  k = 1
  shot: Shot | null = null
  who: 0 | 1 = 0
  bars = false
  dim = 0
  private scene: Scene | null = null
  private t = 0
  private i = 0
  private rest = REST

  get busy() { return this.scene !== null }
  get rested() { return !this.scene && this.rest >= REST }

  /** 더 중요한 장면만 지금 장면을 밀어낼 수 있다. */
  play(s: Scene): boolean {
    if (this.scene && s.rank <= this.scene.rank) return false
    // 밀려난 장면에 남은 일은 빠뜨리지 않고 바로 처리한다.
    const left = this.scene?.cues.slice(this.i) ?? []
    this.reset(); this.scene = s; this.who = s.who; this.t = 0; this.i = 0
    left.forEach(c => c.run?.())
    this.advance()
    return true
  }
  tick(real: number) {
    if (!this.scene) { this.rest += real; return }
    this.t += real; this.advance()
    if (this.scene && this.t >= this.scene.len) { if (this.scene.cues.some(c => c.shot)) this.rest = 0; this.scene = null; this.reset() }
  }
  private advance() {
    const s = this.scene
    while (s && this.scene === s && this.i < s.cues.length && s.cues[this.i].at <= this.t) {
      const c = s.cues[this.i++]
      if (c.k !== undefined) this.k = c.k
      if (c.shot !== undefined) this.shot = c.shot
      if (c.bars !== undefined) this.bars = c.bars
      if (c.dim !== undefined) this.dim = c.dim
      c.run?.()
    }
  }
  private reset() { this.k = 1; this.shot = null; this.bars = false; this.dim = 0 }
}

type Run = () => void
/** 첫 필살기: 숨을 죽이고 얼굴 앞까지 다가간 뒤, 예고 범위가 보이는 평소 시점으로 돌려준다. */
export const ultScene = (who: 0 | 1, call: Run): Scene => ({ rank: 1, who, len: 1, cues: [
  { at: 0, k: .04, shot: 'face', bars: true, dim: .8, run: call },
  { at: .72, k: .3, shot: null, bars: false, dim: 0 },
] })
/** 두 번째부터는 흐름을 끊지 않는다. */
export const ultAgain = (who: 0 | 1, call: Run): Scene => ({ rank: 0, who, len: .22, cues: [{ at: 0, k: .35, dim: .35, run: call }] })
/** 상대의 필살기를 필살기로 맞받는 순간: 이쪽 얼굴로 바로 잘라 넘어간다. */
export const answerScene = (who: 0 | 1, call: Run): Scene => ({ rank: 2, who, len: .72, cues: [{ at: 0, k: .04, shot: 'face', bars: true, dim: .8, run: call }, { at: .55, k: .6, shot: null, dim: 0 }] })
/** 격돌이 시작되는 충돌. 그다음은 겨루는 내내 옆에서 지켜본다. */
export const meetScene = (first: 0 | 1, stop: Run, burst: Run): Scene => ({ rank: 3, who: first, len: .5, cues: [{ at: 0, k: 0, shot: 'duel', bars: true, run: stop }, { at: .12, k: .3, run: burst }] })
/** 격돌의 결판: 한 컷 멈추고, 진 쪽이 날아간다. */
export const breakScene = (winner: 0 | 1 | null, stop: Run, burst: Run): Scene => ({ rank: 4, who: winner ?? 0, len: 1.75, cues: [
  { at: 0, k: 0, shot: 'duel', bars: true, run: stop },
  { at: .16, k: .04 },
  { at: .62, k: .4, shot: winner === null ? 'duel' : 'fall', run: burst },
  { at: 1.4, k: .7, shot: null, bars: false },
] })
/** 필살기 명중: 한 컷 멈추고, 아주 느리게, 그다음 터진다. */
export const hitScene = (by: 0 | 1, stop: Run, burst: Run): Scene => ({ rank: 2, who: by, len: 1.02, cues: [
  { at: 0, k: 0, shot: 'clash', bars: true, dim: .3, run: stop },
  { at: .11, k: .05 },
  { at: .54, k: .45, dim: 0, run: burst },
  { at: .76, k: .7, shot: null, bars: false },
] })
/** 필살기를 아슬아슬하게 피하거나 받아친 순간. 조작해야 하므로 시점은 그대로 둔다. */
export const slipScene = (who: 0 | 1): Scene => ({ rank: 1, who, len: .55, cues: [{ at: 0, k: .18, dim: .6 }, { at: .4, k: .5, dim: 0 }] })
/** 각성: 정적과 심장 소리, 그리고 폭발 */
export const awakenScene = (who: 0 | 1, still: Run, burst: Run): Scene => ({ rank: 3, who, len: 1.75, cues: [
  { at: 0, k: .02, shot: 'face', bars: true, dim: .95, run: still },
  { at: .85, k: .42, shot: 'rise', dim: 0, run: burst },
  { at: 1.45, k: .6, shot: null, bars: false },
] })
/** 결정타: 멈춤, 날아가는 상대, 홀로 선 승자 */
export const END = 5.2, SKIP = .9
export const endScene = (winner: 0 | 1 | null, stop: Run, fly: Run, rest: Run): Scene => ({ rank: 9, who: winner ?? 0, len: 99, cues: [
  { at: 0, k: 0, shot: 'clash', bars: true, dim: .35, run: stop },
  { at: .13, k: .035 },
  { at: .95, k: .4, shot: winner === null ? 'clash' : 'fall', dim: 0, run: fly },
  { at: 2.1, k: .8 },
  { at: 2.6, k: 1, shot: winner === null ? null : 'stand', run: rest },
] })
