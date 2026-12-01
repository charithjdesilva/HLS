// Characters: sculpted, GPU-skinned bodies (see Anatomy.ts) dressed in fitted
// garments (Wardrobe.ts), with modelled eyes, brows, lashes and hair, toon-style
// "anime-realistic" shading, and a procedural animation system whose walk and
// run cycles use two-bone leg IK so feet plant on the ground without sliding.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { anatomy, AnatomyResult, ARM_A } from './Anatomy';
import { lowerWrap, upper, sleeve, band, sash, necklines, Garment } from './Wardrobe';
import { makeField, shrinkWrap, V3 } from './sdf';
import { clamp, damp, smoothstep, lerp } from '../core/noise';
import { Tex } from '../render/textures';

export type Activity = 'none' | 'pound' | 'plant' | 'sweep' | 'meditate' | 'talk' | 'carry' | 'drawWater' | 'sell' | 'sit' | 'pray' | 'potOnHip' | 'basketOnHead';

export type UpperKind = 'none' | 'shawl' | 'wrap' | 'robe' | 'jacket' | 'tunic' | 'vest';

export interface CharacterLook {
  female?: boolean;
  skin: string;
  height?: number;
  lower: { color: string; length: 'knee' | 'shin' | 'ankle'; pattern?: 'plain' | 'border' | 'stripe'; accent?: string };
  upper?: { kind: UpperKind; color: string; accent?: string };
  drape?: { color: string; accent?: string };      // uttariya worn over the upper garment
  sash?: string;
  hair: { style: 'topknot' | 'bald' | 'bun' | 'short' | 'turban'; color: string; cloth?: string };
  gold?: boolean;
  sandals?: boolean;
  eye?: string;
  build?: number;
}

// ---------------- materials ----------------
let gradient: THREE.DataTexture | null = null;
function toonGradient() {
  if (gradient) return gradient;
  const v = [105, 108, 112, 120, 228, 248, 255, 255];
  const d = new Uint8Array(v.length * 4);
  v.forEach((x, i) => { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = x; d[i * 4 + 3] = 255; });
  gradient = new THREE.DataTexture(d, v.length, 1, THREE.RGBAFormat);
  gradient.magFilter = THREE.LinearFilter; gradient.minFilter = THREE.LinearFilter; gradient.needsUpdate = true;
  return gradient;
}
const rim = (m: THREE.Material, amount = 0.32, tint = '#ffe6c8') => {
  const c = new THREE.Color(tint);
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float rimF = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)}) * rimF * ${amount.toFixed(2)};`);
  };
  return m;
};
const matCache = new Map<string, THREE.Material>();
function toon(key: string, make: () => THREE.MeshToonMaterialParameters, rimAmt = 0.3): THREE.Material {
  let m = matCache.get(key);
  if (!m) { m = rim(new THREE.MeshToonMaterial({ gradientMap: toonGradient(), ...make() }), rimAmt); matCache.set(key, m); }
  return m;
}

/** Woven cotton texture with border bands (v = 0 is the hem). */
const texCache = new Map<string, THREE.Texture>();
export function clothTexture(base: string, accent: string, opts: { hem?: boolean; top?: boolean; both?: boolean; robe?: boolean; stripes?: boolean } = {}): THREE.Texture {
  const key = [base, accent, JSON.stringify(opts)].join('|');
  const c = texCache.get(key); if (c) return c;
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  // weave
  for (let y = 0; y < S; y += 2) { g.fillStyle = `rgba(0,0,0,${0.035 + (y % 4 ? 0.02 : 0)})`; g.fillRect(0, y, S, 1); }
  for (let x = 0; x < S; x += 2) { g.fillStyle = `rgba(255,255,255,${0.03})`; g.fillRect(x, 0, 1, S); }
  // soft slubs
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},0.04)`; g.fillRect(Math.random() * S, Math.random() * S, 6 + Math.random() * 20, 1); }
  if (opts.robe) { // kasaya robes are sewn from panels in a paddy-field pattern
    g.strokeStyle = 'rgba(70,30,0,0.28)'; g.lineWidth = 2;
    for (let x = 0; x <= S; x += S / 5) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
    for (let y = 0; y <= S; y += S / 3) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
  }
  if (opts.stripes) for (let x = 0; x < S; x += 32) { g.fillStyle = accent; g.globalAlpha = 0.5; g.fillRect(x, 0, 4, S); g.globalAlpha = 1; }
  const borderAt = (y0: number, h: number) => {
    g.fillStyle = accent; g.fillRect(0, y0, S, h);
    g.fillStyle = 'rgba(255,235,170,0.55)';
    for (let x = 0; x < S; x += 16) { g.beginPath(); g.moveTo(x, y0 + h / 2); g.lineTo(x + 8, y0 + 2); g.lineTo(x + 16, y0 + h / 2); g.lineTo(x + 8, y0 + h - 2); g.closePath(); g.fill(); }
    g.fillStyle = accent; g.fillRect(0, y0 - 6, S, 2);
  };
  if (opts.hem || opts.both) borderAt(S - 22, 16);           // canvas bottom = v 0
  if (opts.top || opts.both) borderAt(6, 12);                 // canvas top = v 1
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

function eyeTexture(iris: string): THREE.Texture {
  const key = 'eye' + iris; const c = texCache.get(key); if (c) return c;
  const W = 256, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#f4efe8'; g.fillRect(0, 0, W, H);
  const cx = W * 0.25, cy = H * 0.5, r = 25;
  const gr = g.createRadialGradient(cx, cy - 4, 2, cx, cy, r);
  gr.addColorStop(0, '#0a0604'); gr.addColorStop(0.32, '#0a0604'); gr.addColorStop(0.36, iris); gr.addColorStop(0.85, new THREE.Color(iris).multiplyScalar(0.55).getStyle()); gr.addColorStop(1, '#120a06');
  g.fillStyle = gr; g.beginPath(); g.ellipse(cx, cy, r, r * 1.08, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(cx - 7, cy - 8, 4.5, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(cx + 6, cy + 7, 2.2, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; texCache.set(key, t); return t;
}

// ---------------- geometry helpers ----------------
function tubeAlong(pts: THREE.Vector3[], r0: number, r1: number, radial = 6): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts);
  const segs = Math.max(4, pts.length * 3);
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const p = g.attributes.position as THREE.BufferAttribute;
  const cp = curve.getSpacedPoints(segs);
  for (let i = 0; i <= segs; i++) { const r = lerp(r0, r1, i / segs); const c = cp[i]; for (let j = 0; j <= radial; j++) { const k = i * (radial + 1) + j; p.setXYZ(k, c.x + (p.getX(k) - c.x) * r, c.y + (p.getY(k) - c.y) * r, c.z + (p.getZ(k) - c.z) * r); } }
  g.computeVertexNormals();
  return g;
}

const garmentCache = new Map<string, Garment[]>();

// ---------------- the character ----------------
export class CharacterModel {
  root = new THREE.Group();
  rig = new THREE.Group();
  bones = new Map<string, THREE.Bone>();
  skeleton: THREE.Skeleton;
  meshes: THREE.Mesh[] = [];
  props = new Map<string, THREE.Object3D>();
  look: CharacterLook;
  an: AnatomyResult;

  speed = 0; runBlend = 0; phase = Math.random(); airborne = false; vy = 0; landImpulse = 0; interactT = 0; turnRate = 0;
  activity: Activity = 'none'; activityBlend = 0; swimming = false; lookYaw = 0;
  private t = Math.random() * 10;
  private cur = new Map<string, THREE.Euler>();
  private target = new Map<string, [number, number, number]>();
  private hipsY = 0.95;
  private blinkT = 2;
  private eyes: THREE.Object3D[] = [];
  private ikW = 1;
  private L1 = 0.43; private L2 = 0.405;
  private tmpM = new THREE.Matrix4(); private tmpV = new THREE.Vector3();

  constructor(look: CharacterLook) {
    this.look = look;
    this.an = anatomy({ female: !!look.female, build: look.build ?? 1 });
    const boneObjs: THREE.Bone[] = [];
    for (const b of this.an.defs) {
      const bone = new THREE.Bone(); bone.name = b.name;
      bone.position.set(...b.pos);
      if (b.rot) bone.rotation.set(...b.rot);
      this.bones.set(b.name, bone); boneObjs.push(bone);
      if (b.parent) this.bones.get(b.parent)!.add(bone);
      this.cur.set(b.name, new THREE.Euler());
    }
    this.rig.add(this.bones.get('hips')!);
    this.root.add(this.rig);
    this.rig.scale.setScalar((look.height ?? (look.female ? 1.6 : 1.72)) / 1.76);
    this.rig.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(boneObjs);
    const rigInv = new THREE.Matrix4().copy(this.rig.matrixWorld).invert();
    this.skeleton.boneInverses = boneObjs.map((b) => new THREE.Matrix4().multiplyMatrices(rigInv, b.matrixWorld).invert());
    this.dress();
    this.buildFace();
    this.buildHair();
    this.buildAccessories();
    this.flushRigid();
  }

  private addSkinned(geo: THREE.BufferGeometry, material: THREE.Material) {
    const m = new THREE.SkinnedMesh(geo, material);
    m.bind(this.skeleton, new THREE.Matrix4());
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    this.rig.add(m); this.meshes.push(m);
    return m;
  }
  private pending = new Map<string, { bone: string; mat: THREE.Material; geos: THREE.BufferGeometry[]; shadow: boolean }>();
  /** Queue a rigid part on a bone; parts sharing bone + material are merged into one mesh. */
  private rigid(bone: string, geo: THREE.BufferGeometry, mat: THREE.Material, worldBind = true, shadow = true) {
    // geometry authored in rig bind space -> convert into the bone's local frame
    if (worldBind) geo.applyMatrix4(new THREE.Matrix4().copy(this.an.bind.get(bone)!).invert());
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const key = bone + '|' + mat.uuid;
    let e = this.pending.get(key);
    if (!e) { e = { bone, mat, geos: [], shadow }; this.pending.set(key, e); }
    e.geos.push(g);
  }
  private flushRigid() {
    for (const e of this.pending.values()) {
      const g = mergeGeometries(e.geos, false); if (!g) continue;
      const m = new THREE.Mesh(g, e.mat); m.castShadow = e.shadow;
      this.bones.get(e.bone)!.add(m); this.meshes.push(m);
    }
    this.pending.clear();
  }

  // ---------- clothing ----------
  private dress() {
    const L = this.look, an = this.an, fem = !!L.female;
    const key = JSON.stringify([fem, L.build ?? 1, L.lower.length, L.upper?.kind ?? 'none', !!L.drape, !!L.sash]);
    let gs = garmentCache.get(key);
    const kinds: string[] = [];
    if (!gs) {
      gs = [];
      const hem = L.lower.length === 'knee' ? 0.47 : L.lower.length === 'shin' ? 0.27 : 0.07;
      const flare = L.lower.length === 'knee' ? 0.055 : L.lower.length === 'shin' ? 0.075 : 0.1;
      const uk = L.upper?.kind ?? 'none';
      if (uk === 'robe') {
        gs.push(lowerWrap(an, { top: 1.1, hem: 0.16, flare: 0.13, offset: 0.024, folds: 1.4, seed: 2 }));
        const cut = (x: number, y: number) => !(x < 0.03 && y > 1.2 + (x + 0.2) * 0.75);
        gs.push(upper(an, { vMin: -1.2, neck: necklines.round(1.05, 1.22), offset: 0.016, mask: (x, y) => cut(x, y), folds: 1.6 }));
        gs.push(sleeve(an, 'L', 0.95, { offset: 0.016, flare: 0.02 }));
        gs.push(band(an, { up: [0.55, 0.85, 0], front: [0, 0, 1], width: 0.12, offset: 0.024 }));
      } else {
        gs.push(lowerWrap(an, { top: fem ? 1.1 : 1.04, hem, flare, offset: fem ? 0.02 : 0.015, seed: fem ? 4 : 1 }));
        if (uk === 'tunic') { gs.push(upper(an, { vMin: -1.15, neck: necklines.vee(0.72), offset: 0.011 })); gs.push(sleeve(an, 'L', 0.48)); gs.push(sleeve(an, 'R', 0.48)); }
        if (uk === 'vest') gs.push(upper(an, { vMin: -1.1, neck: necklines.round(0.95), offset: 0.011 }));
        if (uk === 'jacket' || uk === 'wrap') { gs.push(upper(an, { vMin: -1.0, neck: necklines.round(fem ? 1.02 : 0.95), offset: 0.01 })); gs.push(sleeve(an, 'L', uk === 'jacket' ? 0.62 : 0.3)); gs.push(sleeve(an, 'R', uk === 'jacket' ? 0.62 : 0.3)); }
        if (uk === 'shawl' || L.drape) gs.push(band(an, { up: [0.48, 0.88, 0.02], width: 0.15, offset: uk === 'shawl' ? 0.016 : 0.026, tail: true }));
        if (L.sash) gs.push(sash(an, fem ? 1.06 : 1.02, 0.065));
      }
      garmentCache.set(key, gs);
    }
    // order of garments in gs: lower, [upper parts...], [band], [sash]
    const uk = L.upper?.kind ?? 'none';
    const lowerMat = toon('lw' + L.lower.color + L.lower.accent + L.lower.pattern, () => ({ map: clothTexture(L.lower.color, L.lower.accent ?? '#8a2a1a', { hem: L.lower.pattern !== 'plain', stripes: L.lower.pattern === 'stripe' }), side: THREE.DoubleSide }), 0.25);
    const up = L.upper;
    const upMat = up ? toon('up' + up.color + up.accent + uk, () => ({ map: clothTexture(up.color, up.accent ?? '#c9a24a', { hem: uk !== 'robe', top: uk === 'tunic' || uk === 'jacket', robe: uk === 'robe' }), side: THREE.DoubleSide }), 0.25) : null;
    const drape = L.drape ?? (uk === 'shawl' ? { color: up!.color, accent: up!.accent } : undefined);
    const drMat = drape ? toon('dr' + drape.color + drape.accent, () => ({ map: clothTexture(drape.color, drape.accent ?? '#d8b050', { both: true }), side: THREE.DoubleSide }), 0.25) : null;
    const sashMat = L.sash ? toon('sa' + L.sash, () => ({ map: clothTexture(L.sash!, '#e0c070', {}), side: THREE.DoubleSide }), 0.2) : null;
    let i = 0;
    const hides: ((x: number, y: number, z: number) => boolean)[] = [];
    const robeMat = uk === 'robe' ? toon('robe' + up!.color, () => ({ map: clothTexture(up!.color, new THREE.Color(up!.color).multiplyScalar(0.75).getStyle(), { robe: true }), side: THREE.DoubleSide }), 0.25) : null;
    const use = (g: Garment, m: THREE.Material) => { this.addSkinned(g.geo, m); if (g.hides) hides.push(g.hides); kinds.push(m.uuid); };
    if (uk === 'robe') { gs.forEach((g) => use(g, robeMat!)); i = gs.length; }
    else {
      use(gs[i++], lowerMat);
      const nUpper = uk === 'tunic' || uk === 'jacket' || uk === 'wrap' ? 3 : uk === 'vest' ? 1 : 0;
      for (let k = 0; k < nUpper; k++) use(gs[i++], upMat!);
      if (uk === 'shawl' || L.drape) use(gs[i++], drMat!);
      if (L.sash) use(gs[i++], sashMat!);
    }
    // skin (body + head + hands), hiding what clothes cover
    const hidden = hides.length ? Object.assign((x: number, y: number, z: number) => hides.some((h) => h(x, y, z)), { __key: key }) : undefined;
    const skinMat = toon('skin' + L.skin, () => ({ color: L.skin, vertexColors: true }), 0.35);
    this.addSkinned(this.an.skin(hidden), skinMat);
  }

  // ---------- eyes, brows, lashes ----------
  private buildFace() {
    const L = this.look, fem = !!L.female;
    const eyeMat = toon('eye' + (L.eye ?? 'b'), () => ({ map: eyeTexture(L.eye ?? '#5a3418'), emissive: new THREE.Color('#1a1410') }), 0.1);
    const dark = toon('lash' + L.hair.color, () => ({ color: new THREE.Color(L.hair.color).multiplyScalar(0.6) }), 0);
    const balls: THREE.BufferGeometry[] = [];
    const headBind = this.an.P('head');
    for (const s of [-1, 1]) {
      const c: V3 = [s * 0.031, 1.667, 0.0752];
      const ball = new THREE.SphereGeometry(0.0128, 14, 10);
      ball.rotateY(-s * 0.06);
      ball.translate(c[0] - headBind[0], 0, c[2] - headBind[2]);
      balls.push(ball);
      // upper lash line (thicker towards the outer corner, anime style)
      const lash: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * (0.1 + 0.8 * (i / 8));
        const x = Math.cos(a) * 0.0138, y = Math.sin(a) * 0.0086 + 0.0014;
        const z = Math.sqrt(Math.max(0, 0.0142 * 0.0142 - x * x - y * y));
        lash.push(new THREE.Vector3(c[0] - x * s * -1, c[1] + y, c[2] + z));
      }
      if (s < 0) lash.reverse();
      this.rigid('head', tubeAlong(lash, fem ? 0.0016 : 0.0011, fem ? 0.0011 : 0.0008, 5), dark, true, false);
      // brow
      const brow = [new THREE.Vector3(s * 0.012, 1.693, 0.088), new THREE.Vector3(s * 0.03, 1.699, 0.085), new THREE.Vector3(s * 0.048, 1.694, 0.074)];
      this.rigid('head', tubeAlong(brow, fem ? 0.0016 : 0.0024, fem ? 0.0009 : 0.0014, 5), dark, true, false);
    }
    // both eyes in one mesh whose origin sits at eye height, so blinking scales them in place
    const eyes = new THREE.Mesh(mergeGeometries(balls, false)!, eyeMat);
    eyes.position.set(0, 1.667 - headBind[1], 0);
    this.bones.get('head')!.add(eyes); this.meshes.push(eyes); this.eyes.push(eyes);
  }

  // ---------- hair ----------
  private buildHair() {
    const H = this.look.hair;
    if (H.style === 'bald') return;
    const hairMat = toon('hair' + H.color, () => ({ color: H.color }), 0.45);
    const field = makeField(this.an.head.filter((p) => !p.sub && p.bone === 'head'));
    const C: V3 = [0, 1.672, -0.012];
    const cols = 40, rows = 16;
    const pos: number[] = [], idx: number[] = [];
    const female = !!this.look.female;
    const hairline = (th: number) => {
      // th: 0 = front. Front hairline high on the forehead, lower over the ears, nape at the back.
      const f = (1 - Math.cos(th)) / 2;
      const ear = Math.exp(-Math.pow((Math.abs(((th + Math.PI) % (Math.PI * 2)) - Math.PI) - 1.55) / 0.35, 2));
      return lerp(0.46, female ? -0.62 : -0.5, f) + ear * 0.35;
    };
    const keep: boolean[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const th = (c / cols) * Math.PI * 2;
      const v0 = hairline(th) - 0.04, v = lerp(v0, Math.PI / 2, Math.pow(r / (rows - 1), 0.9));
      const d: V3 = [Math.sin(th) * Math.cos(v), Math.sin(v), Math.cos(th) * Math.cos(v)];
      const top = smoothstep(0.2, 1.4, v);
      const thick = (female ? 0.007 : 0.006) + top * (female ? 0.01 : 0.008) + (Math.cos(th) < -0.3 ? 0.004 : 0);
      let rr = shrinkWrap(field, C, d, thick, 0.2, 0.002) ?? 0.1;
      rr += Math.sin(th * 22 + v * 3) * 0.0012 * top;              // strand clumps
      if (female && Math.abs(Math.sin(th)) < 0.04 && Math.cos(th) > 0 && v > 0.6) rr -= 0.003; // centre parting
      pos.push(C[0] + d[0] * rr, C[1] + d[1] * rr, C[2] + d[2] * rr);
      keep.push(true);
    }
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols; c++) {
      const c1 = (c + 1) % cols, a = r * cols + c, b = r * cols + c1, d = (r + 1) * cols + c, e = (r + 1) * cols + c1;
      idx.push(a, b, d, b, e, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const parts: THREE.BufferGeometry[] = [g];
    if (!female) for (const s of [-1, 1]) parts.push(tubeAlong([new THREE.Vector3(s * 0.075, 1.7, 0.02), new THREE.Vector3(s * 0.084, 1.672, 0.03), new THREE.Vector3(s * 0.082, 1.645, 0.035)], 0.008, 0.002, 5)); // sideburns
    if (H.style === 'topknot') {
      const k = new THREE.SphereGeometry(0.042, 16, 12); k.scale(1, 0.85, 1); k.translate(0, 1.79, -0.03); parts.push(k);
      const k2 = new THREE.SphereGeometry(0.028, 12, 8); k2.translate(0, 1.815, -0.035); parts.push(k2);
    } else if (H.style === 'bun') {
      const k = new THREE.SphereGeometry(0.058, 18, 12); k.scale(1.2, 0.95, 0.85); k.translate(0, 1.668, -0.128); parts.push(k);
      for (let i = 0; i < 6; i++) { const t = tubeAlong([new THREE.Vector3(-0.055 + i * 0.02, 1.7, -0.1), new THREE.Vector3(-0.045 + i * 0.018, 1.68, -0.14), new THREE.Vector3(-0.04 + i * 0.016, 1.655, -0.135)], 0.012, 0.006, 5); parts.push(t); }
    } else if (H.style === 'short') {
      // nothing extra
    }
    for (const p of parts) this.rigid('head', p, hairMat);
    if (H.style === 'topknot' && H.cloth) {
      // cloth band fitted around the head along the hairline
      const bp: number[] = [], bi: number[] = [], N = 40;
      for (let r = 0; r < 2; r++) for (let c = 0; c < N; c++) {
        const th = (c / N) * Math.PI * 2, v = lerp(0.62, 0.02, (1 - Math.cos(th)) / 2) + (r ? 0.12 : 0);
        const d: V3 = [Math.sin(th) * Math.cos(v), Math.sin(v), Math.cos(th) * Math.cos(v)];
        const rr = (shrinkWrap(field, C, d, 0.013, 0.2, 0.002) ?? 0.1);
        bp.push(C[0] + d[0] * rr, C[1] + d[1] * rr, C[2] + d[2] * rr);
      }
      for (let c = 0; c < N; c++) { const c1 = (c + 1) % N; bi.push(c, c1, N + c, c1, N + c1, N + c); }
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setIndex(bi); bg.computeVertexNormals();
      this.rigid('head', bg, toon('cl' + H.cloth, () => ({ color: H.cloth, side: THREE.DoubleSide }), 0.2));
    }
    if (H.style === 'bun') {
      const fl = toon('jasmine', () => ({ color: '#fffaf0', emissive: new THREE.Color('#2a2620') }), 0.2);
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; const s = new THREE.SphereGeometry(0.009, 6, 4); s.translate(Math.cos(a) * 0.066, 1.668 + Math.sin(a) * 0.05, -0.12); this.rigid('head', s, fl, true, false); }
    }
    if (H.style === 'turban') {
      const tm = toon('turban' + (H.cloth ?? '#eee'), () => ({ map: clothTexture(H.cloth ?? '#efe6d2', '#b48a4a', {}) }), 0.25);
      for (let i = 0; i < 4; i++) { const t = new THREE.TorusGeometry(0.094 - i * 0.012, 0.022, 8, 28); t.rotateX(Math.PI / 2 - 0.22 + i * 0.05); t.translate(0, 1.725 + i * 0.026, -0.012); this.rigid('head', t, tm); }
      const top = new THREE.SphereGeometry(0.07, 14, 10); top.scale(1, 0.55, 1); top.translate(0, 1.8, -0.015); this.rigid('head', top, tm);
    }
  }

  private buildAccessories() {
    const L = this.look;
    if (L.gold) {
      const gold = toon('gold', () => ({ color: '#e0b04c', emissive: new THREE.Color('#3a2404') }), 0.6);
      for (const s of [-1, 1]) {
        const ear = new THREE.TorusGeometry(0.012, 0.0035, 6, 14); ear.rotateY(Math.PI / 2); ear.translate(s * 0.086, 1.628, -0.008);
        this.rigid('head', ear, gold, true, false);
        const side = s > 0 ? 'L' : 'R';
        // armlets and bracelets sit in each bone's local frame (bone local Y runs along the limb)
        const arm = new THREE.TorusGeometry(this.look.female ? 0.044 : 0.054, 0.006, 6, 20); arm.rotateX(Math.PI / 2); arm.translate(0, -0.09, 0);
        this.rigid(`upperArm${side}`, arm, gold, false, false);
        const br = new THREE.TorusGeometry(0.031, 0.005, 6, 18); br.rotateX(Math.PI / 2); br.translate(0, -0.235, 0);
        this.rigid(`foreArm${side}`, br, gold, false, false);
      }
      const neck = new THREE.TorusGeometry(0.075, 0.005, 6, 28); neck.rotateX(Math.PI / 2 + 0.55); neck.scale(1.1, 1, 1); neck.translate(0, 1.44, 0.032);
      this.rigid('chest', neck, gold, true, false);
      const pend = new THREE.SphereGeometry(0.009, 8, 6); pend.translate(0, 1.4, 0.088); this.rigid('chest', pend, gold, true, false);
    }
    if (L.sandals) {
      const leather = toon('leather', () => ({ color: '#6a4426' }), 0.2);
      for (const s of [-1, 1]) {
        const side = s > 0 ? 'L' : 'R';
        const F = this.an.P(`foot${side}`);
        const sole = new THREE.BoxGeometry(0.088, 0.012, 0.265); sole.translate(F[0] + s * 0.004, 0.006, 0.05);
        const strap = new THREE.TorusGeometry(0.036, 0.004, 4, 12, Math.PI); strap.rotateY(Math.PI / 2); strap.translate(F[0], 0.015, 0.1);
        const ankle = new THREE.TorusGeometry(0.036, 0.004, 4, 14); ankle.rotateX(Math.PI / 2); ankle.translate(F[0], 0.075, -0.006);
        for (const g of [sole, strap, ankle]) this.rigid(`foot${side}`, g, leather, true, false);
      }
    }
  }

  attachProp(name: string, obj: THREE.Object3D, bone: string) { this.bones.get(bone)!.add(obj); this.props.set(name, obj); }

  // ---------------- animation ----------------
  private setT(name: string, x = 0, y = 0, z = 0) { this.target.set(name, [x, y, z]); }
  private mixT(name: string, x: number, y: number, z: number, k: number) { const tg = this.target.get(name)!; tg[0] = lerp(tg[0], x, k); tg[1] = lerp(tg[1], y, k); tg[2] = lerp(tg[2], z, k); }
  private addT(name: string, x: number, y = 0, z = 0) { const tg = this.target.get(name)!; tg[0] += x; tg[1] += y; tg[2] += z; }

  update(dt: number, visibleDetail = true) {
    this.t += dt;
    const t = this.t;
    for (const b of this.an.defs) this.setT(b.name);
    const scale = this.rig.scale.x;
    const spd = this.speed, rigSpd = spd / scale;
    const moving = smoothstep(0.08, 0.5, spd);
    this.runBlend = damp(this.runBlend, smoothstep(2.6, 5.0, spd), 5, dt);
    const run = this.runBlend;
    // gait timing: cycle frequency rises with speed, stride follows from speed / frequency
    const freq = clamp(0.78 + 0.19 * spd, 0.78, 1.55);
    if (!this.airborne) this.phase = (this.phase + freq * dt * Math.max(moving, 0.0001 + 0) ) % 1;
    const p = this.phase, TAU = Math.PI * 2;
    let hipsY = 0.95;
    let rootLean = 0;

    // ---- upper body: idle breathing + walk/run arm swing (FK) ----
    const breathe = Math.sin(t * 1.7) * 0.5 + 0.5;
    this.setT('chest', -0.02 + breathe * 0.02, 0, 0);
    this.setT('upperArmL', 0.05, 0, 0.09 + breathe * 0.01);
    this.setT('upperArmR', 0.05, 0, -0.09 - breathe * 0.01);
    this.setT('foreArmL', -0.22, 0.1); this.setT('foreArmR', -0.22, -0.1);
    this.setT('handL', 0, 0, 0.05); this.setT('handR', 0, 0, -0.05);
    const shift = Math.sin(t * 0.45) * 0.03;
    this.setT('hips', 0, 0, shift);
    this.setT('head', 0.03 + Math.sin(t * 0.3) * 0.03, Math.sin(t * 0.21) * 0.12 + this.lookYaw, 0);
    hipsY -= breathe * 0.003;
    const sw = Math.sin(TAU * p); // left leg forward when sw > 0 (see foot targets)
    if (moving > 0.001 && !this.airborne && !this.swimming) {
      const armA = lerp(0.32, 0.85, run) * moving;
      this.mixT('upperArmL', -sw * armA + 0.05 + run * 0.1, 0, 0.1 + run * 0.08, moving);
      this.mixT('upperArmR', sw * armA + 0.05 + run * 0.1, 0, -0.1 - run * 0.08, moving);
      this.mixT('foreArmL', -lerp(0.28, 1.5, run) - Math.max(0, sw) * 0.3, 0.1, 0, moving);
      this.mixT('foreArmR', -lerp(0.28, 1.5, run) - Math.max(0, -sw) * 0.3, -0.1, 0, moving);
      this.mixT('spine', lerp(0.03, 0.14, run), -sw * 0.06, 0, moving);
      this.mixT('chest', lerp(0.0, 0.1, run), -sw * 0.1, 0, moving);
      this.mixT('hips', 0, sw * lerp(0.1, 0.14, run), Math.cos(TAU * p * 2) * 0.035 * (1 - run), moving);
      this.mixT('head', -lerp(0.0, 0.12, run), sw * 0.06 + this.lookYaw, 0, moving);
      this.mixT('shoulderL', 0, sw * 0.08, 0, moving); this.mixT('shoulderR', 0, sw * 0.08, 0, moving);
      rootLean = clamp(-this.turnRate * 0.05 * (0.4 + run), -0.22, 0.22);
    }
    if (this.swimming) {
      const s = Math.sin(t * 3);
      this.setT('thighL', -0.3 + s * 0.3); this.setT('thighR', -0.3 - s * 0.3); this.setT('shinL', 0.6); this.setT('shinR', 0.6);
      this.setT('upperArmL', -1.3 + Math.sin(t * 2.5) * 0.4, 0, 0.6); this.setT('upperArmR', -1.3 - Math.sin(t * 2.5) * 0.4, 0, -0.6);
      this.setT('foreArmL', -0.5); this.setT('foreArmR', -0.5); this.setT('spine', 0.35); this.setT('head', -0.4);
    }
    // ---- airborne / landing (FK legs) ----
    if (this.airborne) {
      const upv = clamp(this.vy / 5, -1, 1);
      this.setT('thighL', -0.75 + upv * 0.15, 0, 0.03); this.setT('thighR', -0.1 - upv * 0.1, 0, -0.03);
      this.setT('shinL', 1.15); this.setT('shinR', 0.55); this.setT('footL', 0.25); this.setT('footR', 0.25);
      this.setT('upperArmL', -0.5, 0, 0.5 + upv * 0.2); this.setT('upperArmR', 0.35, 0, -0.5 - upv * 0.2);
      this.setT('foreArmL', -0.7); this.setT('foreArmR', -0.5); this.setT('spine', 0.1);
    }
    if (this.landImpulse > 0) {
      hipsY -= this.landImpulse * 0.15;
      this.addT('spine', 0.25 * this.landImpulse);
      this.landImpulse = Math.max(0, this.landImpulse - dt * 3.2);
    }
    // ---- activities ----
    const carryLike = this.activity === 'carry' || this.activity === 'potOnHip' || this.activity === 'basketOnHead' || this.activity === 'pray';
    const actTarget = this.activity !== 'none' && (spd < 0.3 || carryLike) ? 1 : 0;
    this.activityBlend = damp(this.activityBlend, actTarget, 4, dt);
    if (this.activityBlend > 0.01) hipsY = lerp(hipsY, this.activityPose(t, hipsY), this.activityBlend);
    const legPosed = this.activity === 'meditate' || this.activity === 'sit' || this.activity === 'plant';
    // ---- interaction gesture ----
    if (this.interactT > 0) {
      const k = Math.sin(clamp(1 - this.interactT / 1.0, 0, 1) * Math.PI);
      this.mixT('upperArmR', -1.1, 0.25, 0.2, k); this.mixT('foreArmR', -0.4, 0, 0, k); this.mixT('handR', 0.2, 0, 0, k);
      this.mixT('spine', 0.12, -0.1, 0, k); this.mixT('head', 0.25, 0, 0, k);
      this.interactT = Math.max(0, this.interactT - dt);
    }

    // ---- apply FK with smoothing ----
    const lam = this.airborne ? 10 : 14;
    for (const b of this.an.defs) {
      const tg = this.target.get(b.name)!, e = this.cur.get(b.name)!;
      e.x = damp(e.x, tg[0], lam, dt); e.y = damp(e.y, tg[1], lam, dt); e.z = damp(e.z, tg[2], lam, dt);
    }
    // arms keep their A-pose bind offset: animation rotations are relative to hanging arms
    // (bind rot z = ±ARM_A, so rotation z = 0 means the arm hangs straight down)

    // ---- legs: two-bone IK with planted feet ----
    const ikTarget = this.airborne || this.swimming || (legPosed && this.activityBlend > 0.3) ? 0 : 1;
    this.ikW = damp(this.ikW, ikTarget, 10, dt);
    const stride = moving > 0.001 ? rigSpd / freq : 0;
    // stance length is limited by leg reach: faster gaits spend more of the cycle in flight
    const S = Math.min(lerp(0.62, 0.36, run), stride > 0 ? 0.78 / stride : 1);
    const L1 = this.L1, L2 = this.L2, Lmax = (L1 + L2) * 0.985;
    const feet: { side: 'L' | 'R'; x: number; y: number; z: number; pitch: number }[] = [];
    for (const side of ['L', 'R'] as const) {
      const ph = (p + (side === 'R' ? 0.5 : 0)) % 1;
      const hx = this.bones.get(`thigh${side}`)!.position.x * 0.92;
      let z: number, y = 0.07, pitch = 0;
      if (ph < S) {
        const u = ph / S;
        z = stride * S * (0.5 - u);
        pitch = u < 0.15 ? lerp(-0.25, 0, u / 0.15) : u > 0.75 ? lerp(0, 0.5, (u - 0.75) / 0.25) : 0;
        y += Math.max(0, pitch) * 0.075;
      } else {
        const u = (ph - S) / (1 - S), e = 0.5 - 0.5 * Math.cos(Math.PI * u);
        z = -stride * S / 2 + stride * S * e;
        y += Math.sin(Math.PI * u) * lerp(0.085, 0.2, run) * moving + (1 - u) * 0.04 * moving;
        pitch = lerp(0.45, -0.2, smoothstep(0, 0.85, u));
      }
      // standing: a relaxed stance, one foot a little ahead
      const idleZ = side === 'L' ? 0.035 : -0.025;
      z = lerp(idleZ, z + 0.02, moving); pitch *= moving; y = lerp(0.07, y, moving);
      feet.push({ side, x: hx, y, z, pitch });
    }
    // pelvis height that keeps both legs within reach (natural bob from leg geometry)
    let reach = hipsY;
    for (const f of feet) reach = Math.min(reach, f.y + Math.sqrt(Math.max(0, Lmax * Lmax - f.z * f.z)) + 0.045);
    let hipsTarget = this.ikW > 0.5 ? Math.min(hipsY, reach) - lerp(0.01, 0.035, run) * moving : hipsY;
    if (run > 0.3 && moving > 0.5) hipsTarget += Math.max(0, Math.sin(TAU * p * 2 - 0.6)) * 0.03 * run;
    this.hipsY = damp(this.hipsY, hipsTarget, 18, dt);
    const hips = this.bones.get('hips')!;
    hips.position.y = this.hipsY;
    for (const b of this.an.defs) { const e = this.cur.get(b.name)!; this.bones.get(b.name)!.rotation.set(e.x, e.y, e.z); }
    if (this.ikW > 0.01) {
      hips.updateMatrix();
      const inv = this.tmpM.copy(hips.matrix).invert();
      for (const f of feet) {
        const T = this.tmpV.set(f.x, f.y, f.z).applyMatrix4(inv);
        const thigh = this.bones.get(`thigh${f.side}`)!, shin = this.bones.get(`shin${f.side}`)!, foot = this.bones.get(`foot${f.side}`)!;
        const dy = T.y - thigh.position.y, dz = T.z - thigh.position.z;
        const dist = clamp(Math.hypot(dy, dz), 0.25, L1 + L2 - 0.001);
        const thT = Math.atan2(-dz, -dy);
        const a = Math.acos(clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1));
        const g = Math.acos(clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1));
        const th1 = thT - a, th2 = Math.PI - g;
        const w = this.ikW;
        thigh.rotation.x = lerp(thigh.rotation.x, th1, w);
        thigh.rotation.y = lerp(thigh.rotation.y, 0, w);
        thigh.rotation.z = lerp(thigh.rotation.z, (f.side === 'L' ? 1 : -1) * 0.02, w);
        shin.rotation.x = lerp(shin.rotation.x, th2, w);
        foot.rotation.x = lerp(foot.rotation.x, f.pitch - (th1 + th2 + hips.rotation.x), w);
      }
    }
    this.rig.rotation.z = damp(this.rig.rotation.z, rootLean, 6, dt);

    // ---- blink ----
    if (visibleDetail) {
      this.blinkT -= dt;
      let open = 1;
      if (this.blinkT < 0) { open = 0.12; if (this.blinkT < -0.11) this.blinkT = 2 + Math.random() * 4; }
      if (this.activity === 'meditate' && this.activityBlend > 0.5) open = 0.1;
      for (const e of this.eyes) e.scale.y = open;
    }
  }

  private activityPose(t: number, hipsY: number): number {
    const k = this.activityBlend;
    const m = (n: string, x: number, y = 0, z = 0) => this.mixT(n, x, y, z, k);
    switch (this.activity) {
      case 'pound': { const c = Math.sin(t * 3.2) * 0.5 + 0.5;
        m('upperArmL', -2.1 + c * 0.9, 0, -0.25); m('upperArmR', -2.0 + c * 0.9, 0, 0.25); m('foreArmL', -0.7 + c * 0.2); m('foreArmR', -0.7 + c * 0.2);
        m('spine', 0.06 + c * 0.12); m('chest', 0.05); m('head', 0.2); return hipsY - 0.03 - c * 0.04; }
      case 'plant': { const c = Math.sin(t * 2.1);
        m('spine', 0.75); m('chest', 0.35); m('head', -0.35); m('thighL', -0.45, 0, 0.12); m('thighR', -0.4, 0, -0.12); m('shinL', 0.55); m('shinR', 0.5); m('footL', -0.1); m('footR', -0.1);
        m('upperArmL', -0.9 + c * 0.25, 0, -0.1); m('upperArmR', -0.8 - c * 0.25, 0, 0.1); m('foreArmL', -0.3); m('foreArmR', -0.3 + c * 0.2); return hipsY - 0.1; }
      case 'sweep': { const c = Math.sin(t * 2.4);
        m('spine', 0.4, c * 0.15); m('chest', 0.15, c * 0.1); m('head', -0.1); m('upperArmL', -0.9, 0, -0.2 + c * 0.3); m('upperArmR', -0.6, 0, 0.3 + c * 0.3);
        m('foreArmL', -0.5); m('foreArmR', -0.8); return hipsY - 0.06; }
      case 'meditate': case 'sit': {
        m('thighL', -1.45, 0, -1.05); m('thighR', -1.45, 0, 1.05); m('shinL', 2.5); m('shinR', 2.5); m('footL', -0.3, 0, 0.6); m('footR', -0.3, 0, -0.6);
        m('spine', -0.02); m('chest', 0.0);
        if (this.activity === 'meditate') { m('upperArmL', -0.35, 0, -0.18); m('upperArmR', -0.35, 0, 0.18); m('foreArmL', -1.05, 0.55, 0); m('foreArmR', -1.05, -0.55, 0); m('head', 0.18); }
        else { m('upperArmL', -0.3, 0, -0.25); m('upperArmR', -0.3 + Math.sin(t) * 0.05, 0, 0.25); m('foreArmL', -0.9); m('foreArmR', -0.9 - Math.sin(t * 0.7) * 0.2); m('head', 0.1, Math.sin(t * 0.3) * 0.3); }
        return 0.24; }
      case 'talk': { const g = Math.sin(t * 2.3), g2 = Math.sin(t * 1.3 + 1);
        m('upperArmR', -0.35 + g * 0.2, 0, 0.25); m('foreArmR', -1.2 + g2 * 0.25, -0.3); m('upperArmL', -0.15, 0, -0.2); m('foreArmL', -0.6 + g * 0.1);
        m('head', 0.02, Math.sin(t * 0.8) * 0.2, Math.sin(t * 1.1) * 0.05); return hipsY; }
      case 'sell': { const g = Math.max(0, Math.sin(t * 0.9));
        m('upperArmR', -0.5 - g * 0.5, 0, 0.3); m('foreArmR', -1.0, -0.2); m('upperArmL', 0.1, 0, -0.15); m('foreArmL', -0.4); m('head', 0.05, Math.sin(t * 0.5) * 0.35); return hipsY; }
      case 'carry': m('upperArmR', -2.6, 0, 0.35); m('foreArmR', -1.0); m('handR', 0.3); m('upperArmL', -0.4, 0, -0.1); m('foreArmL', -0.8); return hipsY;
      case 'drawWater': { const c = Math.sin(t * 1.8);
        m('spine', 0.35 + c * 0.1); m('head', 0.3); m('upperArmL', -1.3 + c * 0.5, 0, -0.1); m('upperArmR', -1.0 - c * 0.5, 0, 0.1); m('foreArmL', -0.6); m('foreArmR', -0.6); return hipsY - 0.04; }
      case 'pray': m('upperArmL', -0.75, 0, -0.38); m('upperArmR', -0.75, 0, 0.38); m('foreArmL', -1.55, 0.6, 0); m('foreArmR', -1.55, -0.6, 0); m('head', 0.25); return hipsY;
      case 'potOnHip': m('upperArmL', -0.1, 0, 0.45); m('foreArmL', -1.6, 0.4, 0); m('spine', 0, 0, -0.06); return hipsY;
      case 'basketOnHead': m('upperArmR', -2.85, 0, 0.3); m('foreArmR', -0.6); return hipsY;
    }
    return hipsY;
  }

  setVisible(v: boolean) { this.root.visible = v; }
  private shadowOn = true;
  setShadow(on: boolean) {
    if (on === this.shadowOn) return;
    this.shadowOn = on;
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = on; });
  }
}
void ARM_A; void Tex;

// ---------------- Props ----------------
const propMat = new Map<string, THREE.Material>();
function pm(color: string, rough = 0.8, map?: THREE.Texture) {
  const k = color + rough + (map ? map.uuid : '');
  let m = propMat.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, ...(map ? { map } : {}) }); propMat.set(k, m); }
  return m;
}
export function makeClayPot(r = 0.16, color = '#a4573a'): THREE.Mesh {
  const pts = [[0.001, 0], [r * 0.55, 0.01], [r * 0.95, r * 0.5], [r, r * 0.9], [r * 0.8, r * 1.4], [r * 0.45, r * 1.65], [r * 0.5, r * 1.8], [r * 0.56, r * 1.85]].map(([a, b]) => new THREE.Vector2(a, b));
  const g = new THREE.LatheGeometry(pts, 16);
  const m = new THREE.Mesh(g, pm(color, 0.85));
  m.castShadow = true;
  return m;
}
export const Props = {
  pestle(): THREE.Object3D {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 1.7, 8), pm('#7a5534', 0.7));
    m.position.set(0.1, -0.07, 0.05); m.rotation.z = 1.45; // bridges both hands
    const g = new THREE.Group(); g.add(m); return g;
  },
  broom(): THREE.Object3D {
    const g = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.8, 6), pm('#c8b072'));
    stick.position.set(0, -0.35, 0.05); g.add(stick);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.6, 8, 1, true), pm('#b09a5c'));
    head.position.set(0, -0.95, 0.05); g.add(head);
    g.rotation.x = 0.6; return g;
  },
  bowl(): THREE.Object3D { // alms bowl (patra)
    const g = new THREE.SphereGeometry(0.11, 14, 8, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65);
    const m = new THREE.Mesh(g, pm('#2b2420', 0.5)); m.position.set(0, -0.06, 0.08); return m;
  },
  pingo(): THREE.Object3D { // carrying pole with two pots/baskets
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.9, 6), pm('#a88a52'));
    pole.rotation.x = Math.PI / 2; g.add(pole);
    for (const s of [-1, 1]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.55, 3), pm('#6a5a3a'));
      rope.position.set(0, -0.28, s * 0.85); g.add(rope);
      const pot = makeClayPot(0.17, s > 0 ? '#9c4f34' : '#b0663e'); pot.position.set(0, -0.86, s * 0.85); g.add(pot);
    }
    g.position.set(0.0, 0.0, 0.0);
    return g;
  },
  basket(): THREE.Object3D {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.16, 14, 1, true), pm('#b08c4e', 0.9, Tex.cadjan())); g.add(b);
    const fruits = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), pm('#d9a03a')); fruits.position.y = 0.02; fruits.scale.y = 0.5; g.add(fruits);
    return g;
  },
  staff(): THREE.Object3D {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.6, 6), pm('#6e4e2e'));
    m.position.set(0, -0.2, 0.03); return m;
  },
  flowers(): THREE.Object3D { // lotus offering
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.08, 6), pm('#f1a6b8', 0.6));
      f.position.set((i - 1) * 0.03, -0.05, 0.09); f.rotation.x = Math.PI; g.add(f);
    }
    return g;
  },
};
