// The monastery complex: great stupa with elephant wall and vahalkadas, Bodhi
// shrine, image house with a seated Buddha, uposatha hall, monks' cells, stone
// pond, gate and meditation walk.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BuildContext } from '../../core/Context';
import { boxUV, cylUV, latheUV, hipRoof, elephantFrontGeo, materials, inscriptionTexture } from './Kit';
let moonMat: THREE.MeshStandardMaterial | null = null;
import { moonstoneTexture } from '../../render/textures';
import { STUPA, BODHI, IMAGE_HOUSE, CHAPTER_HOUSE, POND, KUTIS, MONASTERY } from '../Layout';

const R = 'monastery';

/** Moonstone + guardstones + balustrades at the foot of a flight of steps. */
export function entrance(ctx: BuildContext, x: number, z: number, y: number, rotY: number, width: number, withInteract = true) {
  const b = ctx.batch;
  const c = Math.cos(rotY), s = Math.sin(rotY);
  // moonstone: half disc lying flat in front of the first step (towards -local z)
  const ms = new THREE.Mesh(new THREE.CircleGeometry(width * 0.55, 32, 0, Math.PI), moonMat ??= new THREE.MeshStandardMaterial({ map: moonstoneTexture(), roughness: 0.75 }));
  // CircleGeometry half-disc spans +y; rotate to lie flat with the curved edge pointing away from steps
  ms.geometry.rotateX(-Math.PI / 2);
  // remap UVs so the drawn half disc fits
  const uv = ms.geometry.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), 0.02 + (uv.getY(i) - 0.5) * 2 * 0.96);
  ms.position.set(x, y + 0.03, z);
  ms.rotation.y = rotY + Math.PI;
  ms.receiveShadow = true;
  ctx.group.add(ms);
  // stone slab under moonstone
  b.put(boxUV(width * 1.15, 0.1, width * 0.6, 1.5), 'granite', x - s * width * 0.25, y - 0.03, z - c * width * 0.25, rotY, R);
  // guardstones either side
  for (const side of [-1, 1]) {
    const gx = x + c * side * (width / 2 + 0.35) + s * 0.25, gz = z - s * side * (width / 2 + 0.35) + c * 0.25;
    const gs = mergeGeometries([boxUV(0.7, 1.5, 0.2, 1), (() => { const g = new THREE.CylinderGeometry(0.35, 0.35, 0.2, 16, 1, false, 0, Math.PI); g.rotateX(Math.PI / 2); g.rotateZ(-Math.PI / 2); g.translate(0, 0.75, 0); return g.toNonIndexed(); })()].map((g) => g.index ? g.toNonIndexed() : g))!;
    b.put(gs, 'granite', gx, y + 0.75, gz, rotY, R);
    // relief figure (naga king) – carved bump on the guardstone face
    const fig = new THREE.CapsuleGeometry(0.13, 0.55, 3, 8); fig.scale(1, 1, 0.35);
    b.put(fig, 'statue', gx - s * 0.12, y + 0.8, gz - c * 0.12, rotY, R);
    const hood = new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); hood.scale(1, 0.8, 0.3);
    b.put(hood, 'statue', gx - s * 0.12, y + 1.18, gz - c * 0.12, rotY, R, { rx: -Math.PI / 2 * 0 });
    ctx.world.box(gx, gz, 0.35, 0.12, rotY, y, y + 1.5);
  }
  if (withInteract) {
    ctx.interact({ id: 'moonstone' + x.toFixed(0) + z.toFixed(0), pos: new THREE.Vector3(x - s * 0.6, y + 0.3, z - c * 0.6), radius: 2.6, prompt: 'Examine the moonstone', action: () => ctx.showLore('moonstone') });
    ctx.interact({ id: 'guard' + x.toFixed(0) + z.toFixed(0), pos: new THREE.Vector3(x + c * (width / 2 + 0.6), y + 0.8, z - s * (width / 2 + 0.6)), radius: 1.6, prompt: 'Examine the guardstone', action: () => ctx.showLore('guardstone') });
  }
}

export function oilLamp(ctx: BuildContext, x: number, y: number, z: number, withLight = false) {
  const b = ctx.batch;
  b.put(cylUV(0.08, 0.14, 1.0, 8), 'granite', x, y + 0.5, z, 0, R);
  b.put(cylUV(0.22, 0.12, 0.12, 10), 'granite', x, y + 1.05, z, 0, R);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), materials().lamp);
  flame.scale.y = 1.8; flame.position.set(x, y + 1.17, z); flame.userData.dynamic = true; ctx.group.add(flame);
  ctx.updaters.push((_, t) => { flame.scale.y = 1.6 + Math.sin(t * 13 + x) * 0.3; flame.scale.x = 1 + Math.sin(t * 9 + z) * 0.12; });
  ctx.world.cyl(x, z, 0.16, y, y + 1.1);
  if (withLight && ctx.lights.length < 6) {
    const l = new THREE.PointLight(0xffa850, 0, 9, 2); l.position.set(x, y + 1.4, z); ctx.group.add(l); ctx.lights.push(l);
  }
}

export function inscription(ctx: BuildContext, x: number, z: number, rotY: number, region = R) {
  const y = ctx.hf.height(x, z);
  const slab = new THREE.Mesh(boxUV(0.9, 1.4, 0.22, 1), [
    materials().granite, materials().granite, materials().granite, materials().granite,
    new THREE.MeshStandardMaterial({ map: inscriptionTexture(), roughness: 0.8 }), materials().granite,
  ]);
  slab.position.set(x, y + 0.62, z); slab.rotation.y = rotY; slab.rotation.z = 0.02; slab.castShadow = true;
  ctx.group.add(slab);
  ctx.world.box(x, z, 0.45, 0.11, rotY, y, y + 1.3);
  ctx.excl.circle(x, z, 1.2);
  ctx.interact({ id: 'inscr' + x.toFixed(0), pos: new THREE.Vector3(x + Math.sin(rotY) * 0.6, y + 0.8, z + Math.cos(rotY) * 0.6), radius: 2.2, prompt: 'Read the inscription', action: () => ctx.showLore('inscription') });
  void region;
}

function pillar(ctx: BuildContext, x: number, y: number, z: number, h: number, w = 0.34, region = R) {
  const b = ctx.batch;
  // octagonal-section shaft with square base and capital (Anuradhapura style)
  b.put(boxUV(w * 1.3, 0.25, w * 1.3, 1), 'granite', x, y + 0.125, z, 0, region);
  b.put(cylUV(w * 0.55, w * 0.6, h - 0.55, 8, 1), 'granite', x, y + 0.25 + (h - 0.55) / 2, z, Math.PI / 8, region);
  b.put(boxUV(w * 1.25, 0.3, w * 1.25, 1), 'granite', x, y + h - 0.15, z, 0, region);
  ctx.world.cyl(x, z, w * 0.62, y, y + h);
}

function seatedBuddha(): THREE.BufferGeometry {
  // A respectful, simplified seated figure in meditation (dhyana mudra), inspired by the Samadhi Statue.
  const P: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
    g.scale(sx, sy, sz); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); P.push(g.index ? g.toNonIndexed() : g);
  };
  // crossed legs base
  add(new THREE.CapsuleGeometry(0.28, 1.1, 6, 12), 0, 0.28, 0.12, 1, 1, 0.9, 0, 0, Math.PI / 2);
  add(new THREE.SphereGeometry(0.62, 18, 12), 0, 0.32, 0.0, 1.05, 0.42, 0.82);
  // torso (lathe)
  const torso = new THREE.LatheGeometry([[0.001, 1.56], [0.18, 1.55], [0.4, 1.46], [0.44, 1.3], [0.4, 1.05], [0.42, 0.8], [0.48, 0.55], [0.001, 0.5]].map(([r, y]) => new THREE.Vector2(r, y)), 20);
  add(torso, 0, 0, 0, 1, 1, 0.66);
  // shoulders & arms resting
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.17, 12, 8), s * 0.42, 1.38, 0, 1, 1, 1);
    add(new THREE.CapsuleGeometry(0.12, 0.5, 4, 8), s * 0.5, 1.08, 0.05, 1, 1, 1, 0.15, 0, s * 0.18);
    add(new THREE.CapsuleGeometry(0.1, 0.42, 4, 8), s * 0.26, 0.72, 0.28, 1, 1, 1, Math.PI / 2 - 0.2, s * 0.9, 0);
  }
  // hands in lap
  add(new THREE.SphereGeometry(0.16, 12, 8), 0, 0.66, 0.38, 1.4, 0.45, 0.9);
  // neck + head with ushnisha and elongated ears
  add(new THREE.CylinderGeometry(0.11, 0.13, 0.16, 12), 0, 1.6, 0.02);
  add(new THREE.SphereGeometry(0.24, 20, 16), 0, 1.86, 0.03, 0.88, 1.08, 0.95);
  add(new THREE.SphereGeometry(0.13, 12, 10), 0, 2.1, 0.0, 1, 0.8, 1);
  for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.035, 0.22, 3, 6), s * 0.21, 1.8, 0.0, 1, 1, 0.5);
  // robe fold line across chest (raised band from left shoulder)
  add(new THREE.TorusGeometry(0.47, 0.025, 6, 24, Math.PI), 0, 1.2, 0, 1, 1.0, 0.7, 0, 0, -0.6);
  return mergeGeometries(P, false)!;
}

export function buildMonastery(ctx: BuildContext) {
  const b = ctx.batch, w = ctx.world, M = materials();
  const g0 = MONASTERY.h;

  // ================= GREAT STUPA =================
  const sx = STUPA.x, sz = STUPA.z;
  const T = STUPA.terrace, TH = STUPA.terraceH;
  const base = ctx.hf.height(sx, sz) - 0.3;
  const top = base + 0.3 + TH;
  // terrace body (brick, plastered), paved top
  b.put(boxUV(T, TH + 0.3, T, 3), 'plasterWarm', sx, base + (TH + 0.3) / 2, sz, 0, R);
  b.put(boxUV(T + 0.6, 0.25, T + 0.6, 3), 'granite', sx, top + 0.0, sz, 0, R);
  b.put(boxUV(T - 2, 0.06, T - 2, 3.2), 'paving', sx, top + 0.15, sz, 0, R, { shadow: false });
  w.box(sx, sz, T / 2, T / 2, 0, base, top + 0.12, { surface: 'stone' });
  ctx.excl.rect(sx, sz, T / 2 + 6, T / 2 + 6);
  // elephant wall: elephants emerging from each face
  const eGeo = elephantFrontGeo();
  const eMat = M.plaster;
  const spacing = 4.2, nE = Math.floor((T - 8) / spacing);
  const m4 = new THREE.Matrix4();
  for (let side = 0; side < 4; side++) {
    const rot = side * Math.PI / 2;
    const em = new THREE.InstancedMesh(eGeo, eMat, nE);
    let ei = 0;
    for (let i = 0; i < nE; i++) {
      const lx = -((nE - 1) * spacing) / 2 + i * spacing;
      if (Math.abs(lx) < 7.5) continue; // gap for stairs
      const px = sx + Math.cos(rot) * lx + Math.sin(rot) * (T / 2 - 0.1), pz = sz - Math.sin(rot) * lx + Math.cos(rot) * (T / 2 - 0.1);
      m4.compose(new THREE.Vector3(px, base + 0.2, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(1.25, 1.25, 1.25));
      em.setMatrixAt(ei++, m4);
    }
    em.count = ei; em.castShadow = false; em.receiveShadow = true; em.instanceMatrix.needsUpdate = true;
    em.computeBoundingSphere();
    ctx.group.add(em);
  }
  // stairs on the four sides with moonstones
  for (let side = 0; side < 4; side++) {
    const rot = side * Math.PI / 2;            // direction outward
    const ox = sx + Math.sin(rot) * (T / 2), oz = sz + Math.cos(rot) * (T / 2);
    const nSteps = Math.round(TH / 0.3), run = nSteps * 0.42;
    const stx = ox + Math.sin(rot) * run, stz = oz + Math.cos(rot) * run;
    const gy = ctx.hf.height(stx, stz);
    b.steps('granite', stx, stz, gy - 0.05, top + 0.12, side === 0 ? 11 : 7, rot + Math.PI, R);
    // balustrades
    for (const sd of [-1, 1]) {
      const bw = side === 0 ? 11 : 7;
      const bx = (ox + stx) / 2 + Math.cos(rot) * sd * (bw / 2 + 0.3), bz = (oz + stz) / 2 - Math.sin(rot) * sd * (bw / 2 + 0.3);
      const len = run;
      const bal = boxUV(0.45, 1.0, len, 1);
      // slope it
      const ang = Math.atan2(TH, len);
      b.put(bal, 'granite', bx, (gy + top) / 2 + 0.45, bz, rot, R, { rx: ang });
      w.box(bx, bz, 0.25, len / 2, rot, gy, top + 0.6);
    }
    entrance(ctx, stx + Math.sin(rot) * 0.9, stz + Math.cos(rot) * 0.9, gy, rot + Math.PI, side === 0 ? 8 : 5.5, side === 0);
  }
  ctx.interact({ id: 'elephantWall', pos: new THREE.Vector3(sx + 10, base + 1.2, sz + T / 2 + 1.5), radius: 4, prompt: 'Examine the elephant wall', action: () => ctx.showLore('elephantWall') });

  // stupa body
  const y0 = top + 0.15;
  const rings: [number, number][] = [[STUPA.baseR, 1.6], [STUPA.baseR - 1.4, 1.45], [STUPA.baseR - 2.7, 1.3]];
  let yy = y0;
  for (const [r, h] of rings) {
    b.put(cylUV(r, r + 0.15, h, 96, 3), 'plaster', sx, yy + h / 2, sz, 0, R);
    b.put(new THREE.TorusGeometry(r + 0.05, 0.18, 6, 96), 'plaster', sx, yy + h - 0.05, sz, 0, R, { rx: Math.PI / 2 });
    yy += h;
  }
  w.cyl(sx, sz, STUPA.baseR + 0.15, y0 - 0.1, yy);
  // bubble-shaped dome
  const D = STUPA.domeR;
  const prof: [number, number][] = [];
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI / 2;
    const r = D * Math.pow(Math.cos(a), 0.82) * (1 + Math.sin(a * 2) * 0.03);
    prof.push([Math.max(r, 0.01), yy + D * 0.98 * Math.sin(a)]);
  }
  b.put(latheUV(prof, 112, 5), 'plaster', sx, 0, sz, 0, R);
  w.cyl(sx, sz, D - 1, yy, yy + D * 0.9);
  const domeTop = yy + D * 0.98;
  // harmika (square chamber)
  const hy = domeTop - 0.6;
  b.put(boxUV(11.4, 0.8, 11.4, 2), 'plaster', sx, hy + 0.4, sz, 0, R);
  b.put(boxUV(10.2, 6.0, 10.2, 2), 'plaster', sx, hy + 0.8 + 3.0, sz, 0, R);
  b.put(boxUV(11.6, 0.7, 11.6, 2), 'plaster', sx, hy + 7.15, sz, 0, R);
  // devata kotuwa (cylinder) + spire with rings
  const cy0 = hy + 7.5;
  b.put(cylUV(4.2, 4.5, 5.0, 40, 2), 'plaster', sx, cy0 + 2.5, sz, 0, R);
  const sp0 = cy0 + 5.0, spH = 22;
  b.put(cylUV(0.75, 3.8, spH, 40, 2), 'plaster', sx, sp0 + spH / 2, sz, 0, R);
  for (let i = 0; i < 11; i++) {
    const t = (i + 0.5) / 11, rr = 3.8 + (0.75 - 3.8) * t;
    b.put(new THREE.TorusGeometry(rr + 0.1, 0.2, 6, 40), 'plaster', sx, sp0 + t * spH, sz, 0, R, { rx: Math.PI / 2 });
  }
  // gilded pinnacle with crystal
  b.put(latheUV([[0.85, 0], [1.05, 0.6], [0.7, 1.5], [0.5, 3.2], [0.28, 4.4], [0.01, 5.0]], 16, 1), 'gold', sx, sp0 + spH - 0.3, sz, 0, R);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshStandardMaterial({ color: '#e8f4ff', emissive: '#88aacc', emissiveIntensity: 0.6, metalness: 0.2, roughness: 0.05 }));
  crystal.position.set(sx, sp0 + spH + 5.0, sz); crystal.scale.y = 1.6; crystal.userData.dynamic = true; ctx.group.add(crystal);
  ctx.updaters.push((_, t) => { crystal.rotation.y = t * 0.3; });

  // vahalkadas at the four cardinal points
  for (let side = 0; side < 4; side++) {
    const rot = side * Math.PI / 2;
    const vx = sx + Math.sin(rot) * (STUPA.baseR + 1.2), vz = sz + Math.cos(rot) * (STUPA.baseR + 1.2);
    for (let tier = 0; tier < 5; tier++) {
      const tw = 13 - tier * 0.6, th = 1.3;
      b.put(boxUV(tw, th, 2.6 - tier * 0.15, 1.5), tier % 2 ? 'plasterWarm' : 'plaster', vx, y0 + tier * th + th / 2, vz, rot, R);
      // carved frieze band (small blocks)
      for (let k = 0; k < 9; k++) {
        const lx = -tw / 2 + 0.7 + k * ((tw - 1.4) / 8);
        b.put(boxUV(0.45, 0.5, 0.2, 0.5), 'plasterWarm', vx + Math.cos(rot) * lx + Math.sin(rot) * (1.35 - tier * 0.07), y0 + tier * th + 0.55, vz - Math.sin(rot) * lx + Math.cos(rot) * (1.35 - tier * 0.07), rot, R);
      }
    }
    // stelae with animal figures
    for (const sd of [-1, 1]) {
      const px = vx + Math.cos(rot) * sd * 7.2 + Math.sin(rot) * 0.6, pz = vz - Math.sin(rot) * sd * 7.2 + Math.cos(rot) * 0.6;
      b.put(boxUV(0.7, 6.5, 0.7, 1), 'granite', px, y0 + 3.25, pz, rot, R);
      const animal = new THREE.SphereGeometry(0.45, 10, 8); animal.scale(0.8, 1, 1.2);
      b.put(animal, 'granite', px, y0 + 6.9, pz, rot, R);
      w.box(px, pz, 0.4, 0.4, rot, y0, y0 + 7);
    }
    w.box(vx, vz, 6.6, 1.35, rot, y0, y0 + 6.5);
    // flower altar (mal asana)
    const ax = sx + Math.sin(rot) * (STUPA.baseR + 4.6), az = sz + Math.cos(rot) * (STUPA.baseR + 4.6);
    b.put(boxUV(3.2, 0.75, 1.2, 1), 'granite', ax, y0 + 0.375, az, rot, R);
    w.box(ax, az, 1.6, 0.6, rot, y0, y0 + 0.75);
    for (let k = 0; k < 7; k++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), k % 2 ? M.whiteCloth : new THREE.MeshStandardMaterial({ color: '#f5b8c8', roughness: 0.6 }));
      f.position.set(ax + Math.cos(rot) * (k - 3) * 0.35, y0 + 0.8, az - Math.sin(rot) * (k - 3) * 0.35); ctx.group.add(f);
    }
    if (side === 0) ctx.interact({ id: 'vahalkada', pos: new THREE.Vector3(ax, y0 + 0.8, az + 1.5), radius: 3.2, prompt: 'Examine the vahalkada', action: () => ctx.showLore('vahalkada') });
    oilLamp(ctx, ax + Math.cos(rot) * 2.6, y0, az - Math.sin(rot) * 2.6, side === 0);
    oilLamp(ctx, ax - Math.cos(rot) * 2.6, y0, az + Math.sin(rot) * 2.6, false);
  }
  ctx.interact({ id: 'stupa', pos: new THREE.Vector3(sx, top, sz + T / 2 - 3), radius: 6, prompt: 'Learn about the Maha Thupa', action: () => ctx.showLore('stupa') });
  ctx.sounds.push({ kind: 'monastery', pos: new THREE.Vector3(sx, top, sz), radius: 120, gain: 0.8 });

  // ================= MONASTERY GATE =================
  const gz = -100, gy = ctx.hf.height(0, gz);
  for (const s of [-1, 1]) {
    b.put(boxUV(1.0, 4.6, 1.0, 1), 'granite', s * 4.2, gy + 2.3, gz, 0, R);
    w.box(s * 4.2, gz, 0.5, 0.5, 0, gy - 1, gy + 4.6);
    // low boundary wall
    b.put(boxUV(30, 1.4, 0.7, 2), 'plasterWarm', s * 19.7, gy + 0.6, gz, 0, R);
    b.put(boxUV(30.4, 0.18, 0.9, 2), 'roofTile', s * 19.7, gy + 1.35, gz, 0, R);
    w.box(s * 19.7, gz, 15, 0.35, 0, gy - 1, gy + 1.4);
  }
  b.put(boxUV(10.2, 0.8, 1.3, 1), 'granite', 0, gy + 4.9, gz, 0, R);
  b.put(hipRoof(10, 2.2, 1.4, 6, 0.6), 'roofTile', 0, gy + 5.3, gz, 0, R);
  inscription(ctx, 7.5, gz + 3.2, 0);

  // ================= BODHI SHRINE =================
  {
    const bx = BODHI.x, bz = BODHI.z, by = ctx.hf.height(bx, bz) - 0.2;
    b.block('granite', bx, by, bz, 22, 1.0, 22, 0, R);
    b.block('plasterWarm', bx, by + 1.0, bz, 14, 1.0, 14, 0, R);
    b.put(boxUV(14.3, 0.15, 14.3, 2), 'granite', bx, by + 2.05, bz, 0, R);
    ctx.excl.rect(bx, bz, 13, 13);
    // steps on the east side (towards the stupa)
    b.steps('granite', bx + 11 + 1.5 * 0.42 * 0 + 1.3, bz, by - 0.05 + 0.2, by + 1.0, 4, -Math.PI / 2, R);
    b.steps('granite', bx + 7 + 1.3, bz, by + 1.0, by + 2.0, 3, -Math.PI / 2, R);
    entrance(ctx, bx + 11 + 1.3 + 0.9, bz, by + 0.2, -Math.PI / 2, 3.2, true);
    // railing around upper tier
    const rh = by + 2.1;
    for (let i = 0; i <= 14; i++) for (const side of [0, 1, 2, 3]) {
      const t = -7 + i;
      const px = side < 2 ? t : (side === 2 ? -7 : 7), pz = side < 2 ? (side === 0 ? -7 : 7) : t;
      if (side === 3 && Math.abs(pz) < 1.6) continue; // opening on the east
      b.put(boxUV(0.18, 1.0, 0.18, 0.5), 'granite', bx + px, rh + 0.5, bz + pz, 0, R);
    }
    for (const side of [0, 1, 2]) {
      const horiz = side < 2;
      for (const yy2 of [0.45, 0.9]) b.put(boxUV(horiz ? 14 : 0.12, 0.1, horiz ? 0.12 : 14, 1), 'granite', bx + (horiz ? 0 : -7), rh + yy2, bz + (horiz ? (side === 0 ? -7 : 7) : 0), 0, R);
      w.box(bx + (horiz ? 0 : -7), bz + (horiz ? (side === 0 ? -7 : 7) : 0), horiz ? 7 : 0.1, horiz ? 0.1 : 7, 0, rh, rh + 1.0);
    }
    for (const sd of [-1, 1]) {
      b.put(boxUV(0.12, 0.1, 5.4, 1), 'granite', bx + 7, rh + 0.9, bz + sd * 4.3, 0, R);
      w.box(bx + 7, bz + sd * 4.3, 0.1, 2.7, 0, rh, rh + 1.0);
    }
    ctx.interact({ id: 'bodhi', pos: new THREE.Vector3(bx + 5, rh, bz), radius: 5, prompt: 'Contemplate the Bodhi tree', action: () => ctx.showLore('bodhi') });
    oilLamp(ctx, bx + 5.5, rh, bz + 2.5, true); oilLamp(ctx, bx + 5.5, rh, bz - 2.5, false);
    // flower altar
    b.block('granite', bx + 4.2, rh, bz, 1.0, 0.7, 2.6, 0, R);
  }

  // ================= IMAGE HOUSE =================
  {
    const ix = IMAGE_HOUSE.x, iz = IMAGE_HOUSE.z, iy = ctx.hf.height(ix, iz) - 0.2;
    const W = 12, Dd = 16, PH = 1.3;   // plinth, entrance faces west (towards stupa)
    b.block('granite', ix, iy, iz, W + 1.2, PH, Dd + 1.2, 0, R);
    ctx.excl.rect(ix, iz, W / 2 + 6, Dd / 2 + 4);
    const fy = iy + PH;
    // walls (brick, plastered) – open doorway on the west
    const wallH = 5.2, wt = 0.6;
    b.block('plaster', ix, fy, iz - Dd / 2 + wt / 2, W, wallH, wt, 0, R);
    b.block('plaster', ix, fy, iz + Dd / 2 - wt / 2, W, wallH, wt, 0, R);
    b.block('plaster', ix + W / 2 - wt / 2, fy, iz, wt, wallH, Dd, 0, R);
    for (const sd of [-1, 1]) b.block('plaster', ix - W / 2 + wt / 2, fy, iz + sd * (Dd / 4 + 1.0), wt, wallH, Dd / 2 - 2.0, 0, R);
    b.put(boxUV(wt, 1.4, 4.0, 1), 'plaster', ix - W / 2 + wt / 2, fy + wallH - 0.7, iz, 0, R);
    // interior floor
    b.put(boxUV(W - 1.2, 0.05, Dd - 1.2, 2.5), 'paving', ix, fy + 0.03, iz, 0, R, { shadow: false });
    // timber beams + tiled roof
    b.put(boxUV(W + 0.4, 0.35, Dd + 0.4, 2), 'darkWood', ix, fy + wallH + 0.17, iz, 0, R);
    b.put(hipRoof(Dd, W, 3.6, 6, 1.4), 'roofTile', ix, fy + wallH + 0.35, iz, Math.PI / 2, R);
    w.box(ix, iz, W / 2 + 1.4, Dd / 2 + 1.4, 0, fy + wallH, fy + wallH + 3.8, { walkable: false });
    // steps on the west + moonstone
    const stx = ix - W / 2 - 0.6 - 4 * 0.42 - 0.1;
    b.steps('granite', stx, iz, iy + 0.1, fy, 3.6, Math.PI / 2, R);
    entrance(ctx, stx - 0.9, iz, ctx.hf.height(stx - 0.9, iz), Math.PI / 2, 3.2, true);
    // pillared porch
    for (const sd of [-1, 1]) pillar(ctx, ix - W / 2 - 0.2, fy, iz + sd * 2.6, 4.4, 0.32);
    // statue
    const statue = new THREE.Mesh(seatedBuddha(), M.statue);
    const sy = fy + 1.05;
    statue.position.set(ix + W / 2 - 2.6, sy, iz); statue.rotation.y = -Math.PI / 2; statue.scale.setScalar(1.25); statue.castShadow = true;
    ctx.group.add(statue);
    // pedestal (lotus throne)
    b.put(cylUV(1.5, 1.7, 1.0, 24, 1), 'granite', ix + W / 2 - 2.6, fy + 0.5, iz, 0, R);
    b.put(new THREE.TorusGeometry(1.5, 0.15, 6, 24), 'granite', ix + W / 2 - 2.6, fy + 1.0, iz, 0, R, { rx: Math.PI / 2 });
    w.cyl(ix + W / 2 - 2.6, iz, 1.7, fy, fy + 2.8);
    // soft devotional light
    const glow = new THREE.PointLight(0xffc27a, 6, 12, 1.6); glow.position.set(ix + 1.2, fy + 3.2, iz); ctx.group.add(glow); ctx.lights.push(glow);
    oilLamp(ctx, ix + W / 2 - 4.6, fy, iz + 1.6); oilLamp(ctx, ix + W / 2 - 4.6, fy, iz - 1.6);
    ctx.interact({ id: 'imageHouse', pos: new THREE.Vector3(ix + 0.5, fy + 0.5, iz), radius: 4, prompt: 'Pay respects at the image house', action: () => ctx.showLore('imageHouse') });
  }

  // ================= UPOSATHA HALL =================
  {
    const ux = CHAPTER_HOUSE.x, uz = CHAPTER_HOUSE.z, uy = ctx.hf.height(ux, uz) - 0.2;
    const W = 24, Dd = 18, PH = 1.5;
    b.block('granite', ux, uy, uz, W, PH, Dd, 0, R);
    b.put(boxUV(W - 0.6, 0.05, Dd - 0.6, 2.6), 'paving', ux, uy + PH + 0.02, uz, 0, R, { shadow: false });
    ctx.excl.rect(ux, uz, W / 2 + 4, Dd / 2 + 6);
    const fy = uy + PH;
    const cols = 7, rows = 5, PHt = 4.2;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const px = ux - W / 2 + 1.6 + i * ((W - 3.2) / (cols - 1)), pz = uz - Dd / 2 + 1.6 + j * ((Dd - 3.2) / (rows - 1));
      pillar(ctx, px, fy, pz, PHt, 0.4);
    }
    // timber beams + two-tier roof
    b.put(boxUV(W - 2.4, 0.45, Dd - 2.4, 2), 'darkWood', ux, fy + PHt + 0.22, uz, 0, R);
    b.put(hipRoof(W - 2, Dd - 2, 2.2, 10, 1.6), 'roofTile', ux, fy + PHt + 0.45, uz, 0, R);
    b.put(boxUV(W - 8, 1.4, Dd - 8, 2), 'darkWood', ux, fy + PHt + 2.5, uz, 0, R);
    b.put(hipRoof(W - 8, Dd - 8, 2.6, 6, 1.3), 'roofTile', ux, fy + PHt + 3.2, uz, 0, R);
    w.box(ux, uz, W / 2, Dd / 2, 0, fy + PHt, fy + PHt + 6, { walkable: false });
    // steps facing east (towards stupa)
    const stx = ux + W / 2 + 5 * 0.42;
    b.steps('granite', stx, uz, uy + 0.1, fy, 4.5, -Math.PI / 2, R);
    entrance(ctx, stx + 0.9, uz, ctx.hf.height(stx + 0.9, uz), -Math.PI / 2, 4, true);
    ctx.interact({ id: 'uposatha', pos: new THREE.Vector3(ux + 6, fy, uz), radius: 6, prompt: 'Learn about the uposatha hall', action: () => ctx.showLore('uposatha') });
  }

  // ================= MONKS' CELLS + MEDITATION WALK =================
  KUTIS.forEach(([kx, kz], i) => {
    const ky = ctx.hf.height(kx, kz) - 0.2, rot = Math.PI / 2 + (i - 1) * 0.15;
    b.block('granite', kx, ky, kz, 6.4, 0.8, 5.4, rot, R);
    const fy = ky + 0.8;
    const c = Math.cos(rot), s = Math.sin(rot);
    const L = (lx: number, lz: number) => [kx + c * lx + s * lz, kz - s * lx + c * lz] as const;
    // walls with a doorway facing local +Z
    const wh = 2.8;
    let p = L(0, -2.1); b.block('plaster', p[0], fy, p[1], 5.0, wh, 0.3, rot, R);
    p = L(-2.35, 0); b.block('plaster', p[0], fy, p[1], 0.3, wh, 4.2, rot, R);
    p = L(2.35, 0); b.block('plaster', p[0], fy, p[1], 0.3, wh, 4.2, rot, R);
    p = L(-1.6, 2.1); b.block('plaster', p[0], fy, p[1], 1.8, wh, 0.3, rot, R);
    p = L(1.6, 2.1); b.block('plaster', p[0], fy, p[1], 1.8, wh, 0.3, rot, R);
    p = L(0, 2.1); b.put(boxUV(1.4, 0.7, 0.3, 1), 'plaster', p[0], fy + wh - 0.35, p[1], rot, R);
    b.put(hipRoof(5.0, 4.4, 1.8, 1.5, 0.9), 'roofTile', kx, fy + wh, kz, rot, R);
    ctx.world.box(kx, kz, 3.3, 3.0, rot, fy + wh, fy + wh + 2, { walkable: false });
    p = L(0, 2.7 + 2 * 0.42); b.steps('granite', p[0], p[1], ky + 0.1, fy, 1.6, rot + Math.PI, R);
    ctx.excl.rect(kx, kz, 4.5, 5.5, rot);
    if (i === 0) {
      p = L(0, 1.0);
      ctx.interact({ id: 'kuti', pos: new THREE.Vector3(p[0], fy, p[1]), radius: 3, prompt: 'Look inside the monk\'s cell', action: () => ctx.showLore('kuti') });
      // a sleeping mat and an alms bowl inside
      p = L(-1, -0.8); b.put(boxUV(1.0, 0.04, 2.0, 1), 'cadjan', p[0], fy + 0.02, p[1], rot, R, { shadow: false });
    }
  });
  {
    const mx = -175, mz0 = -280, mz1 = -250, my = ctx.hf.height(mx, (mz0 + mz1) / 2);
    b.block('paving', mx, my - 0.3, (mz0 + mz1) / 2, 1.8, 0.6, mz1 - mz0, 0, R);
    for (const sd of [-1, 1]) b.put(boxUV(0.25, 0.4, mz1 - mz0, 1), 'granite', mx + sd * 1.1, my, (mz0 + mz1) / 2, 0, R);
    ctx.excl.rect(mx, (mz0 + mz1) / 2, 2.5, 17);
    ctx.interact({ id: 'sakmana', pos: new THREE.Vector3(mx, my + 0.3, mz1 + 1), radius: 3, prompt: 'Examine the meditation walk', action: () => ctx.showLore('sakmana') });
  }

  // ================= STONE POND =================
  {
    const px = POND.x, pz = POND.z;
    const rim = g0;
    const floor = g0 - POND.depth;
    const tiers = 8;
    for (let t = 0; t < tiers; t++) {
      const k = t / tiers;
      const wW = POND.w - t * 2.4, dD = POND.d - t * 2.4;
      const ty = rim - (t + 1) * (POND.depth / tiers);
      const th = POND.depth / tiers;
      // four sides of each tier ring
      b.block('granite', px, ty, pz - dD / 2 + 0.6, wW, th, 1.2, 0, R, { surface: 'stone' });
      b.block('granite', px, ty, pz + dD / 2 - 0.6, wW, th, 1.2, 0, R, { surface: 'stone' });
      b.block('granite', px - wW / 2 + 0.6, ty, pz, 1.2, th, dD - 2.4, 0, R, { surface: 'stone' });
      b.block('granite', px + wW / 2 - 0.6, ty, pz, 1.2, th, dD - 2.4, 0, R, { surface: 'stone' });
      void k;
    }
    b.put(boxUV(POND.w - tiers * 2.4, 0.2, POND.d - tiers * 2.4, 2), 'granite', px, floor - 0.1, pz, 0, R);
    // coping around the rim
    b.block('granite', px, rim - 0.2, pz - POND.d / 2 - 0.5, POND.w + 2, 0.4, 1.0, 0, R);
    b.block('granite', px, rim - 0.2, pz + POND.d / 2 + 0.5, POND.w + 2, 0.4, 1.0, 0, R);
    b.block('granite', px - POND.w / 2 - 0.5, rim - 0.2, pz, 1.0, 0.4, POND.d, 0, R);
    b.block('granite', px + POND.w / 2 + 0.5, rim - 0.2, pz, 1.0, 0.4, POND.d, 0, R);
    ctx.excl.rect(px, pz, POND.w / 2 + 3, POND.d / 2 + 3);
    // five-hooded naga stone at the inlet
    const ng = new THREE.Group();
    const nb = new THREE.Mesh(boxUV(1.4, 2.2, 0.3, 1), M.granite); nb.position.y = 1.1; ng.add(nb);
    for (let i = 0; i < 5; i++) {
      const hd = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), M.statue);
      const a = (i - 2) * 0.42; hd.position.set(Math.sin(a) * 0.55, 1.65 + Math.cos(a) * 0.45, 0.18); hd.scale.set(0.8, 1.1, 0.45); ng.add(hd);
    }
    ng.position.set(px + POND.w / 2 + 0.3, rim - 0.1, pz); ng.rotation.y = -Math.PI / 2; ng.children.forEach((c) => (c.castShadow = true));
    ctx.group.add(ng);
    ctx.world.box(px + POND.w / 2 + 0.3, pz, 0.2, 0.7, 0, rim, rim + 2.2);
    ctx.interact({ id: 'pond', pos: new THREE.Vector3(px - POND.w / 2 - 1.5, rim, pz), radius: 4, prompt: 'Examine the stone pond', action: () => ctx.showLore('pond') });
  }
  inscription(ctx, -40, -150, Math.PI / 2);
  // lamps lining the processional way
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) oilLamp(ctx, s * 5.2, ctx.hf.height(s * 5.2, -108 - i * 11), -108 - i * 11, false);
}
