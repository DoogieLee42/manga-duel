import type { Element } from './core/types'
import type { GameEvent } from './core/sim'

/** 음원 파일 없이 모든 소리를 그 자리에서 합성한다. */
export class Audio {
  private c: AudioContext | null = null
  private out!: GainNode
  private music!: GainNode
  private veil!: BiquadFilterNode
  private heroT = 0
  private buf!: AudioBuffer
  private timer = 0
  private beat = 0
  private next = 0
  private lastLight = 0
  muted = false

  wake() {
    if (!this.c) {
      try { this.c = new AudioContext() } catch { return }
      const comp = this.c.createDynamicsCompressor(); comp.connect(this.c.destination)
      this.out = this.c.createGain(); this.out.gain.value = this.muted ? 0 : .5; this.veil = this.c.createBiquadFilter(); this.veil.type = 'lowpass'; this.veil.frequency.value = 20000; this.out.connect(this.veil).connect(comp)
      this.music = this.c.createGain(); this.music.gain.value = .3; this.music.connect(this.out)
      this.buf = this.c.createBuffer(1, this.c.sampleRate, this.c.sampleRate)
      const d = this.buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    if (this.c.state === 'suspended') void this.c.resume()
  }
  mute(m: boolean) { this.muted = m; if (this.c) this.out.gain.setTargetAtTime(m ? 0 : .5, this.c.currentTime, .02) }

  private tone(f0: number, f1: number, len: number, vol: number, type: OscillatorType = 'sine', at = 0, to: AudioNode = this.out) {
    const c = this.c; if (!c) return
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain()
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len)
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len)
    o.connect(g).connect(to); o.start(t); o.stop(t + len)
  }
  private noise(f0: number, f1: number, len: number, vol: number, type: BiquadFilterType = 'lowpass', q = 1, at = 0, to: AudioNode = this.out) {
    const c = this.c; if (!c) return
    const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.buf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len)
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len)
    s.connect(f).connect(g).connect(to); s.start(t, Math.random() * .5); s.stop(t + len)
  }
  /** 음악이 숨을 죽이고 소리가 물속처럼 멀어졌다가, sec 뒤에 back 초에 걸쳐 돌아온다. */
  hush(sec: number, back: number) {
    const c = this.c; if (!c) return
    const t = c.currentTime, m = this.music.gain, f = this.veil.frequency
    m.cancelScheduledValues(t); m.setTargetAtTime(.02, t, .03); m.setTargetAtTime(.3, t + sec, back / 3)
    f.cancelScheduledValues(t); f.setTargetAtTime(20000, t, .001); f.setTargetAtTime(700, t + .16, .06); f.setTargetAtTime(20000, t + sec, .04)
  }
  /** 격돌: 쇳소리가 섞인 충돌음 뒤에 낮은 울림이 이어진다. */
  clash() { this.tone(130, 26, .9, 1); this.noise(4200, 140, .7, .8); this.tone(1700, 1350, .5, .16, 'square'); this.tone(52, 74, 3, .34, 'sawtooth', .15); this.noise(240, 1300, 2.9, .3, 'bandpass', 1.4, .15) }
  /** 힘을 실을 박자. 뒤로 갈수록 높아진다. */
  drum(i: number) { this.tone(88 + i * 12, 34, .26, 1); this.noise(1500, 250, .06, .35) }
  push(q: number) { if (q > .9) { this.tone(660, 990, .16, .26, 'triangle'); this.tone(990, 1480, .2, .18, 'triangle', .04) } else if (q > 0) this.tone(520, 660, .12, .2, 'triangle'); else this.tone(170, 110, .1, .18, 'square') }
  /** 정적 속의 심장 소리 */
  heart() { for (const [at, v] of [[.05, .9], [.22, .6], [.5, 1], [.67, .7]]) this.tone(64, 34, .2, v, 'sine', at) }
  /** 멈췄던 시간이 풀리며 뒤늦게 터지는 소리 */
  after() { this.tone(78, 24, .9, 1); this.noise(2600, 90, .8, .7); this.noise(500, 3400, .3, .2, 'bandpass', 1.2) }
  /** 여러 음을 겹친 두터운 화음 */
  private chord(notes: number[], len: number, vol: number, at: number, to: AudioNode) {
    const c = this.c; if (!c) return
    const t = c.currentTime + at, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(2600, t + len * .5)
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.12, len * .2)); g.gain.setValueAtTime(vol, t + len * .7); g.gain.linearRampToValueAtTime(.0001, t + len); f.connect(g).connect(to)
    for (const n of notes) for (const d of [-7, 6]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = n; o.detune.value = d; o.connect(f); o.start(t); o.stop(t + len) }
  }
  /** 각성하는 동안 음악이 벅찬 곡조로 바뀐다. */
  hero(sec: number) { if (this.c) { this.heroT = this.c.currentTime + sec; this.beat = 0 } }
  /** 이긴 쪽의 여운. 내가 졌다면 낮고 느리게 끝난다. */
  ending(won: boolean) {
    if (won) { [[174.6, 220, 261.6], [196, 246.9, 293.7], [261.6, 329.6, 392, 523.3]].forEach((n, i) => this.chord(n, i === 2 ? 1.9 : .55, .1, i * .5, this.out)); [[523.3, 0], [587.3, .25], [659.3, .5], [784, .75], [1046.5, 1]].forEach(([n, at]) => this.tone(n, n * .995, at === 1 ? 1.4 : .3, .13, 'triangle', at)) }
    else [[146.8, 174.6, 220], [110, 130.8, 164.8]].forEach((n, i) => this.chord(n, 1.3, .1, i * 1.1, this.out))
  }
  private flavor(e: Element | null) {
    if (e === 'fire') this.noise(900, 200, .5, .3)
    if (e === 'ice') { this.tone(2600, 1700, .2, .1, 'triangle'); this.tone(3400, 2500, .14, .07, 'triangle', .04) }
    if (e === 'thunder') this.noise(5200, 900, .2, .28, 'bandpass', 3)
    if (e === 'steel') { this.tone(1250, 1180, .4, .11, 'square'); this.tone(1910, 1850, .3, .06, 'square') }
    if (e === 'wind') this.noise(500, 2600, .35, .22, 'bandpass', 2)
    if (e === 'shadow') this.tone(190, 60, .5, .22, 'sawtooth')
  }
  ui() { this.wake(); this.noise(3200, 1200, .05, .16, 'bandpass', 2) }
  go() { this.wake(); this.tone(150, 45, .5, .9); this.noise(1400, 200, .3, .4) }
  tick() { this.tone(110, 50, .3, .7); this.noise(700, 200, .12, .2) }

  event(e: GameEvent) {
    if (!this.c) return
    switch (e.type) {
      case 'swing': this.noise(700, 1900, .1, .13, 'bandpass', 1.4); break
      case 'cast': this.noise(300, 1700, Math.max(.12, e.skill.cast), .16, 'bandpass', 2); if (e.skill.ult) this.tone(70, 260, Math.max(.3, e.skill.cast), .22, 'sawtooth'); break
      case 'release': {
        const f = e.skill.spec.form
        if (f === 'beam') { this.tone(420, 130, .8, .28, 'sawtooth'); this.noise(2600, 500, .8, .42) }
        else if (f === 'nova') { this.tone(130, 32, .5, .85); this.noise(2000, 120, .45, .5) }
        else if (f === 'barrage') for (let i = 0; i < 9; i++) this.noise(800, 2000, .07, .1, 'bandpass', 1.5, i * .09)
        else { this.noise(600, 2800, .16, .34, 'bandpass', 1.2); this.tone(260, 90, .16, .22, 'triangle') }
        this.flavor(e.skill.spec.element); break
      }
      case 'hit':
        if (e.heavy) { this.tone(e.heavy === 2 ? 120 : 165, 30, e.heavy === 2 ? .7 : .32, 1); this.noise(e.heavy === 2 ? 3600 : 2600, 160, e.heavy === 2 ? .6 : .24, .75); this.flavor(e.element) }
        else if (this.c.currentTime - this.lastLight > .045) { this.lastLight = this.c.currentTime; this.tone(230, 70, .09, .5, 'triangle'); this.noise(2100, 500, .07, .38) }
        break
      case 'land': this.tone(95, 26, .7, 1); this.noise(1500, 80, .6, .7); break
      case 'dodge': this.noise(900, 3600, .16, .22, 'bandpass', 1.6); break
      case 'perfect': this.tone(880, 1760, .16, .2, 'triangle'); this.tone(1320, 2640, .22, .14, 'triangle', .06); break
      case 'counter': this.tone(1850, 1500, .55, .26, 'square'); this.tone(2770, 2300, .4, .14, 'square'); break
      case 'wall': case 'rock': this.tone(110, 30, .4, .8); this.noise(1100, 90, .5, .6); break
      case 'awaken': this.tone(50, 330, .9, .5, 'sawtooth'); this.tone(75, 495, .9, .28, 'sawtooth'); this.noise(200, 5200, .9, .45); this.tone(90, 26, 1, 1, 'sine', .15); break
      case 'push': if (e.who === 0) this.push(e.q); break
      case 'trade': this.tone(1450, 1050, .4, .2, 'square'); this.tone(150, 34, .35, .9); this.noise(3000, 300, .25, .6); break
      case 'boost': this.tone(160, 480, .35, .25, 'sawtooth'); break
      case 'whiff': this.tone(320, 120, .35, .16, 'triangle'); break
      case 'denied': if (e.who === 0) this.tone(150, 110, .1, .16, 'square'); break
      case 'ring': for (const i of [0, .35, .7]) this.tone(75, 40, .5, .8, 'sine', i); break
      case 'over': this.tone(130, 24, 1.4, 1); this.noise(3000, 60, 1.3, .8); break
    }
  }

  /** 북과 저음 현으로 된 전투 음악. 한 박자씩 미리 예약한다. */
  startMusic() {
    if (!this.c || this.timer) return
    this.beat = 0; this.next = this.c.currentTime + .1; this.heroT = 0
    const drum = 'x..x..x.x..xx.x.', bass = [55, 0, 55, 0, 65.4, 0, 55, 49, 55, 0, 55, 0, 73.4, 65.4, 55, 49], lead = [220, 0, 261.6, 293.7, 0, 329.6, 293.7, 0, 392, 0, 329.6, 293.7, 261.6, 0, 220, 0]
    // 각성 음악: 네 마디 화음 위로 가락이 계속 올라간다.
    const chords = [[174.6, 220, 261.6], [196, 246.9, 293.7], [164.8, 196, 246.9], [220, 261.6, 329.6]], roots = [43.65, 49, 41.2, 55]
    const song = [523.3, 0, 0, 523.3, 587.3, 0, 659.3, 0, 784, 0, 0, 659.3, 698.5, 0, 0, 0, 587.3, 0, 0, 587.3, 659.3, 0, 784, 0, 987.8, 0, 0, 784, 880, 0, 0, 0, 659.3, 0, 0, 659.3, 784, 0, 987.8, 0, 1046.5, 0, 987.8, 0, 784, 0, 659.3, 0, 880, 0, 0, 0, 1046.5, 0, 0, 0, 1174.7, 0, 0, 0, 1046.5, 0, 0, 0]
    this.timer = window.setInterval(() => {
      const c = this.c!
      if (this.next < c.currentTime - .3) this.next = c.currentTime + .05
      while (this.next < c.currentTime + .25) {
        const i = this.beat % 16, bar = Math.floor(this.beat / 16) % 4, at = this.next - c.currentTime
        const beat = 60 / 148 / 4
        if (this.next < this.heroT) {
          const n = song[bar * 16 + i]
          if (i === 0) this.chord(chords[bar], beat * 16, .075, at, this.music)
          if (i % 4 === 0) { this.tone(95, 36, .24, .95, 'sine', at, this.music); this.noise(900, 150, .08, .35, 'lowpass', 1, at, this.music) } else if (i % 2 === 0) this.noise(7000, 5000, .05, .2, 'highpass', 1, at, this.music)
          if (i % 8 === 4) this.noise(2400, 700, .14, .5, 'bandpass', .8, at, this.music)
          this.tone(roots[bar] * (i % 4 === 2 ? 2 : 1), roots[bar], .12, .4, 'sawtooth', at, this.music)
          if (n) { this.tone(n, n * .995, .36, .17, 'square', at, this.music); this.tone(n / 2, n / 2, .36, .15, 'sawtooth', at, this.music) }
          this.next += beat; this.beat++; continue
        }
        if (drum[i] === 'x') { this.tone(i % 8 ? 105 : 80, 38, .22, .85, 'sine', at, this.music); this.noise(600, 150, .07, .3, 'lowpass', 1, at, this.music) }
        if (i % 4 === 2) this.noise(7000, 5000, .04, .15, 'highpass', 1, at, this.music)
        if (bass[i]) this.tone(bass[i], bass[i] * .99, .19, .32, 'sawtooth', at, this.music)
        if (bar >= 2 && lead[i]) this.tone(lead[i], lead[i] * .985, .24, .13, 'square', at, this.music)
        this.next += 60 / 148 / 4 * (i % 2 ? .94 : 1.06); this.beat++
      }
    }, 60)
  }
  stopMusic() { clearInterval(this.timer); this.timer = 0 }
}
export const audio = new Audio()
