// Shared building kit: materials, geometry helpers and a static batcher that
// merges meshes per material per region (few draw calls, frustum-cullable).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Tex } from '../../render/textures';
import { CollisionWorld, Collider } from '../../physics/Collision';
import { Exclusions } from '../Biomes';
import { Heightfield } from '../Heightfield';

export type MatKey = 'plaster' | 'plasterWarm' | 'brick' | 'granite' | 'paving' | 'roofTile' | 'thatch' | 'cadjan' | 'wood' | 'darkWood' | 'clay' | 'gold' | 'redCloth' | 'whiteCloth' | 'terracotta' | 'lamp' | 'statue' | 'dirt' | 'earth' | 'rock' | 'leafGreen' | 'saffron';

let MATS: Record<MatKey, THREE.Material> | null = null;
export function materials(): Record<MatKey, THREE.Material> {
  if (MATS) return MATS;
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });
  MATS = {
    plaster: std({ map: Tex.plaster(), color: '#ffffff', roughness: 0.78 }),
    plasterWarm: std({ map: Tex.plaster(), color: '#f1e3c8', roughness: 0.8 }),
    brick: std({ map: Tex.brick(), color: '#ffffff' }),
    granite: std({ map: Tex.granite(), color: '#f2ece2', roughness: 0.78 }),
    paving: std({ map: Tex.paving(), color: '#ffffff', roughness: 0.8 }),
    roofTile: std({ map: Tex.roofTile(), color: '#ffffff', roughness: 0.72, side: THREE.DoubleSide }),
    thatch: std({ map: Tex.thatch(), color: '#ffffff', roughness: 0.95, side: THREE.DoubleSide }),
    cadjan: std({ map: Tex.cadjan(), color: '#ffffff', roughness: 0.95, side: THREE.DoubleSide }),
    wood: std({ map: Tex.wood(), color: '#ffffff', roughness: 0.75 }),
    darkWood: std({ map: Tex.wood(), color: '#b09078', roughness: 0.75 }),
    clay: std({ map: Tex.clay(), color: '#ffffff', roughness: 0.92 }),
    gold: std({ color: '#e0b04c', metalness: 0.85, roughness: 0.28, emissive: '#3a2604' }),
    redCloth: std({ color: '#9c2f22', roughness: 0.9, side: THREE.DoubleSide }),
    whiteCloth: std({ color: '#f2ece0', roughness: 0.9, side: THREE.DoubleSide }),
    terracotta: std({ color: '#a4573a', roughness: 0.85 }),
    lamp: std({ color: '#ffd27a', emissive: '#ffae3a', emissiveIntensity: 2.2, roughness: 0.5 }),
    statue: std({ map: Tex.granite(), color: '#e8e0d2', roughness: 0.6 }),
    dirt: std({ map: Tex.dirt(), color: '#ffffff' }),
    earth: std({ map: Tex.grass(), color: '#d8d0a0' }),
    rock: std({ map: Tex.rock(), color: '#d8d0c4', roughness: 0.9 }),
    leafGreen: std({ color: '#4c7a30', roughness: 0.8 }),
    saffron: std({ color: '#c8742a', roughness: 0.9 }),
  };
  return MATS;
}

/** Box with world-scaled UVs (so textures don't stretch). */
export function boxUV(w: number, h: number, d: number, tile = 2): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (ny > 0.5) uv.setXY(i, x / tile, z / tile);
    else if (nx > 0.5) uv.setXY(i, z / tile, y / tile);
    else uv.setXY(i, x / tile, y / tile);
  }
  return g;
}
export function cylUV(rt: number, rb: number, h: number, seg = 16, tile = 2, open = false): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
  const uv = g.attributes.uv;
  const circ = Math.PI * 2 * Math.max(rt, rb);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ / tile, uv.getY(i) * h / tile);
  return g;
}
export function latheUV(pts: [number, number][], seg = 32, tile = 3): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  // arc-length v coordinate
  const uv = g.attributes.uv;
  let L = 0; const lens = [0];
  for (let i = 1; i < pts.length; i++) { L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); lens.push(L); }
  const maxR = Math.max(...pts.map((p) => p[0]));
  for (let i = 0; i < uv.count; i++) {
    const row = i % pts.length; // LatheGeometry orders by segment then point
    uv.setXY(i, uv.getX(i) * Math.PI * 2 * maxR / tile, lens[row] / tile);
  }
  g.computeVertexNormals();
  return g;
}

/** Hipped roof: rectangle w x d at eave, rising h to a ridge (or point when ridge=0). */
export function hipRoof(w: number, d: number, h: number, ridge: number, overhang = 0.6, thickness = 0.12): THREE.BufferGeometry {
  const W = w / 2 + overhang, D = d / 2 + overhang, R = ridge / 2;
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], e: number[]) => { pos.push(...a, ...b, ...c, ...a, ...c, ...e); };
  const tri = (a: number[], b: number[], c: number[]) => { pos.push(...a, ...b, ...c); };
  const A = [-W, 0, D], B = [W, 0, D], C = [W, 0, -D], E = [-W, 0, -D];
  const r1 = [-R, h, 0], r2 = [R, h, 0];
  quad(A, B, r2, r1); quad(C, E, r1, r2); tri(B, C, r2); tri(E, A, r1);
  const off = -thickness;
  const a2 = [A[0], off, A[2]], b2 = [B[0], off, B[2]], c2 = [C[0], off, C[2]], e2 = [E[0], off, E[2]];
  // fascia
  quad(a2, b2, B, A); quad(b2, c2, C, B); quad(c2, e2, E, C); quad(e2, a2, A, E);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // UVs: project along slope
  const uv: number[] = [];
  for (let i = 0; i < pos.length; i += 3) uv.push((pos[i] + pos[i + 2] * 0.3) / 2.2, (Math.abs(pos[i + 2]) + pos[i + 1] * 1.4) / 2.2);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Front half of an elephant (as on the Ruwanwelisaya elephant wall / reliefs). */
export function elephantFrontGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const s = (g: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
    g.scale(sx, sy, sz); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); parts.push(g.index ? g.toNonIndexed() : g);
  };
  // shoulders / chest block emerging from the wall
  s(new THREE.SphereGeometry(0.8, 10, 7), 0, 1.25, -0.15, 1.0, 0.95, 0.75);
  // head with the twin domes of the Asian elephant's forehead
  s(new THREE.SphereGeometry(0.55, 10, 8), 0, 1.75, 0.35, 0.95, 0.9, 0.8);
  for (const sx of [-1, 1]) s(new THREE.SphereGeometry(0.28, 7, 5), sx * 0.2, 2.12, 0.3, 1, 0.9, 1);
  // ears: flat fans against the sides of the head
  for (const sx of [-1, 1]) s(new THREE.SphereGeometry(0.5, 8, 6), sx * 0.55, 1.7, 0.15, 0.14, 1.0, 0.8, 0, sx * 0.35, 0);
  // trunk: tapering segments curving down to the ground and slightly forward
  const pts = [new THREE.Vector3(0, 1.6, 0.72), new THREE.Vector3(0, 1.15, 0.95), new THREE.Vector3(0, 0.6, 1.0), new THREE.Vector3(0, 0.2, 0.9), new THREE.Vector3(0, 0.08, 1.05)];
  const curve = new THREE.CatmullRomCurve3(pts);
  const tube = new THREE.TubeGeometry(curve, 8, 1, 6, false);
  const tp = tube.attributes.position as THREE.BufferAttribute;
  const cps = curve.getSpacedPoints(8);
  for (let i = 0; i <= 8; i++) { const r = 0.2 - (i / 8) * 0.12; for (let j = 0; j <= 6; j++) { const k = i * 7 + j; const c = cps[i]; tp.setXYZ(k, c.x + (tp.getX(k) - c.x) * r, c.y + (tp.getY(k) - c.y) * r, c.z + (tp.getZ(k) - c.z) * r); } }
  tube.computeVertexNormals(); parts.push(tube.toNonIndexed());
  // forelegs: thick pillars with toenails
  for (const sx of [-1, 1]) {
    s(new THREE.CylinderGeometry(0.22, 0.26, 1.15, 8), sx * 0.42, 0.58, 0.2);
    s(new THREE.CylinderGeometry(0.29, 0.29, 0.12, 8), sx * 0.42, 0.06, 0.22);
    // small tusks
    s(new THREE.ConeGeometry(0.05, 0.45, 4), sx * 0.2, 1.42, 0.8, 1, 1, 1, -2.1, 0, 0);
  }
  return mergeGeometries(parts, false)!;
}

/** Replace zero-length / NaN normals (from degenerate triangles at lathe tips) with +Y. */
export function fixNormals(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.attributes.normal as THREE.BufferAttribute | undefined;
  if (!n) return g;
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i), l = Math.hypot(x, y, z);
    if (!(l > 1e-6) || !isFinite(l)) n.setXYZ(i, 0, 1, 0);
    else if (Math.abs(l - 1) > 1e-3) n.setXYZ(i, x / l, y / l, z / l);
  }
  return g;
}

/** Merge every static loose mesh under `group` by material (drastically fewer draw calls).
 *  Objects flagged with userData.dynamic (animated), lights, sprites and instanced meshes are kept. */
export function mergeStatic(group: THREE.Object3D) {
  group.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const removable: THREE.Object3D[] = [];
  const isPlain = (o: THREE.Object3D): boolean => {
    if (o.userData.dynamic || o.userData.batched) return false;
    if ((o as THREE.Light).isLight || (o as THREE.Sprite).isSprite || (o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.Points).isPoints) return false;
    if ((o as THREE.Mesh).isMesh && Array.isArray((o as THREE.Mesh).material)) return false;
    return o.children.every(isPlain);
  };
  for (const child of group.children) {
    if (!isPlain(child)) continue;
    let any = false;
    child.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
      fixNormals(g);
      const mat = m.material as THREE.Material;
      let arr = byMat.get(mat); if (!arr) { arr = []; byMat.set(mat, arr); } arr.push(g);
      any = true;
    });
    if (any) removable.push(child);
  }
  for (const r of removable) group.remove(r);
  for (const [mat, list] of byMat) {
    const g = mergeGeometries(list, false); if (!g) continue;
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
}

export interface BatchItem { geo: THREE.BufferGeometry; mat: MatKey; }

export class StaticBatcher {
  private buckets = new Map<string, THREE.BufferGeometry[]>();
  constructor(public world: CollisionWorld, public excl: Exclusions, public hf: Heightfield) {}

  add(geo: THREE.BufferGeometry, mat: MatKey, m: THREE.Matrix4, region = 'default', castShadow = true) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    fixNormals(g);
    const key = `${region}|${mat}|${castShadow ? 1 : 0}`;
    let arr = this.buckets.get(key); if (!arr) { arr = []; this.buckets.set(key, arr); }
    arr.push(g);
  }

  /** Place geo at position/rotation (yaw) with optional collider. */
  put(geo: THREE.BufferGeometry, mat: MatKey, x: number, y: number, z: number, rotY = 0, region = 'default', opts: { rx?: number; rz?: number; scale?: number | [number, number, number]; shadow?: boolean } = {}) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(opts.rx ?? 0, rotY, opts.rz ?? 0, 'YXZ'));
    const sc = typeof opts.scale === 'number' ? new THREE.Vector3().setScalar(opts.scale) : opts.scale ? new THREE.Vector3(...opts.scale) : new THREE.Vector3(1, 1, 1);
    m.compose(new THREE.Vector3(x, y, z), q, sc);
    this.add(geo, mat, m, region, opts.shadow ?? true);
  }

  /** Solid box with collider; y = bottom. */
  block(mat: MatKey, x: number, y: number, z: number, w: number, h: number, d: number, rotY = 0, region = 'default', opts: { collide?: boolean; walkable?: boolean; surface?: Collider['surface']; tile?: number; shadow?: boolean } = {}) {
    this.put(boxUV(w, h, d, opts.tile ?? 2), mat, x, y + h / 2, z, rotY, region, { shadow: opts.shadow });
    if (opts.collide !== false) return this.world.box(x, z, w / 2, d / 2, rotY, y, y + h, { walkable: opts.walkable ?? true, surface: opts.surface ?? 'stone' });
    return null;
  }

  /** Flight of steps rising along local +Z (towards rotY direction): from y0 to y1. */
  steps(mat: MatKey, x: number, z: number, y0: number, y1: number, width: number, rotY: number, region = 'default', riser = 0.3, tread = 0.42) {
    const n = Math.max(1, Math.round((y1 - y0) / riser));
    const rh = (y1 - y0) / n;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    for (let i = 0; i < n; i++) {
      // step i occupies local z from i*tread.. (n)*tread (stacked, so each is a solid block)
      const depth = (n - i) * tread;
      const lz = i * tread + depth / 2;
      const wx = x + s * lz, wz = z + c * lz;
      const by = y0 + i * rh;
      this.put(boxUV(width, rh, depth, 1.5), mat, wx, by + rh / 2, wz, rotY, region);
      this.world.box(wx, wz, width / 2, depth / 2, rotY, by, by + rh, { surface: 'stone' });
    }
    return n * tread;
  }

  build(parent: THREE.Object3D) {
    const M = materials();
    for (const [key, arr] of this.buckets) {
      const [, mat, sh] = key.split('|');
      const geo = mergeGeometries(arr, false);
      if (!geo) continue;
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, M[mat as MatKey]);
      mesh.castShadow = sh === '1'; mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.userData.batched = true;
      parent.add(mesh);
      arr.forEach((g) => g.dispose());
    }
    this.buckets.clear();
  }
}

/** Painted Brahmi-style inscription texture (decorative, not a real text). */
export function inscriptionTexture(): THREE.Texture {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 384;
  const g = cv.getContext('2d')!;
  const img = Tex.granite().image as HTMLCanvasElement;
  g.drawImage(img, 0, 0, 256, 384);
  g.strokeStyle = 'rgba(40,34,28,0.85)'; g.lineWidth = 3; g.lineCap = 'round';
  let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 9; row++) for (let col = 0; col < 7; col++) {
    const x = 24 + col * 31, y = 36 + row * 38;
    g.beginPath();
    const t = Math.floor(r() * 6);
    if (t === 0) { g.moveTo(x, y); g.lineTo(x, y + 20); g.moveTo(x - 8, y + 10); g.lineTo(x + 8, y + 10); }
    else if (t === 1) { g.arc(x, y + 10, 8, 0, Math.PI * 2); }
    else if (t === 2) { g.moveTo(x - 8, y + 20); g.lineTo(x, y); g.lineTo(x + 8, y + 20); }
    else if (t === 3) { g.moveTo(x - 8, y); g.lineTo(x + 8, y); g.lineTo(x + 8, y + 20); g.moveTo(x - 8, y); g.lineTo(x - 8, y + 20); }
    else if (t === 4) { g.moveTo(x, y); g.lineTo(x, y + 20); g.arc(x + 5, y + 10, 5, Math.PI, Math.PI * 3); }
    else { g.moveTo(x - 8, y + 20); g.lineTo(x - 8, y); g.lineTo(x + 8, y + 10); g.lineTo(x - 8, y + 20); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
