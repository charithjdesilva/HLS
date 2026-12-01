// Garments fitted to the sculpted bodies by shrink-wrapping: wrapped lower
// cloths (sarong / ankle wraps), tunics, blouses, monastic robes, shawls (uttariya),
// sashes and sleeves. Each garment returns a skinned geometry plus a function
// telling which body points it hides (so skin never pokes through cloth).
import * as THREE from 'three';
import { AnatomyResult } from './Anatomy';
import { weightsFromPrims } from './Anatomy';
import { V3, shrinkWrap, Field, makeField } from './sdf';
import { smoothstep, lerp, clamp } from '../core/noise';

export interface Garment { geo: THREE.BufferGeometry; hides?: (x: number, y: number, z: number) => boolean; }

type Weights = (x: number, y: number, z: number) => [number[], number[]];

function build(grid: { pos: number[]; uv: number[]; keep: boolean[] }, cols: number, rows: number, wrap: boolean, weights: Weights): THREE.BufferGeometry {
  const { pos, uv, keep } = grid;
  const idx: number[] = [];
  const C = wrap ? cols : cols - 1;
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < C; c++) {
    const c1 = wrap ? (c + 1) % cols : c + 1;
    const a = r * cols + c, b = r * cols + c1, d = (r + 1) * cols + c, e = (r + 1) * cols + c1;
    if (!keep[a] || !keep[b] || !keep[d] || !keep[e]) continue;
    idx.push(a, d, b, b, d, e);
  }
  const n = pos.length / 3;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const [s, w] = weights(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); si.set(s, i * 4); sw.set(w, i * 4); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  // wrapped seam: average normals of duplicated first/last column? (wrap uses shared columns — nothing to do)
  g.computeBoundingSphere();
  return g;
}

const boneIndexer = (an: AnatomyResult) => { const names = an.defs.map((d) => d.name); return (n: string) => Math.max(0, names.indexOf(n)); };

/** Wrapped lower cloth from waist down to the hem, draping over hips and legs. */
export function lowerWrap(an: AnatomyResult, o: { top: number; hem: number; flare: number; offset?: number; folds?: number; seed?: number; rows?: number }): Garment {
  const cols = 44, rows = o.rows ?? 18, bi = boneIndexer(an);
  const off = o.offset ?? 0.014;
  const pos: number[] = [], uv: number[] = [], keep: boolean[] = [];
  const prev = new Float32Array(cols);
  const seed = o.seed ?? 1;
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);                     // 0 = waist, 1 = hem
    const y = lerp(o.top, o.hem, t);
    for (let c = 0; c < cols; c++) {
      const th = (c / cols) * Math.PI * 2;
      const d: V3 = [Math.sin(th), 0, Math.cos(th)];
      const rs = shrinkWrap(an.legField, [0, y, -0.012], d, off, 0.5, 0.006) ?? 0;
      // elliptical drape cone that widens towards the hem
      const ell = 1 / Math.hypot(Math.sin(th) / 1.0, Math.cos(th) / 0.8);
      const cone = (0.13 + o.flare * smoothstep(0.15, 1, t)) * ell;
      let rr = Math.max(rs, cone, r > 0 ? prev[c] * (0.985 + 0.01 * t) : 0);
      prev[c] = rr;
      // pleats / folds: more at the hem, plus the front overlap of the wrap
      const fold = (Math.sin(th * 9 + seed + Math.sin(th * 3 + seed) * 1.5) * 0.5 + 0.5) * (0.004 + 0.016 * t * t) * (o.folds ?? 1);
      const tuck = Math.exp(-Math.pow((((th - 0.45 + Math.PI) % (Math.PI * 2)) - Math.PI) / 0.12, 2)) * 0.012 * (0.4 + t);
      rr += fold + tuck;
      const hemWave = t > 0.97 ? Math.sin(th * 5 + seed) * 0.008 : 0;
      pos.push(d[0] * rr, y + hemWave, -0.012 + d[2] * rr);
      uv.push((c / cols) * 6, 1 - t);
      keep.push(true);
    }
  }
  const weights: Weights = (x, y) => {
    const f = smoothstep(o.top - 0.08, Math.max(o.hem + 0.05, 0.5), y) * 0.82;
    const wl = smoothstep(-0.06, 0.06, x);
    const shin = smoothstep(0.48, 0.2, y) * 0.3;
    return [[bi('hips'), bi('thighL'), bi('thighR'), bi(x > 0 ? 'shinL' : 'shinR')], [1 - f, f * wl * (1 - shin), f * (1 - wl) * (1 - shin), f * shin]];
  };
  return { geo: build({ pos, uv, keep }, cols, rows, true, weights) };
}

/** Narrow band at the waist (sash / cummerbund). */
export function sash(an: AnatomyResult, y: number, h: number): Garment {
  const g = lowerWrap(an, { top: y + h / 2, hem: y - h / 2, flare: 0, offset: 0.028, folds: 0.4, seed: 3, rows: 3 });
  return g;
}

export interface UpperOpts {
  vMin: number;                   // lowest elevation (radians, negative = down)
  neck: (th: number) => number;   // top elevation for each azimuth (neckline)
  offset?: number;
  mask?: (x: number, y: number, z: number) => boolean; // false = cut away
  folds?: number;
}

/** Upper-body garment shrink-wrapped from rays cast out of the chest. */
export function upper(an: AnatomyResult, o: UpperOpts): Garment {
  const C: V3 = [0, 1.25, -0.01];
  const cols = 48, rows = 22, bi = boneIndexer(an);
  const off = o.offset ?? 0.011;
  const pos: number[] = [], uv: number[] = [], keep: boolean[] = [];
  const radius = new Float32Array(cols * rows);
  const vmaxs: number[] = [];
  for (let c = 0; c < cols; c++) vmaxs.push(o.neck((c / cols) * Math.PI * 2));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const th = (c / cols) * Math.PI * 2, t = r / (rows - 1);
    const v = lerp(o.vMin, vmaxs[c], t);
    const d: V3 = [Math.sin(th) * Math.cos(v), Math.sin(v), Math.cos(th) * Math.cos(v)];
    let rr = shrinkWrap(an.torsoField, C, d, off, 0.45, 0.005) ?? 0.15;
    const fold = Math.sin(th * 7 + v * 5) * 0.0025 * (o.folds ?? 1) * (1 - t);
    rr += fold;
    radius[r * cols + c] = rr;
    const x = C[0] + d[0] * rr, y = C[1] + d[1] * rr, z = C[2] + d[2] * rr;
    pos.push(x, y, z); uv.push((c / cols) * 5, t);
    keep.push(o.mask ? o.mask(x, y, z) : true);
  }
  const prims = [...an.prims.torso, ...an.prims.arms];
  const weights: Weights = (x, y, z) => weightsFromPrims(prims, bi, x, y, z, 70);
  const geo = build({ pos, uv, keep }, cols, rows, true, weights);
  const hides = (x: number, y: number, z: number) => {
    const dx = x - C[0], dy = y - C[1], dz = z - C[2], dl = Math.hypot(dx, dy, dz);
    const v = Math.asin(clamp(dy / dl, -1, 1)); let th = Math.atan2(dx, dz); if (th < 0) th += Math.PI * 2;
    const cf = (th / (Math.PI * 2)) * cols, c0 = Math.floor(cf) % cols;
    const vmax = vmaxs[c0];
    if (v < o.vMin + 0.06 || v > vmax - 0.06) return false;
    const t = (v - o.vMin) / (vmax - o.vMin), rf = t * (rows - 1), r0 = Math.min(rows - 2, Math.floor(rf));
    const rr = radius[r0 * cols + c0];
    if (o.mask && !o.mask(C[0] + dx / dl * rr, C[1] + dy / dl * rr, C[2] + dz / dl * rr)) return false;
    return dl < rr - 0.004;
  };
  return { geo, hides };
}

/** Sleeve: a tube around the arm from the shoulder down `length` (fraction of the upper arm, >1 reaches the forearm). */
export function sleeve(an: AnatomyResult, side: 'L' | 'R', length: number, o: { offset?: number; flare?: number } = {}): Garment {
  const bi = boneIndexer(an);
  const S = an.P(`upperArm${side}`), E = an.P(`foreArm${side}`), W = an.P(`hand${side}`);
  const armPrims = an.prims.arms.filter((p) => p.bone.endsWith(side));
  const field: Field = makeField(armPrims);
  const axis = new THREE.Vector3(E[0] - S[0], E[1] - S[1], E[2] - S[2]).normalize();
  const upLen = Math.hypot(E[0] - S[0], E[1] - S[1], E[2] - S[2]);
  const ref = new THREE.Vector3(0, 0, 1);
  const bx = new THREE.Vector3().crossVectors(axis, ref).normalize(), bz = new THREE.Vector3().crossVectors(bx, axis).normalize();
  const cols = 20, rows = 8, off = o.offset ?? 0.012;
  const pos: number[] = [], uv: number[] = [], keep: boolean[] = [];
  const start = -0.05, end = upLen * Math.min(length, 1) + (length > 1 ? Math.hypot(W[0] - E[0], W[1] - E[1], W[2] - E[2]) * (length - 1) : 0);
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1), s = lerp(start, end, t);
    const c0 = new THREE.Vector3(...S).addScaledVector(axis, s);
    for (let c = 0; c < cols; c++) {
      const th = (c / cols) * Math.PI * 2;
      const d = new THREE.Vector3().addScaledVector(bx, Math.cos(th)).addScaledVector(bz, Math.sin(th));
      let rr = shrinkWrap(field, [c0.x, c0.y, c0.z], [d.x, d.y, d.z], off, 0.15, 0.003) ?? 0.05;
      rr += (o.flare ?? 0) * t + Math.sin(th * 5 + s * 20) * 0.0015;
      pos.push(c0.x + d.x * rr, c0.y + d.y * rr, c0.z + d.z * rr); uv.push((c / cols) * 2, 1 - t);
      keep.push(true);
    }
  }
  const prims = [...an.prims.torso.filter((p) => p.bone === 'chest'), ...armPrims];
  const geo = build({ pos, uv, keep }, cols, rows, true, (x, y, z) => weightsFromPrims(prims, bi, x, y, z, 90));
  const hides = (x: number, y: number, z: number) => {
    const p = new THREE.Vector3(x - S[0], y - S[1], z - S[2]);
    const s = p.dot(axis); if (s < 0.01 || s > end - 0.02) return false;
    const perp = p.addScaledVector(axis, -s).length();
    return perp < 0.06;
  };
  return { geo, hides };
}

/** Draped band (uttariya / robe edge) following a tilted great circle around the torso. */
export function band(an: AnatomyResult, o: { up: V3; front?: V3; width: number; offset?: number; tail?: boolean }): Garment {
  const bi = boneIndexer(an);
  const C: V3 = [0, 1.25, -0.005];
  const e1 = new THREE.Vector3(...o.up).normalize();
  const e2 = new THREE.Vector3(...(o.front ?? [0, 0, 1]));
  e2.addScaledVector(e1, -e2.dot(e1)).normalize();
  const nrm = new THREE.Vector3().crossVectors(e1, e2).normalize();
  const cols = 56, rows = 4, off = o.offset ?? 0.024;
  const pos: number[] = [], uv: number[] = [], keep: boolean[] = [];
  for (let r = 0; r < rows; r++) {
    const s = lerp(-o.width, o.width, r / (rows - 1));
    for (let c = 0; c < cols; c++) {
      const t = (c / cols) * Math.PI * 2;
      const d = new THREE.Vector3().addScaledVector(e1, Math.cos(t)).addScaledVector(e2, Math.sin(t)).addScaledVector(nrm, s).normalize();
      const rr = (shrinkWrap(an.torsoField, C, [d.x, d.y, d.z], off + Math.abs(Math.sin(t * 6)) * 0.003, 0.45, 0.005) ?? 0.15);
      pos.push(C[0] + d.x * rr, C[1] + d.y * rr, C[2] + d.z * rr); uv.push((c / cols) * 8, r / (rows - 1));
      keep.push(true);
    }
  }
  const geos = [build({ pos, uv, keep }, cols, rows, true, (x, y, z) => weightsFromPrims(an.prims.torso, bi, x, y, z, 70))];
  if (o.tail) {
    // hanging end down the back from the shoulder
    const tc = 3, tr = 14, tp: number[] = [], tu: number[] = [], tk: boolean[] = [];
    const th0 = Math.atan2(e1.x, -0.6); // back on the shoulder side
    for (let r = 0; r < tr; r++) for (let c = 0; c < tc; c++) {
      const v = lerp(1.05, -0.95, r / (tr - 1)), th = Math.PI + Math.sign(e1.x) * 0.55 + (c - 1) * 0.16;
      void th0;
      const d: V3 = [Math.sin(th) * Math.cos(v), Math.sin(v), Math.cos(th) * Math.cos(v)];
      const rr = (shrinkWrap(an.torsoField, C, d, off + 0.004, 0.45, 0.005) ?? 0.15);
      tp.push(C[0] + d[0] * rr, C[1] + d[1] * rr, C[2] + d[2] * rr); tu.push(c / (tc - 1), r / (tr - 1)); tk.push(true);
    }
    geos.push(build({ pos: tp, uv: tu, keep: tk }, tc, tr, false, (x, y, z) => weightsFromPrims(an.prims.torso, bi, x, y, z, 70)));
  }
  return { geo: geos.length > 1 ? mergeSimple(geos) : geos[0] };
}

export function mergeSimple(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0; gs.forEach((g) => (n += g.attributes.position.count));
  const out = new THREE.BufferGeometry();
  const attrs = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'];
  for (const a of attrs) {
    const sz = gs[0].attributes[a].itemSize;
    const arr = a === 'skinIndex' ? new Uint16Array(n * sz) : new Float32Array(n * sz);
    let o = 0; for (const g of gs) { arr.set(g.attributes[a].array as ArrayLike<number>, o); o += g.attributes[a].count * sz; }
    out.setAttribute(a, new THREE.BufferAttribute(arr, sz));
  }
  const idx: number[] = []; let o = 0;
  for (const g of gs) { const ix = g.index!; for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + o); o += g.attributes.position.count; }
  out.setIndex(idx); out.computeBoundingSphere();
  return out;
}

// ---------------- necklines ----------------
export const necklines = {
  round: (front = 0.95, back = 1.2) => (th: number) => lerp(front, back, (1 - Math.cos(th)) / 2),
  vee: (depth = 0.62, back = 1.2) => (th: number) => { const f = Math.exp(-Math.pow(((th + Math.PI) % (Math.PI * 2) - Math.PI) / 0.45, 2)); return lerp(lerp(1.0, back, (1 - Math.cos(th)) / 2), depth, f); },
};
