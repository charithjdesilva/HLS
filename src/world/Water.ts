// Water surfaces: reservoir, stone pond, paddy flooding, canal and stream ribbons.
// A single stylised-physical shader: analytic sky reflection, fresnel, depth tint
// from the terrain heightmap, soft shore foam, flowing normals and ripples.
import * as THREE from 'three';
import { skyFunctionsGLSL, SkySystem } from './Sky';
import { Tex } from '../render/textures';
import { Heightfield } from './Heightfield';
import { V2 } from '../core/noise';

const vert = /* glsl */`
#include <common>
#include <fog_pars_vertex>
attribute vec2 aFlow;
varying vec3 vW; varying vec2 vFlow;
void main(){
  vec4 w = modelMatrix * vec4(position,1.0);
  vW = w.xyz; vFlow = aFlow;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const frag = /* glsl */`
#include <common>
#include <fog_pars_fragment>
${skyFunctionsGLSL}
uniform sampler2D uNormal; uniform sampler2D uHeight; uniform float uHSize; uniform float uWorld;
uniform vec3 uShallow; uniform vec3 uDeep; uniform float uDepthScale; uniform float uFoam; uniform float uFlowSpeed;
uniform vec4 uRipples[4]; uniform float uOpacity; uniform float uMurk; uniform float uRefl;
varying vec3 vW; varying vec2 vFlow;
float terrainH(vec2 xz){
  vec2 g = (xz + uWorld*0.5) / uWorld * (uHSize - 1.0);
  vec2 i = floor(g), f = g - i;
  float a = texture2D(uHeight, (i + vec2(0.5,0.5))/uHSize).r;
  float b = texture2D(uHeight, (i + vec2(1.5,0.5))/uHSize).r;
  float c = texture2D(uHeight, (i + vec2(0.5,1.5))/uHSize).r;
  float d = texture2D(uHeight, (i + vec2(1.5,1.5))/uHSize).r;
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
void main(){
  vec2 p = vW.xz;
  vec2 flow = vFlow * uTime * uFlowSpeed;
  vec3 n1 = texture2D(uNormal, (p - flow) / 9.0 + vec2(uTime*0.012, uTime*0.008)).xyz*2.0-1.0;
  vec3 n2 = texture2D(uNormal, (p - flow*1.3) / 3.7 - vec2(uTime*0.02, -uTime*0.014)).xyz*2.0-1.0;
  vec3 n = normalize(vec3(n1.xy*0.55 + n2.xy*0.45, 1.0));
  n = normalize(vec3(n.x, n.z*3.0, n.y));
  // interactive ripples
  for (int i = 0; i < 4; i++) {
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (age > 0.0 && age < 4.0) {
      float d = distance(p, r.xy);
      float ring = sin((d - age*2.2)*7.0) * exp(-abs(d - age*2.2)*1.6) * (1.0 - age/4.0) * r.w;
      vec2 dir = normalize(p - r.xy + 1e-4);
      n = normalize(n + vec3(dir.x, 0.0, dir.y) * ring * 0.6);
    }
  }
  vec3 V = normalize(cameraPosition - vW);
  float NdV = clamp(dot(n, V), 0.0, 1.0);
  float fres = 0.03 + 0.97 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, n); R.y = abs(R.y);
  vec3 refl = skyColor(R, false);
  float spec = pow(max(dot(R, uSunDir), 0.0), 380.0) * 8.0 + pow(max(dot(R, uSunDir), 0.0), 40.0) * 0.35;
  float depth = max(vW.y - terrainH(p), 0.0);
  float dk = 1.0 - exp(-depth * uDepthScale);
  vec3 body = mix(uShallow, uDeep, dk);
  body *= (0.55 + 0.45 * max(uSunDir.y, 0.0)) * (uHorizon*0.5 + 0.6);
  vec3 col = mix(body, refl, max(fres * 0.85, uRefl));
  col += uSunColor * spec * smoothstep(-0.02, 0.1, uSunDir.y);
  // shore foam
  float fn = texture2D(uNormal, p/2.3 + uTime*0.03).r;
  float foam = smoothstep(0.35, 0.0, depth + (fn-0.5)*0.25) * uFoam;
  col = mix(col, vec3(0.95,0.93,0.86) * (0.6+0.4*uSunColor), foam*0.55);
  float alpha = mix(smoothstep(0.0, 0.5, depth) * 0.75 + fres*0.25, 1.0, dk*uMurk) * uOpacity;
  alpha = clamp(max(alpha, foam*0.6), 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class WaterSystem {
  materials: THREE.ShaderMaterial[] = [];
  group = new THREE.Group();
  ripples = [new THREE.Vector4(0, 0, -99, 0), new THREE.Vector4(0, 0, -99, 0), new THREE.Vector4(0, 0, -99, 0), new THREE.Vector4(0, 0, -99, 0)];
  private rippleIdx = 0;
  flowBoost = { value: 1 };

  constructor(private sky: SkySystem, private hf: Heightfield, private heightTex: THREE.Texture) {}

  makeMaterial(opts: { shallow: string; deep: string; depthScale: number; foam?: number; flow?: number; opacity?: number; murk?: number; refl?: number }) {
    const u = this.sky.uniforms;
    const mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uSunDir: u.uSunDir, uZenith: u.uZenith, uHorizon: u.uHorizon, uGlow: u.uGlow, uSunColor: u.uSunColor, uTime: u.uTime, uCloudCover: u.uCloudCover,
        uNormal: { value: Tex.water() }, uHeight: { value: this.heightTex }, uHSize: { value: this.hf.n + 1 }, uWorld: { value: this.hf.size },
        uShallow: { value: new THREE.Color(opts.shallow) }, uDeep: { value: new THREE.Color(opts.deep) },
        uDepthScale: { value: opts.depthScale }, uFoam: { value: opts.foam ?? 1 }, uFlowSpeed: opts.flow !== undefined ? { value: opts.flow } : this.flowBoost,
        uRipples: { value: this.ripples }, uOpacity: { value: opts.opacity ?? 1 }, uMurk: { value: opts.murk ?? 0.6 }, uRefl: { value: opts.refl ?? 0.08 },
      },
    });
    this.materials.push(mat);
    return mat;
  }

  /** Flat water polygon (ellipse / rect) at a level */
  addPlane(geo: THREE.BufferGeometry, level: number, mat: THREE.ShaderMaterial) {
    geo.rotateX(-Math.PI / 2);
    const n = geo.attributes.position.count;
    geo.setAttribute('aFlow', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const m = new THREE.Mesh(geo, mat);
    m.position.y = level; m.renderOrder = 2;
    this.group.add(m);
    return m;
  }

  /** Ribbon following a polyline, with per-vertex levels and flow direction. */
  addRibbon(pts: V2[], levels: number[], width: number, mat: THREE.ShaderMaterial) {
    const pos: number[] = [], flow: number[] = [], idx: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz, nz = tx;
      const w = width;
      for (const s of [-1, 1]) {
        pos.push(pts[i][0] + nx * w * s, levels[i], pts[i][1] + nz * w * s);
        flow.push(tx, tz);
      }
      if (i < pts.length - 1) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.renderOrder = 2;
    this.group.add(m);
    return m;
  }

  ripple(x: number, z: number, strength = 1) {
    const r = this.ripples[this.rippleIdx]; this.rippleIdx = (this.rippleIdx + 1) % 4;
    r.set(x, z, this.sky.uniforms.uTime.value, strength);
  }
}
