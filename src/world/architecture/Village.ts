// Traditional village: wattle-and-daub houses with thatched or cadjan roofs,
// verandahs, openable doors, well with sweep, granary, rice mortar, hearth,
// bullock cart, fences, and the village market.
import * as THREE from 'three';
import { BuildContext } from '../../core/Context';
import { boxUV, cylUV, hipRoof, materials } from './Kit';
import { makeClayPot } from '../../player/Character';
import { MARKET } from '../Layout';
import { mulberry32 } from '../../core/noise';

const R = 'village';

export interface VillageRefs { wellSweep?: THREE.Group; drawWater?: () => void; mortarPos: THREE.Vector3; wellPos: THREE.Vector3; hearthPos: THREE.Vector3; stalls: { pos: THREE.Vector3; rot: number; goods: string }[]; houses: { pos: THREE.Vector3; rot: number; door: THREE.Vector3 }[]; }

function house(ctx: BuildContext, x: number, z: number, rot: number, roof: 'thatch' | 'cadjan', idx: number, refs: VillageRefs) {
  const b = ctx.batch, M = materials();
  const wall = idx % 3 === 1 ? 'plasterWarm' : 'clay';
  const y = ctx.hf.height(x, z) - 0.15;
  const c = Math.cos(rot), s = Math.sin(rot);
  const L = (lx: number, lz: number) => [x + c * lx + s * lz, z - s * lx + c * lz] as const;
  const W = 6.2, D = 4.4, ph = 0.35, wh = 2.3, t = 0.26;
  // plinth incl. verandah (pila)
  b.block('clay', x, y - 0.3, z, W + 0.4, ph + 0.3, D + 0.4, rot, R, { surface: 'dirt' });
  let p = L(0, D / 2 + 0.9); b.block('clay', p[0], y - 0.3, p[1], W + 0.4, ph + 0.3 + 0.1, 1.8, rot, R, { surface: 'dirt' });
  const fy = y + ph;
  // walls
  p = L(0, -D / 2 + t / 2); b.block(wall, p[0], fy, p[1], W, wh, t, rot, R);
  p = L(-W / 2 + t / 2, 0); b.block(wall, p[0], fy, p[1], t, wh, D, rot, R);
  p = L(W / 2 - t / 2, 0); b.block(wall, p[0], fy, p[1], t, wh, D, rot, R);
  const doorX = -0.6, dw = 1.0;
  const lw = W / 2 + doorX - dw / 2, rw = W / 2 - doorX - dw / 2;
  p = L(-W / 2 + lw / 2, D / 2 - t / 2); b.block(wall, p[0], fy, p[1], lw, wh, t, rot, R);
  p = L(W / 2 - rw / 2, D / 2 - t / 2); b.block(wall, p[0], fy, p[1], rw, wh, t, rot, R);
  p = L(doorX, D / 2 - t / 2); b.put(boxUV(dw, 0.3, t, 1), wall, p[0], fy + wh - 0.15, p[1], rot, R);
  // small window grille on the right
  p = L(1.6, D / 2 + 0.01); b.put(boxUV(0.7, 0.5, 0.06, 0.5), 'darkWood', p[0], fy + 1.35, p[1], rot, R);
  // wall-top timber plate + verandah posts
  b.put(boxUV(W + 0.2, 0.14, D + 0.2, 1), 'darkWood', x, fy + wh + 0.07, z, rot, R);
  for (const lx of [-W / 2 + 0.2, -0.2, W / 2 - 0.2]) {
    p = L(lx, D / 2 + 1.6); b.put(cylUV(0.07, 0.08, wh - 0.1, 6, 1), 'wood', p[0], fy + 0.1 + (wh - 0.1) / 2 - 0.05, p[1], 0, R);
    ctx.world.cyl(p[0], p[1], 0.1, fy, fy + wh);
  }
  p = L(0, D / 2 + 1.6); b.put(boxUV(W, 0.12, 0.14, 1), 'darkWood', p[0], fy + wh - 0.1, p[1], rot, R);
  if (wall !== 'clay') { // earthen plinth band below the lime wash
    p = L(0, -D / 2 + t / 2 - 0.02); b.put(boxUV(W + 0.04, 0.45, t + 0.04, 1), 'clay', p[0], fy + 0.22, p[1], rot, R);
    p = L(-W / 2 + t / 2 - 0.02, 0); b.put(boxUV(t + 0.04, 0.45, D + 0.04, 1), 'clay', p[0], fy + 0.22, p[1], rot, R);
    p = L(W / 2 - t / 2 + 0.02, 0); b.put(boxUV(t + 0.04, 0.45, D + 0.04, 1), 'clay', p[0], fy + 0.22, p[1], rot, R);
  }
  // roof covering house + verandah, with a ridge cap and rafter ends
  p = L(0, 0.9);
  const rh = 2.3 + (idx % 2) * 0.3;
  b.put(hipRoof(W, D + 1.8, rh, 2.6, 0.7, 0.2), roof, p[0], fy + wh - 0.08, p[1], rot, R);
  b.put(cylUV(0.13, 0.13, 2.7, 6, 1), roof === 'thatch' ? 'darkWood' : 'thatch', p[0], fy + wh - 0.08 + rh + 0.05, p[1], rot, R, { rz: Math.PI / 2 });
  for (let k = 0; k < 7; k++) {
    const lx = -W / 2 + 0.3 + k * ((W - 0.6) / 6);
    const q = L(lx, D / 2 + 1.8 + 0.55);
    b.put(boxUV(0.08, 0.08, 0.5, 0.5), 'darkWood', q[0], fy + wh - 0.02, q[1], rot, R);
  }
  ctx.world.box(p[0], p[1], W / 2 + 0.7, (D + 1.8) / 2 + 0.7, rot, fy + wh, fy + wh + 2.4, { walkable: false });
  // interior: mat, pots
  p = L(1.2, -0.8); b.put(boxUV(1.8, 0.03, 1.2, 1), 'cadjan', p[0], fy + 0.02, p[1], rot, R, { shadow: false });
  for (let i = 0; i < 3; i++) { const pot = makeClayPot(0.15 + i * 0.03); p = L(-2.4 + i * 0.4, -1.6); pot.position.set(p[0], fy, p[1]); ctx.group.add(pot); }
  // pots on verandah
  const pot = makeClayPot(0.2, '#8e4a30'); p = L(2.4, D / 2 + 0.9); pot.position.set(p[0], fy + 0.1, p[1]); ctx.group.add(pot);
  ctx.world.cyl(p[0], p[1], 0.22, fy, fy + 0.4);
  // door (hinged plank door, openable)
  const hinge = L(doorX - dw / 2, D / 2 - t / 2);
  const door = new THREE.Group();
  const panel = new THREE.Mesh(boxUV(dw - 0.04, wh - 0.34, 0.07, 1), M.darkWood);
  panel.position.set((dw - 0.04) / 2, (wh - 0.34) / 2, 0); panel.castShadow = true; door.add(panel);
  for (const yy of [0.4, 1.5]) { const bar = new THREE.Mesh(boxUV(dw - 0.1, 0.08, 0.04, 1), M.wood); bar.position.set((dw - 0.04) / 2, yy, 0.05); door.add(bar); }
  door.position.set(hinge[0], fy, hinge[1]); door.rotation.y = rot; door.userData.dynamic = true; ctx.group.add(door);
  const dc = L(doorX, D / 2 - t / 2);
  const col = ctx.world.box(dc[0], dc[1], dw / 2, 0.08, rot, fy, fy + wh);
  let open = idx % 3 === 0, cur = open ? 1 : 0;
  col.enabled = !open;
  ctx.updaters.push((dt) => { cur += ((open ? 1 : 0) - cur) * Math.min(1, dt * 5); door.rotation.y = rot - cur * 1.75; });
  const front = L(doorX, D / 2 + 0.8);
  ctx.interact({
    id: 'door' + idx, pos: new THREE.Vector3(front[0], fy + 1, front[1]), radius: 1.7,
    prompt: () => (open ? 'Close the door' : 'Open the door'),
    action: () => { open = !open; col.enabled = !open; },
  });
  ctx.excl.rect(x + s * 0.9, z + c * 0.9, W / 2 + 2, (D + 1.8) / 2 + 2, rot);
  refs.houses.push({ pos: new THREE.Vector3(x, fy, z), rot, door: new THREE.Vector3(front[0], fy, front[1]) });
  if (idx === 0) ctx.interact({ id: 'house', pos: new THREE.Vector3(...((): [number, number, number] => { const q = L(2.2, D / 2 + 1.1); return [q[0], fy + 0.8, q[1]]; })()), radius: 2.2, prompt: 'Examine the house', action: () => ctx.showLore('village') });
}

export function buildVillage(ctx: BuildContext): VillageRefs {
  const b = ctx.batch, M = materials();
  const refs: VillageRefs = { mortarPos: new THREE.Vector3(), wellPos: new THREE.Vector3(), hearthPos: new THREE.Vector3(), stalls: [], houses: [] };
  const H: [number, number, number, 'thatch' | 'cadjan'][] = [
    [-40, 200, Math.PI / 2, 'thatch'], [-44, 226, Math.PI / 2, 'cadjan'], [6, 216, -Math.PI / 2, 'thatch'], [9, 190, -Math.PI / 2 - 0.15, 'cadjan'],
    [-42, 172, Math.PI / 2 + 0.1, 'thatch'], [16, 143, Math.PI, 'thatch'], [-30, 126, Math.PI + 0.2, 'cadjan'], [-66, 152, Math.PI - 0.15, 'thatch'],
    [-74, 190, Math.PI / 2, 'cadjan'], [30, 224, -Math.PI / 2, 'thatch'], [-62, 243, Math.PI / 2 + 0.3, 'thatch'],
  ];
  H.forEach(([x, z, r, roof], i) => house(ctx, x, z, r, roof, i, refs));

  // ---- Well with a counter-weighted sweep ----
  {
    const x = -28, z = 186, y = ctx.hf.height(x, z);
    refs.wellPos.set(x, y, z);
    b.put(cylUV(1.1, 1.2, 0.9, 18, 1.5), 'brick', x, y + 0.45, z, 0, R);
    b.put(new THREE.TorusGeometry(1.12, 0.12, 6, 20), 'granite', x, y + 0.9, z, 0, R, { rx: Math.PI / 2 });
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.95, 16), new THREE.MeshStandardMaterial({ color: '#1e3a40', roughness: 0.1, metalness: 0.2 }));
    water.rotation.x = -Math.PI / 2; water.position.set(x, y + 0.5, z); ctx.group.add(water);
    ctx.world.cyl(x, z, 1.25, y - 1, y + 1.0);
    // pivot post
    const px = x + 2.4;
    b.put(cylUV(0.12, 0.15, 3.2, 8, 1), 'wood', px, y + 1.6, z, 0, R);
    ctx.world.cyl(px, z, 0.18, y, y + 3.2);
    const sweep = new THREE.Group(); sweep.position.set(px, y + 3.1, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 7, 6), M.wood); pole.rotation.z = Math.PI / 2; pole.castShadow = true; sweep.add(pole);
    const weight = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), M.rock); weight.position.x = 3.2; sweep.add(weight);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.4, 4), M.darkWood); rope.position.set(-3.4, -1.2, 0); sweep.add(rope);
    const bucket = makeClayPot(0.14); bucket.position.set(-3.4, -2.6, 0); sweep.add(bucket);
    sweep.userData.dynamic = true; ctx.group.add(sweep);
    refs.wellSweep = sweep;
    let drawT = 0;
    sweep.rotation.z = -0.32;
    ctx.updaters.push((dt) => {
      if (drawT > 0) {
        drawT -= dt;
        const k = Math.sin((1 - drawT / 3) * Math.PI);
        sweep.rotation.z = -0.32 + k * 0.32 + 0.0;
        rope.scale.y = 1 + k * 0.5; rope.position.y = -1.2 - k * 0.6; bucket.position.y = -2.6 - k * 1.1;
      }
    });
    refs.drawWater = () => { drawT = 3; };
    ctx.excl.circle(x + 1, z, 4.5);
    ctx.interact({ id: 'well', pos: new THREE.Vector3(x, y + 0.8, z + 1.5), radius: 2.6, prompt: 'Examine the well', action: () => ctx.showLore('well') });
  }

  // ---- Granary (atuwa) on stilts ----
  {
    const x = -60, z = 212, y = ctx.hf.height(x, z);
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      b.put(cylUV(0.1, 0.12, 1.4, 6, 1), 'wood', x + ox * 1.1, y + 0.7, z + oz * 1.1, 0, R);
      b.put(cylUV(0.22, 0.22, 0.08, 8, 1), 'granite', x + ox * 1.1, y + 1.4, z + oz * 1.1, 0, R); // rat guards
    }
    ctx.world.box(x, z, 1.4, 1.4, 0, y, y + 4.5, { walkable: false });
    b.put(cylUV(1.3, 1.1, 1.6, 14, 1.5), 'clay', x, y + 2.25, z, 0, R);
    b.put(new THREE.ConeGeometry(1.9, 1.5, 14), 'thatch', x, y + 3.75, z, 0, R);
    ctx.excl.circle(x, z, 3);
    ctx.interact({ id: 'atuwa', pos: new THREE.Vector3(x + 2.2, y + 1.2, z), radius: 2.5, prompt: 'Examine the granary', action: () => ctx.showLore('atuwa') });
  }

  // ---- Rice mortar ----
  {
    const x = -33, z = 194, y = ctx.hf.height(x, z);
    refs.mortarPos.set(x, y, z);
    b.put(cylUV(0.32, 0.26, 0.7, 12, 1), 'darkWood', x, y + 0.35, z, 0, R);
    ctx.world.cyl(x, z, 0.33, y, y + 0.7);
    const mat = new THREE.Mesh(boxUV(2.4, 0.02, 1.6, 1), new THREE.MeshStandardMaterial({ map: materials().cadjan instanceof THREE.MeshStandardMaterial ? (materials().cadjan as THREE.MeshStandardMaterial).map : null, color: '#e0c890' }));
    mat.position.set(x - 2.5, y + 0.02, z + 2); mat.receiveShadow = true; ctx.group.add(mat);
    // drying paddy on the mat
    const grain = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.2), new THREE.MeshStandardMaterial({ color: '#d4b05c', roughness: 1 }));
    grain.rotation.x = -Math.PI / 2; grain.position.set(x - 2.5, y + 0.04, z + 2); ctx.group.add(grain);
    ctx.interact({ id: 'mortar', pos: new THREE.Vector3(x + 1.2, y + 0.5, z + 1.0), radius: 2.2, prompt: 'Examine the rice mortar', action: () => ctx.showLore('mortar') });
  }

  // ---- Hearth with cooking pot and smoke ----
  {
    const x = 2, z = 196, y = ctx.hf.height(x, z);
    refs.hearthPos.set(x, y, z);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; b.put(new THREE.DodecahedronGeometry(0.2, 0), 'rock', x + Math.cos(a) * 0.32, y + 0.12, z + Math.sin(a) * 0.32, a, R); }
    const pot = makeClayPot(0.26, '#5e3a26'); pot.position.set(x, y + 0.22, z); ctx.group.add(pot);
    ctx.world.cyl(x, z, 0.55, y, y + 0.7);
    const fire = new THREE.PointLight(0xff8a3a, 2.5, 7, 2); fire.position.set(x, y + 0.3, z); ctx.group.add(fire); ctx.lights.push(fire);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.35, 6), materials().lamp); flame.position.set(x, y + 0.12, z); flame.userData.dynamic = true; ctx.group.add(flame);
    // smoke puffs
    const smokeMat = new THREE.SpriteMaterial({ color: '#d8d0c8', transparent: true, opacity: 0.25, depthWrite: false });
    const puffs: THREE.Sprite[] = [];
    for (let i = 0; i < 10; i++) { const sp = new THREE.Sprite(smokeMat.clone()); ctx.group.add(sp); puffs.push(sp); }
    ctx.updaters.push((dt, t) => {
      flame.scale.set(1 + Math.sin(t * 17) * 0.15, 1 + Math.sin(t * 11) * 0.25, 1);
      fire.intensity = 2.2 + Math.sin(t * 13) * 0.4 + Math.sin(t * 7.7) * 0.3;
      puffs.forEach((sp, i) => {
        const k = ((t * 0.18 + i / puffs.length) % 1);
        sp.position.set(x + Math.sin(t * 0.5 + i) * k * 0.8, y + 0.6 + k * 5, z + k * 1.2);
        sp.scale.setScalar(0.4 + k * 2.2);
        (sp.material as THREE.SpriteMaterial).opacity = 0.28 * Math.sin(k * Math.PI);
      });
    });
    ctx.sounds.push({ kind: 'fire', pos: new THREE.Vector3(x, y, z), radius: 12, gain: 0.5 });
    ctx.excl.circle(x, z, 2);
    ctx.interact({ id: 'pots', pos: new THREE.Vector3(x + 1, y + 0.5, z), radius: 2, prompt: 'Look at the cooking pots', action: () => ctx.showLore('potter') });
  }

  // ---- Bullock cart (resting) ----
  {
    const x = -2, z = 168, y = ctx.hf.height(x, z), rot = 0.4;
    const g = new THREE.Group();
    const bed = new THREE.Mesh(boxUV(1.5, 0.12, 2.6, 1), M.wood); bed.position.y = 0.95; g.add(bed);
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(boxUV(0.06, 0.4, 2.6, 1), M.darkWood); side.position.set(sx * 0.72, 1.2, 0); g.add(side);
      const wheel = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 6, 18), M.darkWood); wheel.add(rim);
      for (let k = 0; k < 8; k++) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.2, 4), M.wood); sp.rotation.z = (k / 8) * Math.PI; wheel.add(sp); }
      wheel.position.set(sx * 0.88, 0.64, 0.2); wheel.rotation.y = Math.PI / 2; g.add(wheel);
    }
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 6), M.wood); shaft.rotation.x = Math.PI / 2 - 0.25; shaft.position.set(0, 0.6, 2.4); g.add(shaft);
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 2.0, 12, 1, true, 0, Math.PI), M.cadjan); hood.rotation.z = Math.PI / 2; hood.rotation.y = Math.PI / 2; hood.position.set(0, 1.25, -0.2); g.add(hood);
    g.children.forEach((c) => (c.castShadow = true));
    g.position.set(x, y, z); g.rotation.y = rot; ctx.group.add(g);
    ctx.world.box(x, z, 0.95, 1.4, rot, y, y + 2.0, { walkable: false });
    ctx.excl.rect(x, z, 1.5, 2.5, rot);
  }

  // ---- Stick fences around home gardens ----
  const rnd = mulberry32(33);
  const fence = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / 0.9), rot = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = ctx.hf.height(x, z);
      b.put(cylUV(0.035, 0.045, 1.1 + rnd() * 0.25, 4, 1), 'wood', x, y + 0.55, z, 0, R);
    }
    for (const h of [0.45, 0.9]) {
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, y = ctx.hf.height(mx, mz);
      b.put(cylUV(0.025, 0.025, len, 4, 1), 'darkWood', mx, y + h, mz, rot, R, { rx: Math.PI / 2 });
    }
    ctx.world.box((x0 + x1) / 2, (z0 + z1) / 2, 0.06, len / 2, rot, ctx.hf.height((x0 + x1) / 2, (z0 + z1) / 2) - 1, ctx.hf.height((x0 + x1) / 2, (z0 + z1) / 2) + 1.1, { walkable: false });
  };
  fence(-52, 206, -52, 192); fence(-52, 192, -60, 186);
  fence(18, 205, 18, 225); fence(-82, 180, -82, 200);
  fence(24, 136, 34, 152);

  // ---- Market ----
  const mx = MARKET.x, mz = MARKET.z;
  const goods = ['pots', 'coconuts', 'spices', 'cloth', 'bananas', 'jaggery'];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const x = mx + Math.cos(a) * 13, z = mz + Math.sin(a) * 13, y = ctx.hf.height(x, z);
    const rot = Math.atan2(mx - x, mz - z);       // face the market centre
    const c = Math.cos(rot), s = Math.sin(rot);
    const L = (lx: number, lz: number) => [x + c * lx + s * lz, z - s * lx + c * lz] as const;
    for (const [lx, lz, h] of [[-1.7, -1.3, 2.0], [1.7, -1.3, 2.0], [-1.7, 1.3, 2.4], [1.7, 1.3, 2.4]]) {
      const p = L(lx, lz); b.put(cylUV(0.07, 0.08, h, 6, 1), 'wood', p[0], y + h / 2, p[1], 0, R);
      ctx.world.cyl(p[0], p[1], 0.1, y, y + h);
    }
    // sloping cadjan roof
    b.put(boxUV(4.2, 0.08, 3.6, 1.5), 'cadjan', x, y + 2.3, z, rot, R, { rx: -0.14 });
    // counter
    let p = L(0, 1.0); b.block('wood', p[0], y, p[1], 3.2, 0.75, 0.9, rot, R, { surface: 'wood', walkable: false });
    const g = goods[i], top = y + 0.75;
    const goodsGroup = new THREE.Group();
    if (g === 'pots') { for (let k = 0; k < 5; k++) { const pot = makeClayPot(0.13 + (k % 2) * 0.04, k % 2 ? '#a4573a' : '#b8693f'); pot.position.set(-1.2 + k * 0.6, 0, 0); goodsGroup.add(pot); } for (let k = 0; k < 4; k++) { const pot = makeClayPot(0.22, '#9a5034'); const q = L(-1.5 + k, -0.4); pot.position.set(q[0] - x, -0.75, q[1] - z - 0); goodsGroup.add(pot); } }
    if (g === 'coconuts') for (let k = 0; k < 12; k++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 6), new THREE.MeshStandardMaterial({ color: k % 3 ? '#6e8a2c' : '#8a6a3a', roughness: 0.7 })); m.position.set(-1.2 + (k % 6) * 0.45, 0.12 + Math.floor(k / 6) * 0.2, (Math.floor(k / 6) - 0.5) * 0.25); goodsGroup.add(m); }
    if (g === 'spices') ['#d9a21e', '#7a2a1a', '#3a2a1c', '#c25a1c', '#8a5a2a'].forEach((col, k) => { const m = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.26, 12), new THREE.MeshStandardMaterial({ color: col, roughness: 1 })); m.position.set(-1.2 + k * 0.6, 0.13, 0); goodsGroup.add(m); const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.08, 12), M.terracotta); bowl.position.set(-1.2 + k * 0.6, 0.02, 0); goodsGroup.add(bowl); });
    if (g === 'cloth') ['#efe6d2', '#b4472c', '#2f4f7a', '#d9a640', '#5a7a3a'].forEach((col, k) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.7, 10), new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 })); m.rotation.z = Math.PI / 2; m.position.set(-0.2 + (k % 2) * 0.1, 0.1 + k * 0.18 * 0 + (k > 2 ? 0.2 : 0), -0.25 + (k % 3) * 0.25); goodsGroup.add(m); });
    if (g === 'bananas') for (let k = 0; k < 4; k++) {
      const bm = new THREE.MeshStandardMaterial({ color: k % 2 ? '#e0c84a' : '#a8b844', roughness: 0.6 });
      for (let f = 0; f < 7; f++) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.16, 3, 6), bm); m.position.set(-1.1 + k * 0.7 + (f - 3) * 0.05, 0.07, Math.sin(f) * 0.03); m.rotation.set(0.3, 0, 1.1 + (f - 3) * 0.08); goodsGroup.add(m); }
    }
    if (g === 'jaggery') for (let k = 0; k < 10; k++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#5a2e14', roughness: 0.6 })); m.position.set(-1.2 + (k % 5) * 0.55, 0, (Math.floor(k / 5) - 0.5) * 0.3); goodsGroup.add(m); }
    goodsGroup.children.forEach((ch) => (ch.castShadow = true));
    p = L(0, 1.0); goodsGroup.position.set(p[0], top, p[1]); goodsGroup.rotation.y = rot; ctx.group.add(goodsGroup);
    p = L(0, -0.3);
    refs.stalls.push({ pos: new THREE.Vector3(p[0], y, p[1]), rot, goods: g });
    ctx.excl.rect(x, z, 2.6, 2.4, rot);
  }
  // central shade platform around a tree
  {
    const y = ctx.hf.height(mx, mz);
    b.put(cylUV(3.2, 3.4, 0.5, 20, 1.5), 'brick', mx, y + 0.1, mz, 0, R);
    ctx.world.cyl(mx, mz, 3.4, y - 0.5, y + 0.35);
    ctx.excl.circle(mx, mz, 4);
  }
  ctx.interact({ id: 'market', pos: new THREE.Vector3(mx, ctx.hf.height(mx, mz) + 0.5, mz + 5), radius: 4, prompt: 'Learn about the market', action: () => ctx.showLore('market') });
  ctx.sounds.push({ kind: 'market', pos: new THREE.Vector3(mx, ctx.hf.height(mx, mz) + 1, mz), radius: 45, gain: 1 });
  ctx.sounds.push({ kind: 'village', pos: new THREE.Vector3(-25, 6, 185), radius: 80, gain: 0.8 });
  return refs;
}
