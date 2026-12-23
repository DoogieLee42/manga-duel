import type { CharacterSpec } from '../core/types'
import { Mat, type P3, type Shape } from './sculpt'

/**
 * 두상. 이마에서 턱선까지 가로 띠를 쌓고, 눈구멍과 코와 입술의 굴곡을 앞면에 얹는다.
 * 좌표는 머리 크기를 1로 본 값이다. 눈은 y 0, 코끝은 -.33, 입은 -.56, 턱끝은 -.92 언저리다.
 */
const bell = (d: number, s: number) => Math.exp(-((d / s) ** 2))
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** 점들을 지나는 매끄러운 곡선. 점은 x 가 커지는 순서다. */
const curve = (p: number[][]) => (x: number) => {
  let i = 0; while (i < p.length - 2 && x > p[i + 1][0]) i++
  const at = (n: number) => p[Math.min(p.length - 1, Math.max(0, n))], [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], w = c[0] - b[0], t = Math.min(1, Math.max(0, (x - b[0]) / w))
  const m0 = (c[1] - a[1]) / (c[0] - a[0] || 1) * w, m1 = (d[1] - b[1]) / (d[0] - b[0] || 1) * w, t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * m1
}
const profile = curve([[-.95, .71], [-.84, .765], [-.72, .745], [-.6, .79], [-.45, .815], [-.28, .81], [-.08, .795], [.06, .79], [.2, .83]])

/** 앞면의 굴곡. 얼굴 앞에서 본 자리마다 앞뒤로 얼마나 나오는지 */
function relief(x: number, y: number, man: number) {
  const both = (c: number, w: number) => bell(x - c, w) + bell(x + c, w); let z = 0
  z += (.024 + .02 * man) * both(.27, .2) * bell(y - .165, .06)                       // 눈두덩
  z -= .092 * both(.3, .19) * bell(y - .015, .115)                                     // 눈구멍
  z += .05 * both(.335, .15) * bell(y + .005, .088)                                    // 눈알
  z += .03 * both(.5, .16) * bell(y + .17, .11) - .02 * both(.42, .16) * bell(y + .48, .14) // 광대와 볼
  // 콧대는 아래로 갈수록 높고 넓어지고, 코끝 밑에서 뚝 끊긴다.
  const t = step(.13, -.31, y), cut = step(-.405, -.335, y)
  z += (.032 + .125 * t ** 1.3) * cut * step(.21, .07, y) * bell(x, .054 + .04 * t + .012 * man) + .04 * bell(x, .085) * bell(y + .305, .06) + .05 * both(.088, .042) * bell(y + .345, .04)
  // 인중, 입술, 입술 밑, 턱
  const lip = bell(x, .17); z -= .01 * bell(x, .025) * bell(y + .45, .05)
  z += lip * (.03 * bell(y + .53, .035) - .03 * bell(y + .562, .014) + .036 * bell(y + .598, .036) - .012 * bell(y + .685, .035)) - .016 * both(.19, .04) * bell(y + .565, .04)
  z += (.03 + .02 * man) * bell(x, .15 + .05 * man) * bell(y + .83, .085)
  return z
}

export function headMesh(out: Shape, spec: CharacterSpec, C: P3, r: number, bone: number, occ: (x: number, y: number, z: number) => number, coarse: boolean) {
  const man = Math.min(1, Math.max(0, .45 + spec.body.bulk * .55)), kid = spec.look.eyes === 'round' ? 1 : 0
  const chin = -.915 - .045 * man + .05 * kid, side = -.5 - .05 * man, wide = curve([[0, .8], [.25, .785 + .01 * kid], [.5, .745 + .03 * kid], [.75, .67 + .035 * man + .03 * kid], [1, .535 + .1 * man]]), back = curve([[0, -1.03], [.5, -.93], [1, -.52]])
  const N = coarse ? 56 : 104, D = coarse ? 9 : 15, M = coarse ? 36 : 66, U = 7, R = D + M + U, base = out.pos.length / 3, P: number[] = []
  const slice = (t: number, th: number): P3 => {
    const s = Math.sin(th), c = Math.cos(th), as = Math.abs(s), zc = -.1 + .1 * t, W = wide(t), yF = .2 + (chin - .2) * t, yS = .2 + (side - .2) * t, yB = .2 - .6 * t
    const tuck = 1 - .1 * step(.88, 1, t) ** 2
    if (c >= 0) {
      const y = yF + (yS - yF) * as ** (1.75 + .5 * man), n = 2.3 - .15 * t, x = W * s
      return [x * tuck, y, (zc + (profile(yF) - zc) * (1 - as ** n) ** (1 / n)) * tuck + relief(x, y, man) * step(0, .45, c)]
    }
    return [W * s * tuck, yS + (yB - yS) * c * c, (zc + (zc - back(t)) * c) * tuck]
  }
  for (let j = 0; j <= R; j++) for (let i = 0; i < N; i++) {
    const u = i / N * 2 - 1, th = Math.PI * (.42 * u + .58 * u ** 3); let p: P3
    if (j < D) { const f = j / D * Math.PI / 2, k = Math.sin(f) ** .88, q = slice(0, th); p = [q[0] * k, .2 + .82 * Math.cos(f), -.1 + (q[2] + .1) * k] }
    else if (j <= D + M) p = slice((j - D) / M, th)
    else { const q = (j - D - M) / U, e = slice(1, th), k = 1 - q; p = [e[0] * k, e[1] + (-.4 - e[1]) * q ** 1.6 - .025 * Math.sin(Math.PI * q), .02 + (e[2] - .02) * k] }
    P.push(...p)
  }
  const at = (i: number, j: number) => ((i + N) % N + Math.min(R, Math.max(0, j)) * N) * 3
  for (let j = 0; j <= R; j++) for (let i = 0; i < N; i++) {
    const o = at(i, j), a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1), ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[c], vy = P[d + 1] - P[c + 1], vz = P[d + 2] - P[c + 2]
    let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux; const l = Math.hypot(nx, ny, nz)
    if (l < 1e-9 || !j || j === R) { nx = 0; ny = j ? -1 : 1; nz = 0 } else { nx /= l; ny /= l; nz /= l }
    const x = C[0] + P[o] * r, y = C[1] + P[o + 1] * r, z = C[2] + P[o + 2] * r
    let ao = 0; for (const [t, w] of [[.05, .3], [.12, .4], [.26, .3]]) ao += w * Math.min(1, Math.max(0, occ(x + nx * t, y + ny * t, z + nz * t) / t))
    out.pos.push(x, y, z); out.nor.push(nx, ny, nz); out.col.push(1, 1, 1); out.aux.push(Math.min(1, ao * 1.12), 0, Mat.face, 0); out.uv.push(0, 0); out.si.push(bone, 0, 0, 0); out.sw.push(1, 0, 0, 0)
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < N; i++) { const a = base + i + j * N, b = base + (i + 1) % N + j * N; out.idx.push(a, a + N, b, b, a + N, b + N) }
  out.tint.push([base, (R + 1) * N, 'skin'])
}
