// Biome density fields + exclusion zones used to place vegetation and props.
import { Simplex2, smoothstep, clamp } from '../core/noise';
import { VILLAGE, MONASTERY, RESERVOIR, PADDY, ROYAL_GARDEN, MARKET, HILL_STUPA } from './Layout';

const n = new Simplex2(4242);

/** 0..1 density of forest trees. */
export function forestDensity(x: number, z: number): number {
  let d = 0.55 + n.fbm(x / 160, z / 160, 3) * 0.55;
  // forest belt between village and monastery
  d += smoothstep(110, 40, Math.abs(z - 10)) * 0.35;
  // keep the sightline from the village to the stupa open-ish
  if (z > -100 && z < 130) d *= 0.4 + 0.6 * smoothstep(12, 55, Math.abs(x + 4));
  // west forest is dense
  d += smoothstep(-120, -260, x) * 0.4;
  // clear settlements
  d *= smoothstep(VILLAGE.r * 0.7, VILLAGE.r + 30, Math.hypot(x - VILLAGE.x, z - VILLAGE.z));
  d *= smoothstep(MONASTERY.r * 0.82, MONASTERY.r + 20, Math.hypot(x - MONASTERY.x, z - MONASTERY.z));
  d *= smoothstep(ROYAL_GARDEN.r, ROYAL_GARDEN.r + 25, Math.hypot(x - ROYAL_GARDEN.x, z - ROYAL_GARDEN.z));
  d *= smoothstep(MARKET.r, MARKET.r + 15, Math.hypot(x - MARKET.x, z - MARKET.z));
  // reservoir + shore meadow
  const ex = (x - RESERVOIR.x) / RESERVOIR.rx, ez = (z - RESERVOIR.z) / RESERVOIR.rz;
  d *= smoothstep(1.12, 1.45, Math.hypot(ex, ez));
  // paddy fields open
  const px = Math.max(PADDY.x0 - x, 0, x - PADDY.x1), pz = Math.max(PADDY.z0 - z, 0, z - PADDY.z1);
  d *= smoothstep(4, 30, Math.hypot(px, pz));
  // meadow clearing for deer in the west forest
  d *= smoothstep(22, 50, Math.hypot(x + 250, z + 40));
  d *= smoothstep(14, 30, Math.hypot(x - HILL_STUPA.x, z - HILL_STUPA.z));
  return clamp(d, 0, 1);
}

/** Density of village garden palms/bananas (cultivated home gardens – "gewatta"). */
export function gardenDensity(x: number, z: number): number {
  const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  return smoothstep(VILLAGE.r + 35, VILLAGE.r * 0.45, dv) * (0.6 + n.noise(x / 30, z / 30) * 0.4);
}

export interface Exclusion { x: number; z: number; r?: number; hx?: number; hz?: number; rot?: number; }

export class Exclusions {
  list: Exclusion[] = [];
  circle(x: number, z: number, r: number) { this.list.push({ x, z, r }); }
  rect(x: number, z: number, hx: number, hz: number, rot = 0) { this.list.push({ x, z, hx, hz, rot }); }
  blocked(x: number, z: number, pad = 0): boolean {
    for (const e of this.list) {
      if (e.r !== undefined) { if (Math.hypot(x - e.x, z - e.z) < e.r + pad) return true; continue; }
      const c = Math.cos(e.rot ?? 0), s = Math.sin(e.rot ?? 0);
      const dx = x - e.x, dz = z - e.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < e.hx! + pad && Math.abs(lz) < e.hz! + pad) return true;
    }
    return false;
  }
}
