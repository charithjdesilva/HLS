// Irrigation works, water bodies, bridges, royal garden, hill shrine and rocks.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BuildContext } from '../../core/Context';
import { boxUV, cylUV, latheUV, hipRoof, elephantFrontGeo, materials } from './Kit';
import { WaterSystem } from '../Water';
import { Simplex2, mulberry32, smoothstep } from '../../core/noise';
import {
  RESERVOIR, SLUICE, CANAL, STREAM, PADDY, paddyPlot, PATHS, ROYAL_GARDEN, HILL_STUPA, POND, MONASTERY, BUND_ARC, PLAY_RADIUS,
} from '../Layout';
import { entrance } from './Monastery';

export function boulderGeo(seed: number, detail = 2): THREE.BufferGeometry {
  const n = new Simplex2(seed);
  const g0 = new THREE.IcosahedronGeometry(1, detail);
  g0.deleteAttribute('normal'); g0.deleteAttribute('uv');
  const g = mergeVertices(g0);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = 1 + n.fbm(v.x * 1.3 + seed, v.y * 1.3, 3) * 0.32 + n.noise(v.z * 3, v.x * 3) * 0.06;
    v.multiplyScalar(d); v.y *= 0.72;
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.3; // flatter base
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  // triplanar-ish uvs
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) * 0.6, p.getY(i) * 0.6);
  return g;
}

export interface LandscapeRefs { sluiceOpen: () => boolean; toggleSluice: () => void; canalMesh?: THREE.Mesh; }

export function buildLandscape(ctx: BuildContext, water: WaterSystem): LandscapeRefs {
  const b = ctx.batch, M = materials(), hf = ctx.hf;
  const reservoirMat = water.makeMaterial({ shallow: '#5f8a6a', deep: '#123a48', depthScale: 0.55, foam: 1, murk: 0.75 });
  const pondMat = water.makeMaterial({ shallow: '#5c8a78', deep: '#1c4a52', depthScale: 0.6, foam: 0.4, murk: 0.6 });
  const paddyMat = water.makeMaterial({ shallow: '#9a9a6a', deep: '#5a6a4a', depthScale: 1.8, foam: 0.15, opacity: 0.85, murk: 0.4, refl: 0.35 });
  const streamMat = water.makeMaterial({ shallow: '#6a8a70', deep: '#2a4a48', depthScale: 1.0, foam: 0.9, flow: 1.6, murk: 0.5 });
  const canalMat = water.makeMaterial({ shallow: '#6a8a70', deep: '#2a4a48', depthScale: 1.2, foam: 0.6, murk: 0.5 });

  // ---- reservoir surface ----
  const ell = new THREE.CircleGeometry(1, 128); ell.scale(RESERVOIR.rx * 1.05, RESERVOIR.rz * 1.05, 1);
  const res = water.addPlane(ell, RESERVOIR.level, reservoirMat);
  res.position.x = RESERVOIR.x; res.position.z = RESERVOIR.z;
  ctx.sounds.push({ kind: 'water', pos: new THREE.Vector3(RESERVOIR.x - RESERVOIR.rx * 0.9, RESERVOIR.level, RESERVOIR.z), radius: 90, gain: 0.7 });
  ctx.sounds.push({ kind: 'water', pos: new THREE.Vector3(RESERVOIR.x, RESERVOIR.level, RESERVOIR.z + RESERVOIR.rz * 0.9), radius: 90, gain: 0.6 });

  // ---- stone riprap on the inner face of the bund ----
  {
    const rg = boulderGeo(5, 1);
    const rmat = M.rock;
    const inst: THREE.Matrix4[] = [];
    const rnd = mulberry32(9);
    for (let a = BUND_ARC.from + 0.05; a < BUND_ARC.to - 0.05; a += 0.0065) {
      for (let k = 0; k < 2; k++) {
        const d = 0.985 + k * 0.03 + (rnd() - 0.5) * 0.015;
        const x = RESERVOIR.x + Math.cos(a) * RESERVOIR.rx * d, z = RESERVOIR.z + Math.sin(a) * RESERVOIR.rz * d;
        const y = hf.height(x, z);
        const s = 0.5 + rnd() * 0.5;
        inst.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(), rnd() * 6, rnd())), new THREE.Vector3(s * 1.3, s, s * 1.2)));
      }
    }
    const im = new THREE.InstancedMesh(rg, rmat, inst.length);
    inst.forEach((m, i) => im.setMatrixAt(i, m)); im.receiveShadow = true; im.castShadow = false; ctx.group.add(im);
  }

  // ---- bisokotuwa (valve pit) + sluice gate + canal ----
  let sluiceOpen = true;
  const flow = water.flowBoost;
  let flowT = 1.4;
  flow.value = flowT;
  {
    // find inner toe by marching towards the reservoir centre
    const dx = RESERVOIR.x - SLUICE.x, dz = RESERVOIR.z - SLUICE.z, dl = Math.hypot(dx, dz);
    let tx = SLUICE.x, tz = SLUICE.z;
    for (let i = 0; i < 60; i++) { tx += dx / dl * 0.5; tz += dz / dl * 0.5; if (hf.height(tx, tz) < RESERVOIR.level + 0.6) break; }
    const crest = hf.height(SLUICE.x + dx / dl * 4, SLUICE.z + dz / dl * 4);
    const rot = Math.atan2(dx, dz);
    const base = RESERVOIR.level - 2;
    const top = crest + 0.4;
    // square pit tower
    const px = tx - dx / dl * 1.5, pz = tz - dz / dl * 1.5;
    for (const [lx, lz, w, d] of [[0, -2, 4.4, 0.6], [0, 2, 4.4, 0.6], [-2, 0, 0.6, 3.4], [2, 0, 0.6, 3.4]] as [number, number, number, number][]) {
      const c = Math.cos(rot), s = Math.sin(rot);
      const x = px + c * lx + s * lz, z = pz - s * lx + c * lz;
      b.block('brick', x, base, z, w, top - base, d, rot, 'irrigation');
    }
    b.put(boxUV(4.8, 0.3, 4.8, 1.5), 'granite', px, top + 0.15, pz, rot, 'irrigation');
    // a walkway slab from the bund crest onto the tower top
    const wx = (px + SLUICE.x + dx / dl * 2) / 2, wz = (pz + SLUICE.z + dz / dl * 2) / 2;
    const wlen = Math.hypot(px - (SLUICE.x + dx / dl * 2), pz - (SLUICE.z + dz / dl * 2));
    b.block('granite', wx, top - 0.2, wz, 1.6, 0.5, wlen, rot, 'irrigation');
    // gate frame + plank (animated)
    for (const sd of [-1, 1]) b.put(boxUV(0.25, 2.4, 0.25, 1), 'darkWood', px + Math.cos(rot) * sd * 1.2, top + 1.5, pz - Math.sin(rot) * sd * 1.2, rot, 'irrigation');
    b.put(boxUV(2.8, 0.25, 0.3, 1), 'darkWood', px, top + 2.75, pz, rot, 'irrigation');
    const gate = new THREE.Mesh(boxUV(2.1, 1.6, 0.18, 1), M.wood); gate.castShadow = true;
    gate.position.set(px, top + 0.4, pz); gate.rotation.y = rot; gate.userData.dynamic = true; ctx.group.add(gate);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 6, 12), M.darkWood); wheel.position.set(px, top + 3.1, pz); wheel.rotation.y = rot; wheel.userData.dynamic = true; ctx.group.add(wheel);
    let gateY = sluiceOpen ? 1 : 0;
    ctx.updaters.push((dt) => {
      gateY += ((sluiceOpen ? 1 : 0) - gateY) * Math.min(1, dt * 1.2);
      gate.position.y = top + 0.4 + gateY * 1.6;
      wheel.rotation.z = gateY * 6;
      flowT += ((sluiceOpen ? 1.4 : 0.15) - flowT) * Math.min(1, dt * 0.8);
      flow.value = flowT;
    });
    ctx.excl.circle(px, pz, 5);
    ctx.interact({ id: 'sluice', pos: new THREE.Vector3(px, top + 0.3, pz), radius: 3.4, prompt: () => 'Learn about the bisokotuwa', action: () => ctx.showLore('sluice') });
    ctx.interact({ id: 'sluiceGate', pos: new THREE.Vector3(px - dx / dl * 1.0, top + 0.3, pz - dz / dl * 1.0), radius: 2.6, prompt: () => (sluiceOpen ? 'Lower the sluice gate' : 'Raise the sluice gate'), action: () => { sluiceOpen = !sluiceOpen; ctx.toast(sluiceOpen ? 'The gate rises — water rushes into the canal.' : 'The gate closes — the canal slows to a trickle.'); } });
    // outlet headwall where the canal leaves the bund
    const ox = CANAL[0][0], oz = CANAL[0][1];
    const orot = Math.atan2(CANAL[2][0] - ox, CANAL[2][1] - oz);
    const oy = hf.height(ox - Math.sin(orot) * 1.2, oz - Math.cos(orot) * 1.2);
    b.block('granite', ox - Math.sin(orot) * 1.2, oy - 1.5, oz - Math.cos(orot) * 1.2, 5, 3.6, 1.0, orot, 'irrigation');
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshBasicMaterial({ color: '#0c0a08' }));
    hole.position.set(ox - Math.sin(orot) * 0.68, hf.canalLevels[0] + 0.3, oz - Math.cos(orot) * 0.68); hole.rotation.y = orot; ctx.group.add(hole);
    ctx.sounds.push({ kind: 'stream', pos: new THREE.Vector3(ox, 5, oz), radius: 30, gain: 1.0 });
  }
  const canal = water.addRibbon(CANAL, hf.canalLevels, 3.0, canalMat);
  ctx.interact({ id: 'canal', pos: new THREE.Vector3(CANAL[20][0], hf.canalLevels[20] + 0.6, CANAL[20][1]), radius: 4, prompt: 'Examine the canal', action: () => ctx.showLore('canal') });
  ctx.sounds.push({ kind: 'stream', pos: new THREE.Vector3(CANAL[30][0], 4.5, CANAL[30][1]), radius: 22, gain: 0.6 });

  // ---- paddy plots: water + earthen bunds (niyara) ----
  for (let c = 0; c < PADDY.cols; c++) for (let r = 0; r < PADDY.rows; r++) {
    const p = paddyPlot(c, r);
    water.addPlane(new THREE.PlaneGeometry(p.w, p.d), p.h - 0.05, paddyMat).position.set(p.cx, p.h - 0.05, p.cz);
  }
  const bundTop = (x: number, z: number) => {
    const w = (PADDY.x1 - PADDY.x0) / PADDY.cols, d = (PADDY.z1 - PADDY.z0) / PADDY.rows;
    const c = Math.min(PADDY.cols - 1, Math.max(0, Math.floor((x - PADDY.x0) / w))), r = Math.min(PADDY.rows - 1, Math.max(0, Math.floor((z - PADDY.z0) / d)));
    return paddyPlot(c, r).h + 0.28;
  };
  {
    const w = (PADDY.x1 - PADDY.x0) / PADDY.cols, d = (PADDY.z1 - PADDY.z0) / PADDY.rows;
    for (let c = 0; c <= PADDY.cols; c++) for (let r = 0; r < PADDY.rows; r++) {
      const x = PADDY.x0 + c * w, z0 = PADDY.z0 + r * d;
      const top = Math.max(bundTop(x - 0.5, z0 + d / 2), bundTop(x + 0.5, z0 + d / 2));
      b.block('earth', x, top - 1.2, z0 + d / 2, 1.0, 1.2, d + 1.0, 0, 'paddy', { surface: 'dirt' });
    }
    for (let r = 0; r <= PADDY.rows; r++) for (let c = 0; c < PADDY.cols; c++) {
      const z = PADDY.z0 + r * d, x0 = PADDY.x0 + c * w;
      const top = Math.max(bundTop(x0 + w / 2, z - 0.5), bundTop(x0 + w / 2, z + 0.5));
      b.block('earth', x0 + w / 2, top - 1.2, z, w + 1.0, 1.2, 1.0, 0, 'paddy', { surface: 'dirt' });
    }
  }
  ctx.interact({ id: 'paddy', pos: new THREE.Vector3(PADDY.x0 + 2, paddyPlot(0, 0).h + 0.3, PADDY.z0 + 30), radius: 4, prompt: 'Learn about the paddy fields', action: () => ctx.showLore('paddy') });

  // ---- watch hut (pela) on stilts ----
  {
    const x = PADDY.x0 + 2 * ((PADDY.x1 - PADDY.x0) / PADDY.cols), z = PADDY.z0 + 3 * ((PADDY.z1 - PADDY.z0) / PADDY.rows);
    const y = bundTop(x + 1, z + 1) - 0.3;
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      b.put(cylUV(0.08, 0.1, 4.4, 6, 1), 'wood', x + ox * 1.1, y + 2.2, z + oz * 1.1, 0, 'paddy');
      ctx.world.cyl(x + ox * 1.1, z + oz * 1.1, 0.12, y - 1, y + 3.2);
    }
    b.block('wood', x, y + 3.0, z, 2.6, 0.15, 2.6, 0, 'paddy', { surface: 'wood' });
    b.put(hipRoof(2.4, 2.4, 1.6, 0, 0.5, 0.15), 'thatch', x, y + 4.7, z, 0, 'paddy');
    // ladder rungs as steps
    for (let i = 0; i < 8; i++) {
      const ly = y + 0.375 * (i + 1);
      b.block('wood', x, ly - 0.08, z + 1.4 + (7 - i) * 0.18, 0.7, 0.08, 0.16, 0, 'paddy', { surface: 'wood' });
    }
    for (const sd of [-1, 1]) b.put(cylUV(0.04, 0.04, 3.4, 4, 1), 'wood', x + sd * 0.38, y + 1.6, z + 2.05, 0, 'paddy', { rx: -0.42 });
    ctx.interact({ id: 'pela', pos: new THREE.Vector3(x, y + 3.2, z), radius: 2.0, prompt: 'Look out from the watch hut', action: () => ctx.showLore('pela') });
    ctx.interact({ id: 'pela2', pos: new THREE.Vector3(x, y + 0.5, z + 2.6), radius: 1.8, prompt: 'Examine the watch hut', action: () => ctx.showLore('pela') });
  }

  // ---- stream + slab bridges where paths cross ----
  water.addRibbon(STREAM, hf.streamLevels, 3.4, streamMat);
  for (let i = 10; i < STREAM.length; i += 22) ctx.sounds.push({ kind: 'stream', pos: new THREE.Vector3(STREAM[i][0], hf.streamLevels[i], STREAM[i][1]), radius: 28, gain: 0.7 });
  const bridged: [number, number][] = [];
  for (const [chan, levelAt, rise, qd] of [[STREAM, (x: number, z: number) => hf.streamLevelAt(x, z), 1.0, 4.5], [CANAL, (x: number, z: number) => hf.canalLevelAt(x, z), 0.35, 2.0]] as const)
  for (const path of PATHS) {
    for (let i = 1; i < path.pts.length - 1; i++) {
      const [x, z] = path.pts[i];
      const q = hf.channelQuery(chan as any, x, z, qd);
      if (!q || bridged.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 20)) continue;
      const lvl0 = chan === STREAM ? hf.streamLevels[q.idx] : levelAt(x, z);
      if (lvl0 === null) continue;
      bridged.push([x, z]);
      const lvl = lvl0 + (rise - 1.0);
      const a = path.pts[i - 1], c = path.pts[i + 1];
      let dx = c[0] - a[0], dz = c[1] - a[1]; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      const findEnd = (sgn: number) => { for (let t = 2; t < 20; t += 0.25) { const ex = x + dx * t * sgn, ez = z + dz * t * sgn; if (hf.height(ex, ez) > lvl + 1.0) return [ex, ez, hf.height(ex, ez)]; } return [x + dx * 20 * sgn, z + dz * 20 * sgn, lvl + 1]; };
      const A = findEnd(-1), B = findEnd(1);
      const rot = Math.atan2(dx, dz), len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const midH = Math.max(A[2], B[2], lvl + 1.0);
      // three granite slabs on two piers
      const segs = Math.ceil(len / 1.0);
      for (let k = 0; k < segs; k++) {
        const t = (k + 0.5) / segs, sx = A[0] + (B[0] - A[0]) * t, sz = A[1] + (B[1] - A[1]) * t;
        const sy = Math.max(A[2] + (B[2] - A[2]) * t, midH - Math.abs(t - 0.5) * 0) - 0.05;
        ctx.world.box(sx, sz, 1.6, len / segs / 2 + 0.05, rot, sy - 0.5, sy, { surface: 'stone' });
      }
      const deckY = midH - 0.05;
      b.put(boxUV(3.2, 0.35, len + 1, 1.5), 'granite', (A[0] + B[0]) / 2, deckY - 0.17, (A[1] + B[1]) / 2, rot, 'bridge');
      for (const t of [0.3, 0.7]) {
        const sx = A[0] + (B[0] - A[0]) * t, sz = A[1] + (B[1] - A[1]) * t;
        b.put(boxUV(3.4, deckY - (lvl - 1.5), 1.0, 1), 'granite', sx, (deckY + lvl - 1.5) / 2 - 0.35, sz, rot, 'bridge');
      }
      for (const sd of [-1, 1]) b.put(boxUV(0.3, 0.35, len + 1, 1), 'granite', (A[0] + B[0]) / 2 + Math.cos(rot) * sd * 1.45, deckY + 0.17, (A[1] + B[1]) / 2 - Math.sin(rot) * sd * 1.45, rot, 'bridge');
      ctx.interact({ id: 'bridge' + bridged.length, pos: new THREE.Vector3(x, deckY + 0.4, z), radius: 2.4, prompt: 'Examine the slab bridge', action: () => ctx.showLore('bridge') });
    }
  }

  // ---- royal pleasure garden ----
  {
    const gx = ROYAL_GARDEN.x, gz = ROYAL_GARDEN.z, gy = hf.height(gx, gz);
    // stone-lined pool
    const pw = 16, pd = 9, py = gy - 1.4;
    for (const [lx, lz, w, d] of [[0, -pd / 2, pw + 1, 0.8], [0, pd / 2, pw + 1, 0.8], [-pw / 2, 0, 0.8, pd], [pw / 2, 0, 0.8, pd]] as [number, number, number, number][])
      b.block('granite', gx + lx, py - 0.5, gz + 6 + lz, w, gy - py + 0.75, d, 0, 'garden');
    b.put(boxUV(pw, 0.2, pd, 2), 'granite', gx, py - 0.6, gz + 6, 0, 'garden');
    const pool = water.addPlane(new THREE.PlaneGeometry(pw - 0.6, pd - 0.6), gy - 0.35, pondMat); pool.position.set(gx, gy - 0.35, gz + 6);
    // pool needs a floor collider so the player can wade
    ctx.world.box(gx, gz + 6, pw / 2 - 0.4, pd / 2 - 0.4, 0, py - 1, py - 0.5, { surface: 'stone' });
    ctx.excl.rect(gx, gz + 6, pw / 2 + 2, pd / 2 + 2);
    // pavilion (mandapa)
    const vx = gx - 14, vz = gz - 6, vy = hf.height(vx, vz) - 0.1;
    b.block('granite', vx, vy, vz, 8, 0.8, 7, 0, 'garden');
    for (const [ox, oz] of [[-3.2, -2.7], [3.2, -2.7], [-3.2, 2.7], [3.2, 2.7], [0, -2.7], [0, 2.7]]) {
      b.put(cylUV(0.18, 0.2, 3.2, 8, 1), 'granite', vx + ox, vy + 0.8 + 1.6, vz + oz, 0, 'garden');
      ctx.world.cyl(vx + ox, vz + oz, 0.22, vy, vy + 4);
    }
    b.put(boxUV(7.4, 0.3, 6.4, 1.5), 'darkWood', vx, vy + 4.15, vz, 0, 'garden');
    b.put(hipRoof(7.4, 6.4, 2.2, 2, 1.0), 'roofTile', vx, vy + 4.3, vz, 0, 'garden');
    ctx.world.box(vx, vz, 4.7, 4.2, 0, vy + 4.0, vy + 6.4, { walkable: false });
    b.steps('granite', vx, vz + 3.5 + 0.84, vy + 0.1, vy + 0.8, 2.4, Math.PI, 'garden');
    ctx.excl.rect(vx, vz, 6, 6);
    ctx.interact({ id: 'royalGarden', pos: new THREE.Vector3(vx, vy + 1, vz + 1), radius: 3.5, prompt: 'Learn about the royal garden', action: () => ctx.showLore('royalGarden') });
    // great boulders with a bathing-elephants relief
    const rocks: [number, number, number, number][] = [[gx + 16, gz - 10, 7, 1], [gx + 22, gz + 4, 5, 2], [gx - 2, gz - 22, 6, 3], [gx + 8, gz - 18, 4.5, 4]];
    for (const [rx, rz, rs, sd] of rocks) {
      const ry = hf.height(rx, rz);
      b.put(boulderGeo(sd * 31, 3), 'rock', rx, ry + rs * 0.25, rz, sd, 'garden', { scale: [rs, rs, rs * 0.9] });
      ctx.world.cyl(rx, rz, rs * 0.85, ry - 1, ry + rs * 0.8);
      ctx.excl.circle(rx, rz, rs + 1);
    }
    // relief: elephants emerging from the face of the first boulder, facing the pool
    const [r0x, r0z, r0s] = rocks[0];
    const ry0 = hf.height(r0x, r0z);
    const eg = elephantFrontGeo();
    const face = Math.atan2(gx - r0x, gz + 6 - r0z);
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * 2.2;
      const ex = r0x + Math.sin(face) * (r0s * 0.78) + Math.cos(face) * off, ez = r0z + Math.cos(face) * (r0s * 0.78) - Math.sin(face) * off;
      b.put(eg, 'rock', ex, ry0 + 0.6 + (i === 1 ? 0.6 : 0), ez, face, 'garden', { scale: 0.75 });
    }
    ctx.interact({ id: 'elephantRelief', pos: new THREE.Vector3(r0x + Math.sin(face) * (r0s + 2), ry0 + 1, r0z + Math.cos(face) * (r0s + 2)), radius: 3.5, prompt: 'Examine the rock relief', action: () => ctx.showLore('elephantRelief') });
  }

  // ---- hill shrine ----
  {
    const x = HILL_STUPA.x, z = HILL_STUPA.z, y = hf.height(x, z) - 0.2;
    b.block('granite', x, y, z, 14, 0.9, 14, 0, 'hill');
    const y1 = y + 0.9;
    b.put(cylUV(5.2, 5.4, 0.7, 40, 2), 'plaster', x, y1 + 0.35, z, 0, 'hill');
    const prof: [number, number][] = [];
    for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI / 2; prof.push([Math.max(0.01, 4.6 * Math.pow(Math.cos(a), 0.82)), y1 + 0.7 + 4.5 * Math.sin(a)]); }
    b.put(latheUV(prof, 40, 2), 'plaster', x, 0, z, 0, 'hill');
    b.put(boxUV(1.8, 1.2, 1.8, 1), 'plaster', x, y1 + 5.6, z, 0, 'hill');
    b.put(cylUV(0.15, 0.7, 3.4, 16, 1), 'plaster', x, y1 + 7.9, z, 0, 'hill');
    b.put(latheUV([[0.2, 0], [0.18, 0.4], [0.01, 0.9]], 8, 1), 'gold', x, y1 + 9.5, z, 0, 'hill');
    ctx.world.cyl(x, z, 5.4, y1, y1 + 8);
    ctx.world.box(x, z, 7, 7, 0, y - 1, y1, { surface: 'stone' });
    ctx.excl.circle(x, z, 10);
    b.steps('granite', x + 7 + 3 * 0.42, z, y - 0.0, y1, 3, -Math.PI / 2, 'hill');
    ctx.interact({ id: 'hillStupa', pos: new THREE.Vector3(x + 7.5, y1, z), radius: 4, prompt: 'Learn about the hill shrine', action: () => ctx.showLore('hillStupa') });
  }

  // ---- scattered rocks and outcrops ----
  {
    const rnd = mulberry32(77);
    const geos = [boulderGeo(1, 1), boulderGeo(2, 2), boulderGeo(3, 1)];
    const lists: THREE.Matrix4[][] = [[], [], []];
    const place = (x: number, z: number, s: number) => {
      if (ctx.excl.blocked(x, z, s)) return;
      if (hf.vegetationMask(x, z) < 0.7) return;
      const y = hf.height(x, z);
      if (hf.waterLevel(x, z) > y - 0.2) return;
      const k = Math.floor(rnd() * 3);
      lists[k].push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + s * 0.15, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * 6.28, 0)), new THREE.Vector3(s, s * (0.7 + rnd() * 0.5), s * (0.8 + rnd() * 0.4))));
      if (s > 0.8) ctx.world.cyl(x, z, s * 0.8, y - 1, y + s * 0.75);
      ctx.excl.circle(x, z, s);
    };
    // hill shrine boulders
    for (let i = 0; i < 40; i++) { const a = rnd() * 6.28, r = 14 + rnd() * 45; place(HILL_STUPA.x + Math.cos(a) * r, HILL_STUPA.z + Math.sin(a) * r, 1 + rnd() * 3.5); }
    // forest + plain
    for (let i = 0; i < 260; i++) {
      const x = (rnd() - 0.5) * PLAY_RADIUS * 2.1, z = (rnd() - 0.5) * PLAY_RADIUS * 2.1;
      place(x, z, 0.4 + Math.pow(rnd(), 3) * 3);
    }
    geos.forEach((g, i) => {
      if (!lists[i].length) return;
      const im = new THREE.InstancedMesh(g, M.rock, lists[i].length);
      lists[i].forEach((m, k) => im.setMatrixAt(k, m)); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
      ctx.group.add(im);
    });
  }

  // monastery pond water
  water.addPlane(new THREE.PlaneGeometry(POND.w - 1.2, POND.d - 1.2), MONASTERY.h - 0.9, pondMat).position.set(POND.x, MONASTERY.h - 0.9, POND.z);
  ctx.sounds.push({ kind: 'water', pos: new THREE.Vector3(POND.x, MONASTERY.h, POND.z), radius: 25, gain: 0.3 });
  void smoothstep; void entrance; void mergeGeometries;
  return { sluiceOpen: () => sluiceOpen, toggleSluice: () => { sluiceOpen = !sluiceOpen; }, canalMesh: canal };
}
