// Signed-distance-field toolkit used to sculpt characters at load time:
// primitives, smooth blending, a surface-nets mesher and a "shrink-wrap" ray
// caster used to fit garments onto bodies.

export type V3 = [number, number, number];

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);

/** Polynomial smooth minimum (k = blend radius). */
export function smin(a: number, b: number, k: number) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
export function smax(a: number, b: number, k: number) { return -smin(-a, -b, k); }

export function sdSphere(px: number, py: number, pz: number, c: V3, r: number) {
  return Math.hypot(px - c[0], py - c[1], pz - c[2]) - r;
}
/** Ellipsoid (IQ's bound approximation). */
export function sdEllipsoid(px: number, py: number, pz: number, c: V3, r: V3) {
  const x = px - c[0], y = py - c[1], z = pz - c[2];
  const k0 = Math.hypot(x / r[0], y / r[1], z / r[2]);
  const k1 = Math.hypot(x / (r[0] * r[0]), y / (r[1] * r[1]), z / (r[2] * r[2]));
  return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
}
/** Capsule with different end radii (round cone, IQ). */
export function sdRoundCone(px: number, py: number, pz: number, a: V3, b: V3, r1: number, r2: number) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;
  const qx = pax * l2 - bax * y, qy = pay * l2 - bay * y, qz = paz * l2 - baz * y;
  const x2 = qx * qx + qy * qy + qz * qz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

export interface Prim {
  kind: 'sph' | 'ell' | 'cone';
  a: V3; b?: V3; r1: number; r2?: number; radii?: V3;
  bone: string;
  k?: number;        // blend radius with the running union
  sub?: boolean;     // subtractive (smooth difference)
  flatBelow?: number; // clip everything below this y (flat soles)
}

export function primDist(p: Prim, x: number, y: number, z: number): number {
  let d: number;
  if (p.kind === 'sph') d = sdSphere(x, y, z, p.a, p.r1);
  else if (p.kind === 'ell') d = sdEllipsoid(x, y, z, p.a, p.radii!);
  else d = sdRoundCone(x, y, z, p.a, p.b!, p.r1, p.r2 ?? p.r1);
  if (p.flatBelow !== undefined) d = Math.max(d, p.flatBelow - y);
  return d;
}

/** Evaluate a list of primitives as a smooth union (with optional smooth subtractions). */
export function evalPrims(prims: Prim[], x: number, y: number, z: number): number {
  let d = 1e9;
  for (const p of prims) {
    const pd = primDist(p, x, y, z);
    if (p.sub) d = smax(d, -pd, p.k ?? 0.005);
    else d = smin(d, pd, p.k ?? 0.02);
  }
  return d;
}

/** Fast bounding-box culled SDF: precomputes per-primitive AABBs. */
export function makeField(prims: Prim[]) {
  const boxes = prims.map((p) => {
    const r = p.kind === 'ell' ? Math.max(...p.radii!) : Math.max(p.r1, p.r2 ?? p.r1);
    const pts = p.b ? [p.a, p.b] : [p.a];
    const pad = r + (p.k ?? 0.02) + 0.03;
    return [Math.min(...pts.map((q) => q[0])) - pad, Math.min(...pts.map((q) => q[1])) - pad, Math.min(...pts.map((q) => q[2])) - pad,
      Math.max(...pts.map((q) => q[0])) + pad, Math.max(...pts.map((q) => q[1])) + pad, Math.max(...pts.map((q) => q[2])) + pad];
  });
  return (x: number, y: number, z: number): number => {
    let d = 1e9;
    for (let i = 0; i < prims.length; i++) {
      const b = boxes[i], p = prims[i];
      if (x < b[0] || y < b[1] || z < b[2] || x > b[3] || y > b[4] || z > b[5]) {
        if (!p.sub) d = Math.min(d, 0.05 + Math.max(b[0] - x, x - b[3], b[1] - y, y - b[4], b[2] - z, z - b[5], 0));
        continue;
      }
      const pd = primDist(p, x, y, z);
      if (p.sub) d = smax(d, -pd, p.k ?? 0.005);
      else d = smin(d, pd, p.k ?? 0.02);
    }
    return d;
  };
}

export type Field = (x: number, y: number, z: number) => number;

export function gradient(f: Field, x: number, y: number, z: number, e = 0.0008): V3 {
  const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}

/** Naive surface nets: smooth, watertight iso-surface of f = 0. */
export function surfaceNets(f: Field, min: V3, max: V3, step: number) {
  const nx = Math.ceil((max[0] - min[0]) / step) + 1, ny = Math.ceil((max[1] - min[1]) / step) + 1, nz = Math.ceil((max[2] - min[2]) / step) + 1;
  const vals = new Float32Array(nx * ny * nz);
  const id = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    vals[id(i, j, k)] = f(min[0] + i * step, min[1] + j * step, min[2] + k * step);
  const cell = new Int32Array((nx - 1) * (ny - 1) * nz).fill(-1);
  const cid = (i: number, j: number, k: number) => (k * (ny - 1) + j) * (nx - 1) + i;
  const pos: number[] = [];
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { const v = vals[id(i + corners[c][0], j + corners[c][1], k + corners[c][2])]; cv[c] = v; if (v < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      const va = cv[a], vb = cv[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      sx += corners[a][0] + (corners[b][0] - corners[a][0]) * t;
      sy += corners[a][1] + (corners[b][1] - corners[a][1]) * t;
      sz += corners[a][2] + (corners[b][2] - corners[a][2]) * t;
      n++;
    }
    let x = min[0] + (i + sx / n) * step, y = min[1] + (j + sy / n) * step, z = min[2] + (k + sz / n) * step;
    // one Newton projection onto the true surface
    const d = f(x, y, z), g = gradient(f, x, y, z, step * 0.25);
    x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
    cell[cid(i, j, k)] = pos.length / 3;
    pos.push(x, y, z);
  }
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, d, c, a, c, b); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = vals[id(i, j, k)], b = vals[id(i + 1, j, k)];
    if ((a < 0) !== (b < 0)) quad(cell[cid(i, j - 1, k - 1)], cell[cid(i, j, k - 1)], cell[cid(i, j, k)], cell[cid(i, j - 1, k)], a < 0);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = vals[id(i, j, k)], b = vals[id(i, j + 1, k)];
    if ((a < 0) !== (b < 0)) quad(cell[cid(i - 1, j, k - 1)], cell[cid(i - 1, j, k)], cell[cid(i, j, k)], cell[cid(i, j, k - 1)], a < 0);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = vals[id(i, j, k)], b = vals[id(i, j, k + 1)];
    if ((a < 0) !== (b < 0)) quad(cell[cid(i - 1, j - 1, k)], cell[cid(i, j - 1, k)], cell[cid(i, j, k)], cell[cid(i - 1, j, k)], a < 0);
  }
  // smooth normals from the field gradient
  const nrm = new Float32Array(pos.length);
  for (let v = 0; v < pos.length; v += 3) { const g = gradient(f, pos[v], pos[v + 1], pos[v + 2]); nrm[v] = g[0]; nrm[v + 1] = g[1]; nrm[v + 2] = g[2]; }
  return { pos: new Float32Array(pos), nrm, idx };
}

/** Cast a ray from `o` along unit `d`; return the outermost distance where f <= offset (or null). */
export function shrinkWrap(f: Field, o: V3, d: V3, offset: number, rMax = 0.6, stepSize = 0.008): number | null {
  let prev = rMax;
  let fPrev = f(o[0] + d[0] * rMax, o[1] + d[1] * rMax, o[2] + d[2] * rMax) - offset;
  if (fPrev <= 0) return rMax;
  for (let r = rMax - stepSize; r >= 0; r -= stepSize) {
    const v = f(o[0] + d[0] * r, o[1] + d[1] * r, o[2] + d[2] * r) - offset;
    if (v <= 0) {
      // refine between r (inside) and prev (outside)
      let lo = r, hi = prev;
      for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; const fm = f(o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m) - offset; if (fm <= 0) lo = m; else hi = m; }
      return (lo + hi) / 2;
    }
    prev = r; fPrev = v;
  }
  void fPrev;
  return null;
}
