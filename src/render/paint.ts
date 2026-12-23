import * as THREE from 'three'
import { makeRng } from '../core/rng'

/** 붓 자국, 불꽃, 연기에 두루 쓰는 이어지는 무늬. r 큰 얼룩, g 잔 얼룩, b 거품 무늬, a 결 */
export const noiseTex = (() => {
  const S = 256, rng = makeRng(3), out = new Uint8Array(S * S * 4)
  const layer = (n: number) => {
    const g = Array.from({ length: n * n }, () => rng()), f = (x: number) => x * x * (3 - 2 * x)
    return (x: number, y: number) => {
      const a = x / S * n, b = y / S * n, i = Math.floor(a), j = Math.floor(b), u = f(a - i), v = f(b - j), q = (s: number, t: number) => g[(s % n) + (t % n) * n]
      return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v
    }
  }
  const L = [4, 8, 16, 32, 64, 128].map(layer), M = 12, pts = Array.from({ length: M * M }, () => [rng(), rng()])
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = L.map(l => l(x, y)), o = (y * S + x) * 4
    let d = 9
    const cx = Math.floor(x / S * M), cy = Math.floor(y / S * M)
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const p = pts[((cx + i + M) % M) + ((cy + j + M) % M) * M]; d = Math.min(d, Math.hypot(cx + i + p[0] - x / S * M, cy + j + p[1] - y / S * M)) }
    out[o] = 255 * (v[0] * .5 + v[1] * .27 + v[2] * .15 + v[3] * .08); out[o + 1] = 255 * (v[2] * .45 + v[3] * .3 + v[4] * .25); out[o + 2] = 255 * Math.min(1, d); out[o + 3] = 255 * (v[4] * .5 + v[5] * .5)
  }
  const t = new THREE.DataTexture(out, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true
  return t
})()

export const LAMPS = 5
/** 한 장면이 함께 쓰는 빛. 기술이 터지면 lamp 가 주변을 물들인다. */
export interface Light { uSun: { value: THREE.Vector3 }; uSunC: { value: THREE.Color }; uSky: { value: THREE.Color }; uEarth: { value: THREE.Color }; uRim: { value: THREE.Color }; uLampP: { value: THREE.Vector4[] }; uLampC: { value: THREE.Color[] }; uTime: { value: number } }
export const makeLight = (o: { sun?: THREE.Vector3; sunC?: THREE.Color; sky?: THREE.Color; earth?: THREE.Color; rim?: THREE.Color } = {}): Light => ({
  uSun: { value: (o.sun ?? new THREE.Vector3(-.5, .95, .55)).normalize() }, uSunC: { value: o.sunC ?? new THREE.Color(1.5, 1.24, .92) }, uSky: { value: o.sky ?? new THREE.Color(.36, .43, .64) }, uEarth: { value: o.earth ?? new THREE.Color(.24, .17, .2) }, uRim: { value: o.rim ?? new THREE.Color(.55, .8, 1.15) },
  uLampP: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, 0, 0, 1)) }, uLampC: { value: Array.from({ length: LAMPS }, () => new THREE.Color(0, 0, 0)) }, uTime: { value: 0 },
})

export const LIGHT_GLSL = `
uniform vec3 uSun, uSunC, uSky, uEarth, uRim; uniform vec4 uLampP[${LAMPS}]; uniform vec3 uLampC[${LAMPS}]; uniform float uTime; uniform sampler2D uNoise;
vec3 lamps(vec3 p, vec3 n){
  vec3 s = vec3(0.);
  for (int i = 0; i < ${LAMPS}; i++) { vec3 d = uLampP[i].xyz - p; float l = length(d), k = clamp(1. - l / uLampP[i].w, 0., 1.); s += uLampC[i] * k * k * (.35 + .65 * max(0., dot(n, d / max(l, .001)))); }
  return s;
}`
export const TONE_GLSL = `
vec3 tone(vec3 c){
  // 색을 지키면서 밝기만 누르고, 아주 밝은 곳만 흰빛으로 넘긴다.
  float m = max(.0001, max(c.r, max(c.g, c.b))), h = m < .55 ? m : .55 + .45 * (1. - exp(-(m - .55) / .45));
  return mix(c * h / m, vec3(h), smoothstep(1.3, 7., m) * .85);
}
vec3 srgb(vec3 c){ c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }`

const VERT = `
attribute vec4 aux;
varying vec3 vB, vBN, vWN, vW, vC; varying vec4 vA; varying vec2 vU;
uniform float uTime, uSway;
#include <common>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
void main(){
  vB = position; vBN = normal; vA = aux; vU = uv; vC = color;
  #ifdef USE_INSTANCING_COLOR
  vC *= instanceColor;
  #endif
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  if (uSway > 0.) {
    vec3 o = (modelMatrix * vec4(position, 1.)).xyz;
    #ifdef USE_INSTANCING
    o = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
    #endif
    transformed.xz += aux.w * uSway * vec2(sin(uTime * 1.7 + o.x * .6 + o.z * .4) + .4 * sin(uTime * 4.1 + o.x * 2.), .6 * cos(uTime * 1.3 + o.z * .7));
  }
  #include <project_vertex>
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  vec4 wp = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  #endif
  vW = (modelMatrix * wp).xyz;
  vWN = (vec4(transformedNormal, 0.) * viewMatrix).xyz;
}`

const FRAG = `
varying vec3 vB, vBN, vWN, vW, vC; varying vec4 vA; varying vec2 vU;
uniform float uFlash, uHeight, uSeed, uHasFace, uGlowEye, uFade; uniform vec3 uAura, uGlow, uTrim, uHead; uniform sampler2D uFace;
#include <common>
#include <packing>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${LIGHT_GLSL}
${TONE_GLSL}
vec4 tri(vec3 p, vec3 w){ return texture2D(uNoise, p.zy) * w.x + texture2D(uNoise, p.xz) * w.y + texture2D(uNoise, p.xy) * w.z; }
void main(){
  vec3 N = normalize(vWN), V = normalize(cameraPosition - vW);
  #ifdef DOUBLE_SIDED
  if (!gl_FrontFacing) N = -N;
  #endif
  int m = int(vA.z + .5);
  vec3 w = pow(abs(normalize(vBN)), vec3(4.)); w /= w.x + w.y + w.z;
  vec3 base = vC; float ao = vA.x, cv = vA.y, rough = 1., spec = 0., emit = 0.; vec3 glow = vec3(0.);
  vec4 big = tri(vB * vec3(.8, .8, .8) + uSeed, w), fine = tri(vB * 3.1 + uSeed, w);
  float brush = big.r * .6 + fine.g * .4;
  if (m == 0 || m == 6) {
    base *= mix(vec3(.88, .82, .84), vec3(1.09, 1.07, 1.04), smoothstep(.3, .7, brush));
    base = mix(base, base * vec3(1.05, .74, .68), smoothstep(.1, -.5, cv) * .55); spec = .22; rough = 14.;
    if (m == 6 && uHasFace > .5 && vBN.z > .08) {
      vec2 f = (vB.xy - uHead.xy) / uHead.z * vec2(.42, .42) + vec2(.5, .47);
      vec4 t = texture2D(uFace, f); float k = smoothstep(.1, .4, vBN.z) * smoothstep(.5, .4, abs(f.x - .5)) * smoothstep(.5, .38, abs(f.y - .5));
      base = mix(base, t.rgb * base / vC, k); spec *= 1. - k * .5;
      float hot = smoothstep(.55, .95, min(t.r, t.g)) * k * uGlowEye; glow += t.rgb * hot * 2.6;
    }
  } else if (m == 1) {
    vec4 weave = tri(vB * vec3(1.7, .5, 1.7) + uSeed, w);
    base *= mix(.72, 1.2, smoothstep(.28, .74, weave.r * .6 + brush * .4)); base *= .95 + .1 * tri(vB * 11., w).a;
  } else if (m == 2) { base *= mix(.6, 1.25, smoothstep(.3, .72, fine.g * .6 + big.r * .4)); spec = .3; rough = 18.; }
  else if (m == 4) {
    float s = texture2D(uNoise, vec2(vU.x * .22 + vB.x * .7 + uSeed, vA.w * .07 + vB.y * .06)).a;
    base *= mix(.5, 1.3, vA.w) * mix(.66, 1.3, smoothstep(.3, .7, s)); spec = .55 * smoothstep(.35, .75, s); rough = 26.;
  } else if (m == 5) { base *= mix(vec3(.5, .4, .38), vec3(1.12), vA.w) * (.86 + .22 * sin(vB.y * 95. + fine.g * 9.)) * mix(.85, 1.1, brush); spec = .4; rough = 22.; }
  else if (m == 7) {
    float s = big.r * .5 + fine.g * .5;
    base *= mix(vec3(.58, .56, .7), vec3(1.25, 1.18, 1.05), smoothstep(.3, .72, s)); base *= .9 + .2 * tri(vB * 5., w).a;
    base = mix(base, vec3(.105, .15, .05) * (.6 + fine.g), smoothstep(.55, 1., N.y + (big.g - .5) * 1.3) * uGlowEye * .75);
  } else if (m == 8) { base *= mix(vec3(.62, .66, .85), vec3(1.25, 1.2, .95), smoothstep(-.4, .9, N.y)) * mix(.75, 1.2, brush); }
  else if (m == 9) { float f = pow(1. - abs(dot(N, V)), 1.6); vec3 g = uGlow / max(1., max(uGlow.r, max(uGlow.g, uGlow.b))); glow += uGlow * (f * .55 + .05 + .22 * smoothstep(.58, .78, fine.g)); base = mix(g * .16, g * .6 + .08, smoothstep(-.4, .8, N.y + (big.r - .5)) * .8 + .2 * vA.w); spec = 1.1; rough = 50.; }
  else if (m == 10) { float c = smoothstep(.2, .05, abs(big.g - .5) * 1.6 + fine.g * .12); glow += uGlow * c * (2.6 + sin(uTime * 7. + vB.y * 6.)); base *= .5 + brush; }
  else if (m == 11) {
    vec4 weave = texture2D(uNoise, vec2(vU.x * 1.3, vU.y * .35) + uSeed);
    base *= mix(.62, 1.22, smoothstep(.28, .74, weave.r)) * mix(1.1, .72, vU.y);
    float b = min(min(vU.x, 1. - vU.x) * 1.4, 1. - vU.y), t = step(b, .075) * step(.028, b);
    base = mix(base, uTrim * (.7 + .5 * weave.g), t); spec = t * .5; rough = 24.;
  }
  // 모서리는 밝게, 골은 어둡게 손으로 덧칠한 느낌
  base *= mix(vec3(1.), vec3(.42, .34, .46), smoothstep(0., -.75, cv) * (m == 6 ? .4 : .75));
  base = mix(base, base * 1.55 + .035, smoothstep(.12, .8, cv) * (m == 3 ? .85 : m == 6 ? .06 : m == 0 ? .2 : .5));
  if (uHeight > 0.) base *= mix(vec3(.66, .62, .74), vec3(1.05), smoothstep(-.05, .62, vB.y / uHeight));

  float sh = getShadowMask(), nl = dot(N, uSun) * .5 + .5, lit = smoothstep(.42, .8, nl) * sh, nv = max(0., dot(N, V));
  vec3 H = normalize(uSun + V), amb = mix(uEarth, uSky, N.y * .5 + .5) * mix(.3, 1., ao), col;
  if (m == 3) {
    vec3 R = reflect(-V, N); float e = R.y + (fine.g - .5) * .35 + (big.r - .5) * .3;
    vec3 env = mix(vec3(.05, .05, .09), vec3(.42, .4, .5), smoothstep(-.7, -.05, e)); env = mix(env, vec3(.13, .13, .2), smoothstep(-.02, .1, e)); env = mix(env, vec3(1.5, 1.6, 1.8), smoothstep(.12, .95, e));
    col = base * (env * mix(.35, 1., ao) + uSunC * lit * .42) + (base * .6 + .3) * uSunC * pow(max(0., dot(N, H)), 46.) * sh * 1.6;
  } else {
    col = base * (amb + uSunC * lit * mix(.55, 1., ao));
    if (m == 0 || m == 6) col += base * vec3(.34, .1, .06) * smoothstep(.3, .55, nl) * (1. - smoothstep(.55, .8, nl)) * mix(.4, 1., sh);
    if (m == 8) col += base * uSunC * .22 * pow(max(0., dot(-V, uSun)), 2.);
    col += (base * .5 + .16) * uSunC * spec * pow(max(0., dot(N, H)), rough) * mix(.25, 1., sh) * ao;
  }
  col += (base + .04) * lamps(vW, N);
  float f = pow(1. - nv, 3.);
  col += (base * .7 + .12) * uRim * f * smoothstep(-.35, .7, dot(N, normalize(vec3(-uSun.x, .55, -uSun.z)))) * ao * (m == 7 || m == 8 ? .35 : 1.);
  col += uAura * (pow(1. - nv, 2.) * 1.5 + .1) + glow;
  col = mix(col, vec3(1.7, 1.55, 1.4), uFlash * (.35 + .65 * pow(1. - nv, 1.2)));
  #ifdef DIRECT
  col = srgb(tone(col));
  #endif
  gl_FragColor = vec4(col, uFade);
}`

export interface PaintOpts { light: Light; direct?: boolean; double?: boolean; sway?: number; height?: number; seed?: number; glow?: THREE.Color; moss?: number }
export function paint(o: PaintOpts) {
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, vertexColors: true, lights: true, side: o.double ? THREE.DoubleSide : THREE.FrontSide,
    defines: o.direct ? { DIRECT: 1 } : {},
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), uNoise: { value: noiseTex }, uFlash: { value: 0 }, uHeight: { value: o.height ?? 0 }, uSeed: { value: o.seed ?? 0 }, uSway: { value: o.sway ?? 0 }, uFade: { value: 1 },
      uHasFace: { value: 0 }, uFace: { value: null }, uHead: { value: new THREE.Vector3() }, uGlowEye: { value: o.moss ?? 0 }, uAura: { value: new THREE.Color(0, 0, 0) }, uGlow: { value: o.glow ?? new THREE.Color(1, 1, 1) }, uTrim: { value: new THREE.Color('#c9973f') },
    },
  })
  // 빛은 복사하지 않고 장면 전체가 같은 값을 나눠 쓴다.
  Object.assign(m.uniforms, o.light)
  return m
}
