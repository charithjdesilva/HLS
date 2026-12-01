// Lightweight kinematic collision world tailored to a walking-exploration game.
// Static solids are vertical prisms (cylinders / oriented boxes) with a bottom and
// top height. Anything whose top is within step height of the feet can be walked
// onto (steps, platforms, terraces); anything taller acts as a wall.
import { Heightfield } from '../world/Heightfield';

export interface Collider {
  kind: 'cyl' | 'box';
  x: number; z: number;
  r: number;              // cylinder radius
  hx: number; hz: number; // box half extents
  rot: number;            // box rotation about Y
  cos: number; sin: number;
  y0: number; y1: number;
  walkable: boolean;
  enabled: boolean;
  surface?: 'stone' | 'wood' | 'dirt';
  tag?: string;
}

const CELL = 12;

export class CollisionWorld {
  private grid = new Map<number, Collider[]>();
  all: Collider[] = [];
  constructor(public hf: Heightfield) {}

  private key(i: number, j: number) { return (i + 1000) * 4096 + (j + 1000); }

  add(c: Collider): Collider {
    this.all.push(c);
    const ext = c.kind === 'cyl' ? c.r : Math.hypot(c.hx, c.hz);
    const i0 = Math.floor((c.x - ext) / CELL), i1 = Math.floor((c.x + ext) / CELL);
    const j0 = Math.floor((c.z - ext) / CELL), j1 = Math.floor((c.z + ext) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j);
      let arr = this.grid.get(k); if (!arr) { arr = []; this.grid.set(k, arr); }
      arr.push(c);
    }
    return c;
  }

  cyl(x: number, z: number, r: number, y0: number, y1: number, opts: Partial<Collider> = {}): Collider {
    return this.add({ kind: 'cyl', x, z, r, hx: 0, hz: 0, rot: 0, cos: 1, sin: 0, y0, y1, walkable: true, enabled: true, ...opts });
  }
  box(x: number, z: number, hx: number, hz: number, rot: number, y0: number, y1: number, opts: Partial<Collider> = {}): Collider {
    return this.add({ kind: 'box', x, z, r: 0, hx, hz, rot, cos: Math.cos(rot), sin: Math.sin(rot), y0, y1, walkable: true, enabled: true, ...opts });
  }

  private seen = new Set<Collider>();
  query(x: number, z: number, r: number, out: Collider[]): Collider[] {
    out.length = 0; this.seen.clear();
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL);
    const j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const arr = this.grid.get(this.key(i, j));
      if (!arr) continue;
      for (const c of arr) if (c.enabled && !this.seen.has(c)) { this.seen.add(c); out.push(c); }
    }
    return out;
  }

  /** Signed penetration of a circle into a collider in XZ. Returns push vector or null. */
  static push(c: Collider, x: number, z: number, r: number): [number, number] | null {
    if (c.kind === 'cyl') {
      const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
      if (d >= m) return null;
      if (d < 1e-5) return [m, 0];
      return [(dx / d) * (m - d), (dz / d) * (m - d)];
    }
    // to box local
    const dx = x - c.x, dz = z - c.z;
    const lx = dx * c.cos - dz * c.sin, lz = dx * c.sin + dz * c.cos;
    const cx = Math.max(-c.hx, Math.min(c.hx, lx)), cz = Math.max(-c.hz, Math.min(c.hz, lz));
    let px = lx - cx, pz = lz - cz;
    const d = Math.hypot(px, pz);
    let ox: number, oz: number;
    if (d > 1e-6) {
      if (d >= r) return null;
      ox = (px / d) * (r - d); oz = (pz / d) * (r - d);
    } else {
      // centre inside box: push along the shallowest axis
      const ex = c.hx - Math.abs(lx), ez = c.hz - Math.abs(lz);
      if (ex < ez) { ox = Math.sign(lx || 1) * (ex + r); oz = 0; } else { ox = 0; oz = Math.sign(lz || 1) * (ez + r); }
    }
    // back to world
    return [ox * c.cos + oz * c.sin, -ox * c.sin + oz * c.cos];
  }

  static contains(c: Collider, x: number, z: number, inset = 0): boolean {
    if (c.kind === 'cyl') return Math.hypot(x - c.x, z - c.z) <= c.r - inset;
    const dx = x - c.x, dz = z - c.z;
    const lx = dx * c.cos - dz * c.sin, lz = dx * c.sin + dz * c.cos;
    return Math.abs(lx) <= c.hx - inset && Math.abs(lz) <= c.hz - inset;
  }

  private tmp: Collider[] = [];

  /**
   * Resolve horizontal movement for a vertical capsule standing at feet height y.
   * Mutates pos (x,z) in place. Returns true if a wall was hit.
   */
  resolve(pos: { x: number; y: number; z: number }, radius: number, height: number, step: number): boolean {
    let hit = false;
    for (let it = 0; it < 3; it++) {
      const list = this.query(pos.x, pos.z, radius + 1, this.tmp);
      let moved = false;
      for (const c of list) {
        if (c.y1 <= pos.y + step && c.walkable) continue;     // can step onto it
        if (c.y0 >= pos.y + height) continue;                 // passes overhead
        const p = CollisionWorld.push(c, pos.x, pos.z, radius);
        if (p) { pos.x += p[0]; pos.z += p[1]; moved = true; hit = true; }
      }
      if (!moved) break;
    }
    return hit;
  }

  /** Highest supporting surface under (x,z) at or below y+step. */
  groundHeight(x: number, z: number, y: number, step: number, radius = 0.2): { h: number; collider: Collider | null } {
    let h = this.hf.height(x, z);
    let best: Collider | null = null;
    const list = this.query(x, z, radius + 0.5, this.tmp);
    for (const c of list) {
      if (!c.walkable) continue;
      if (c.y1 > y + step) continue;
      if (c.y1 <= h) continue;
      if (CollisionWorld.contains(c, x, z, -radius * 0.6)) { h = c.y1; best = c; }
    }
    return { h, collider: best };
  }

  /** Ceiling above the head (lowest collider bottom above y). */
  ceiling(x: number, z: number, y: number, radius: number): number {
    let top = Infinity;
    const list = this.query(x, z, radius + 0.5, this.tmp);
    for (const c of list) {
      if (c.y0 > y && c.y0 < top && CollisionWorld.contains(c, x, z, -radius)) top = c.y0;
    }
    return top;
  }

  /** Ray march for camera collision: returns fraction [0..1] of the segment that is free. */
  raycast(ax: number, ay: number, az: number, bx: number, by: number, bz: number, pad = 0.25): number {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    let tMin = 1;
    // Terrain
    const steps = Math.ceil(len / 0.5);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = ax + dx * t, y = ay + dy * t, z = az + dz * t;
      if (y < this.hf.height(x, z) + pad) { tMin = Math.min(tMin, (i - 1) / steps); break; }
    }
    // Colliders along the segment
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const list = this.query(mx, mz, len / 2 + 1, this.tmp);
    for (const c of list) {
      if (c.y1 - c.y0 < 0.6) continue; // ignore low curbs/steps for the camera
      const t = rayPrism(c, ax, ay, az, dx, dy, dz, pad);
      if (t !== null && t < tMin) tMin = t;
    }
    return Math.max(0, tMin);
  }
}

function rayPrism(c: Collider, ax: number, ay: number, az: number, dx: number, dy: number, dz: number, pad: number): number | null {
  // Slab test in collider-local XZ, plus Y slab
  let tn = 0, tf = 1;
  const slab = (o: number, d: number, mn: number, mx: number) => {
    if (Math.abs(d) < 1e-8) return o >= mn && o <= mx;
    let t1 = (mn - o) / d, t2 = (mx - o) / d;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tn = Math.max(tn, t1); tf = Math.min(tf, t2);
    return tn <= tf;
  };
  if (!slab(ay, dy, c.y0 - pad, c.y1 + pad)) return null;
  if (c.kind === 'box') {
    const ox = ax - c.x, oz = az - c.z;
    const lx = ox * c.cos - oz * c.sin, lz = ox * c.sin + oz * c.cos;
    const ldx = dx * c.cos - dz * c.sin, ldz = dx * c.sin + dz * c.cos;
    if (!slab(lx, ldx, -c.hx - pad, c.hx + pad)) return null;
    if (!slab(lz, ldz, -c.hz - pad, c.hz + pad)) return null;
    return tn;
  }
  // cylinder: quadratic in XZ
  const ox = ax - c.x, oz = az - c.z, r = c.r + pad;
  const A = dx * dx + dz * dz, B = 2 * (ox * dx + oz * dz), C = ox * ox + oz * oz - r * r;
  if (C <= 0) return Math.max(tn, 0); // start inside
  if (A < 1e-8) return null;
  const disc = B * B - 4 * A * C; if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = (-B - s) / (2 * A), t2 = (-B + s) / (2 * A);
  const a = Math.max(tn, t1), b = Math.min(tf, t2);
  return a <= b ? a : null;
}
