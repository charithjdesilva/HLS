// Procedural tropical vegetation: coconut, palmyrah & areca palms, broadleaf
// dry-zone trees (Na / Kumbuk / Banyan-like), bananas, shrubs, rice and grass.
// Everything is GPU-instanced in spatial chunks with a wind-sway shader.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Tex } from '../render/textures';
import { fixNormals } from './architecture/Kit';
import { mulberry32, smoothstep, clamp } from '../core/noise';
import { Heightfield } from './Heightfield';
import { CollisionWorld } from '../physics/Collision';
import { Exclusions, forestDensity, gardenDensity } from './Biomes';
import { PADDY, paddyPlot, PLAY_RADIUS, RESERVOIR, POND, STREAM } from './Layout';

export interface TreeGeo { trunk: THREE.BufferGeometry; leaves: THREE.BufferGeometry; farLeaves?: THREE.BufferGeometry; farTrunk?: THREE.BufferGeometry; leafTex: THREE.Texture; trunkR: number; leafColor?: string; trunkMap?: THREE.Texture; trunkColor?: string; }

// ---------- Wind shader injection ----------
export const windUniforms = { uWindTime: { value: 0 }, uWindStrength: { value: 1 } };
function windify(mat: THREE.MeshStandardMaterial, amount: number, leafy: boolean) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWindTime = windUniforms.uWindTime; sh.uniforms.uWindStrength = windUniforms.uWindStrength;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWindTime; uniform float uWindStrength;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vec3 ip = vec3(0.0);
        #ifdef USE_INSTANCING
          ip = instanceMatrix[3].xyz;
        #endif
        float ph = ip.x*0.07 + ip.z*0.05;
        float hgt = max(transformed.y, 0.0);
        float sway = (sin(uWindTime*1.1 + ph) * 0.6 + sin(uWindTime*2.3 + ph*1.7) * 0.25) * uWindStrength;
        float k = ${amount.toFixed(3)} * hgt * hgt * 0.01;
        transformed.x += sway * k;
        transformed.z += sway * k * 0.6;
        ${leafy ? 'transformed += normal * sin(uWindTime*4.0 + position.x*3.0 + position.z*2.0 + ph) * 0.04 * uWindStrength * smoothstep(1.0, 4.0, hgt);' : ''}
      }`);
    if (leafy) {
      // softer, translucent-looking foliage lighting
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * 0.06;`);
    }
  };
}

// ---------- geometry helpers ----------
function card(w: number, h: number, pivotBottom = true): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  if (pivotBottom) g.translate(0, h / 2, 0);
  return g;
}
function setNormalsFrom(g: THREE.BufferGeometry, center: THREE.Vector3, blend = 0.85) {
  const p = g.attributes.position, n = g.attributes.normal;
  const v = new THREE.Vector3(), nn = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); nn.fromBufferAttribute(n, i);
    d.copy(v).sub(center).normalize();
    nn.lerp(d, blend).normalize();
    n.setXYZ(i, nn.x, nn.y, nn.z);
  }
}
function tube(curve: THREE.Curve<THREE.Vector3>, segs: number, r0: number, r1: number, radial = 7): THREE.BufferGeometry {
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  // taper
  const p = g.attributes.position;
  const pts = curve.getSpacedPoints(segs);
  for (let i = 0; i <= segs; i++) {
    const r = r0 + (r1 - r0) * (i / segs), c = pts[i];
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      const x = p.getX(k) - c.x, y = p.getY(k) - c.y, z = p.getZ(k) - c.z;
      p.setXYZ(k, c.x + x * r, c.y + y * r, c.z + z * r);
    }
  }
  g.computeVertexNormals();
  return g;
}
const strip = (g: THREE.BufferGeometry) => { const o = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(o.attributes)) if (!['position', 'normal', 'uv'].includes(k)) o.deleteAttribute(k); return o; };
const merge = (arr: THREE.BufferGeometry[]) => fixNormals(mergeGeometries(arr.map(strip), false)!);

// ---------- tree builders ----------
export function buildCoconut(seed: number, detail = 1): TreeGeo {
  const rnd = mulberry32(seed);
  const H = 9 + rnd() * 6, lean = 0.6 + rnd() * 2.2, la = rnd() * Math.PI * 2;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(Math.cos(la) * lean * 0.25, H * 0.35, Math.sin(la) * lean * 0.25),
    new THREE.Vector3(Math.cos(la) * lean * 0.7, H * 0.75, Math.sin(la) * lean * 0.7), new THREE.Vector3(Math.cos(la) * lean, H, Math.sin(la) * lean),
  ]);
  const trunk = tube(curve, 10, 0.24, 0.15, 7);
  // ring texture scale
  const uv = trunk.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * H * 1.5, uv.getY(i));
  const top = curve.getPoint(1);
  const parts: THREE.BufferGeometry[] = [];
  const fronds = Math.round(14 * detail) + 4;
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + rnd() * 0.3;
    const len = 4.2 + rnd() * 1.4, droop = 0.25 + rnd() * 0.9;
    const segs = 5;
    const g = new THREE.PlaneGeometry(1.6, len, 1, segs);
    g.translate(0, len / 2, 0);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k), t = y / len;
      // arch the frond: rises then droops
      const bendY = Math.sin(t * 1.2) * len * 0.35 - t * t * len * droop;
      p.setXYZ(k, p.getX(k) * (1 - t * 0.5), bendY, y * 0.95);
      // V-fold
      const xf = p.getX(k); p.setY(k, p.getY(k) + Math.abs(xf) * 0.25);
    }
    g.computeVertexNormals();
    g.rotateY(a);
    g.translate(top.x, top.y, top.z);
    parts.push(g);
  }
  // coconuts
  const nuts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.SphereGeometry(0.16, 6, 5); const a = rnd() * 6.28;
    s.translate(top.x + Math.cos(a) * 0.28, top.y - 0.25 - rnd() * 0.2, top.z + Math.sin(a) * 0.28);
    nuts.push(s);
  }
  const leaves = merge(parts);
  setNormalsFrom(leaves, top.clone().add(new THREE.Vector3(0, -0.6, 0)), 0.55);
  return { trunk: merge([trunk, ...nuts]), leaves, leafTex: Tex.leaf('frond'), trunkR: 0.3, trunkColor: '#8c7458' };
}

export function buildAreca(seed: number): TreeGeo {
  const rnd = mulberry32(seed);
  const H = 10 + rnd() * 4;
  const trunk = new THREE.CylinderGeometry(0.09, 0.12, H, 6, 4); trunk.translate(0, H / 2, 0);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, len = 2.4 + rnd() * 0.6;
    const g = new THREE.PlaneGeometry(1.1, len, 1, 4); g.translate(0, len / 2, 0);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k), t = y / len; p.setXYZ(k, p.getX(k), Math.sin(t * 1.4) * len * 0.5 - t * t * len * 0.5, y * 0.8); }
    g.computeVertexNormals(); g.rotateY(a); g.translate(0, H, 0); parts.push(g);
  }
  const leaves = merge(parts); setNormalsFrom(leaves, new THREE.Vector3(0, H - 0.4, 0), 0.5);
  return { trunk, leaves, leafTex: Tex.leaf('frond'), trunkR: 0.15, trunkColor: '#9a8c6c' };
}

export function buildPalmyrah(seed: number): TreeGeo {
  const rnd = mulberry32(seed);
  const H = 11 + rnd() * 6;
  const trunk = new THREE.CylinderGeometry(0.28, 0.38, H, 8, 6); trunk.translate(0, H / 2, 0);
  // slight swelling near top characteristic of Borassus
  const tp = trunk.attributes.position;
  for (let i = 0; i < tp.count; i++) { const y = tp.getY(i) / H; const s = 1 + Math.exp(-Math.pow((y - 0.75) / 0.12, 2)) * 0.25; tp.setX(i, tp.getX(i) * s); tp.setZ(i, tp.getZ(i) * s); }
  trunk.computeVertexNormals();
  const parts: THREE.BufferGeometry[] = [];
  const n = 22;
  for (let i = 0; i < n; i++) {
    const g = card(2.4, 2.4);
    const yaw = rnd() * Math.PI * 2, pitch = -0.3 + rnd() * 1.6;
    g.translate(0, 0.9, 0);
    g.rotateX(pitch); g.rotateY(yaw);
    g.translate(0, H + 0.2, 0);
    parts.push(g);
  }
  // dead skirt of old leaves
  for (let i = 0; i < 6; i++) { const g = card(1.6, 1.8); g.rotateX(Math.PI - 0.4); g.rotateY(rnd() * 6.28); g.translate(0, H - 0.3, 0); parts.push(g); }
  const leaves = merge(parts); setNormalsFrom(leaves, new THREE.Vector3(0, H, 0), 0.7);
  return { trunk, leaves, leafTex: Tex.leaf('palmyrah'), trunkR: 0.4, trunkColor: '#5d4e40' };
}

export function buildBroadleaf(seed: number, kind: 'na' | 'kumbuk' | 'banyan' | 'bodhi', detail = 1, scale = 1): TreeGeo {
  const rnd = mulberry32(seed);
  const H = (kind === 'na' ? 13 : kind === 'kumbuk' ? 15 : kind === 'bodhi' ? 15 : 12) * (0.8 + rnd() * 0.4) * scale;
  const trunkR = (kind === 'banyan' || kind === 'bodhi' ? 0.7 : kind === 'kumbuk' ? 0.55 : 0.4) * scale;
  const branches: THREE.BufferGeometry[] = [];
  const crownY = H * (kind === 'na' ? 0.42 : 0.45);
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.4, 0), new THREE.Vector3((rnd() - 0.5) * 0.6, crownY * 0.5, (rnd() - 0.5) * 0.6), new THREE.Vector3((rnd() - 0.5) * 1.0, crownY, (rnd() - 0.5) * 1.0),
  ]);
  branches.push(tube(trunkCurve, 6, trunkR * 1.25, trunkR * 0.7, 8));
  // buttress roots / flare
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd();
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(Math.cos(a) * trunkR * 2.4, -0.3, Math.sin(a) * trunkR * 2.4), new THREE.Vector3(Math.cos(a) * trunkR * 0.9, 0.6, Math.sin(a) * trunkR * 0.9), new THREE.Vector3(0, 1.8, 0)]);
    branches.push(tube(c, 4, trunkR * 0.35, trunkR * 0.25, 5));
  }
  if (kind === 'banyan') {
    // aerial prop roots
    for (let i = 0; i < 7; i++) {
      const a = rnd() * 6.28, r = 2 + rnd() * 4;
      const g = new THREE.CylinderGeometry(0.06, 0.1, crownY + 1, 4); g.translate(Math.cos(a) * r, (crownY + 1) / 2 - 0.4, Math.sin(a) * r); branches.push(g);
    }
  }
  const top = trunkCurve.getPoint(1);
  const blobs: { c: THREE.Vector3; r: number }[] = [];
  const nb = kind === 'na' ? 5 : kind === 'bodhi' ? 9 : 7;
  const spread = (kind === 'na' ? 3.2 : kind === 'bodhi' ? 6.5 : 5.5) * scale;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rnd() * 0.8;
    const rr = i === 0 ? 0 : spread * (0.55 + rnd() * 0.45);
    const y = i === 0 ? H * 0.82 : crownY + (H - crownY) * (0.3 + rnd() * 0.45);
    const c = new THREE.Vector3(top.x + Math.cos(a) * rr, y, top.z + Math.sin(a) * rr);
    blobs.push({ c, r: (kind === 'na' ? 2.8 : kind === 'bodhi' ? 4.4 : 3.6) * scale * (0.75 + rnd() * 0.4) });
    if (i > 0) {
      const mid = new THREE.Vector3().lerpVectors(top, c, 0.5).add(new THREE.Vector3(0, 0.8, 0));
      branches.push(tube(new THREE.CatmullRomCurve3([top.clone().add(new THREE.Vector3(0, -0.5, 0)), mid, c.clone().add(new THREE.Vector3(0, -blobs[i].r * 0.4, 0))]), 5, trunkR * 0.5, trunkR * 0.15, 5));
    }
  }
  const leafParts: THREE.BufferGeometry[] = [];
  const cardsPer = Math.round((kind === 'bodhi' ? 46 : 30) * detail);
  for (const b of blobs) {
    const g: THREE.BufferGeometry[] = [];
    for (let i = 0; i < cardsPer; i++) {
      const s = (1.5 + rnd() * 1.1) * scale;
      const q = card(s, s, false);
      q.rotateX(rnd() * Math.PI); q.rotateY(rnd() * Math.PI * 2); q.rotateZ(rnd() * Math.PI);
      // place on an ellipsoid shell (denser at outer surface)
      const u = rnd() * Math.PI * 2, v = Math.acos(2 * rnd() - 1), rr = b.r * Math.pow(rnd(), 0.35);
      q.translate(b.c.x + Math.sin(v) * Math.cos(u) * rr, b.c.y + Math.cos(v) * rr * 0.62, b.c.z + Math.sin(v) * Math.sin(u) * rr);
      g.push(q);
    }
    const m = merge(g); setNormalsFrom(m, b.c.clone().add(new THREE.Vector3(0, -b.r * 0.3, 0)), 0.88); leafParts.push(m);
    // opaque inner core so canopies read as full volumes (uses the leaf texture's opaque centre)
    const core = new THREE.IcosahedronGeometry(b.r * 0.62, 1); core.scale(1, 0.62, 1);
    const cp = core.attributes.position as THREE.BufferAttribute, cuv = new Float32Array(cp.count * 2).fill(0.5);
    core.setAttribute('uv', new THREE.BufferAttribute(cuv, 2));
    core.translate(b.c.x, b.c.y, b.c.z); leafParts.push(core);
  }
  const leaves = merge(leafParts);
  // far LOD: a few large cards + low-poly core per blob, simple trunk
  const farParts: THREE.BufferGeometry[] = [];
  for (const b of blobs) {
    for (let i = 0; i < 7; i++) {
      const s2 = b.r * 1.3; const q = card(s2, s2, false);
      q.rotateX(rnd() * Math.PI); q.rotateY(rnd() * Math.PI * 2);
      q.translate(b.c.x + (rnd() - 0.5) * b.r, b.c.y + (rnd() - 0.5) * b.r * 0.5, b.c.z + (rnd() - 0.5) * b.r);
      farParts.push(q);
    }
    const f = merge(farParts.splice(farParts.length - 7, 7)); setNormalsFrom(f, b.c, 0.9); farParts.push(f);
    const core = new THREE.IcosahedronGeometry(b.r * 0.66, 0); core.scale(1, 0.62, 1);
    core.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(core.attributes.position.count * 2).fill(0.5), 2));
    core.translate(b.c.x, b.c.y, b.c.z); farParts.push(core);
  }
  const farTrunk = tube(trunkCurve, 3, trunkR * 1.25, trunkR * 0.7, 5);
  const leafTex = Tex.leaf(kind === 'bodhi' ? 'bodhi' : kind === 'na' ? 'na' : 'broad');
  return { trunk: merge(branches), leaves, farLeaves: merge(farParts), farTrunk, leafTex, trunkR: trunkR * 1.1, trunkColor: kind === 'kumbuk' ? '#9a9080' : kind === 'na' ? '#5a4636' : '#75685a' };
}

export function buildBanana(seed: number): TreeGeo {
  const rnd = mulberry32(seed);
  const H = 2.6 + rnd();
  const trunk = new THREE.CylinderGeometry(0.1, 0.16, H, 7); trunk.translate(0, H / 2, 0);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const len = 2.2 + rnd() * 0.6;
    const g = new THREE.PlaneGeometry(0.7, len, 1, 4); g.translate(0, len / 2, 0);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k), t = y / len; p.setXYZ(k, p.getX(k), y * 0.6 - t * t * len * 0.45, y * 0.75); }
    g.computeVertexNormals(); g.rotateY((i / 8) * Math.PI * 2 + rnd() * 0.4); g.translate(0, H - 0.1, 0); parts.push(g);
  }
  const leaves = merge(parts); setNormalsFrom(leaves, new THREE.Vector3(0, H, 0), 0.4);
  return { trunk, leaves, leafTex: Tex.leaf('banana'), trunkR: 0.15, trunkColor: '#7c8a4a' };
}

export function buildShrub(seed: number, flower?: string): TreeGeo {
  const rnd = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  const R = 0.9 + rnd() * 0.7;
  for (let i = 0; i < 16; i++) {
    const s = 0.9 + rnd() * 0.6; const q = card(s, s, false);
    q.rotateX(rnd() * Math.PI); q.rotateY(rnd() * Math.PI * 2);
    const a = rnd() * 6.28, r = rnd() * R; q.translate(Math.cos(a) * r, 0.4 + rnd() * R * 0.8, Math.sin(a) * r);
    parts.push(q);
  }
  const leaves = merge(parts); setNormalsFrom(leaves, new THREE.Vector3(0, 0.2, 0), 0.85);
  const trunk = new THREE.CylinderGeometry(0.03, 0.05, 0.6, 4); trunk.translate(0, 0.3, 0);
  return { trunk, leaves, leafTex: flower ? Tex.flower(flower) : Tex.leaf('broad'), trunkR: 0 };
}

// ---------- chunked instancing ----------
const CHUNK = 200;
const LOD_DIST = 110;
interface Instance { x: number; y: number; z: number; rot: number; s: number; }

export class InstancedSet {
  meshes: THREE.InstancedMesh[] = [];
  private lods: { near: THREE.InstancedMesh; far: THREE.InstancedMesh }[] = [];
  constructor(public group: THREE.Group) {}
  add(geo: THREE.BufferGeometry, mat: THREE.Material, inst: Instance[], castShadow: boolean, receive = true, farGeo?: THREE.BufferGeometry) {
    // bucket by chunk
    const buckets = new Map<string, Instance[]>();
    for (const i of inst) {
      const k = `${Math.floor(i.x / CHUNK)},${Math.floor(i.z / CHUNK)}`;
      let b = buckets.get(k); if (!b) { b = []; buckets.set(k, b); } b.push(i);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    const make = (g: THREE.BufferGeometry, list: Instance[], shadow: boolean) => {
      const im = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach((it, idx) => {
        e.set(0, it.rot, 0); q.setFromEuler(e); sc.setScalar(it.s); p.set(it.x, it.y, it.z);
        m4.compose(p, q, sc); im.setMatrixAt(idx, m4);
      });
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = shadow; im.receiveShadow = receive;
      im.computeBoundingSphere();
      this.group.add(im); this.meshes.push(im);
      return im;
    };
    for (const list of buckets.values()) {
      const near = make(geo, list, castShadow);
      if (farGeo) { const far = make(farGeo, list, false); far.visible = false; this.lods.push({ near, far }); }
    }
  }
  /** Distance culling + LOD switching per chunk (frustum culling is automatic). */
  cull(cam: THREE.Vector3, maxDist: number) {
    for (const m of this.meshes) {
      const bs = m.boundingSphere!;
      m.visible = bs.center.distanceTo(cam) - bs.radius < maxDist;
    }
    for (const l of this.lods) {
      if (!l.near.visible) { l.far.visible = false; continue; }
      const bs = l.near.boundingSphere!;
      // chunk-level LOD: whole chunk switches when its nearest point is beyond LOD_DIST
      const nearD = bs.center.distanceTo(cam) - bs.radius * 0.75;
      const useFar = nearD > LOD_DIST;
      l.near.visible = !useFar; l.far.visible = useFar;
    }
  }
}

export class Vegetation {
  group = new THREE.Group();
  set: InstancedSet;
  bodhi?: THREE.Group;
  private leafMats = new Map<string, THREE.MeshStandardMaterial>();
  private trunkMats = new Map<string, THREE.MeshStandardMaterial>();

  constructor(private hf: Heightfield, private col: CollisionWorld, private excl: Exclusions, private density: number) {
    this.set = new InstancedSet(this.group);
  }

  leafMat(tex: THREE.Texture, tint = '#ffffff', sway = 1.0): THREE.MeshStandardMaterial {
    const k = tex.uuid + tint + sway;
    let m = this.leafMats.get(k);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ map: tex, color: tint, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 });
      windify(m, sway, true); this.leafMats.set(k, m);
    }
    return m;
  }
  trunkMat(color: string, sway = 1.0): THREE.MeshStandardMaterial {
    const k = color + sway;
    let m = this.trunkMats.get(k);
    if (!m) { m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35), map: Tex.bark(), roughness: 0.95 }); windify(m, sway * 0.6, false); this.trunkMats.set(k, m); }
    return m;
  }

  private addType(t: TreeGeo, inst: Instance[], sway: number, shadow = true, leafTint = '#ffffff') {
    if (!inst.length) return;
    this.set.add(t.trunk, this.trunkMat(t.trunkColor ?? '#6b5a48', sway), inst, shadow, true, t.farTrunk);
    this.set.add(t.leaves, this.leafMat(t.leafTex, leafTint, sway), inst, shadow, true, t.farLeaves);
    if (t.trunkR > 0) for (const i of inst) this.col.cyl(i.x, i.z, t.trunkR * i.s, i.y - 1, i.y + 8);
  }

  build(detail: number) {
    const hf = this.hf, rnd = mulberry32(2024);
    // Variants of each type for visual variety
    const variants = {
      coconut: [0, 1, 2, 3].map((i) => buildCoconut(100 + i, detail)),
      palmyrah: [0, 1].map((i) => buildPalmyrah(200 + i)),
      areca: [0, 1].map((i) => buildAreca(300 + i)),
      na: [0, 1].map((i) => buildBroadleaf(400 + i, 'na', detail)),
      kumbuk: [0, 1].map((i) => buildBroadleaf(500 + i, 'kumbuk', detail)),
      banyan: [0].map((i) => buildBroadleaf(600 + i, 'banyan', detail)),
      banana: [0, 1].map((i) => buildBanana(700 + i)),
      shrub: [0, 1, 2].map((i) => buildShrub(800 + i)),
      ixora: [buildShrub(900, '#d8342c')],
      hibiscus: [buildShrub(901, '#e84a5f')],
    };
    type K = keyof typeof variants;
    const buckets: Record<string, Instance[]> = {};
    const push = (k: K, v: number, i: Instance) => { const key = k + v; (buckets[key] ??= []).push(i); };

    const ok = (x: number, z: number, pad: number) => {
      if (Math.hypot(x, z) > PLAY_RADIUS + 120) return false;
      if (hf.vegetationMask(x, z) < 0.6) return false;
      const y = hf.height(x, z);
      if (hf.waterLevel(x, z) > y - 0.3) return false;
      const n = hf.normal(x, z); if (n[1] < 0.8) return false;
      if (this.excl.blocked(x, z, pad)) return false;
      return true;
    };
    const spacing = 7.5 / Math.sqrt(this.density);
    const half = hf.size / 2 - 20;
    for (let z = -half; z < half; z += spacing) for (let x = -half; x < half; x += spacing) {
      const jx = x + (rnd() - 0.5) * spacing * 0.9, jz = z + (rnd() - 0.5) * spacing * 0.9;
      const fd = forestDensity(jx, jz), gd = gardenDensity(jx, jz);
      const r = rnd();
      const outer = Math.hypot(jx, jz) > PLAY_RADIUS;
      if (gd > 0.25 && r < gd * 0.55) {
        if (!ok(jx, jz, 3.5)) continue;
        const y = hf.height(jx, jz), t = rnd();
        const inst = { x: jx, y, z: jz, rot: rnd() * 6.28, s: 0.85 + rnd() * 0.3 };
        if (t < 0.45) push('coconut', Math.floor(rnd() * 4), inst);
        else if (t < 0.62) push('banana', Math.floor(rnd() * 2), inst);
        else if (t < 0.78) push('areca', Math.floor(rnd() * 2), inst);
        else if (t < 0.88) push('ixora', 0, inst);
        else push('shrub', Math.floor(rnd() * 3), inst);
        continue;
      }
      if (r < fd * (outer ? 1.2 : 0.95)) {
        if (!ok(jx, jz, 2.5)) continue;
        const y = hf.height(jx, jz), t = rnd();
        const inst = { x: jx, y, z: jz, rot: rnd() * 6.28, s: 0.8 + rnd() * 0.45 };
        const nearStream = hf.channelQuery(STREAM, jx, jz, 25) !== null;
        if (nearStream && t < 0.5) push('kumbuk', Math.floor(rnd() * 2), inst);   // Kumbuk lines dry-zone rivers
        else if (t < 0.38) push('na', Math.floor(rnd() * 2), inst);
        else if (t < 0.62) push('kumbuk', Math.floor(rnd() * 2), inst);
        else if (t < 0.68) push('banyan', 0, inst);
        else if (t < 0.76) push('palmyrah', Math.floor(rnd() * 2), inst);
        else push('shrub', Math.floor(rnd() * 3), { ...inst, s: 0.8 + rnd() * 0.8 });
        continue;
      }
      // sparse savanna trees/palmyrah in open land
      if (r > 0.985 && !outer) {
        if (!ok(jx, jz, 4)) continue;
        const y = hf.height(jx, jz);
        push(rnd() < 0.6 ? 'palmyrah' : 'na', 0, { x: jx, y, z: jz, rot: rnd() * 6.28, s: 0.9 + rnd() * 0.3 });
      } else if (r > 0.94 && !outer && ok(jx, jz, 1.5)) {
        push('shrub', Math.floor(rnd() * 3), { x: jx, y: hf.height(jx, jz), z: jz, rot: rnd() * 6.28, s: 0.7 + rnd() * 0.6 });
      }
    }
    for (const k of Object.keys(variants) as K[]) {
      variants[k].forEach((tg, vi) => {
        const inst = buckets[k + vi]; if (!inst) return;
        const sway = k === 'coconut' || k === 'areca' ? 1.4 : k === 'shrub' || k === 'ixora' || k === 'hibiscus' ? 0.5 : k === 'banana' ? 1.0 : 0.7;
        const tint = k === 'na' ? '#f2f6ea' : k === 'kumbuk' ? '#e8f0d8' : k === 'banyan' ? '#dfe8d0' : '#ffffff';
        this.addType(tg, inst, sway, k !== 'shrub', tint);
      });
    }
  }

  /** The sacred Bodhi tree (single hero tree). */
  buildBodhi(x: number, z: number, y: number) {
    const t = buildBroadleaf(77, 'bodhi', 1.3, 1.25);
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(t.trunk, this.trunkMat('#7c6e5e', 0.4)); trunk.castShadow = true;
    const leaves = new THREE.Mesh(t.leaves, this.leafMat(t.leafTex, '#ffffff', 0.4)); leaves.castShadow = true; leaves.receiveShadow = true;
    g.add(trunk, leaves); g.position.set(x, y, z);
    this.group.add(g);
    this.col.cyl(x, z, 1.1, y - 1, y + 10);
    this.bodhi = g;
    return g;
  }

  /** Paddy rice (mature golden plots and freshly flooded plots with seedlings). */
  buildRice(density: number) {
    const rnd = mulberry32(55);
    const tex = Tex.rice();
    const mature = new THREE.MeshStandardMaterial({ map: tex, color: '#f0e6b0', alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 });
    const young = new THREE.MeshStandardMaterial({ map: tex, color: '#c8f0a0', alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 });
    windify(mature, 3.5, false); windify(young, 3.5, false);
    const geo = (h: number) => { const a = card(1.3, h), b = card(1.3, h); b.rotateY(Math.PI / 2); const m = merge([a, b]); m.computeVertexNormals(); const n = m.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return m; };
    const gm = geo(1.0), gy = geo(0.45);
    const im: Instance[] = [], iy: Instance[] = [];
    const step = 1.05 / Math.sqrt(density);
    for (let c = 0; c < PADDY.cols; c++) for (let r = 0; r < PADDY.rows; r++) {
      const p = paddyPlot(c, r);
      const isYoung = (c + r * 2) % 3 === 0;
      for (let z = p.z0 + 1.2; z < p.z1 - 1.2; z += step) for (let x = p.x0 + 1.2; x < p.x1 - 1.2; x += step) {
        const jx = x + (rnd() - 0.5) * step * 0.5, jz = z + (rnd() - 0.5) * step * 0.5;
        if (this.excl.blocked(jx, jz, 0.5)) continue;
        const inst = { x: jx, y: p.h - 0.22, z: jz, rot: rnd() * 6.28, s: 0.85 + rnd() * 0.3 };
        (isYoung ? iy : im).push(inst);
      }
    }
    this.set.add(gm, mature, im, false);
    this.set.add(gy, young, iy, false);
  }

  /** Water lilies and lotus pads on the reservoir shallows and pond. */
  buildLilies() {
    const rnd = mulberry32(88);
    const pad = new THREE.CircleGeometry(0.45, 10, 0.3, Math.PI * 2 - 0.3); pad.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshStandardMaterial({ color: '#3f6e2c', roughness: 0.55, side: THREE.DoubleSide });
    const flower = merge([0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const c = new THREE.ConeGeometry(0.07, 0.22, 4, 1, true); c.translate(0, 0.11, 0); c.rotateZ(0.7); c.rotateY((i / 8) * Math.PI * 2); return c; }));
    const blue = new THREE.MeshStandardMaterial({ color: '#7d8ef0', roughness: 0.5, emissive: '#1a1e40', side: THREE.DoubleSide }); // Nil Manel (blue water lily)
    const pink = new THREE.MeshStandardMaterial({ color: '#f3a7c0', roughness: 0.5, emissive: '#3a1a22', side: THREE.DoubleSide }); // lotus
    const pads: Instance[] = [], fb: Instance[] = [], fp: Instance[] = [];
    const tryAdd = (x: number, z: number, level: number) => {
      const d = level - this.hf.height(x, z);
      if (d < 0.25 || d > 2.4) return;
      pads.push({ x, y: level + 0.02, z, rot: rnd() * 6.28, s: 0.7 + rnd() * 0.7 });
      if (rnd() < 0.18) (rnd() < 0.6 ? fb : fp).push({ x: x + 0.1, y: level + 0.02, z: z + 0.1, rot: rnd() * 6.28, s: 0.8 + rnd() * 0.4 });
    };
    for (let i = 0; i < 2600; i++) {
      const a = rnd() * Math.PI * 2, r = 0.75 + rnd() * 0.28;
      // clustered in a few lily bays
      const bay = Math.sin(a * 3 + 1) > 0.2;
      if (!bay) continue;
      tryAdd(RESERVOIR.x + Math.cos(a) * RESERVOIR.rx * r, RESERVOIR.z + Math.sin(a) * RESERVOIR.rz * r, RESERVOIR.level);
    }
    for (let i = 0; i < 60; i++) tryAdd(POND.x + (rnd() - 0.5) * (POND.w - 6), POND.z + (rnd() - 0.5) * (POND.d - 6), 6.2 - 0.9);
    this.set.add(pad, padMat, pads, false);
    this.set.add(flower, blue, fb, false);
    this.set.add(flower, pink, fp, false);
  }
}

// ---------- Grass that follows the camera (wrap-around field) ----------
export class GrassField {
  mesh: THREE.InstancedMesh;
  uniforms: Record<string, THREE.IUniform>;
  constructor(hf: Heightfield, heightTex: THREE.Texture, maskTex: THREE.Texture, count: number, private size = 70) {
    const a = card(0.9, 0.55), b = card(0.9, 0.55); b.rotateY(Math.PI / 2); const c = card(0.9, 0.55); c.rotateY(Math.PI / 4);
    const geo = merge([a, b, c]);
    const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    const mat = new THREE.MeshStandardMaterial({ map: Tex.grassBlade(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.95, color: '#e8f0c0' });
    this.uniforms = {
      uHeight: { value: heightTex }, uMask: { value: maskTex }, uHSize: { value: hf.n + 1 }, uWorld: { value: hf.size },
      uCenter: { value: new THREE.Vector2() }, uSize: { value: size }, uWindTime: windUniforms.uWindTime,
    };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform sampler2D uHeight; uniform sampler2D uMask; uniform float uHSize; uniform float uWorld; uniform vec2 uCenter; uniform float uSize; uniform float uWindTime;
varying float vFade;
float tH(vec2 xz){ vec2 g=(xz+uWorld*0.5)/uWorld*(uHSize-1.0); vec2 i=floor(g), f=g-i;
  float a=texture2D(uHeight,(i+vec2(0.5,0.5))/uHSize).r, b=texture2D(uHeight,(i+vec2(1.5,0.5))/uHSize).r;
  float c=texture2D(uHeight,(i+vec2(0.5,1.5))/uHSize).r, d=texture2D(uHeight,(i+vec2(1.5,1.5))/uHSize).r;
  if (f.x + f.y <= 1.0) return a + (b-a)*f.x + (c-a)*f.y; return d + (c-d)*(1.0-f.x) + (b-d)*(1.0-f.y); }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  vec3 ioff = instanceMatrix[3].xyz;
  vec2 wp = uCenter + mod(ioff.xz - uCenter + uSize*0.5, uSize) - uSize*0.5;
  float m = texture2D(uMask, (wp + uWorld*0.5)/uWorld).r;
  float dist = distance(wp, uCenter);
  vFade = 1.0 - smoothstep(uSize*0.32, uSize*0.5, dist);
  float s = smoothstep(0.35, 0.75, m) * vFade * (0.7 + fract(ioff.y*13.7)*0.6);
  mat3 rot = mat3(instanceMatrix);
  transformed = rot * transformed * s;
  float sway = sin(uWindTime*2.0 + wp.x*0.3 + wp.y*0.2) * 0.12 * transformed.y;
  transformed.x += sway; transformed.z += sway*0.5;
  transformed += vec3(wp.x, tH(wp) - 0.03, wp.y);`)
        .replace('#include <project_vertex>', `vec4 mvPosition = viewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;`)
        .replace('#include <worldpos_vertex>', `vec4 worldPosition = vec4(transformed, 1.0);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.16;');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    const rnd = mulberry32(5);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      m4.makeRotationY(rnd() * Math.PI * 2);
      m4.setPosition(rnd() * size, rnd(), rnd() * size);
      this.mesh.setMatrixAt(i, m4);
    }
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
  }
  update(cam: THREE.Vector3) { (this.uniforms.uCenter.value as THREE.Vector2).set(cam.x, cam.z); }
}

/** CPU-side grass mask (vegetation suitability + exclusions), as a texture. */
export function buildGrassMask(hf: Heightfield, excl: Exclusions, res = 512): THREE.DataTexture {
  const data = new Uint8Array(res * res);
  const half = hf.size / 2;
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const x = -half + ((i + 0.5) / res) * hf.size, z = -half + ((j + 0.5) / res) * hf.size;
    let m = hf.vegetationMask(x, z);
    const y = hf.height(x, z);
    if (hf.waterLevel(x, z) > y - 0.05) m = 0;
    if (m > 0 && excl.blocked(x, z, 0.5)) m = 0;
    const nn = hf.normal(x, z); m *= smoothstep(0.7, 0.85, nn[1]);
    data[j * res + i] = clamp(m, 0, 1) * 255;
  }
  const t = new THREE.DataTexture(data, res, res, THREE.RedFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
