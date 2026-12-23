import * as THREE from 'three'

export interface Hit { a: THREE.Object3D; b: THREE.Object3D; r: number }
export interface Pin { bone: THREE.Object3D; p: THREE.Vector3 }

/** 뼈에 윗단을 매단 천. 움직임과 바람에 따라 흔들리고 몸에 걸린다. */
export class Cloth {
  mesh: THREE.Mesh
  private p: Float32Array
  private q: Float32Array
  private n: number
  private geo = new THREE.BufferGeometry()
  private acc = 0
  private fresh = true
  private v = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3()
  private ends: Float32Array

  constructor(private pins: Pin[], private rows: number, private length: number, private flare: number, color: string, mat: THREE.Material, private hits: Hit[], private out: THREE.Vector3, private ref: THREE.Object3D, private pinned = 1) {
    const cols = this.n = pins.length, count = cols * rows, c = new THREE.Color(color)
    this.p = new Float32Array(count * 3); this.q = new Float32Array(count * 3); this.ends = new Float32Array(hits.length * 6)
    const uv: number[] = [], col: number[] = [], aux: number[] = [], idx: number[] = []
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { uv.push(cols > 1 ? i / (cols - 1) : .5, j / (rows - 1)); col.push(c.r, c.g, c.b); aux.push(.62 + .38 * j / (rows - 1), 0, 11, 0) }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = j * cols + i; idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1) }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    this.geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); this.geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); this.geo.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 4)); this.geo.setIndex(idx)
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false
    // 점을 월드 좌표로 직접 계산하므로 메시 자신의 변환은 쓰지 않는다.
    this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = false
  }
  private anchor(i: number) { return this.v.copy(this.pins[i].p).applyMatrix4(this.pins[i].bone.matrixWorld) }
  private settle() {
    const { n, rows, p } = this, d = this.a.copy(this.out).transformDirection(this.ref.matrixWorld)
    for (let i = 0; i < n; i++) { this.anchor(i); for (let j = 0; j < rows; j++) { const o = (j * n + i) * 3, k = j / (rows - 1); p[o] = this.v.x + d.x * k * this.length * this.flare; p[o + 1] = this.v.y - k * this.length * .96; p[o + 2] = this.v.z + d.z * k * this.length * this.flare } }
    this.q.set(p); this.fresh = false
  }
  update(t: number, dt: number, wind = 1) {
    const { n, rows, p, q } = this
    this.anchor(0)
    if (this.fresh || Math.hypot(p[0] - this.v.x, p[1] - this.v.y, p[2] - this.v.z) > 1.4) this.settle()
    this.hits.forEach((h, i) => { h.a.getWorldPosition(this.a).toArray(this.ends, i * 6); h.b.getWorldPosition(this.b).toArray(this.ends, i * 6 + 3) })
    this.acc = Math.min(.05, this.acc + dt)
    while (this.acc >= 1 / 90) { this.acc -= 1 / 90; this.step(t, wind) }
    for (let i = 0; i < n * this.pinned; i++) { this.anchor(i % n); if (i < n) this.v.toArray(p, i * 3) }
    void q; void rows
    this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals()
  }
  private step(t: number, wind: number) {
    const { n, rows, p, q } = this, h = 1 / 90, rest = this.length / (rows - 1), d = this.b.copy(this.out).transformDirection(this.ref.matrixWorld)
    const dx = d.x, dz = d.z
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
      const o = (j * n + i) * 3
      if (j === 0) { this.anchor(i).toArray(p, o); continue }
      const w = (Math.sin(t * 2.1 + i * .5 + j * .55) + .5 * Math.sin(t * 4.7 + i - j * .8)) * wind, k = j / rows
      const f = [dx * (this.flare * 7 + w * 2.2) * k + .6 * w * k, -13, dz * (this.flare * 7 + w * 2.2) * k]
      for (let c = 0; c < 3; c++) { const x = p[o + c], v = Math.max(-.16, Math.min(.16, (x - q[o + c]) * .972)); q[o + c] = x; p[o + c] = x + v + f[c] * h * h }
    }
    for (let it = 0; it < 5; it++) {
      const link = (a: number, b: number, len: number, soft: number) => {
        const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], l = Math.hypot(x, y, z) || 1e-4, e = (l - len) / l * soft, top = a < n * 3
        const ka = top ? 0 : .5, kb = b < n * 3 ? 0 : top ? 1 : .5
        p[a] += x * e * ka; p[a + 1] += y * e * ka; p[a + 2] += z * e * ka; p[b] -= x * e * kb; p[b + 1] -= y * e * kb; p[b + 2] -= z * e * kb
      }
      for (let j = 1; j < rows; j++) for (let i = 0; i < n; i++) {
        const o = (j * n + i) * 3; link(o - n * 3, o, rest, 1)
        if (i) { const g = this.gap(i, j); link(o - 3, o, g, .8) }
        if (j > 1) link(o - n * 6, o, rest * 1.96, .25)
      }
      if (it % 2) continue
      for (let o = n * 3; o < p.length; o += 3) {
        for (let k = 0; k < this.hits.length; k++) {
          const E = this.ends, s = k * 6, bx = E[s + 3] - E[s], by = E[s + 4] - E[s + 1], bz = E[s + 5] - E[s + 2], ax = p[o] - E[s], ay = p[o + 1] - E[s + 1], az = p[o + 2] - E[s + 2]
          const u = Math.max(0, Math.min(1, (ax * bx + ay * by + az * bz) / (bx * bx + by * by + bz * bz || 1))), x = ax - bx * u, y = ay - by * u, z = az - bz * u, l = Math.hypot(x, y, z) || 1e-4, r = this.hits[k].r
          if (l < r) { const m = (r - l) / l; p[o] += x * m; p[o + 1] += y * m; p[o + 2] += z * m }
        }
        if (p[o + 1] < .03) { p[o + 1] = .03; q[o] = p[o] - (p[o] - q[o]) * .5; q[o + 2] = p[o + 2] - (p[o + 2] - q[o + 2]) * .5 }
      }
    }
  }
  private gaps: number[] = []
  private gap(i: number, j: number) {
    if (!this.gaps.length) for (let k = 1; k < this.n; k++) { this.a.copy(this.anchor(k - 1)); this.gaps[k] = this.a.distanceTo(this.anchor(k)) }
    return this.gaps[i] * (1 + this.flare * 1.6 * j / this.rows)
  }
  free() { this.geo.dispose(); this.mesh.removeFromParent() }
}
