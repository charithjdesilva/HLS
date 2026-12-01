// Sculpted character anatomy: skeleton proportions, SDF primitive bodies,
// detailed heads (nose, lips, brow, eye sockets) and hands with fingers.
// Meshes are generated once per body type and cached; skin weights come from
// the primitive each vertex lies closest to (soft-max over distances).
import * as THREE from 'three';
import { Prim, V3, makeField, surfaceNets, primDist, Field } from './sdf';

export const ARM_A = 0.42; // A-pose arm angle used for the bind pose (radians)

export interface BoneDef { name: string; parent: string | null; pos: V3; rot?: V3; }

export interface BodyType { female: boolean; build: number; }

export function skeletonFor(t: BodyType): BoneDef[] {
  const f = t.female, b = t.build;
  const sh = f ? 0.068 : 0.075, ua = (f ? 0.104 : 0.116) * (0.96 + b * 0.04), tx = f ? 0.098 : 0.096;
  return [
    { name: 'hips', parent: null, pos: [0, 0.95, 0] },
    { name: 'spine', parent: 'hips', pos: [0, 0.11, 0] },
    { name: 'chest', parent: 'spine', pos: [0, 0.2, 0] },
    { name: 'neck', parent: 'chest', pos: [0, 0.22, 0] },
    { name: 'head', parent: 'neck', pos: [0, 0.09, 0] },
    { name: 'shoulderL', parent: 'chest', pos: [sh, 0.17, 0] },
    { name: 'upperArmL', parent: 'shoulderL', pos: [ua, 0, 0], rot: [0, 0, ARM_A] },
    { name: 'foreArmL', parent: 'upperArmL', pos: [0, -0.285, 0] },
    { name: 'handL', parent: 'foreArmL', pos: [0, -0.255, 0] },
    { name: 'shoulderR', parent: 'chest', pos: [-sh, 0.17, 0] },
    { name: 'upperArmR', parent: 'shoulderR', pos: [-ua, 0, 0], rot: [0, 0, -ARM_A] },
    { name: 'foreArmR', parent: 'upperArmR', pos: [0, -0.285, 0] },
    { name: 'handR', parent: 'foreArmR', pos: [0, -0.255, 0] },
    { name: 'thighL', parent: 'hips', pos: [tx, -0.045, 0] },
    { name: 'shinL', parent: 'thighL', pos: [0, -0.43, 0] },
    { name: 'footL', parent: 'shinL', pos: [0, -0.405, 0] },
    { name: 'thighR', parent: 'hips', pos: [-tx, -0.045, 0] },
    { name: 'shinR', parent: 'thighR', pos: [0, -0.43, 0] },
    { name: 'footR', parent: 'shinR', pos: [0, -0.405, 0] },
  ];
}

/** World-space bind positions + rotations (rig space). */
export function bindPose(defs: BoneDef[]) {
  const m = new Map<string, THREE.Matrix4>();
  for (const d of defs) {
    const local = new THREE.Matrix4().compose(new THREE.Vector3(...d.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(d.rot ?? [0, 0, 0]))), new THREE.Vector3(1, 1, 1));
    m.set(d.name, d.parent ? new THREE.Matrix4().multiplyMatrices(m.get(d.parent)!, local) : local);
  }
  const P = (n: string): V3 => { const v = new THREE.Vector3().setFromMatrixPosition(m.get(n)!); return [v.x, v.y, v.z]; };
  return { matrices: m, P };
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Torso + limbs primitive set (no head / hands). Groups let garments wrap only parts. */
export function bodyPrims(t: BodyType, P: (n: string) => V3) {
  const f = t.female, B = t.build;
  const torso: Prim[] = [], arms: Prim[] = [], legs: Prim[] = [];
  const w = (v: number) => v * B;
  torso.push({ kind: 'ell', a: [0, 0.945, -0.008], radii: [w(f ? 0.17 : 0.155), 0.115, w(f ? 0.112 : 0.105)], r1: 0, bone: 'hips', k: 0.03 });
  for (const s of [-1, 1]) torso.push({ kind: 'ell', a: [s * (f ? 0.066 : 0.062), 0.895, -0.055], radii: [w(f ? 0.085 : 0.077), f ? 0.095 : 0.088, w(f ? 0.08 : 0.07)], r1: 0, bone: 'hips', k: 0.03 });
  torso.push({ kind: 'ell', a: [0, 1.075, 0.01], radii: [w(f ? 0.122 : 0.136), 0.135, w(0.096)], r1: 0, bone: 'spine', k: 0.045 });
  torso.push({ kind: 'ell', a: [0, 1.285, -0.006], radii: [w(f ? 0.142 : 0.158), 0.168, w(f ? 0.1 : 0.106)], r1: 0, bone: 'chest', k: 0.045 });
  for (const s of [-1, 1]) {
    if (f) torso.push({ kind: 'ell', a: [s * 0.068, 1.305, 0.058], radii: [0.058, 0.058, 0.05], r1: 0, bone: 'chest', k: 0.03 });
    else torso.push({ kind: 'ell', a: [s * 0.066, 1.335, 0.055], radii: [w(0.07), 0.06, 0.04], r1: 0, bone: 'chest', k: 0.03 });
  }
  torso.push({ kind: 'cone', a: [-0.1 * B, 1.44, -0.028], b: [0.1 * B, 1.44, -0.028], r1: f ? 0.042 : 0.05, r2: f ? 0.042 : 0.05, bone: 'chest', k: 0.045 });
  torso.push({ kind: 'cone', a: [0, 1.455, -0.012], b: [0, 1.6, 0.006], r1: f ? 0.05 : 0.057, r2: f ? 0.042 : 0.048, bone: 'neck', k: 0.035 });
  for (const s of [-1, 1]) {
    const side = s > 0 ? 'L' : 'R';
    const S = P(`upperArm${side}`), E = P(`foreArm${side}`), W = P(`hand${side}`);
    arms.push({ kind: 'sph', a: add(S, [-s * 0.008, -0.012, 0]), r1: f ? 0.05 : w(0.06), bone: `upperArm${side}`, k: 0.035 });
    arms.push({ kind: 'cone', a: S, b: E, r1: f ? 0.042 : w(0.05), r2: f ? 0.032 : 0.037, bone: `upperArm${side}`, k: 0.02 });
    arms.push({ kind: 'cone', a: mix(S, E, 0.3), b: mix(S, E, 0.75), r1: f ? 0.036 : w(0.046), r2: f ? 0.032 : w(0.042), bone: `upperArm${side}`, k: 0.03 }); // biceps
    arms.push({ kind: 'cone', a: E, b: W, r1: f ? 0.034 : 0.04, r2: f ? 0.024 : 0.027, bone: `foreArm${side}`, k: 0.015 });
    arms.push({ kind: 'cone', a: mix(E, W, 0.08), b: mix(E, W, 0.5), r1: f ? 0.034 : w(0.042), r2: f ? 0.029 : 0.034, bone: `foreArm${side}`, k: 0.02 });
    const H = P(`thigh${side}`), K = P(`shin${side}`), A = P(`foot${side}`);
    legs.push({ kind: 'cone', a: add(H, [s * 0.004, 0.02, -0.004]), b: K, r1: w(f ? 0.088 : 0.084), r2: 0.052, bone: `thigh${side}`, k: 0.012 });
    legs.push({ kind: 'cone', a: K, b: add(A, [0, 0.01, -0.012]), r1: 0.052, r2: 0.03, bone: `shin${side}`, k: 0.02 });
    legs.push({ kind: 'ell', a: [K[0], 0.36, -0.024], radii: [w(0.046), 0.088, w(0.048)], r1: 0, bone: `shin${side}`, k: 0.03 });
    legs.push({ kind: 'sph', a: add(A, [0, 0.0, -0.006]), r1: 0.034, bone: `foot${side}`, k: 0.02 });
    legs.push({ kind: 'cone', a: [A[0], 0.04, -0.045], b: [A[0] + s * 0.006, 0.026, 0.152], r1: 0.04, r2: 0.03, bone: `foot${side}`, k: 0.025, flatBelow: 0.002 });
  }
  return { torso, arms, legs, all: [...torso, ...arms, ...legs] };
}

export function headPrims(f: boolean): Prim[] {
  const p: Prim[] = [];
  p.push({ kind: 'cone', a: [0, 1.5, -0.014], b: [0, 1.6, -0.004], r1: f ? 0.046 : 0.052, r2: f ? 0.043 : 0.048, bone: 'neck', k: 0.02 });
  p.push({ kind: 'ell', a: [0, 1.683, -0.012], radii: f ? [0.077, 0.094, 0.093] : [0.081, 0.098, 0.097], r1: 0, bone: 'head', k: 0.03 });
  p.push({ kind: 'ell', a: [0, 1.646, 0.027], radii: f ? [0.064, 0.068, 0.069] : [0.068, 0.071, 0.072], r1: 0, bone: 'head', k: 0.03 });
  p.push({ kind: 'cone', a: [0, 1.614, 0.02], b: [0, 1.578, 0.058], r1: f ? 0.045 : 0.05, r2: f ? 0.017 : 0.021, bone: 'head', k: 0.026 });
  for (const s of [-1, 1]) {
    p.push({ kind: 'sph', a: [s * 0.043, 1.645, 0.057], r1: 0.022, bone: 'head', k: 0.02 });
    p.push({ kind: 'ell', a: [s * 0.081, 1.656, -0.012], radii: [0.011, 0.027, 0.017], r1: 0, bone: 'head', k: 0.006 });
  }
  p.push({ kind: 'cone', a: [-0.047, 1.694, 0.074], b: [0.047, 1.694, 0.074], r1: f ? 0.008 : 0.011, r2: f ? 0.008 : 0.011, bone: 'head', k: 0.016 });
  p.push({ kind: 'cone', a: [0, 1.684, 0.082], b: [0, 1.645, 0.098], r1: 0.007, r2: f ? 0.01 : 0.012, bone: 'head', k: 0.01 });
  p.push({ kind: 'sph', a: [0, 1.639, 0.099], r1: f ? 0.0105 : 0.012, bone: 'head', k: 0.008 });
  for (const s of [-1, 1]) p.push({ kind: 'sph', a: [s * 0.012, 1.635, 0.091], r1: 0.0085, bone: 'head', k: 0.006 });
  p.push({ kind: 'cone', a: [-0.017, 1.608, 0.077], b: [0.017, 1.608, 0.077], r1: f ? 0.0058 : 0.0056, r2: f ? 0.0058 : 0.0056, bone: 'head', k: 0.007 });
  p.push({ kind: 'cone', a: [-0.014, 1.597, 0.0745], b: [0.014, 1.597, 0.0745], r1: f ? 0.0066 : 0.006, r2: f ? 0.0066 : 0.006, bone: 'head', k: 0.007 });
  p.push({ kind: 'cone', a: [-0.017, 1.6025, 0.084], b: [0.017, 1.6025, 0.084], r1: 0.0011, r2: 0.0011, bone: 'head', k: 0.0012, sub: true });
  for (const s of [-1, 1]) p.push({ kind: 'ell', a: [s * 0.031, 1.667, 0.09], radii: [0.0175, 0.0125, 0.016], r1: 0, bone: 'head', k: 0.007, sub: true });
  return p;
}

/** Hand in a local frame: wrist at origin, fingers along -Y, palm facing -X·side, thumb towards +Z. */
function handPrims(side: number, f: boolean): Prim[] {
  const s = f ? 0.9 : 1;
  const p: Prim[] = [];
  const X = (x: number) => x * side;
  p.push({ kind: 'ell', a: [0, -0.048 * s, 0.002], radii: [0.016 * s, 0.045 * s, 0.04 * s], r1: 0, bone: 'hand', k: 0.012 });
  p.push({ kind: 'cone', a: [0, 0.012, 0], b: [0, -0.02, 0], r1: 0.026 * s, r2: 0.022 * s, bone: 'wrist', k: 0.015 });
  const fingers: [number, number][] = [[0.026, 0.044], [0.009, 0.05], [-0.008, 0.047], [-0.024, 0.038]];
  for (const [z, l] of fingers) {
    const k0: V3 = [0, -0.09 * s, z * s], k1: V3 = [X(-0.006), -0.09 * s - l * 0.55 * s, z * s], k2: V3 = [X(-0.018), -0.09 * s - l * s, z * s * 0.95];
    p.push({ kind: 'cone', a: k0, b: k1, r1: 0.0088 * s, r2: 0.0082 * s, bone: 'hand', k: 0.006 });
    p.push({ kind: 'cone', a: k1, b: k2, r1: 0.008 * s, r2: 0.0066 * s, bone: 'hand', k: 0.005 });
  }
  p.push({ kind: 'cone', a: [X(-0.004), -0.028 * s, 0.026 * s], b: [X(-0.016), -0.062 * s, 0.046 * s], r1: 0.012 * s, r2: 0.0095 * s, bone: 'hand', k: 0.01 });
  p.push({ kind: 'cone', a: [X(-0.016), -0.062 * s, 0.046 * s], b: [X(-0.024), -0.083 * s, 0.05 * s], r1: 0.0092 * s, r2: 0.0078 * s, bone: 'hand', k: 0.006 });
  return p;
}

// ------------------------------------------------------------------------------------
export interface SkinnedGeo { pos: Float32Array; nrm: Float32Array; col: Float32Array; idx: number[]; si: Uint16Array; sw: Float32Array; }

/** Soft-max skin weights from primitive distances. */
export function weightsFromPrims(prims: Prim[], boneIndex: (n: string) => number, x: number, y: number, z: number, K = 110): [number[], number[]] {
  const acc = new Map<string, number>();
  let dmin = 1e9;
  const ds: number[] = [];
  for (const p of prims) { if (p.sub) { ds.push(1e9); continue; } const d = primDist(p, x, y, z); ds.push(d); if (d < dmin) dmin = d; }
  prims.forEach((p, i) => { if (p.sub) return; const w = Math.exp(-(ds[i] - dmin) * K); if (w < 1e-4) return; acc.set(p.bone, (acc.get(p.bone) ?? 0) + w); });
  const arr = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const tot = arr.reduce((s, e) => s + e[1], 0) || 1;
  const si = [0, 0, 0, 0], sw = [0, 0, 0, 0];
  arr.forEach(([b, w], i) => { si[i] = boneIndex(b); sw[i] = w / tot; });
  return [si, sw];
}

function orient(pos: Float32Array, nrm: Float32Array, idx: number[]) {
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * (nrm[a] + nrm[b] + nrm[c]) + ny * (nrm[a + 1] + nrm[b + 1] + nrm[c + 1]) + nz * (nrm[a + 2] + nrm[b + 2] + nrm[c + 2]) < 0) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp; }
  }
}

export interface MeshJob { field: Field; min: V3; max: V3; step: number; weights: (x: number, y: number, z: number) => [number[], number[]]; color?: (x: number, y: number, z: number) => V3; keep?: (x: number, y: number, z: number) => boolean; transform?: THREE.Matrix4; }

export function meshJob(j: MeshJob): SkinnedGeo {
  const r = surfaceNets(j.field, j.min, j.max, j.step);
  let idx = r.idx;
  orient(r.pos, r.nrm, idx);
  if (j.keep) {
    const k = j.keep, p = r.pos, out: number[] = [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      if (k(p[a], p[a + 1], p[a + 2]) || k(p[b], p[b + 1], p[b + 2]) || k(p[c], p[c + 1], p[c + 2])) out.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    idx = out;
  }
  const n = r.pos.length / 3;
  const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const v = new THREE.Vector3(), nv = new THREE.Vector3();
  const nm = j.transform ? new THREE.Matrix3().getNormalMatrix(j.transform) : null;
  for (let i = 0; i < n; i++) {
    const x = r.pos[i * 3], y = r.pos[i * 3 + 1], z = r.pos[i * 3 + 2];
    const [s, w] = j.weights(x, y, z);
    si.set(s, i * 4); sw.set(w, i * 4);
    const c = j.color ? j.color(x, y, z) : [1, 1, 1];
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    if (j.transform) {
      v.set(x, y, z).applyMatrix4(j.transform); r.pos[i * 3] = v.x; r.pos[i * 3 + 1] = v.y; r.pos[i * 3 + 2] = v.z;
      nv.set(r.nrm[i * 3], r.nrm[i * 3 + 1], r.nrm[i * 3 + 2]).applyMatrix3(nm!).normalize(); r.nrm[i * 3] = nv.x; r.nrm[i * 3 + 1] = nv.y; r.nrm[i * 3 + 2] = nv.z;
    }
  }
  return { pos: r.pos, nrm: r.nrm, col, idx, si, sw };
}

export function mergeSkinned(parts: SkinnedGeo[]): THREE.BufferGeometry {
  let nv = 0; for (const p of parts) nv += p.pos.length / 3;
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Float32Array(nv * 3), si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), uv = new Float32Array(nv * 2);
  const idx: number[] = [];
  let o = 0;
  for (const p of parts) {
    const n = p.pos.length / 3;
    pos.set(p.pos, o * 3); nrm.set(p.nrm, o * 3); col.set(p.col, o * 3); si.set(p.si, o * 4); sw.set(p.sw, o * 4);
    for (const i of p.idx) idx.push(i + o);
    o += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export interface AnatomyResult {
  defs: BoneDef[];
  P: (n: string) => V3;
  bind: Map<string, THREE.Matrix4>;
  prims: ReturnType<typeof bodyPrims>;
  head: Prim[];
  torsoField: Field;  // torso only (for upper garments)
  legField: Field;    // hips + legs (for lower garments)
  bodyField: Field;   // everything
  skin: (hidden?: (x: number, y: number, z: number) => boolean) => THREE.BufferGeometry;
}

const cache = new Map<string, AnatomyResult>();
let QUALITY = 1; // 0 low, 1 medium, 2 high
export function setAnatomyQuality(q: number) { QUALITY = q; }

export function anatomy(t: BodyType): AnatomyResult {
  const key = `${t.female}|${t.build.toFixed(2)}|${QUALITY}`;
  const c = cache.get(key); if (c) return c;
  const defs = skeletonFor(t);
  const { matrices, P } = bindPose(defs);
  const prims = bodyPrims(t, P);
  const head = headPrims(t.female);
  const names = defs.map((d) => d.name);
  const bi = (n: string) => Math.max(0, names.indexOf(n));
  const bodyField = makeField(prims.all);
  const torsoField = makeField(prims.torso);
  const legField = makeField([...prims.torso.slice(0, 3), ...prims.legs]);
  const headField = makeField(head);
  const stepBody = [0.032, 0.022, 0.017][QUALITY], stepHead = [0.0085, 0.006, 0.0045][QUALITY], stepHand = [0.0095, 0.0062, 0.0046][QUALITY];
  const skinCache = new Map<string, THREE.BufferGeometry>();
  let shared: { body: SkinnedGeo; rest: SkinnedGeo[] } | null = null;
  const lipD = (x: number, y: number, z: number) => Math.min(primDist(head[head.length - 5], x, y, z), primDist(head[head.length - 4], x, y, z));
  const res: AnatomyResult = {
    defs, P, bind: matrices, prims, head, torsoField, legField, bodyField,
    skin: (hidden) => {
      const hk = hidden ? (hidden as any).__key ?? 'h' : 'none';
      const cached = skinCache.get(hk); if (cached) return cached;
      if (!shared) {
        const body = meshJob({
          field: (x, y, z) => (y > 1.6 ? 1 : bodyField(x, y, z)),
          min: [-0.46, -0.01, -0.2], max: [0.46, 1.61, 0.22], step: stepBody,
          weights: (x, y, z) => weightsFromPrims(prims.all, bi, x, y, z),
        });
        const headG = meshJob({
          field: headField, min: [-0.108, 1.515, -0.125], max: [0.108, 1.795, 0.13], step: stepHead,
          weights: (x, y, z) => (y > 1.585 ? [[bi('head'), 0, 0, 0], [1, 0, 0, 0]] : weightsFromPrims(head, bi, x, y, z, 60)),
          color: (x, y, z) => {
            const ld = lipD(x, y, z);
            if (ld < 0.0022 && z > 0.074) { const k = 1 - ld / 0.0022; return [1.0, 1 - 0.2 * k, 1 - 0.24 * k]; }
            const ch = Math.hypot(Math.abs(x) - 0.045, y - 1.64, z - 0.06);
            const blush = Math.max(0, 1 - ch / 0.03) * 0.12;
            return [1, 1 - blush, 1 - blush];
          },
        });
        const hands: SkinnedGeo[] = [];
        for (const s of [1, -1]) {
          const side = s > 0 ? 'L' : 'R';
          const hp = handPrims(s, t.female);
          hands.push(meshJob({
            field: makeField(hp), min: [-0.05, -0.17, -0.06], max: [0.05, 0.03, 0.08], step: stepHand,
            weights: (x, y) => (y > -0.004 ? [[bi(`foreArm${side}`), bi(`hand${side}`), 0, 0], [0.6, 0.4, 0, 0]] : [[bi(`hand${side}`), 0, 0, 0], [1, 0, 0, 0]]),
            transform: new THREE.Matrix4().copy(matrices.get(`hand${side}`)!),
          }));
        }
        shared = { body, rest: [headG, ...hands] };
      }
      let body = shared.body;
      if (hidden) {
        // drop body triangles fully covered by clothing (cheap: reuse the shared mesh)
        const p = body.pos, out: number[] = [], idx = body.idx;
        for (let i = 0; i < idx.length; i += 3) {
          const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
          if (hidden(p[a], p[a + 1], p[a + 2]) && hidden(p[b], p[b + 1], p[b + 2]) && hidden(p[c], p[c + 1], p[c + 2])) continue;
          out.push(idx[i], idx[i + 1], idx[i + 2]);
        }
        body = { ...body, idx: out };
      }
      const g = mergeSkinned([body, ...shared.rest]);
      skinCache.set(hk, g);
      return g;
    },
  };
  cache.set(key, res);
  return res;
}
