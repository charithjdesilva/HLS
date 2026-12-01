// Procedurally painted textures. Everything is generated at load time so the
// game ships without third-party texture assets (no licensing concerns) and
// the look stays coherent: soft, painterly "anime-realism".
import * as THREE from 'three';
import { mulberry32, Simplex2 } from '../core/noise';

let TEX_SIZE = 512;
export function setTextureSize(s: number) { TEX_SIZE = s; }
let maxAniso = 4;
export function setMaxAnisotropy(a: number) { maxAniso = a; }

const cache = new Map<string, THREE.Texture>();

type Painter = (g: CanvasRenderingContext2D, s: number, rnd: () => number, n: Simplex2) => void;

function make(key: string, painter: Painter, opts: { repeat?: boolean; srgb?: boolean; size?: number; bleed?: boolean } = {}): THREE.Texture {
  const c = cache.get(key);
  if (c) return c;
  const s = opts.size ?? TEX_SIZE;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const g = cv.getContext('2d')!;
  painter(g, s, mulberry32(key.length * 977 + key.charCodeAt(0) * 31), new Simplex2(key.charCodeAt(0) + key.length));
  if (opts.bleed) bleed(g, s);
  const t = new THREE.CanvasTexture(cv);
  if (opts.repeat !== false) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  cache.set(key, t);
  return t;
}

/** Give fully transparent pixels the average colour of opaque ones so that
 *  mipmapping/alpha-testing does not produce dark fringes on foliage. */
function bleed(g: CanvasRenderingContext2D, s: number) {
  const img = g.getImageData(0, 0, s, s), d = img.data;
  let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
  if (!n) return;
  r /= n; gg /= n; b /= n;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a < 255) { const k = a / 255; d[i] = d[i] * k + r * (1 - k); d[i + 1] = d[i + 1] * k + gg * (1 - k); d[i + 2] = d[i + 2] * k + b * (1 - k); }
  }
  g.putImageData(img, 0, 0);
}

/** Tileable noise field painted pixel by pixel (uses torus mapping for seamless tiling). */
function noiseFill(g: CanvasRenderingContext2D, s: number, n: Simplex2, freq: number, colorFn: (v: number, x: number, y: number) => [number, number, number]) {
  const img = g.createImageData(s, s);
  const R = freq / (Math.PI * 2);
  for (let y = 0; y < s; y++) {
    const ay = (y / s) * Math.PI * 2;
    for (let x = 0; x < s; x++) {
      const ax = (x / s) * Math.PI * 2;
      // 4D torus approximated with two 2D samples
      const v = 0.5 + 0.5 * (n.fbm(Math.cos(ax) * R + 10, Math.sin(ax) * R + Math.cos(ay) * R * 0.7, 4) * 0.6 +
        n.fbm(Math.sin(ay) * R + 40, Math.cos(ay) * R + Math.sin(ax) * R * 0.7, 4) * 0.6);
      const [r, gg, b] = colorFn(Math.min(1, Math.max(0, v)), x, y);
      const k = (y * s + x) * 4;
      img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}

function speckle(g: CanvasRenderingContext2D, s: number, rnd: () => number, count: number, colors: string[], minR: number, maxR: number, alpha = 0.5) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * s, y = rnd() * s, r = minR + rnd() * (maxR - minR);
    g.globalAlpha = alpha * (0.4 + rnd() * 0.6);
    g.fillStyle = colors[Math.floor(rnd() * colors.length)];
    for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) {
      if (x + ox < -r || x + ox > s + r || y + oy < -r || y + oy > s + r) continue;
      g.beginPath(); g.ellipse(x + ox, y + oy, r, r * (0.6 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2); g.fill();
    }
  }
  g.globalAlpha = 1;
}

const mix = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export const Tex = {
  grass: () => make('grass', (g, s, rnd, n) => {
    noiseFill(g, s, n, 6, (v) => mix([78, 112, 40], [128, 150, 58], v));
    // painterly blades
    for (let i = 0; i < s * 9; i++) {
      const x = rnd() * s, y = rnd() * s, l = 3 + rnd() * 8;
      g.strokeStyle = rnd() < 0.5 ? `rgba(160,180,70,${0.25 + rnd() * 0.25})` : `rgba(45,80,28,${0.2 + rnd() * 0.25})`;
      g.lineWidth = 1 + rnd() * 1.2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 3, y - l); g.stroke();
    }
    speckle(g, s, rnd, 60, ['#c9b26a', '#8f8a3e'], 2, 6, 0.25);
  }),
  dirt: () => make('dirt', (g, s, rnd, n) => {
    noiseFill(g, s, n, 5, (v) => mix([140, 98, 62], [190, 146, 98], v));
    speckle(g, s, rnd, s * 2, ['#7d5a3c', '#d8b585', '#a07650'], 0.6, 2.4, 0.5);
    speckle(g, s, rnd, 40, ['#6e5038', '#c8a274'], 5, 12, 0.18);
  }),
  sand: () => make('sand', (g, s, rnd, n) => {
    noiseFill(g, s, n, 7, (v) => mix([206, 186, 150], [236, 222, 192], v));
    speckle(g, s, rnd, s * 3, ['#b89c74', '#fff6e0', '#a8906c'], 0.5, 1.5, 0.45);
  }),
  mud: () => make('mud', (g, s, rnd, n) => {
    noiseFill(g, s, n, 5, (v) => mix([70, 56, 38], [110, 92, 60], v));
    speckle(g, s, rnd, s, ['#4a3a26', '#8a7a50'], 1, 4, 0.4);
  }),
  rock: () => make('rock', (g, s, rnd, n) => {
    noiseFill(g, s, n, 4, (v) => mix([96, 90, 82], [170, 162, 148], Math.pow(v, 0.9)));
    g.globalAlpha = 0.35;
    for (let i = 0; i < 30; i++) {
      g.strokeStyle = rnd() < 0.5 ? '#3f3a35' : '#ddd3c0';
      g.lineWidth = 0.8 + rnd() * 1.5;
      g.beginPath(); let x = rnd() * s, y = rnd() * s; g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 50; y += (rnd() - 0.3) * 40; g.lineTo(x, y); }
      g.stroke();
    }
    g.globalAlpha = 1;
    speckle(g, s, rnd, s, ['#2f2c28', '#e9e0cc', '#6b6458'], 0.5, 1.8, 0.4);
  }),
  // Granite paving slabs (monastery walkways)
  paving: () => make('paving', (g, s, rnd, n) => {
    noiseFill(g, s, n, 6, (v) => mix([150, 140, 124], [196, 186, 168], v));
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      const y = (r / rows) * s; const h = s / rows;
      let x = (r % 2) * s * 0.17;
      while (x < s * 1.2) {
        const w = s * (0.22 + rnd() * 0.18);
        const tt = rnd(); g.fillStyle = `rgba(${150 + tt * 40},${142 + tt * 38},${126 + tt * 34},0.4)`;
        g.fillRect(x, y, w, h); g.fillRect(x - s, y, w, h);
        g.strokeStyle = 'rgba(80,70,58,0.55)'; g.lineWidth = 2;
        g.strokeRect(x, y, w, h); g.strokeRect(x - s, y, w, h);
        x += w;
      }
    }
    speckle(g, s, rnd, s * 2, ['#5c544a', '#e6dccb'], 0.5, 1.4, 0.4);
  }),
  // Lime plaster (stupa, walls) – slightly warm white with soft weathering
  plaster: () => make('plaster', (g, s, rnd, n) => {
    noiseFill(g, s, n, 4, (v) => mix([214, 206, 190], [246, 242, 232], Math.pow(v, 0.7)));
    speckle(g, s, rnd, 80, ['#c8bca4', '#b5a68b'], 3, 18, 0.12);
    speckle(g, s, rnd, s, ['#a89a80'], 0.4, 1.2, 0.3);
  }),
  brick: () => make('brick', (g, s, rnd, n) => {
    g.fillStyle = '#8a6a52'; g.fillRect(0, 0, s, s);
    const rows = 16, bh = s / rows, bw = s / 5;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * bw * 0.5;
      for (let c = -1; c < 6; c++) {
        const x = c * bw + off, y = r * bh;
        const t = rnd();
        g.fillStyle = `rgb(${150 + t * 50},${80 + t * 30},${52 + t * 22})`;
        g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      }
    }
    speckle(g, s, rnd, s, ['#5a3c2a', '#d29a74'], 0.5, 1.5, 0.35);
  }),
  roofTile: () => make('roofTile', (g, s, rnd) => {
    g.fillStyle = '#7a3a22'; g.fillRect(0, 0, s, s);
    const cols = 12, rows = 10, cw = s / cols, rh = s / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * cw + ((r % 2) * cw) / 2, y = r * rh, t = rnd();
      const gr = g.createLinearGradient(x, 0, x + cw, 0);
      gr.addColorStop(0, `rgb(${120 + t * 30},${52 + t * 18},${32})`);
      gr.addColorStop(0.5, `rgb(${178 + t * 40},${86 + t * 30},${52 + t * 16})`);
      gr.addColorStop(1, `rgb(${110 + t * 30},${48 + t * 14},${30})`);
      g.fillStyle = gr;
      for (const ox of [0, -s]) { g.beginPath(); g.roundRect(x + ox + 1, y, cw - 2, rh * 1.1, [0, 0, cw / 2, cw / 2]); g.fill(); }
      g.fillStyle = 'rgba(40,16,8,0.35)'; g.fillRect(x, y + rh * 0.95, cw, rh * 0.12);
    }
    speckle(g, s, rnd, 50, ['#4e5a36', '#3d2a1a'], 2, 8, 0.15);
  }),
  thatch: () => make('thatch', (g, s, rnd) => {
    g.fillStyle = '#8c6d3c'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < s * 12; i++) {
      const x = rnd() * s, y = rnd() * s, l = 18 + rnd() * 30, t = rnd();
      g.strokeStyle = `rgba(${150 + t * 70},${115 + t * 60},${60 + t * 40},${0.35 + rnd() * 0.4})`;
      g.lineWidth = 0.8 + rnd() * 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 6, y + l); g.stroke();
      if (y + l > s) { g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + (rnd() - 0.5) * 6, y + l - s); g.stroke(); }
    }
    for (let r = 0; r < 6; r++) { g.fillStyle = 'rgba(50,34,16,0.25)'; g.fillRect(0, (r / 6) * s, s, 3); }
  }),
  // Woven coconut-frond (cadjan) roofing
  cadjan: () => make('cadjan', (g, s, rnd) => {
    g.fillStyle = '#8a7a4a'; g.fillRect(0, 0, s, s);
    const n = 24;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const t = rnd(), x = (i / n) * s, y = (j / n) * s, w = s / n;
      g.fillStyle = `rgb(${150 + t * 45},${128 + t * 40},${76 + t * 30})`;
      if ((i + j) % 2) g.fillRect(x, y + 1, w, w - 2); else g.fillRect(x + 1, y, w - 2, w);
    }
    g.globalAlpha = 0.3; speckle(g, s, rnd, s, ['#4a3e22', '#d8c890'], 0.5, 2, 0.5); g.globalAlpha = 1;
  }),
  wood: () => make('wood', (g, s, rnd, n) => {
    noiseFill(g, s, n, 3, (v, x) => {
      const grain = 0.5 + 0.5 * Math.sin(x * 0.12 + v * 14);
      return mix([92, 60, 36], [150, 104, 64], grain * 0.6 + v * 0.4);
    });
    speckle(g, s, rnd, 20, ['#3e2614'], 2, 5, 0.4);
  }),
  bark: () => make('bark', (g, s, rnd, n) => {
    noiseFill(g, s, n, 6, (v, x) => mix([96, 80, 64], [168, 148, 124], (0.5 + 0.5 * Math.sin(x * 0.09 + v * 9)) * 0.5 + v * 0.5));
    for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(50,38,28,${0.2 + rnd() * 0.3})`; g.lineWidth = 1 + rnd() * 2; const x = rnd() * s; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (rnd() - 0.5) * 20, s * 0.3, x + (rnd() - 0.5) * 20, s * 0.6, x + (rnd() - 0.5) * 10, s); g.stroke(); }
  }),
  // Wattle-and-daub / clay wall
  clay: () => make('clay', (g, s, rnd, n) => {
    noiseFill(g, s, n, 5, (v) => mix([164, 112, 74], [204, 156, 108], v));
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(120,80,50,${0.12 + rnd() * 0.2})`; g.lineWidth = 2 + rnd() * 5;
      const x = rnd() * s, y = rnd() * s; g.beginPath(); g.arc(x, y, 10 + rnd() * 30, rnd() * 6, rnd() * 6 + 1.5); g.stroke();
    }
    speckle(g, s, rnd, s * 1.5, ['#7e5638', '#e0b88a'], 0.5, 1.6, 0.35);
  }),
  // Carved granite (pillars, guardstones)
  granite: () => make('granite', (g, s, rnd, n) => {
    noiseFill(g, s, n, 8, (v) => mix([132, 124, 112], [190, 182, 166], v));
    speckle(g, s, rnd, s * 5, ['#3a3631', '#f0e8d8', '#7b7266', '#9c8a76'], 0.4, 1.3, 0.55);
  }),
  water: () => make('waterNormal', (g, s, rnd, n) => {
    // Normal map from layered noise
    const img = g.createImageData(s, s);
    const hgt = new Float32Array(s * s);
    const R = 5 / (Math.PI * 2);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const ax = (x / s) * Math.PI * 2, ay = (y / s) * Math.PI * 2;
      hgt[y * s + x] = n.fbm(Math.cos(ax) * R + Math.cos(ay) * R * 0.5, Math.sin(ax) * R + Math.sin(ay) * R, 4);
    }
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const l = hgt[y * s + ((x - 1 + s) % s)], r = hgt[y * s + ((x + 1) % s)];
      const u = hgt[((y - 1 + s) % s) * s + x], d = hgt[((y + 1) % s) * s + x];
      let nx = (l - r) * 3, ny = (u - d) * 3, nz = 1; const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const k = (y * s + x) * 4;
      img.data[k] = (nx * 0.5 + 0.5) * 255; img.data[k + 1] = (ny * 0.5 + 0.5) * 255; img.data[k + 2] = (nz * 0.5 + 0.5) * 255; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false, size: 256 }),
  cloth: (color: string, pattern: 'plain' | 'border' | 'stripe' = 'plain', accent = '#c9a24a') => make('cloth' + color + pattern + accent, (g, s, rnd) => {
    g.fillStyle = color; g.fillRect(0, 0, s, s);
    // weave texture
    g.globalAlpha = 0.08;
    for (let i = 0; i < s; i += 2) { g.fillStyle = i % 4 ? '#000' : '#fff'; g.fillRect(0, i, s, 1); g.fillRect(i, 0, 1, s); }
    g.globalAlpha = 1;
    if (pattern === 'border') {
      g.fillStyle = accent; g.fillRect(0, s * 0.86, s, s * 0.08);
      g.fillRect(0, s * 0.80, s, s * 0.02);
    } else if (pattern === 'stripe') {
      for (let i = 0; i < 8; i++) { g.fillStyle = accent; g.globalAlpha = 0.7; g.fillRect(0, (i / 8) * s, s, s * 0.025); }
      g.globalAlpha = 1;
    }
  }, { size: 128 }),
  leaf: (kind: 'broad' | 'bodhi' | 'frond' | 'banana' | 'na' | 'palmyrah') => make('leaf' + kind, (g, s, rnd) => {
    g.clearRect(0, 0, s, s);
    const drawLeaf = (x: number, y: number, len: number, wid: number, ang: number, col: string, tip = 0.2) => {
      g.save(); g.translate(x, y); g.rotate(ang);
      g.fillStyle = col;
      g.beginPath(); g.moveTo(0, 0);
      g.bezierCurveTo(wid, len * 0.25, wid * 0.8, len * (0.85 - tip), 0, len);
      g.bezierCurveTo(-wid * 0.8, len * (0.85 - tip), -wid, len * 0.25, 0, 0); g.fill();
      g.strokeStyle = 'rgba(30,50,10,0.35)'; g.lineWidth = Math.max(1, wid * 0.08);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, len * 0.95); g.stroke();
      g.restore();
    };
    const greens = kind === 'na' ? ['#355f26', '#43702c', '#527f32', '#638e3a', '#77a044', '#c0603e'] :
      kind === 'bodhi' ? ['#4a7e2e', '#5c9236', '#6ea43e', '#86b44c'] :
      ['#3a6a26', '#4a7c2e', '#5a8c34', '#6e9c3c', '#84ac46'];
    if (kind === 'frond' || kind === 'palmyrah') {
      // pinnate frond / fan drawn on full card
      g.strokeStyle = '#6b6a2c'; g.lineWidth = s * 0.02;
      if (kind === 'frond') {
        g.beginPath(); g.moveTo(s * 0.5, 0); g.quadraticCurveTo(s * 0.52, s * 0.5, s * 0.5, s); g.stroke();
        for (let i = 0; i < 46; i++) {
          const t = i / 46, y = t * s, l = s * 0.48 * Math.sin(Math.PI * (0.15 + t * 0.8)) + 6;
          const col = greens[Math.floor(rnd() * greens.length)];
          for (const side of [-1, 1]) {
            g.save(); g.translate(s * 0.5, y); g.rotate(side * (1.1 - t * 0.3));
            g.fillStyle = col; g.beginPath(); g.ellipse(0, l / 2, s * 0.012, l / 2, 0, 0, Math.PI * 2); g.fill(); g.restore();
          }
        }
      } else {
        for (let i = 0; i < 40; i++) {
          const a = -Math.PI * 0.9 + (i / 40) * Math.PI * 0.8 - Math.PI * 0.05;
          g.save(); g.translate(s * 0.5, s * 0.98); g.rotate(a + Math.PI / 2);
          g.fillStyle = greens[Math.floor(rnd() * greens.length)];
          g.beginPath(); g.ellipse(0, -s * 0.45, s * 0.02, s * 0.45, 0, 0, Math.PI * 2); g.fill(); g.restore();
        }
      }
      return;
    }
    if (kind === 'banana') {
      g.fillStyle = '#5f8f34'; g.beginPath(); g.ellipse(s / 2, s / 2, s * 0.22, s * 0.49, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(200,220,120,0.6)'; g.lineWidth = 3; g.beginPath(); g.moveTo(s / 2, 2); g.lineTo(s / 2, s - 2); g.stroke();
      g.strokeStyle = 'rgba(40,70,20,0.3)'; g.lineWidth = 1;
      for (let i = 0; i < 40; i++) { const y = (i / 40) * s; g.beginPath(); g.moveTo(s / 2, y); g.lineTo(s * 0.3, y + 10); g.moveTo(s / 2, y); g.lineTo(s * 0.7, y + 10); g.stroke(); }
      return;
    }
    // A soft "clump" of leaves: dense, shaded centre and leafy, irregular edges (anime-style foliage)
    g.fillStyle = kind === 'bodhi' ? '#4a7a30' : kind === 'na' ? '#43702c' : '#466f2a'; g.fillRect(0, 0, 16, 16); // swatch used by canopy cores
    const cx0 = s / 2, cy0 = s / 2, R = s * 0.4;
    const count = kind === 'bodhi' ? 150 : 170;
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2, rr = R * Math.sqrt(rnd()) * (0.35 + 0.65 * (i / count));
      const cx = cx0 + Math.cos(a) * rr, cy = cy0 + Math.sin(a) * rr * 0.92;
      const len = s * (kind === 'bodhi' ? 0.11 : 0.095) * (0.75 + rnd() * 0.5);
      // shade: darker towards the lower-inner part of the clump, light on the upper rim
      const lightK = Math.min(1, Math.max(0, 0.45 + (cy0 - cy) / (R * 2.2) + rr / (R * 2.4) + (rnd() - 0.5) * 0.25));
      const ci = Math.min(greens.length - 1, Math.floor(lightK * greens.length));
      const ang = a + Math.PI / 2 + (rnd() - 0.5) * 1.2; // leaves fan outwards
      drawLeaf(cx, cy, len, len * (kind === 'bodhi' ? 0.6 : 0.36), ang, greens[ci], kind === 'bodhi' ? -0.15 : 0.2);
    }
  }, { size: 256, repeat: false, bleed: true }),
  grassBlade: () => make('grassBlade', (g, s, rnd) => {
    g.clearRect(0, 0, s, s);
    for (let i = 0; i < 26; i++) {
      const x = s * 0.15 + rnd() * s * 0.7, h = s * (0.5 + rnd() * 0.5), w = 3 + rnd() * 4, bend = (rnd() - 0.5) * s * 0.3;
      const t = rnd();
      const gr = g.createLinearGradient(0, s, 0, s - h);
      gr.addColorStop(0, `rgb(${92 + t * 20},${118 + t * 20},${44})`);
      gr.addColorStop(1, `rgb(${170 + t * 50},${180 + t * 30},${84 + t * 30})`);
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(x - w / 2, s); g.quadraticCurveTo(x + bend * 0.3, s - h * 0.5, x + bend, s - h); g.quadraticCurveTo(x + bend * 0.3 + w * 0.2, s - h * 0.5, x + w / 2, s); g.fill();
    }
  }, { size: 128, repeat: false, bleed: true }),
  rice: () => make('rice', (g, s, rnd) => {
    g.clearRect(0, 0, s, s);
    for (let i = 0; i < 34; i++) {
      const x = s * 0.2 + rnd() * s * 0.6, h = s * (0.6 + rnd() * 0.4), bend = (rnd() - 0.5) * s * 0.4, t = rnd();
      g.strokeStyle = `rgb(${110 + t * 60},${150 + t * 30},${50 + t * 20})`; g.lineWidth = 2 + rnd() * 1.5;
      g.beginPath(); g.moveTo(s / 2 + (x - s / 2) * 0.3, s); g.quadraticCurveTo(x, s - h * 0.6, x + bend, s - h); g.stroke();
      if (rnd() < 0.5) { // ripening grain head
        g.fillStyle = `rgba(${210 + t * 30},${180 + t * 30},${80},0.9)`;
        for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(x + bend - k * bend * 0.05, s - h + k * 5, 2.2, 3.5, 0.4, 0, Math.PI * 2); g.fill(); }
      }
    }
  }, { size: 128, repeat: false, bleed: true }),
  flower: (color: string) => make('flower' + color, (g, s, rnd) => {
    g.clearRect(0, 0, s, s);
    for (let i = 0; i < 8; i++) {
      const cx = s * 0.2 + rnd() * s * 0.6, cy = s * 0.2 + rnd() * s * 0.6, r = s * 0.06;
      g.fillStyle = '#3c6a28'; g.beginPath(); g.ellipse(cx, cy + r * 2, r * 0.6, r * 2.2, 0.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = color;
      for (let p = 0; p < 5; p++) { const a = (p / 5) * Math.PI * 2; g.beginPath(); g.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r, r * 0.8, r * 0.5, a, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#f4d64a'; g.beginPath(); g.arc(cx, cy, r * 0.4, 0, Math.PI * 2); g.fill();
    }
  }, { size: 128, repeat: false, bleed: true }),
};

/** A painted moonstone (sandakada pahana) texture in the Anuradhapura style:
 *  outer flame band, procession of elephant/horse/lion/bull, creeper, hamsa (geese),
 *  and a central half-lotus. Drawn on a half disc. */
export function moonstoneTexture(): THREE.Texture {
  return make('moonstone', (g, s, rnd) => {
    const cx = s / 2, cy = s * 0.98, R = s * 0.48;
    g.fillStyle = '#a49884'; g.fillRect(0, 0, s, s);
    const band = (r0: number, r1: number, col: string) => {
      g.fillStyle = col; g.beginPath(); g.arc(cx, cy, r1, Math.PI, 0); g.arc(cx, cy, r0, 0, Math.PI, true); g.closePath(); g.fill();
    };
    const edge = (r: number) => { g.strokeStyle = 'rgba(50,44,36,0.8)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r, Math.PI, 0); g.stroke(); };
    band(R * 0.88, R, '#9d9280'); edge(R); edge(R * 0.88);
    // flames
    for (let i = 0; i < 40; i++) {
      const a = Math.PI + (i + 0.5) / 40 * Math.PI;
      g.save(); g.translate(cx + Math.cos(a) * R * 0.88, cy + Math.sin(a) * R * 0.88); g.rotate(a + Math.PI / 2);
      g.fillStyle = '#7a705f'; g.beginPath(); g.moveTo(-R * 0.03, 0); g.quadraticCurveTo(0, -R * 0.14, R * 0.03, 0); g.fill(); g.restore();
    }
    band(R * 0.68, R * 0.86, '#a89c88'); edge(R * 0.86); edge(R * 0.68);
    // animal procession
    const animals = ['elephant', 'horse', 'lion', 'bull'];
    const count = 16;
    for (let i = 0; i < count; i++) {
      const a = Math.PI + (i + 0.5) / count * Math.PI, rr = R * 0.77;
      g.save(); g.translate(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); g.rotate(a + Math.PI / 2);
      g.fillStyle = '#5f5546';
      const kind = animals[i % 4], u = R * 0.045;
      if (kind === 'elephant') {
        g.beginPath(); g.ellipse(0, 0, u * 1.6, u, 0, 0, Math.PI * 2); g.fill();
        g.fillRect(-u * 1.2, 0, u * 0.5, u * 1.2); g.fillRect(u * 0.7, 0, u * 0.5, u * 1.2);
        g.beginPath(); g.ellipse(u * 1.7, -u * 0.2, u * 0.6, u * 0.7, 0, 0, Math.PI * 2); g.fill();
        g.fillRect(u * 2.0, -u * 0.1, u * 0.3, u * 1.4);
      } else if (kind === 'horse') {
        g.beginPath(); g.ellipse(0, 0, u * 1.4, u * 0.6, 0, 0, Math.PI * 2); g.fill();
        g.fillRect(-u * 1.1, 0, u * 0.3, u * 1.3); g.fillRect(u * 0.9, 0, u * 0.3, u * 1.3);
        g.save(); g.translate(u * 1.3, -u * 0.3); g.rotate(-0.8); g.fillRect(0, -u * 0.25, u * 1.1, u * 0.5); g.restore();
      } else if (kind === 'lion') {
        g.beginPath(); g.ellipse(0, 0, u * 1.3, u * 0.65, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(u * 1.3, -u * 0.3, u * 0.7, 0, Math.PI * 2); g.fill();
        g.fillRect(-u * 1.0, 0, u * 0.35, u * 1.1); g.fillRect(u * 0.8, 0, u * 0.35, u * 1.1);
        g.fillRect(-u * 1.9, -u * 0.5, u * 0.8, u * 0.15);
      } else {
        g.beginPath(); g.ellipse(0, 0, u * 1.5, u * 0.8, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(-u * 0.2, -u * 0.7, u * 0.4, u * 0.35, 0, 0, Math.PI * 2); g.fill(); // hump
        g.fillRect(-u * 1.1, 0, u * 0.35, u * 1.2); g.fillRect(u * 0.9, 0, u * 0.35, u * 1.2);
        g.beginPath(); g.ellipse(u * 1.6, -u * 0.1, u * 0.45, u * 0.5, 0, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    band(R * 0.56, R * 0.66, '#9c907c'); edge(R * 0.66); edge(R * 0.56);
    // creeper scroll
    g.strokeStyle = '#625849'; g.lineWidth = 2.5;
    g.beginPath();
    for (let i = 0; i <= 120; i++) { const a = Math.PI + (i / 120) * Math.PI, rr = R * 0.61 + Math.sin(i * 0.9) * R * 0.03; const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    band(R * 0.42, R * 0.54, '#a69a86'); edge(R * 0.54); edge(R * 0.42);
    // hamsa (geese) with lotus buds
    for (let i = 0; i < 14; i++) {
      const a = Math.PI + (i + 0.5) / 14 * Math.PI, rr = R * 0.48;
      g.save(); g.translate(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); g.rotate(a + Math.PI / 2);
      g.fillStyle = '#5f5546'; const u = R * 0.035;
      g.beginPath(); g.ellipse(0, 0, u * 1.3, u * 0.7, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(u, -u * 0.2); g.quadraticCurveTo(u * 1.8, -u * 1.4, u * 1.4, -u * 1.6); g.lineWidth = u * 0.4; g.strokeStyle = '#5f5546'; g.stroke();
      g.beginPath(); g.arc(-u * 1.8, -u * 0.4, u * 0.4, 0, Math.PI * 2); g.fill(); // lotus bud in beak of next
      g.restore();
    }
    // central lotus
    band(0, R * 0.40, '#ab9f8b');
    for (let ring = 0; ring < 2; ring++) {
      const petals = ring ? 10 : 16, pr = R * (ring ? 0.22 : 0.36);
      for (let i = 0; i < petals; i++) {
        const a = Math.PI + (i + 0.5) / petals * Math.PI;
        g.save(); g.translate(cx, cy); g.rotate(a + Math.PI / 2);
        g.fillStyle = ring ? '#857a68' : '#948a76'; g.strokeStyle = '#5a5042'; g.lineWidth = 1.5;
        g.beginPath(); g.ellipse(0, -pr * 0.6, pr * 0.16, pr * 0.42, 0, 0, Math.PI * 2); g.fill(); g.stroke(); g.restore();
      }
    }
    g.fillStyle = '#6f6555'; g.beginPath(); g.arc(cx, cy, R * 0.08, Math.PI, 0); g.fill();
    speckle(g, s, rnd, s * 2, ['#4c463d', '#d6ccb8'], 0.4, 1.2, 0.35);
  }, { repeat: false });
}

/** Anime-style face painted onto a head texture. */
export function faceTexture(skin: string, opts: { female?: boolean; eye?: string; brows?: string; closed?: boolean } = {}): THREE.Texture {
  const key = 'face' + skin + (opts.female ? 'f' : 'm') + (opts.eye ?? '') + (opts.closed ? 'c' : '');
  return make(key, (g, s) => {
    g.fillStyle = skin; g.fillRect(0, 0, s, s);
    // The head sphere maps u around; face centred at u = 0.75 (facing +Z after rotation)
    const cx = s * 0.75, cy = s * 0.52;
    const eyeCol = opts.eye ?? '#3a2414';
    for (const side of [-1, 1]) {
      const ex = cx + side * s * 0.055, ey = cy;
      if (opts.closed) {
        g.strokeStyle = '#2a1a10'; g.lineWidth = s * 0.008;
        g.beginPath(); g.arc(ex, ey - s * 0.01, s * 0.022, 0.2, Math.PI - 0.2); g.stroke();
      } else {
        g.fillStyle = '#f8f4ee'; g.beginPath(); g.ellipse(ex, ey, s * 0.024, s * 0.02, 0, 0, Math.PI * 2); g.fill();
        const gr = g.createRadialGradient(ex, ey - s * 0.004, 0, ex, ey, s * 0.017);
        gr.addColorStop(0, '#000'); gr.addColorStop(0.45, eyeCol); gr.addColorStop(1, '#120a06');
        g.fillStyle = gr; g.beginPath(); g.ellipse(ex, ey + s * 0.002, s * 0.014, s * 0.018, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(ex - s * 0.005, ey - s * 0.007, s * 0.005, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#1c120c'; g.lineWidth = s * (opts.female ? 0.008 : 0.006);
        g.beginPath(); g.ellipse(ex, ey + s * 0.002, s * 0.026, s * 0.022, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
      }
      // brows
      g.strokeStyle = opts.brows ?? '#22160e'; g.lineWidth = s * 0.006;
      g.beginPath(); g.moveTo(ex - side * s * 0.022, ey - s * 0.035); g.quadraticCurveTo(ex, ey - s * 0.045, ex + side * s * 0.024, ey - s * 0.036); g.stroke();
    }
    // nose and mouth (subtle)
    g.strokeStyle = 'rgba(90,50,30,0.45)'; g.lineWidth = s * 0.004;
    g.beginPath(); g.moveTo(cx + s * 0.004, cy + s * 0.03); g.lineTo(cx - s * 0.003, cy + s * 0.05); g.stroke();
    g.strokeStyle = opts.female ? 'rgba(150,60,50,0.8)' : 'rgba(110,55,40,0.7)'; g.lineWidth = s * 0.006;
    g.beginPath(); g.moveTo(cx - s * 0.016, cy + s * 0.075); g.quadraticCurveTo(cx, cy + s * 0.082, cx + s * 0.016, cy + s * 0.075); g.stroke();
    // blush
    g.fillStyle = 'rgba(220,110,90,0.12)';
    for (const side of [-1, 1]) { g.beginPath(); g.ellipse(cx + side * s * 0.065, cy + s * 0.04, s * 0.022, s * 0.012, 0, 0, Math.PI * 2); g.fill(); }
  }, { size: 256, repeat: false });
}
