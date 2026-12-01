// Chunked terrain mesh with a splat-mapped, painterly ground shader.
import * as THREE from 'three';
import { Heightfield, MASK } from './Heightfield';
import { Tex } from '../render/textures';
import { Simplex2, smoothstep, clamp } from '../core/noise';

export class Terrain {
  group = new THREE.Group();
  material: THREE.MeshStandardMaterial;
  heightTex: THREE.DataTexture;
  splatTex: THREE.DataTexture;

  constructor(private hf: Heightfield, step: number, forestDensity: (x: number, z: number) => number) {
    const M = MASK;
    const splat = new Uint8Array(M * M * 4);
    for (let i = 0; i < M * M; i++) {
      splat[i * 4] = hf.dirt[i]; splat[i * 4 + 1] = hf.stone[i]; splat[i * 4 + 2] = hf.sand[i]; splat[i * 4 + 3] = hf.mud[i];
    }
    this.splatTex = new THREE.DataTexture(splat, M, M, THREE.RGBAFormat);
    this.splatTex.magFilter = THREE.LinearFilter; this.splatTex.minFilter = THREE.LinearFilter;
    this.splatTex.flipY = false; this.splatTex.needsUpdate = true;

    const W = hf.n + 1;
    this.heightTex = new THREE.DataTexture(hf.heights, W, W, THREE.RedFormat, THREE.FloatType);
    this.heightTex.magFilter = THREE.NearestFilter; this.heightTex.minFilter = THREE.NearestFilter;
    this.heightTex.needsUpdate = true;

    const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
    const uni = {
      uSplat: { value: this.splatTex },
      uGrass: { value: Tex.grass() }, uDirt: { value: Tex.dirt() }, uSand: { value: Tex.sand() },
      uStone: { value: Tex.paving() }, uMud: { value: Tex.mud() }, uRock: { value: Tex.rock() },
      uWorld: { value: hf.size },
    };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aWet;\nattribute vec3 aTint;\nvarying vec3 vTint;\nvarying vec3 vWPos;\nvarying vec3 vWNrm;\nvarying float vWet;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz;\nvWNrm = normal;\nvWet = aWet;\nvTint = aTint;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D uSplat, uGrass, uDirt, uSand, uStone, uMud, uRock;
uniform float uWorld;
varying vec3 vWPos; varying vec3 vWNrm; varying float vWet; varying vec3 vTint;
vec3 tri(sampler2D t, vec2 uv){ return texture2D(t, uv).rgb * 0.62 + texture2D(t, uv*0.27 + 0.13).rgb * 0.38; }
`)
        .replace('#include <map_fragment>', `
vec2 suv = (vWPos.xz + uWorld*0.5) / uWorld;
vec4 sp = texture2D(uSplat, suv);
vec2 tuv = vWPos.xz / 5.0;
vec3 cGrass = tri(uGrass, tuv);
vec3 cDirt = tri(uDirt, tuv*1.2);
vec3 cSand = tri(uSand, tuv*1.4);
vec3 cStone = texture2D(uStone, vWPos.xz/3.2).rgb;
vec3 cMud = tri(uMud, tuv);
vec3 cRock = texture2D(uRock, vec2(vWPos.x + vWPos.z, vWPos.y*1.6)/9.0).rgb*0.5 + texture2D(uRock, vWPos.xz/9.0).rgb*0.5;
float macro = texture2D(uGrass, vWPos.xz/180.0).g;
vec3 ground = cGrass * vTint * 1.55;
float noiseEdge = texture2D(uDirt, vWPos.xz/2.0).r;
float dirtW = smoothstep(0.15, 0.65, sp.r + (noiseEdge-0.5)*0.35);
ground = mix(ground, cDirt, dirtW);
ground = mix(ground, cSand, smoothstep(0.2, 0.7, sp.b + (noiseEdge-0.5)*0.3));
ground = mix(ground, cMud, smoothstep(0.3, 0.7, sp.a));
ground = mix(ground, cStone, smoothstep(0.35, 0.6, sp.g));
float slope = 1.0 - smoothstep(0.62, 0.86, normalize(vWNrm).y);
ground = mix(ground, cRock * vec3(1.0,0.97,0.93), slope);
ground *= mix(1.0, 0.55, vWet);
diffuseColor.rgb *= ground;
`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * mix(1.0, 0.45, vWet) * mix(1.0, 0.85, sp.g);`);
    };
    this.material = mat;

    const noise = new Simplex2(99);
    const N = hf.n, CH = 8, per = N / CH;
    const cell = hf.cell, half = hf.size / 2;
    for (let cj = 0; cj < CH; cj++) for (let ci = 0; ci < CH; ci++) {
      const cells = per / step, VW = cells + 1;
      const pos = new Float32Array(VW * VW * 3), nrm = new Float32Array(VW * VW * 3), col = new Float32Array(VW * VW * 3), wet = new Float32Array(VW * VW);
      for (let j = 0; j < VW; j++) for (let i = 0; i < VW; i++) {
        const gi = ci * per + i * step, gj = cj * per + j * step;
        const x = -half + gi * cell, z = -half + gj * cell;
        const y = hf.heights[gj * (N + 1) + gi];
        const k = j * VW + i;
        pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
        const n = hf.normal(x, z);
        nrm[k * 3] = n[0]; nrm[k * 3 + 1] = n[1]; nrm[k * 3 + 2] = n[2];
        // Macro tint: lush vs sun-dried grass, darker under forest canopy
        const v = noise.fbm(x / 160, z / 160, 3) * 0.5 + 0.5;
        const fd = forestDensity(x, z);
        let r = 0.52 + v * 0.16, g = 0.6 + v * 0.08, b = 0.36;
        r *= 1 - fd * 0.28; g *= 1 - fd * 0.12; b *= 1 - fd * 0.1;
        const wl = hf.waterLevel(x, z);
        const w = wl > -1e5 ? clamp(1 - (y - wl) / 1.6, 0, 1) : 0;
        col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = b;
        wet[k] = smoothstep(0, 1, w) * 0.85;
      }
      const idx: number[] = [];
      for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
        const a = j * VW + i, b = a + 1, c = a + VW, d = c + 1;
        idx.push(a, c, b, c, d, b);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      geo.setAttribute('aTint', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aWet', new THREE.BufferAttribute(wet, 1));
      geo.setIndex(idx);
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
    }
  }
}
