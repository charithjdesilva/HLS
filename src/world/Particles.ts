// Ambient particles that follow the camera: golden dust motes and butterflies
// by day, fireflies at night. One draw call, animated entirely on the GPU.
import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { Heightfield } from './Heightfield';

export class AmbientParticles {
  points: THREE.Points;
  uniforms: Record<string, THREE.IUniform>;
  constructor(hf: Heightfield, heightTex: THREE.Texture, maskTex: THREE.Texture, count: number, size = 60) {
    const rnd = mulberry32(12);
    const pos = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) { pos[i * 3] = rnd() * size; pos[i * 3 + 1] = rnd(); pos[i * 3 + 2] = rnd() * size; seed[i] = rnd(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.uniforms = {
      uHeight: { value: heightTex }, uMask: { value: maskTex }, uHSize: { value: hf.n + 1 }, uWorld: { value: hf.size },
      uCenter: { value: new THREE.Vector3() }, uSize: { value: size }, uTime: { value: 0 }, uNight: { value: 0 }, uGolden: { value: 0 }, uPx: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`
        uniform sampler2D uHeight; uniform sampler2D uMask; uniform float uHSize; uniform float uWorld; uniform vec3 uCenter; uniform float uSize; uniform float uTime; uniform float uNight; uniform float uPx;
        attribute float aSeed; varying float vA; varying float vKind; varying vec3 vCol;
        float tH(vec2 xz){ vec2 g=(xz+uWorld*0.5)/uWorld*(uHSize-1.0); vec2 i=floor(g), f=g-i;
          float a=texture2D(uHeight,(i+vec2(0.5,0.5))/uHSize).r, b=texture2D(uHeight,(i+vec2(1.5,0.5))/uHSize).r;
          float c=texture2D(uHeight,(i+vec2(0.5,1.5))/uHSize).r, d=texture2D(uHeight,(i+vec2(1.5,1.5))/uHSize).r;
          return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
        void main(){
          vec2 wp = uCenter.xz + mod(position.xz - uCenter.xz + uSize*0.5, uSize) - uSize*0.5;
          float t = uTime * (0.25 + aSeed*0.3) + aSeed*40.0;
          wp += vec2(sin(t), cos(t*0.8)) * 2.5;
          float kind = step(0.82, aSeed);            // ~18% butterflies by day
          float h = tH(wp) + 0.4 + position.y * mix(2.6, 1.6, kind) + sin(t*1.7)*0.4;
          vec4 mv = viewMatrix * vec4(wp.x, h, wp.y, 1.0);
          gl_Position = projectionMatrix * mv;
          float m = texture2D(uMask, (wp + uWorld*0.5)/uWorld).r;
          float d = distance(wp, uCenter.xz);
          float fade = (1.0 - smoothstep(uSize*0.3, uSize*0.5, d)) * smoothstep(0.1, 0.5, m);
          float blink = uNight > 0.5 ? smoothstep(0.3, 1.0, sin(uTime*2.0 + aSeed*60.0)) : 1.0;
          vA = fade * blink;
          vKind = uNight > 0.5 ? 2.0 : kind;
          vCol = uNight > 0.5 ? vec3(0.75, 1.0, 0.35) : (kind > 0.5 ? mix(vec3(1.0,0.85,0.2), vec3(1.0,0.5,0.15), fract(aSeed*7.0)) : vec3(1.0,0.86,0.6));
          float sz = vKind > 1.5 ? 5.0 : (kind > 0.5 ? 7.0 * (0.6 + 0.4*abs(sin(uTime*14.0 + aSeed*30.0))) : 2.2);
          gl_PointSize = min(sz * uPx * (30.0 / max(1.0, -mv.z)), 14.0 * uPx);
        }`,
      fragmentShader: /* glsl */`
        uniform float uGolden; uniform float uNight; varying float vA; varying float vKind; varying vec3 vCol;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c);
          float a;
          if (vKind > 0.5 && vKind < 1.5) { // butterfly: two wing lobes
            float w = smoothstep(0.5, 0.25, length(vec2(abs(c.x) - 0.18, c.y * 1.3)));
            a = w * 0.9;
          } else a = smoothstep(0.5, 0.0, r);
          float k = vKind > 1.5 ? 1.6 : (vKind > 0.5 ? 0.55 : 0.06 + uGolden * 0.22);
          gl_FragColor = vec4(vCol * k, a * vA);
        }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
  }
  update(t: number, cam: THREE.Vector3, night: number, golden: number, px: number) {
    const u = this.uniforms;
    (u.uCenter.value as THREE.Vector3).copy(cam);
    u.uTime.value = t; u.uNight.value = night; u.uGolden.value = golden; u.uPx.value = px;
  }
}
