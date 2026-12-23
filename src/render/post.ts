import * as THREE from 'three'
import { TONE_GLSL } from './paint'

const VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }'
const MAX = 4

/** 장면을 한 번 그린 뒤 빛 번짐, 충격파의 일그러짐, 색 보정을 입힌다. */
export class Post {
  private rt: THREE.WebGLRenderTarget
  private mips: THREE.WebGLRenderTarget[] = []
  private quad: THREE.Mesh
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private down: THREE.ShaderMaterial
  private up: THREE.ShaderMaterial
  private mix: THREE.ShaderMaterial
  /** 화면 위의 충격파. x, y 는 0~1, z 는 반지름, w 는 세기 */
  readonly waves = Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 0, 0))
  /** 주인공의 화면 위치(0~1), 밝게 남길 반지름, 바깥을 어둡게 하는 정도 */
  readonly dim = { value: new THREE.Vector4(.5, .5, .3, 0) }
  /** 1 이면 먹과 종이만 남은 만화 한 컷이 된다. */
  readonly ink = { value: 0 }
  readonly paper = { value: new THREE.Color(1, 1, 1) }
  /** 가운데에서 바깥으로 번지는 정도 */
  readonly rush = { value: 0 }
  readonly grade = { value: new THREE.Color(1, 1, 1) }

  constructor(private r: THREE.WebGLRenderer) {
    const o = { type: THREE.HalfFloatType, depthBuffer: false }
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
    for (let i = 0; i < 5; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, o))
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending })
    this.down = mat(`varying vec2 u; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ vec3 c = min(texture2D(t, u + o * px).rgb, vec3(24.)); if (first > .5) { float m = max(c.r, max(c.g, c.b)); c *= smoothstep(.92, 1.9, m); c /= 1. + m * .12; } return c; }
      void main(){ gl_FragColor = vec4(s(vec2(0.)) * .25 + (s(vec2(1.,1.)) + s(vec2(-1.,1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,-1.))) * .1875, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } })
    this.up = mat(`varying vec2 u; uniform sampler2D t; uniform vec2 px; uniform float k;
      void main(){ vec3 c = texture2D(t, u).rgb * .25; for (int i = 0; i < 4; i++) { float a = float(i) * 1.5708; vec2 d = vec2(cos(a), sin(a)); c += texture2D(t, u + d * px).rgb * .125 + texture2D(t, u + (d + d.yx * vec2(-1., 1.)) * px * .8).rgb * .0625; } gl_FragColor = vec4(c * k, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, THREE.AdditiveBlending)
    this.mix = mat(`varying vec2 u; uniform sampler2D t, b; uniform vec4 waves[${MAX}]; uniform float aspect, ink, rush; uniform vec3 grade, paper; uniform vec4 dim; uniform vec2 px;
      ${TONE_GLSL}
      float lum(vec2 q){ vec3 c = tone(texture2D(t, q).rgb * grade); return dot(c, vec3(.3, .59, .11)); }
      void main(){
        vec2 p = u;
        for (int i = 0; i < ${MAX}; i++) { vec2 d = (u - waves[i].xy) * vec2(aspect, 1.6); float l = length(d), e = (l - waves[i].z) / .07; p -= d / max(l, .001) / vec2(aspect, 1.6) * exp(-e * e) * waves[i].w * .035; }
        vec3 c = texture2D(t, p).rgb + texture2D(b, p).rgb * .55;
        if (rush > .001) { vec2 v = (dim.xy - p) * rush * .16 * smoothstep(.08, .6, length((dim.xy - p) * vec2(aspect, 1.))); for (int i = 1; i < 7; i++) c += texture2D(t, p + v * float(i) / 6.).rgb; c /= 7.; }
        if (dim.w > .001) { float o = smoothstep(dim.z, dim.z * 2.4 + .1, length((u - dim.xy) * vec2(aspect, 1.))) * dim.w; float g = dot(c, vec3(.3, .55, .15)); c = mix(c, mix(vec3(g), c, .35) * vec3(.13, .15, .24), o); }
        vec2 q = u - .5; c *= 1. - dot(q, q) * .62;
        c *= grade;
        c = tone(c);
        float l = dot(c, vec3(.25, .65, .1));
        c = mix(vec3(l), c, 1.14); c = mix(c, c * c * (3. - 2. * c), .26);
        c = mix(c, c * vec3(.86, .93, 1.14), (1. - smoothstep(0., .4, l)) * .6);
        gl_FragColor = vec4(srgb(max(c, 0.)), 1.);
        if (ink > .001) {
          float gx = lum(p + vec2(px.x, 0.)) - lum(p - vec2(px.x, 0.)), gy = lum(p + vec2(0., px.y)) - lum(p - vec2(0., px.y)), m = lum(p);
          float w = smoothstep(.2, .26, m) * (1. - smoothstep(.12, .24, length(vec2(gx, gy))));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(vec3(.035, .02, .03), paper, w), ink);
        }
      }`, { dim: this.dim, ink: this.ink, paper: this.paper, rush: this.rush, px: { value: new THREE.Vector2() }, t: { value: null }, b: { value: null }, waves: { value: this.waves }, aspect: { value: 1.6 }, grade: this.grade })
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad)
  }
  /** 장면이 그려지는 곳. 셰이더를 미리 만들 때 같은 조건을 맞추는 데 쓴다. */
  get target() { return this.rt }
  size(w: number, h: number) {
    this.rt.setSize(w, h); this.mix.uniforms.aspect.value = w / h; this.mix.uniforms.px.value.set(1.6 / w, 1.6 / h)
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))))
  }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam) }
  render(scene: THREE.Scene, cam: THREE.Camera) {
    const { r, mips } = this
    r.autoClear = true; r.setRenderTarget(this.rt); r.render(scene, cam)
    r.autoClear = false
    let src = this.rt
    mips.forEach((m, i) => { this.down.uniforms.t.value = src.texture; this.down.uniforms.px.value.set(1 / src.width, 1 / src.height); this.down.uniforms.first.value = i ? 0 : 1; this.pass(this.down, m); src = m })
    for (let i = mips.length - 1; i > 0; i--) { this.up.uniforms.t.value = mips[i].texture; this.up.uniforms.px.value.set(1.3 / mips[i].width, 1.3 / mips[i].height); this.up.uniforms.k.value = .85; this.pass(this.up, mips[i - 1]) }
    this.mix.uniforms.t.value = this.rt.texture; this.mix.uniforms.b.value = mips[0].texture
    this.pass(this.mix, null)
  }
  free() { this.rt.dispose(); this.mips.forEach(m => m.dispose()); [this.down, this.up, this.mix].forEach(m => m.dispose()); this.quad.geometry.dispose() }
}
