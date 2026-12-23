import * as THREE from 'three'
import { noiseTex, type Light } from './paint'

/** 뭉게구름이 피어오르는 하늘. dusk 를 올리면 노을로 넘어간다. */
export class Sky {
  readonly mesh: THREE.Mesh
  readonly dusk = { value: 0 }
  constructor(light: Light) {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { uNoise: { value: noiseTex }, uTime: light.uTime, uSun: light.uSun, dusk: this.dusk },
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform sampler2D uNoise; uniform float uTime, dusk; uniform vec3 uSun;
        vec4 nz(vec2 p){ return textureLod(uNoise, p, 0.); }
        float puff(vec2 p){ return nz(p).r * .5 + nz(p * vec2(2., 2.2) + .3).g * .28 + nz(p * vec2(5., 5.) + .7).r * .14 + nz(p * vec2(11., 12.)).g * .08; }
        void main(){
          vec3 v = normalize(d); float el = v.y, az = atan(v.z, v.x) / 6.28318, t = uTime * .0012;
          float up = clamp(el, 0., 1.);
          vec3 day = mix(mix(vec3(.56, .8, .92), vec3(.16, .5, .86), smoothstep(0., .3, up)), vec3(.045, .22, .58), smoothstep(.2, .85, up));
          vec3 eve = mix(mix(vec3(1.35, .62, .2), vec3(.95, .3, .22), smoothstep(0., .22, up)), vec3(.2, .13, .36), smoothstep(.12, .75, up));
          vec3 c = mix(day, eve, dusk);
          // 수평선에서 솟은 구름 봉우리
          float tall = .05 + .5 * pow(nz(vec2(az * 2. + t, .37)).r, 1.7) + .16 * nz(vec2(az * 6. + t, .81)).g;
          vec2 q = vec2(az * 4. + t * 2., el * .95);
          float n = puff(q), n2 = puff(q + vec2(.018, .03)), edge = tall + (n - .5) * .42 - el;
          float body = smoothstep(0., .035, edge) * smoothstep(-.12, .02, el), lit = smoothstep(-.06, .1, (n - n2) + (.09 - edge) * .28 + .02);
          vec3 cd = mix(vec3(.42, .58, .78), vec3(1.02, 1., .95), lit), ce = mix(vec3(.42, .2, .34), vec3(1.5, .78, .38), lit);
          c = mix(c, mix(cd, ce, dusk), body);
          // 높은 곳의 얇은 새털구름
          float wisp = smoothstep(.56, .8, nz(vec2(az * 3. - t, el * 3.4)).r * .6 + nz(vec2(az * 9. - t, el * 8.)).g * .4) * smoothstep(.3, .55, el);
          c = mix(c, mix(vec3(.9, .96, 1.), vec3(1.3, .6, .45), dusk), wisp * .55);
          c = mix(c, mix(vec3(.62, .82, .9), vec3(1.4, .7, .28), dusk), smoothstep(.09, -.02, el) * .75);
          float s = max(0., dot(v, normalize(mix(uSun, vec3(-.45, .16, -.88), dusk)))); c += mix(vec3(.5, .45, .3), vec3(1.6, .8, .3), dusk) * (pow(s, 90.) * 1.2 + pow(s, 9.) * .22);
          gl_FragColor = vec4(c, 1.);
        }`,
    })
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10
  }
}
