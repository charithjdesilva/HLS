// Generates the terrain heightfield and surface mask maps for the demo region.
// The same data drives rendering, physics, vegetation placement and footsteps.
import { Simplex2, clamp, lerp, smoothstep, distToSegment, V2 } from '../core/noise';
import {
  WORLD_SIZE, PLAY_RADIUS, RESERVOIR, BUND_ARC, VILLAGE, MONASTERY, ROYAL_GARDEN, HILL_STUPA,
  PADDY, paddyPlot, PATHS, STREAM, STREAM_BED_START, STREAM_BED_END, CANAL, CANAL_LEVEL_START,
  CANAL_LEVEL_END, STUPA, POND, MARKET,
} from './Layout';

export const GRID = 512;
export const MASK = 1024;
export type Surface = 'grass' | 'dirt' | 'stone' | 'sand' | 'mud' | 'water' | 'wood';

export class Heightfield {
  readonly size = WORLD_SIZE;
  readonly n = GRID;
  readonly cell = WORLD_SIZE / GRID;
  heights = new Float32Array((GRID + 1) * (GRID + 1));
  // Surface masks at MASK resolution (0..255): dirt, stone, sand, mud
  dirt = new Uint8Array(MASK * MASK);
  stone = new Uint8Array(MASK * MASK);
  sand = new Uint8Array(MASK * MASK);
  mud = new Uint8Array(MASK * MASK);
  streamLevels: number[] = [];
  canalLevels: number[] = [];
  private noise = new Simplex2(1337);
  private noise2 = new Simplex2(7);

  build(): void {
    this.buildMasks();
    const N = this.n, half = this.size / 2, c = this.cell;
    const raw = new Float32Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++) {
      const z = -half + j * c;
      for (let i = 0; i <= N; i++) {
        const x = -half + i * c;
        raw[j * (N + 1) + i] = this.baseHeight(x, z);
      }
    }
    // Stream bed levels from raw terrain (monotonically decreasing)
    this.streamLevels = this.computeChannelLevels(STREAM, raw, STREAM_BED_START, STREAM_BED_END, 2.2);
    this.canalLevels = CANAL.map((_, i) => lerp(CANAL_LEVEL_START, CANAL_LEVEL_END, i / (CANAL.length - 1)));

    // Blurred copy used to smooth terrain under paths
    const blur = boxBlur(raw, N + 1, 3);
    const h = this.heights;
    for (let j = 0; j <= N; j++) {
      const z = -half + j * c;
      for (let i = 0; i <= N; i++) {
        const x = -half + i * c;
        const k = j * (N + 1) + i;
        const pw = this.maskSample(this.dirt, x, z) / 255 + this.maskSample(this.stone, x, z) / 255;
        let v = lerp(raw[k], blur[k], clamp(pw * 1.2, 0, 1));
        v = this.applyChannels(x, z, v);
        h[k] = v;
      }
    }
  }

  private computeChannelLevels(pts: V2[], raw: Float32Array, start: number, end: number, depth: number) {
    const out: number[] = [];
    let run = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const t = i / (pts.length - 1);
      const target = lerp(start, end, t);
      const g = this.sampleRaw(raw, pts[i][0], pts[i][1]) - depth;
      run = Math.min(run, Math.min(target, g));
      out.push(run);
    }
    return out;
  }

  private sampleRaw(raw: Float32Array, x: number, z: number) {
    const N = this.n, half = this.size / 2;
    const fx = clamp((x + half) / this.cell, 0, N - 0.001), fz = clamp((z + half) / this.cell, 0, N - 0.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    return raw[j * (N + 1) + i];
  }

  /** Terrain before channels are carved. */
  private baseHeight(x: number, z: number): number {
    const n = this.noise;
    let h = 4.2 + n.fbm(x / 420, z / 420, 3) * 3.2 + n.fbm(x / 90, z / 90, 3) * 0.9;

    // Gentle regional slope: higher towards north-east catchment, lower to the south-east
    h += clamp(-z / 260, -1, 1.2) * 1.2;

    // Western highlands
    const west = smoothstep(-250, -560, x);
    h += west * (14 + n.fbm(x / 140, z / 140, 4) * 12) * west;
    // Rocky hill with the hill shrine
    const dh = Math.hypot(x - HILL_STUPA.x, z - HILL_STUPA.z);
    const hill = Math.exp(-(dh * dh) / (2 * 46 * 46));
    h += hill * (HILL_STUPA.h - 6) * (1 + n.noise(x / 18, z / 18) * 0.08);
    if (dh < 16) h = lerp(h, HILL_STUPA.h, smoothstep(16, 10, dh));

    // Outer ring of hills to close off the region visually
    const r = Math.hypot(x, z);
    const edge = smoothstep(PLAY_RADIUS - 40, PLAY_RADIUS + 150, r);
    h += edge * (26 + n.fbm(x / 120, z / 120, 4) * 18);

    // Reservoir basin + natural rim + engineered bund
    const ex = (x - RESERVOIR.x) / RESERVOIR.rx, ez = (z - RESERVOIR.z) / RESERVOIR.rz;
    const d = Math.hypot(ex, ez);
    let ang = Math.atan2(ez, ex); if (ang < 0) ang += Math.PI * 2;
    const inBund = smoothstep(BUND_ARC.from - 0.12, BUND_ARC.from + 0.1, ang) * smoothstep(BUND_ARC.to + 0.12, BUND_ARC.to - 0.1, ang);
    if (d < 2.0) {
      const natRim = 9.6 + n.fbm(x / 70, z / 70, 2) * 1.5;
      const nat = lerp(natRim, h, smoothstep(1.15, 1.9, d));
      const bund = d < 1.13 ? 10.6 : lerp(10.6, h, smoothstep(1.13, 1.3, d));
      const outside = lerp(nat, bund, inBund);
      const basin = lerp(RESERVOIR.level - 4.8 + n.fbm(x / 60, z / 60, 2) * 0.8, RESERVOIR.level + 0.5, smoothstep(0.35, 1.0, d));
      h = lerp(basin, outside, smoothstep(0.96, 1.08, d));
    }

    // Flatten zones (settlements, monastery, garden)
    h = flatten(h, x, z, VILLAGE.x, VILLAGE.z, VILLAGE.r, 40, VILLAGE.h + n.noise(x / 50, z / 50) * 0.35);
    h = flatten(h, x, z, MARKET.x, MARKET.z, MARKET.r, 14, VILLAGE.h - 0.1);
    h = flatten(h, x, z, MONASTERY.x, MONASTERY.z, MONASTERY.r, 50, MONASTERY.h + n.noise(x / 70, z / 70) * 0.25);
    h = flatten(h, x, z, ROYAL_GARDEN.x, ROYAL_GARDEN.z, ROYAL_GARDEN.r, 22, ROYAL_GARDEN.h);
    h = flattenRect(h, x, z, STUPA.x, STUPA.z, STUPA.terrace / 2 + 8, STUPA.terrace / 2 + 8, 14, MONASTERY.h);

    // Paddy terraces (flat plots slightly below the water surface)
    const pm = rectWeight(x, z, PADDY.x0, PADDY.z0, PADDY.x1, PADDY.z1, 22);
    if (pm > 0) {
      const w = (PADDY.x1 - PADDY.x0) / PADDY.cols, dd = (PADDY.z1 - PADDY.z0) / PADDY.rows;
      const c = clamp(Math.floor((x - PADDY.x0) / w), 0, PADDY.cols - 1);
      const rr = clamp(Math.floor((z - PADDY.z0) / dd), 0, PADDY.rows - 1);
      const ph = paddyPlot(c, rr).h - 0.22;
      h = lerp(h, ph, pm);
    }

    // Royal garden pool
    const gw = rectWeight(x, z, ROYAL_GARDEN.x - 8.5, ROYAL_GARDEN.z + 6 - 5, ROYAL_GARDEN.x + 8.5, ROYAL_GARDEN.z + 6 + 5, 1.5);
    h = lerp(h, ROYAL_GARDEN.h - 1.9, gw);
    // Twin pond pit (stone tank built inside)
    const pw = rectWeight(x, z, POND.x - POND.w / 2 - 2, POND.z - POND.d / 2 - 2, POND.x + POND.w / 2 + 2, POND.z + POND.d / 2 + 2, 3);
    h = lerp(h, MONASTERY.h - POND.depth - 0.5, pw);
    return h;
  }

  private applyChannels(x: number, z: number, h: number): number {
    // Stream
    const s = this.channelQuery(STREAM, x, z, 26);
    if (s) {
      const bed = this.streamLevels[s.idx] * (1 - s.t) + this.streamLevels[Math.min(s.idx + 1, STREAM.length - 1)] * s.t - 1.0;
      const prof = bed + smoothstep(3.0, 13, s.d) * 9 + smoothstep(1, 3.0, s.d) * 0.8;
      h = Math.min(h, prof);
    }
    // Canal with levees
    const c = this.channelQuery(CANAL, x, z, 10);
    if (c) {
      const lvl = this.canalLevels[c.idx] * (1 - c.t) + this.canalLevels[Math.min(c.idx + 1, CANAL.length - 1)] * c.t;
      if (c.d < 1.6) h = lvl - 0.9;
      else if (c.d < 4.5) h = Math.max(lerp(lvl - 0.9, lvl + 0.45, smoothstep(1.6, 2.6, c.d)), lerp(lvl + 0.45, h, smoothstep(2.8, 4.5, c.d)));
      else h = Math.max(h, lerp(lvl + 0.45, h, smoothstep(4.5, 10, c.d)));
    }
    return h;
  }

  channelQuery(pts: V2[], x: number, z: number, maxD: number) {
    // Quick reject by bounding box
    let best = Infinity, bi = -1, bt = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (x < Math.min(a[0], b[0]) - maxD || x > Math.max(a[0], b[0]) + maxD) continue;
      if (z < Math.min(a[1], b[1]) - maxD || z > Math.max(a[1], b[1]) + maxD) continue;
      const r = distToSegment(x, z, a[0], a[1], b[0], b[1]);
      if (r.d < best) { best = r.d; bi = i; bt = r.t; }
    }
    if (bi < 0 || best > maxD) return null;
    return { d: best, idx: bi, t: bt };
  }

  // ---------- masks ----------
  private buildMasks() {
    const M = MASK, half = this.size / 2, scale = M / this.size;
    const mk = () => { const cv = document.createElement('canvas'); cv.width = cv.height = M; const g = cv.getContext('2d')!; g.lineCap = 'round'; g.lineJoin = 'round'; return { cv, g }; };
    const dirt = mk(), stone = mk(), sand = mk(), mud = mk();
    const toC = (x: number) => (x + half) * scale;
    const strokePath = (g: CanvasRenderingContext2D, pts: V2[], w: number, a = 1) => {
      g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w * scale;
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(toC(p[0]), toC(p[1])) : g.moveTo(toC(p[0]), toC(p[1])))); g.stroke();
    };
    const disc = (g: CanvasRenderingContext2D, x: number, z: number, r: number, a: number) => {
      const gr = g.createRadialGradient(toC(x), toC(z), 0, toC(x), toC(z), r * scale);
      gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.6, `rgba(255,255,255,${a * 0.7})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(toC(x), toC(z), r * scale, 0, Math.PI * 2); g.fill();
    };
    for (const p of PATHS) {
      const tgt = p.kind === 'stone' ? stone.g : p.kind === 'sand' ? sand.g : dirt.g;
      if (p.kind === 'dirt') strokePath(dirt.g, p.pts, p.width * 1.9, 0.35);
      strokePath(tgt, p.pts, p.width, 1);
    }
    // Trodden earth in village and market
    disc(dirt.g, VILLAGE.x, VILLAGE.z - 5, 60, 0.55);
    disc(dirt.g, MARKET.x, MARKET.z, 30, 0.95);
    // Sand courtyard (maluwa) around monastery buildings
    disc(sand.g, MONASTERY.x, MONASTERY.z + 10, 150, 1.0);
    disc(sand.g, MONASTERY.x, MONASTERY.z, 110, 1.0);
    disc(sand.g, 0, -130, 45, 1.0);
    // Paddy mud and bund tracks
    mud.g.fillStyle = '#fff';
    mud.g.fillRect(toC(PADDY.x0), toC(PADDY.z0), (PADDY.x1 - PADDY.x0) * scale, (PADDY.z1 - PADDY.z0) * scale);
    // Reservoir shore sand
    sand.g.strokeStyle = 'rgba(255,255,255,0.8)'; sand.g.lineWidth = 14 * scale;
    sand.g.beginPath(); sand.g.ellipse(toC(RESERVOIR.x), toC(RESERVOIR.z), RESERVOIR.rx * 0.97 * scale, RESERVOIR.rz * 0.97 * scale, 0, 0, Math.PI * 2); sand.g.stroke();
    // Stream banks
    strokePath(sand.g, STREAM, 7, 0.6);
    strokePath(dirt.g, CANAL, 7, 0.7);

    const read = (cv: HTMLCanvasElement, out: Uint8Array) => {
      const d = cv.getContext('2d')!.getImageData(0, 0, M, M).data;
      for (let i = 0; i < M * M; i++) out[i] = d[i * 4 + 3] === 0 ? 0 : Math.round((d[i * 4] * d[i * 4 + 3]) / 255);
    };
    read(dirt.cv, this.dirt); read(stone.cv, this.stone); read(sand.cv, this.sand); read(mud.cv, this.mud);
  }

  maskSample(arr: Uint8Array, x: number, z: number): number {
    const M = MASK, half = this.size / 2;
    const fx = clamp(((x + half) / this.size) * M - 0.5, 0, M - 1.001);
    const fz = clamp(((z + half) / this.size) * M - 0.5, 0, M - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const a = arr[j * M + i], b = arr[j * M + i + 1], c = arr[(j + 1) * M + i], d = arr[(j + 1) * M + i + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  }

  /** Bilinear terrain height (matches the rendered triangles closely). */
  height(x: number, z: number): number {
    const N = this.n, half = this.size / 2;
    const fx = clamp((x + half) / this.cell, 0, N - 0.0001);
    const fz = clamp((z + half) / this.cell, 0, N - 0.0001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const h = this.heights, W = N + 1;
    const a = h[j * W + i], b = h[j * W + i + 1], c = h[(j + 1) * W + i], d = h[(j + 1) * W + i + 1];
    // Match triangle split used by PlaneGeometry-style indexing (a-c-b / c-d-b)
    if (tx + tz <= 1) return a + (b - a) * tx + (c - a) * tz;
    return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  }

  normal(x: number, z: number): [number, number, number] {
    const e = this.cell;
    const hx = this.height(x + e, z) - this.height(x - e, z);
    const hz = this.height(x, z + e) - this.height(x, z - e);
    const nx = -hx, ny = 2 * e, nz = -hz;
    const l = Math.hypot(nx, ny, nz);
    return [nx / l, ny / l, nz / l];
  }

  streamLevelAt(x: number, z: number): number | null {
    const s = this.channelQuery(STREAM, x, z, 5);
    if (!s) return null;
    return this.streamLevels[s.idx] * (1 - s.t) + this.streamLevels[Math.min(s.idx + 1, STREAM.length - 1)] * s.t;
  }
  canalLevelAt(x: number, z: number): number | null {
    const s = this.channelQuery(CANAL, x, z, 1.7);
    if (!s) return null;
    return this.canalLevels[s.idx] * (1 - s.t) + this.canalLevels[Math.min(s.idx + 1, CANAL.length - 1)] * s.t;
  }

  /** Water surface height at a point, or -Infinity if dry. */
  waterLevel(x: number, z: number): number {
    const ex = (x - RESERVOIR.x) / RESERVOIR.rx, ez = (z - RESERVOIR.z) / RESERVOIR.rz;
    if (ex * ex + ez * ez < 1.2) return RESERVOIR.level;
    const s = this.streamLevelAt(x, z); if (s !== null) return s;
    const c = this.canalLevelAt(x, z); if (c !== null) return c;
    if (Math.abs(x - POND.x) < POND.w / 2 && Math.abs(z - POND.z) < POND.d / 2) return MONASTERY.h - 0.9;
    if (Math.abs(x - ROYAL_GARDEN.x) < 7.7 && Math.abs(z - ROYAL_GARDEN.z - 6) < 4.2) return ROYAL_GARDEN.h - 0.35;
    if (x > PADDY.x0 && x < PADDY.x1 && z > PADDY.z0 && z < PADDY.z1) {
      const w = (PADDY.x1 - PADDY.x0) / PADDY.cols, d = (PADDY.z1 - PADDY.z0) / PADDY.rows;
      const c2 = Math.floor((x - PADDY.x0) / w), r = Math.floor((z - PADDY.z0) / d);
      return paddyPlot(c2, r).h - 0.05;
    }
    return -Infinity;
  }

  surfaceAt(x: number, z: number): Surface {
    const g = this.height(x, z);
    if (this.waterLevel(x, z) > g + 0.08) return 'water';
    const st = this.maskSample(this.stone, x, z), di = this.maskSample(this.dirt, x, z);
    const sa = this.maskSample(this.sand, x, z), mu = this.maskSample(this.mud, x, z);
    const m = Math.max(st, di, sa, mu);
    if (m < 90) return 'grass';
    if (m === st) return 'stone';
    if (m === mu) return 'mud';
    if (m === sa) return 'sand';
    return 'dirt';
  }

  /** Suitability for vegetation (0 = none). */
  vegetationMask(x: number, z: number): number {
    const m = Math.max(this.maskSample(this.stone, x, z), this.maskSample(this.dirt, x, z) * 1.3, this.maskSample(this.sand, x, z), this.maskSample(this.mud, x, z)) / 255;
    return clamp(1 - m, 0, 1);
  }
}

function flatten(h: number, x: number, z: number, cx: number, cz: number, r: number, blend: number, target: number) {
  const d = Math.hypot(x - cx, z - cz);
  const w = smoothstep(r + blend, r, d);
  return lerp(h, target, w);
}
function flattenRect(h: number, x: number, z: number, cx: number, cz: number, hw: number, hd: number, blend: number, target: number) {
  const dx = Math.max(0, Math.abs(x - cx) - hw), dz = Math.max(0, Math.abs(z - cz) - hd);
  const w = smoothstep(blend, 0, Math.hypot(dx, dz));
  return lerp(h, target, w);
}
function rectWeight(x: number, z: number, x0: number, z0: number, x1: number, z1: number, blend: number) {
  const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1);
  return smoothstep(blend, 0, Math.hypot(dx, dz));
}
function boxBlur(src: Float32Array, W: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    let s = 0, n = 0;
    for (let k = -r; k <= r; k++) { const ii = i + k; if (ii >= 0 && ii < W) { s += src[j * W + ii]; n++; } }
    tmp[j * W + i] = s / n;
  }
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    let s = 0, n = 0;
    for (let k = -r; k <= r; k++) { const jj = j + k; if (jj >= 0 && jj < W) { s += tmp[jj * W + i]; n++; } }
    out[j * W + i] = s / n;
  }
  return out;
}
