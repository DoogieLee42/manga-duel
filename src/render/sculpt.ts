import * as THREE from 'three'

/**
 * 찰흙처럼 덩어리를 붙이고 파내어 매끈한 하나의 표면으로 만드는 조각 도구.
 * 덩어리마다 뼈 번호를 달아 두면 표면이 그 뼈를 부드럽게 따라 움직인다.
 */
export type P3 = [number, number, number]
export const enum Mat { skin, cloth, leather, metal, hair, ivory, face, stone, leaf, crystal, molten }

interface Prim {
  kind: 0 | 1 | 2; op: 0 | 1 | 2; k: number; bone: number
  // 뿔대: a, b, 반지름 두 개 / 타원체와 상자: 중심, 크기, 역회전
  ax: number; ay: number; az: number; bx: number; by: number; bz: number; r1: number; r2: number
  m: number[] | null; sx: number; sy: number; sz: number; ms: number
  l2: number; rr: number; a2: number; il2: number
}
export interface Opt { bone?: number; k?: number; cut?: boolean; only?: boolean; rot?: P3; flat?: [number, number] }

const E = new THREE.Euler(), M4 = new THREE.Matrix4()
const inverse = (r?: P3) => {
  if (!r) return null
  const e = M4.makeRotationFromEuler(E.set(r[0], r[1], r[2])).elements
  return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]]
}

export class Sculpt {
  prims: Prim[] = []
  /** 옷 주름이나 바위 결처럼 표면을 밀고 당기는 양 */
  disp: ((x: number, y: number, z: number) => number) | null = null
  dispMax = .02
  constructor(readonly color: string, readonly mat: Mat, readonly fine = 1) {}

  private push(p: Partial<Prim>, o: Opt) {
    this.prims.push({ kind: 0, op: o.cut ? 1 : o.only ? 2 : 0, k: o.k ?? .03, bone: o.bone ?? 0, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, r1: 0, r2: 0, m: null, sx: 1, sy: 1, sz: 1, ms: 1, l2: 1, rr: 0, a2: 1, il2: 1, ...p })
    return this
  }
  /** 두 점을 잇는 굵기가 다른 둥근 막대. flat 은 단면을 눌러 납작하게 한다(좌우, 앞뒤). */
  limb(a: P3, b: P3, r1: number, r2: number, o: Opt = {}) {
    if (o.flat) {
      const [fx, fz] = o.flat, ms = Math.min(fx, fz)
      a = [a[0] / fx, a[1], a[2] / fz]; b = [b[0] / fx, b[1], b[2] / fz]
      return this.cone(a, b, r1, r2, o, fx, fz, ms)
    }
    return this.cone(a, b, r1, r2, o, 1, 1, 1)
  }
  private cone(a: P3, b: P3, r1: number, r2: number, o: Opt, sx: number, sz: number, ms: number) {
    let l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2
    if (l2 < 1e-6) { b = [b[0], b[1] + .002, b[2]]; l2 = 4e-6 }
    // 한쪽이 다른 쪽을 삼키면 식이 깨지므로 차이를 제한한다.
    const l = Math.sqrt(l2); if (Math.abs(r1 - r2) > l * .95) r2 = r1 - Math.sign(r1 - r2) * l * .95
    const rr = r1 - r2
    return this.push({ kind: 0, ax: a[0], ay: a[1], az: a[2], bx: b[0] - a[0], by: b[1] - a[1], bz: b[2] - a[2], r1, r2, sx, sz, ms, l2, rr, a2: l2 - rr * rr, il2: 1 / l2 }, o)
  }
  ball(c: P3, r: P3 | number, o: Opt = {}) {
    const s = typeof r === 'number' ? [r, r, r] : r
    return this.push({ kind: 1, ax: c[0], ay: c[1], az: c[2], sx: s[0], sy: s[1], sz: s[2], m: inverse(o.rot) }, o)
  }
  box(c: P3, half: P3, round: number, o: Opt = {}) {
    return this.push({ kind: 2, ax: c[0], ay: c[1], az: c[2], sx: half[0] - round, sy: half[1] - round, sz: half[2] - round, r1: round, m: inverse(o.rot) }, o)
  }
  /** 여러 점을 잇는 굵은 선 */
  path(pts: P3[], r: number | number[], o: Opt = {}) {
    const R = (i: number) => typeof r === 'number' ? r : r[Math.min(i, r.length - 1)]
    if (pts.length < 3) return this.limb(pts[0], pts[1], R(0), R(1), o)
    // 꺾인 자국이 남지 않게 매끄러운 곡선으로 나눈다.
    const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'), m = (pts.length - 1) * 3, at = (i: number): [P3, number] => { const t = i / 3, a = Math.min(pts.length - 2, Math.floor(t)); return [c.getPoint(i / m).toArray() as P3, R(a) + (R(a + 1) - R(a)) * (t - a)] }
    for (let i = 0; i < m; i++) { const [a, ra] = at(i), [b, rb] = at(i + 1); this.limb(a, b, ra, rb, i ? { ...o, k: .0015 } : o) }
    return this
  }
}

function one(p: Prim, x: number, y: number, z: number): number {
  if (p.kind === 0) {
    const px = x / p.sx - p.ax, py = y - p.ay, pz = z / p.sz - p.az
    const yy = px * p.bx + py * p.by + pz * p.bz, zz = yy - p.l2
    const cx = px * p.l2 - p.bx * yy, cy = py * p.l2 - p.by * yy, cz = pz * p.l2 - p.bz * yy
    const x2 = cx * cx + cy * cy + cz * cz, y2 = yy * yy * p.l2, z2 = zz * zz * p.l2, k = Math.sign(p.rr) * p.rr * p.rr * x2
    let d: number
    if (Math.sign(zz) * p.a2 * z2 > k) d = Math.sqrt(x2 + z2) * p.il2 - p.r2
    else if (Math.sign(yy) * p.a2 * y2 < k) d = Math.sqrt(x2 + y2) * p.il2 - p.r1
    else d = (Math.sqrt(x2 * p.a2 * p.il2) + yy * p.rr) * p.il2 - p.r1
    return d * p.ms
  }
  let px = x - p.ax, py = y - p.ay, pz = z - p.az
  const m = p.m
  if (m) { const a = m[0] * px + m[1] * py + m[2] * pz, b = m[3] * px + m[4] * py + m[5] * pz; pz = m[6] * px + m[7] * py + m[8] * pz; px = a; py = b }
  if (p.kind === 1) {
    const ax = px / p.sx, ay = py / p.sy, az = pz / p.sz, k0 = Math.sqrt(ax * ax + ay * ay + az * az)
    if (k0 < 1e-5) return -Math.min(p.sx, p.sy, p.sz)
    const bx = ax / p.sx, by = ay / p.sy, bz = az / p.sz
    return k0 * (k0 - 1) / Math.sqrt(bx * bx + by * by + bz * bz)
  }
  const qx = Math.abs(px) - p.sx, qy = Math.abs(py) - p.sy, qz = Math.abs(pz) - p.sz
  const mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0, mz = qz > 0 ? qz : 0
  return Math.sqrt(mx * mx + my * my + mz * mz) + Math.min(Math.max(qx, qy, qz), 0) - p.r1
}

function field(list: Prim[], x: number, y: number, z: number, disp: Sculpt['disp'] = null): number {
  let d = 1e3
  for (let i = 0; i < list.length; i++) {
    const p = list[i], e = one(p, x, y, z)
    // 주름은 천에만 지고, 잘라낸 가장자리는 매끈하게 남는다.
    if (disp && p.op) { d += disp(x, y, z); disp = null }
    if (p.op === 0) { const h = p.k - Math.abs(d - e); d = Math.min(d, e) - (h > 0 ? h * h / p.k * .25 : 0) }
    else { const q = p.op === 1 ? -e : e, h = p.k - Math.abs(d - q); d = Math.max(d, q) + (h > 0 ? h * h / p.k * .25 : 0) }
  }
  return disp ? d + disp(x, y, z) : d
}

/** 한 점에서 rad 안쪽의 결과에 영향을 줄 수 있는 덩어리만 남긴다. */
const near = (list: Prim[], x: number, y: number, z: number, d: number, rad: number) => { const out: Prim[] = [], r = rad * 2.3; for (let i = 0; i < list.length; i++) { const p = list[i], e = one(p, x, y, z); if (p.op === 0 ? e <= d + r + p.k : (p.op === 1 ? -e : e) >= d - r - p.k) out.push(p) } return out }

let G = new Float32Array(0), I = new Int32Array(0)

/** tint 는 [시작, 개수, 색 이름]. 색만 바뀔 때 모양을 다시 빚지 않기 위한 것이다. */
export interface Shape { tint: [number, number, string][]; pos: number[]; nor: number[]; col: number[]; aux: number[]; uv: number[]; si: number[]; sw: number[]; idx: number[] }
export const shape = (): Shape => ({ tint: [], pos: [], nor: [], col: [], aux: [], uv: [], si: [], sw: [], idx: [] })

/** 전체 덩어리로 만든 성긴 거리 지도. 어두워져야 할 틈을 찾는 데 쓴다. */
export function occluder(parts: Sculpt[], cell = .07) {
  const [lo, hi] = bounds(parts.flatMap(p => p.prims), .3)
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / cell) + 1), v = new Float32Array(n[0] * n[1] * n[2])
  const lists = parts.map(p => p.prims)
  // 네 칸씩 묶어, 멀리 있는 덩어리는 한꺼번에 건너뛴다.
  const W = 4, rad = cell * W * .867
  for (let c = 0; c < n[2]; c += W) for (let b = 0; b < n[1]; b += W) for (let a = 0; a < n[0]; a += W) {
    const cx = lo[0] + (a + 1.5) * cell, cy = lo[1] + (b + 1.5) * cell, cz = lo[2] + (c + 1.5) * cell, sub: Prim[][] = []
    for (const l of lists) { const d = field(l, cx, cy, cz); if (d > .3 + rad * 1.3) continue; const s = near(l, cx, cy, cz, d, rad); if (s.some(p => p.op === 0)) sub.push(s) }
    for (let k = c; k < Math.min(c + W, n[2]); k++) for (let j = b; j < Math.min(b + W, n[1]); j++) for (let i = a; i < Math.min(a + W, n[0]); i++) {
      let d = .4; const x = lo[0] + i * cell, y = lo[1] + j * cell, z = lo[2] + k * cell
      for (const l of sub) { const e = field(l, x, y, z); if (e < d) d = e }
      v[i + n[0] * (j + n[1] * k)] = d
    }
  }
  return (x: number, y: number, z: number) => {
    const a = (x - lo[0]) / cell, b = (y - lo[1]) / cell, c = (z - lo[2]) / cell, i = Math.floor(a), j = Math.floor(b), k = Math.floor(c)
    if (i < 0 || j < 0 || k < 0 || i >= n[0] - 1 || j >= n[1] - 1 || k >= n[2] - 1) return .3
    const u = a - i, w = b - j, t = c - k, o = i + n[0] * (j + n[1] * k), X = 1, Y = n[0], Z = n[0] * n[1]
    const f = (s: number) => (v[s] * (1 - u) + v[s + X] * u) * (1 - w) + (v[s + Y] * (1 - u) + v[s + Y + X] * u) * w
    return f(o) * (1 - t) + f(o + Z) * t
  }
}
function bounds(prims: Prim[], pad: number): [P3, P3] {
  const lo: P3 = [1e3, 1e3, 1e3], hi: P3 = [-1e3, -1e3, -1e3]
  const grow = (x: number, y: number, z: number, r: number) => { [x, y, z].forEach((v, i) => { lo[i] = Math.min(lo[i], v - r); hi[i] = Math.max(hi[i], v + r) }) }
  for (const p of prims) {
    if (p.op !== 0) continue
    if (p.kind === 0) { const s = Math.max(p.sx, p.sz, 1); grow(p.ax * p.sx, p.ay, p.az * p.sz, p.r1 * s); grow((p.ax + p.bx) * p.sx, p.ay + p.by, (p.az + p.bz) * p.sz, p.r2 * s) }
    else grow(p.ax, p.ay, p.az, p.m || p.kind === 2 ? Math.hypot(p.sx, p.sy, p.sz) * (p.kind === 1 ? .8 : 1) + p.r1 : Math.max(p.sx, p.sy, p.sz))
  }
  return [lo.map(v => v - pad) as P3, hi.map(v => v + pad) as P3]
}

/** 조각을 삼각형으로 바꿔 out 에 이어 붙인다. h 는 결의 굵기다. */
export function carve(s: Sculpt, h: number, out: Shape, occ: ((x: number, y: number, z: number) => number) | null, blend = .035) {
  h *= s.fine
  if (s.disp) s.prims = [...s.prims.filter(p => !p.op), ...s.prims.filter(p => p.op)]
  const [lo, hi] = bounds(s.prims, h * 2 + s.dispMax * (s.disp ? 1 : 0)), B = 4
  const nb = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / h / B)), n = nb.map(v => v * B + 1), Y = n[0], Z = n[0] * n[1], total = Z * n[2]
  if (G.length < total) { G = new Float32Array(total); I = new Int32Array(total) }
  G.fill(NaN, 0, total); I.fill(-1, 0, total)
  const rad = h * B * .867, amp = s.disp ? s.dispMax : 0
  const F = (l: Prim[], x: number, y: number, z: number) => field(l, x, y, z, s.disp)
  const blocks: { i: number; j: number; k: number; l: Prim[] }[] = []
  const W = 4
  for (let K = 0; K < nb[2]; K += W) for (let J = 0; J < nb[1]; J += W) for (let H = 0; H < nb[0]; H += W) {
    const X = lo[0] + (H + W / 2) * B * h, Q = lo[1] + (J + W / 2) * B * h, R = lo[2] + (K + W / 2) * B * h, far = field(s.prims, X, Q, R)
    if (Math.abs(far) > rad * W * 1.5 + amp) continue
    const some = near(s.prims, X, Q, R, far, rad * W)
  for (let k = K; k < Math.min(K + W, nb[2]); k++) for (let j = J; j < Math.min(J + W, nb[1]); j++) for (let i = H; i < Math.min(H + W, nb[0]); i++) {
    const x = lo[0] + (i + .5) * B * h, y = lo[1] + (j + .5) * B * h, z = lo[2] + (k + .5) * B * h, d = field(some, x, y, z)
    if (Math.abs(d) > rad * 1.5 + amp) continue
    const l = near(some, x, y, z, d, rad)
    if (!l.some(p => p.op === 0)) continue
    blocks.push({ i: i * B, j: j * B, k: k * B, l })
    for (let c = 0; c <= B; c++) for (let b = 0; b <= B; b++) { let o = i * B + (j * B + b) * Y + (k * B + c) * Z; for (let a = 0; a <= B; a++, o++) if (G[o] !== G[o]) G[o] = F(l, lo[0] + (i * B + a) * h, lo[1] + (j * B + b) * h, lo[2] + (k * B + c) * h) }
  } }
  const base = out.pos.length / 3, C = [0, 1, Y, Y + 1, Z, Z + 1, Z + Y, Z + Y + 1]
  const EDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  let count = 0
  const e = h * .5, bones = new Map<number, number>()
  for (const { i, j, k, l } of blocks) for (let c = 0; c < B; c++) for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) {
    const o = i + a + (j + b) * Y + (k + c) * Z
    let mask = 0
    for (let q = 0; q < 8; q++) if (G[o + C[q]] < 0) mask |= 1 << q
    if (mask === 0 || mask === 255) continue
    let x = 0, y = 0, z = 0, m = 0
    for (const [u, v] of EDGE) {
      if ((mask >> u & 1) === (mask >> v & 1)) continue
      const g0 = G[o + C[u]], t = g0 / (g0 - G[o + C[v]])
      x += (u & 1) + ((v & 1) - (u & 1)) * t; y += (u >> 1 & 1) + ((v >> 1 & 1) - (u >> 1 & 1)) * t; z += (u >> 2) + ((v >> 2) - (u >> 2)) * t; m++
    }
    x = lo[0] + (i + a + x / m) * h; y = lo[1] + (j + b + y / m) * h; z = lo[2] + (k + c + z / m) * h
    let nx = 0, ny = 0, nz = 0
    {
      const d1 = F(l, x + e, y - e, z - e), d2 = F(l, x - e, y - e, z + e), d3 = F(l, x - e, y + e, z - e), d4 = F(l, x + e, y + e, z + e)
      nx = d1 - d2 - d3 + d4; ny = -d1 - d2 + d3 + d4; nz = -d1 + d2 - d3 + d4
      const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len
      const d = Math.max(-h, Math.min(h, (d1 + d2 + d3 + d4) / 4)); x -= nx * d; y -= ny * d; z -= nz * d
    }
    let ao = 1
    if (occ) { ao = 0; for (const [t, w] of [[.05, .3], [.12, .4], [.26, .3]]) ao += w * Math.min(1, Math.max(0, occ(x + nx * t, y + ny * t, z + nz * t) / t)); ao = Math.min(1, ao * 1.12) }
    I[o] = base + count++
    out.pos.push(x, y, z); out.nor.push(nx, ny, nz); out.col.push(1, 1, 1); out.aux.push(ao, 0, s.mat, 0); out.uv.push(0, 0)
    let single = true, first = -1
    for (const p of l) if (p.op === 0) { if (first < 0) first = p.bone; else if (p.bone !== first) { single = false; break } }
    if (single) { out.si.push(first, 0, 0, 0); out.sw.push(1, 0, 0, 0); continue }
    bones.clear()
    let min = 9
    for (const p of l) if (p.op === 0) { const d = one(p, x, y, z), old = bones.get(p.bone); if (old === undefined || d < old) bones.set(p.bone, d); if (d < min) min = d }
    const w = [...bones].map(([id, d]) => [id, Math.exp(-(d - min) / blend)] as const).sort((p, q) => q[1] - p[1]).slice(0, 4)
    let sum = 0; for (const q of w) sum += q[1]
    for (let q = 0; q < 4; q++) { out.si.push(w[q]?.[0] ?? 0); out.sw.push((w[q]?.[1] ?? 0) / sum) }
  }
  out.tint.push([base, count, s.color])
  const first = out.idx.length, quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? out.idx.push(a, c, b, b, c, d) : out.idx.push(a, b, c, b, d, c) }
  for (const { i, j, k } of blocks) for (let c = 0; c < B; c++) for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) {
    const o = i + a + (j + b) * Y + (k + c) * Z, g = G[o] < 0
    if (j + b && k + c && g !== G[o + 1] < 0) quad(I[o - Y - Z], I[o - Z], I[o - Y], I[o], !g)
    if (i + a && k + c && g !== G[o + Y] < 0) quad(I[o - 1 - Z], I[o - 1], I[o - Z], I[o], !g)
    if (i + a && j + b && g !== G[o + Z] < 0) quad(I[o - 1 - Y], I[o - Y], I[o - 1], I[o], !g)
  }
  // 모서리는 밝게, 골은 어둡게 칠하기 위한 굽은 정도
  const cv = new Float32Array(count), num = new Float32Array(count), P = out.pos, N = out.nor
  for (let q = first; q < out.idx.length; q += 3) for (let r = 0; r < 3; r++) {
    const a = out.idx[q + r], b = out.idx[q + (r + 1) % 3], dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2], len = dx * dx + dy * dy + dz * dz || 1
    const v = (dx * (N[a * 3] - N[b * 3]) + dy * (N[a * 3 + 1] - N[b * 3 + 1]) + dz * (N[a * 3 + 2] - N[b * 3 + 2])) / len
    cv[a - base] += v; cv[b - base] += v; num[a - base]++; num[b - base]++
  }
  for (let q = 0; q < count; q++) out.aux[(base + q) * 4 + 1] = Math.max(-1, Math.min(1, cv[q] / (num[q] || 1) * .035))
}

/** 'main' 같은 이름이나 '#c9973f', 'main:.6'(어둡게) 를 실제 색으로 칠한다. */
export function tint(s: Shape, colors: Record<string, string> = {}) {
  const a = new Float32Array(s.pos.length), c = new THREE.Color()
  for (const [from, n, key] of s.tint) {
    const [name, k] = key.split(':'); c.set(colors[name] ?? name).multiplyScalar(k ? +k : 1)
    for (let i = from; i < from + n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
  }
  return new THREE.BufferAttribute(a, 3)
}

export function toGeometry(s: Shape, skinned: boolean) {
  const g = new THREE.BufferGeometry(), f = (n: string, a: number[], k: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k))
  f('position', s.pos, 3); f('normal', s.nor, 3); f('color', s.col, 3); f('aux', s.aux, 4); f('uv', s.uv, 2)
  if (skinned) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(s.si, 4)); f('skinWeight', s.sw, 4) }
  g.setIndex(s.idx)
  return g
}

/** 머리카락이나 깃털 한 가닥. 가운데가 솟고 끝이 뾰족하다. */
export function lock(out: Shape, pts: THREE.Vector3[], width: number, thick: number, face: THREE.Vector3, color: string, mat: Mat, bones: (t: number) => [number, number, number], ao = (t: number) => .45 + .55 * t, shape_ = (t: number) => Math.sin(Math.PI * Math.min(1, .22 + t * .78) ** .8) ** .75) {
  const curve = new THREE.CatmullRomCurve3(pts), n = 10, base = out.pos.length / 3
  out.tint.push([base, (n + 1) * 6, color])
  const S = [[-1, 0, -1, .15], [-.5, .72, -.55, .8], [0, 1, 0, 1], [.5, .72, .55, .8], [1, 0, 1, .15], [0, -.55, 0, -1]]
  const p = new THREE.Vector3(), t = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), m = new THREE.Vector3()
  for (let i = 0; i <= n; i++) {
    const k = i / n; curve.getPoint(k, p); curve.getTangent(k, t)
    side.crossVectors(t, face).normalize(); up.crossVectors(side, t).normalize()
    const w = width * Math.max(.02, shape_(k)), h = thick * Math.max(.02, shape_(k)), [b0, b1, mix] = bones(k)
    for (const [x, y, nx, ny] of S) {
      out.pos.push(p.x + side.x * x * w + up.x * y * h, p.y + side.y * x * w + up.y * y * h, p.z + side.z * x * w + up.z * y * h)
      m.set(0, 0, 0).addScaledVector(side, nx).addScaledVector(up, ny).normalize(); out.nor.push(m.x, m.y, m.z)
      out.col.push(1, 1, 1); out.aux.push(ao(k) * (y < 0 ? .5 : 1), y > .9 ? .5 : -.1, mat, k); out.uv.push(x, k); out.si.push(b0, b1, 0, 0); out.sw.push(1 - mix, mix, 0, 0)
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) { const a = base + i * 6 + j, b = base + i * 6 + (j + 1) % 6; out.idx.push(a, b, a + 6, b, b + 6, a + 6) }
}
