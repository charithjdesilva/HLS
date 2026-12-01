// Sri Lankan wildlife with lightweight procedural rigs and behaviours:
// Asian elephants, spotted deer, water buffalo, peafowl, toque macaques,
// egrets and flocks of birds.
import * as THREE from 'three';
import { Heightfield } from '../world/Heightfield';
import { CollisionWorld } from '../physics/Collision';
import { angleDiff, damp, mulberry32, smoothstep, clamp } from '../core/noise';
import { RESERVOIR, PADDY, paddyPlot, STUPA, MONASTERY, PLAY_RADIUS } from '../world/Layout';

const std = (color: string, rough = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });

function spotTexture(): THREE.Texture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#a8673a'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(250,240,220,0.9)'; g.beginPath(); g.arc(Math.random() * 128, 20 + Math.random() * 70, 2 + Math.random() * 2, 0, 7); g.fill(); }
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.75, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(250,240,225,1)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

interface Leg { hip: THREE.Group; knee: THREE.Group; phase: number; }

/** Generic quadruped rig built from smooth primitives. */
class Quadruped {
  root = new THREE.Group();
  body = new THREE.Group();
  neck = new THREE.Group();
  head = new THREE.Group();
  tail = new THREE.Group();
  legs: Leg[] = [];
  phase = Math.random() * 6;
  speed = 0;
  graze = 0;
  extra?: (t: number, q: Quadruped) => void;
  constructor(public cfg: { bodyL: number; bodyR: number; legL: number; neckL: number; headL: number; mat: THREE.Material; headMat?: THREE.Material; legR: number; neckAngle: number; stride: number }) {
    const c = cfg;
    this.root.add(this.body);
    this.body.position.y = c.legL + c.bodyR * 0.6;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(c.bodyR, c.bodyL, 6, 14), c.mat);
    torso.rotation.x = Math.PI / 2; torso.castShadow = true; this.body.add(torso);
    this.neck.position.set(0, c.bodyR * 0.3, c.bodyL / 2 + c.bodyR * 0.5);
    this.neck.rotation.x = -c.neckAngle;
    this.body.add(this.neck);
    if (c.neckL > 0.05) {
      const n = new THREE.Mesh(new THREE.CapsuleGeometry(c.bodyR * 0.42, c.neckL, 4, 10), c.mat);
      n.position.y = c.neckL / 2; n.castShadow = true; this.neck.add(n);
    }
    this.head.position.y = c.neckL;
    this.neck.add(this.head);
    const h = new THREE.Mesh(new THREE.CapsuleGeometry(c.bodyR * 0.36, c.headL, 4, 10), c.headMat ?? c.mat);
    h.rotation.x = Math.PI / 2 + 0.6; h.position.set(0, 0, c.headL * 0.35); h.castShadow = true; this.head.add(h);
    this.tail.position.set(0, c.bodyR * 0.4, -c.bodyL / 2 - c.bodyR * 0.7);
    this.body.add(this.tail);
    const tm = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * c.bodyR * 5, 0.04 * c.bodyR * 5, c.bodyR * 1.4, 5), c.mat);
    tm.position.y = -c.bodyR * 0.7; this.tail.add(tm); this.tail.rotation.x = 0.3;
    const lx = c.bodyR * 0.62, lz = c.bodyL / 2;
    const order: [number, number, number][] = [[lx, lz, 0], [-lx, lz, Math.PI], [lx, -lz, Math.PI], [-lx, -lz, 0]];
    for (const [x, z, ph] of order) {
      const hip = new THREE.Group(); hip.position.set(x, -c.bodyR * 0.25, z * 0.85); this.body.add(hip);
      const up = new THREE.Mesh(new THREE.CapsuleGeometry(c.legR, c.legL * 0.45, 3, 8), c.mat); up.position.y = -c.legL * 0.25; up.castShadow = true; hip.add(up);
      const knee = new THREE.Group(); knee.position.y = -c.legL * 0.5; hip.add(knee);
      const lo = new THREE.Mesh(new THREE.CapsuleGeometry(c.legR * 0.8, c.legL * 0.42, 3, 8), c.mat); lo.position.y = -c.legL * 0.25; lo.castShadow = true; knee.add(lo);
      this.legs.push({ hip, knee, phase: ph });
    }
  }
  animate(dt: number, t: number) {
    const c = this.cfg;
    this.phase += (this.speed / c.stride) * Math.PI * 2 * dt;
    const mv = smoothstep(0.05, 0.6, this.speed);
    const A = 0.45 * mv;
    for (const l of this.legs) {
      const s = Math.sin(this.phase + l.phase);
      l.hip.rotation.x = s * A;
      l.knee.rotation.x = Math.max(0, -Math.cos(this.phase + l.phase)) * 0.7 * mv * (l.hip.position.z > 0 ? -1 : 1);
    }
    this.body.position.y = c.legL + c.bodyR * 0.6 - Math.abs(Math.sin(this.phase)) * 0.03 * mv;
    this.body.rotation.z = Math.sin(this.phase) * 0.02 * mv;
    const g = this.graze;
    this.neck.rotation.x = -c.neckAngle + g * (c.neckAngle + 0.9) + Math.sin(t * 0.7) * 0.03;
    this.head.rotation.x = g * 0.3 + Math.sin(t * 1.1) * 0.05 * (1 - mv);
    this.head.rotation.y = Math.sin(t * 0.4) * 0.25 * (1 - mv) * (1 - g);
    this.tail.rotation.z = Math.sin(t * 2.4) * 0.35;
    this.extra?.(t, this);
  }
}

/** Asian elephant: domed back, twin-domed head, smaller ears than African elephants, long trunk. */
function makeElephant(scale = 1, tusker = false) {
  const skin = std('#6f6761', 0.92);
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const m = (g: THREE.BufferGeometry, mat: THREE.Material = skin) => { const x = new THREE.Mesh(g, mat); x.castShadow = true; return x; };
  // torso: highest at the middle of the back (Asian elephant profile)
  const torso = m(new THREE.SphereGeometry(1, 20, 14)); torso.scale.set(1.15, 1.05, 1.75); torso.position.set(0, 2.05, 0); body.add(torso);
  const hump = m(new THREE.SphereGeometry(0.8, 14, 10)); hump.scale.set(1.15, 0.8, 1.2); hump.position.set(0, 2.65, -0.1); body.add(hump);
  const rump = m(new THREE.SphereGeometry(0.85, 14, 10)); rump.position.set(0, 1.95, -1.25); body.add(rump);
  // head group (nods while grazing)
  const head = new THREE.Group(); head.position.set(0, 2.35, 1.55); body.add(head);
  const skull = m(new THREE.SphereGeometry(0.72, 16, 12)); skull.scale.set(0.95, 1.0, 0.9); skull.position.set(0, 0.05, 0.35); head.add(skull);
  for (const sx of [-1, 1]) { const dome = m(new THREE.SphereGeometry(0.36, 10, 8)); dome.position.set(sx * 0.24, 0.55, 0.38); head.add(dome); }
  const ears: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const ear = m(new THREE.SphereGeometry(0.6, 12, 8)); ear.scale.set(0.09, 0.95, 0.75); ear.position.set(sx * 0.68, 0.05, 0.1); ear.rotation.y = sx * 0.3; head.add(ear); ears.push(ear);
  }
  for (const sx of [-1, 1]) { const eye = m(new THREE.SphereGeometry(0.05, 6, 4), std('#1a1410', 0.4)); eye.position.set(sx * 0.5, 0.15, 0.72); head.add(eye); }
  if (tusker) for (const sx of [-1, 1]) { const t = m(new THREE.ConeGeometry(0.07, 0.9, 6), std('#efe6d2', 0.4)); t.position.set(sx * 0.22, -0.45, 0.95); t.rotation.x = -2.0; head.add(t); }
  // trunk: chain of tapering segments
  const trunk: THREE.Group[] = [];
  let parent: THREE.Object3D = head;
  for (let i = 0; i < 8; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? -0.2 : -0.3, i === 0 ? 0.88 : 0);
    const r0 = 0.24 - i * 0.022;
    const piece = m(new THREE.CylinderGeometry(r0 - 0.02, r0, 0.34, 10)); piece.position.y = -0.15; seg.add(piece);
    parent.add(seg); parent = seg; trunk.push(seg);
  }
  // legs with a pivot at the shoulder/hip
  const legs: { g: THREE.Group; ph: number }[] = [];
  for (const [x, z, ph] of [[0.62, 1.05, 0], [-0.62, 1.05, Math.PI], [0.62, -1.15, Math.PI], [-0.62, -1.15, 0]] as [number, number, number][]) {
    const g = new THREE.Group(); g.position.set(x, 1.7, z); body.add(g);
    const leg = m(new THREE.CylinderGeometry(0.3, 0.33, 1.75, 12)); leg.position.y = -0.85; g.add(leg);
    const foot = m(new THREE.CylinderGeometry(0.36, 0.38, 0.12, 12), std('#5a524c', 0.95)); foot.position.y = -1.68; g.add(foot);
    legs.push({ g, ph });
  }
  const tail = new THREE.Group(); tail.position.set(0, 2.3, -1.95); body.add(tail);
  const tm = m(new THREE.CylinderGeometry(0.03, 0.06, 1.0, 5)); tm.position.y = -0.5; tail.add(tm); tail.rotation.x = 0.25;
  root.scale.setScalar(scale);
  let phase = Math.random() * 6, graze = 0;
  return {
    root,
    update: (dt: number, t: number, speed: number, grazing: boolean) => {
      phase += (speed / 2.4) * Math.PI * 2 * dt;
      graze += ((grazing ? 1 : 0) - graze) * Math.min(1, dt * 1.5);
      const mv = smoothstep(0.05, 0.5, speed);
      for (const l of legs) l.g.rotation.x = Math.sin(phase + l.ph) * 0.32 * mv;
      body.position.y = -Math.abs(Math.sin(phase)) * 0.04 * mv;
      body.rotation.z = Math.sin(phase) * 0.02 * mv;
      head.rotation.x = graze * 0.35 + Math.sin(t * 0.6) * 0.03;
      trunk.forEach((sg, i) => {
        const curl = i > 4 ? graze * 0.5 : 0;
        sg.rotation.x = (i === 0 ? 0.25 : 0.06) + Math.sin(t * 1.1 + i * 0.6) * 0.07 * (1 + graze) - (i > 5 ? 0.25 : 0) * (1 - graze) * 0 + curl * 0.4;
        sg.rotation.z = Math.sin(t * 0.7 + i * 0.5) * 0.06;
      });
      ears.forEach((e, i) => { e.rotation.y = (i ? 1 : -1) * (0.3 + Math.max(0, Math.sin(t * 1.6 + i)) * 0.35); });
      tail.rotation.z = Math.sin(t * 2.0) * 0.35;
    },
  };
}

function makeDeer(male: boolean): Quadruped {
  const coat = std('#ffffff', 0.85, { map: spotTexture() });
  const plain = std('#9a5c34', 0.85);
  const q = new Quadruped({ bodyL: 0.65, bodyR: 0.27, legL: 0.75, neckL: 0.42, headL: 0.22, mat: coat, headMat: plain, legR: 0.05, neckAngle: 0.55, stride: 1.1 });
  q.legs.forEach((l) => l.hip.children.concat(l.knee.children).forEach((c) => ((c as THREE.Mesh).material = plain)));
  if (male) {
    const ant = std('#d8c8a8', 0.6);
    for (const s of [-1, 1]) {
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.55, 4), ant); a.position.set(s * 0.06, 0.28, 0.0); a.rotation.z = -s * 0.35; a.rotation.x = -0.3; q.head.add(a);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, 0.22, 4), ant); b.position.set(s * 0.12, 0.3, 0.1); b.rotation.x = 0.7; q.head.add(b);
    }
  }
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), plain); e.scale.set(0.4, 1, 0.6); e.position.set(s * 0.09, 0.12, -0.02); e.rotation.z = s * 0.6; q.head.add(e); }
  return q;
}

function makeBuffalo(): Quadruped {
  const skin = std('#3a3634', 0.8);
  const q = new Quadruped({ bodyL: 1.3, bodyR: 0.58, legL: 0.85, neckL: 0.25, headL: 0.4, mat: skin, legR: 0.11, neckAngle: 0.1, stride: 1.5 });
  const horn = std('#2a2622', 0.5);
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 6, 10, Math.PI * 0.8), horn);
    h.position.set(s * 0.25, 0.14, -0.05); h.rotation.set(0, s * Math.PI / 2, s > 0 ? 0.4 : Math.PI - 0.4); q.head.add(h);
  }
  return q;
}

/** Peafowl: body + long train; males occasionally display their fan. */
function makePeacock(): { root: THREE.Group; update: (dt: number, t: number, moving: number) => void; display: (v: boolean) => void } {
  const root = new THREE.Group();
  const blue = std('#1f4fb0', 0.4, { metalness: 0.3 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), blue); body.scale.set(0.8, 0.9, 1.3); body.position.y = 0.5; body.castShadow = true; root.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.4, 6), blue); neck.position.set(0, 0.75, 0.16); neck.rotation.x = 0.25; root.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), blue); head.position.set(0, 0.95, 0.22); root.add(head);
  for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.SphereGeometry(0.012, 4, 3), blue); c.position.set((i - 1.5) * 0.015, 1.04, 0.2); root.add(c); }
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.06, 4), std('#c8b080')); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.94, 0.28); root.add(beak);
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 4), std('#a89070')); l.position.set(s * 0.06, 0.18, 0); root.add(l); }
  // fan texture with eyespots
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d')!;
  for (let i = 0; i < 300; i++) {
    const a = Math.PI + Math.random() * Math.PI, r = 20 + Math.random() * 106;
    const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
    g.strokeStyle = `rgba(${40 + Math.random() * 40},${110 + Math.random() * 60},${50 + Math.random() * 30},0.8)`; g.lineWidth = 2;
    g.beginPath(); g.moveTo(128, 128); g.lineTo(x, y); g.stroke();
  }
  for (let ring = 0; ring < 4; ring++) for (let i = 0; i < 10 + ring * 4; i++) {
    const a = Math.PI + (i + 0.5) / (10 + ring * 4) * Math.PI, r = 45 + ring * 22;
    const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
    g.fillStyle = '#c8a83a'; g.beginPath(); g.ellipse(x, y, 7, 9, a, 0, 7); g.fill();
    g.fillStyle = '#2a8a6a'; g.beginPath(); g.ellipse(x, y, 5, 6.5, a, 0, 7); g.fill();
    g.fillStyle = '#1a2a8a'; g.beginPath(); g.ellipse(x, y, 3, 3.5, a, 0, 7); g.fill();
  }
  const ft = new THREE.CanvasTexture(cv); ft.colorSpace = THREE.SRGBColorSpace;
  const fanMat = new THREE.MeshStandardMaterial({ map: ft, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide, roughness: 0.5 });
  const fan = new THREE.Mesh(new THREE.CircleGeometry(1.0, 24, 0, Math.PI), fanMat);
  const pivot = new THREE.Group(); pivot.position.set(0, 0.5, -0.2); root.add(pivot);
  fan.geometry.rotateZ(0); pivot.add(fan);
  // circle geometry uv maps 0..1; our texture shows the top half — adjust uv
  const uv = fan.geometry.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), (uv.getY(i) - 0.5) * 2 * 1 + 0.0);
  let disp = 0, want = false;
  return {
    root,
    display: (v) => { want = v; },
    update: (dt, t, moving) => {
      disp = damp(disp, want ? 1 : 0, 2.5, dt);
      // closed: train trails behind low; open: raised vertical fan
      pivot.rotation.x = -Math.PI / 2 + 0.15 + disp * (Math.PI / 2 - 0.25);
      fan.scale.set(0.25 + disp * 0.9, 1.2 - disp * 0.1, 1);
      fan.position.z = 0;
      pivot.rotation.z = Math.sin(t * 8) * 0.03 * disp;
      head.position.y = 0.95 + Math.sin(t * (moving > 0.1 ? 8 : 1.2)) * 0.02;
    },
  };
}

function makeMonkey(): { root: THREE.Group; update: (dt: number, t: number) => void } {
  const fur = std('#9a7a54', 0.9), face = std('#c89a7a', 0.7);
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.22, 4, 8), fur); body.position.y = 0.3; body.rotation.x = 0.4; root.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), fur); head.position.set(0, 0.55, 0.08); root.add(head);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), face); muzzle.position.set(0, 0.53, 0.16); root.add(muzzle);
  // toque macaque's characteristic swirled cap of hair
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), std('#b89060')); cap.position.set(0, 0.62, 0.06); root.add(cap);
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.55, 5), fur); tail.position.set(0, 0.25, -0.25); tail.rotation.x = -1.0; root.add(tail);
  const arms: THREE.Mesh[] = [];
  for (const s of [-1, 1]) { const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.22, 3, 6), fur); a.position.set(s * 0.12, 0.3, 0.12); root.add(a); arms.push(a); const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.18, 3, 6), fur); l.position.set(s * 0.1, 0.1, 0.05); l.rotation.x = -1.2; root.add(l); }
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  return { root, update: (dt, t) => { head.rotation.y = Math.sin(t * 0.9) * 0.6; arms[0].rotation.x = Math.sin(t * 2) * 0.4 - 0.4; tail.rotation.z = Math.sin(t * 1.5) * 0.3; void dt; } };
}

interface Animal {
  kind: string;
  obj: THREE.Object3D;
  pos: THREE.Vector3; yaw: number;
  target: THREE.Vector2; speed: number; maxSpeed: number;
  state: 'idle' | 'walk' | 'graze' | 'flee';
  timer: number;
  home: THREE.Vector2; range: number;
  quad?: Quadruped;
  update?: (dt: number, t: number, moving: number) => void;
  peacock?: ReturnType<typeof makePeacock>;
  shy: number;
  water?: boolean;
  sound?: string;
}

export class Wildlife {
  group = new THREE.Group();
  animals: Animal[] = [];
  birds!: THREE.InstancedMesh;
  private birdState: { c: THREE.Vector3; r: number; h: number; ph: number; sp: number }[] = [];
  private rnd = mulberry32(31);
  onCall?: (kind: string, pos: THREE.Vector3) => void;

  constructor(private hf: Heightfield, private world: CollisionWorld) {}

  private add(kind: string, obj: THREE.Object3D, x: number, z: number, range: number, maxSpeed: number, shy: number, extra: Partial<Animal> = {}) {
    const a: Animal = { kind, obj, pos: new THREE.Vector3(x, this.hf.height(x, z), z), yaw: this.rnd() * 6.28, target: new THREE.Vector2(x, z), speed: 0, maxSpeed, state: 'idle', timer: this.rnd() * 5, home: new THREE.Vector2(x, z), range, shy, ...extra };
    this.group.add(obj); this.animals.push(a);
    return a;
  }

  build(density = 1) {
    // Elephants near the reservoir's north-east shore
    const ex = RESERVOIR.x + 40, ez = RESERVOIR.z - RESERVOIR.rz - 25;
    [[0, 0, 1.0], [7, 4, 0.92], [3, 8, 0.48]].forEach(([dx, dz, s], i) => {
      const el = makeElephant(s, i === 0);
      const a = this.add('elephant', el.root, ex + dx, ez + dz, 55, 1.1, 0, { sound: i === 0 ? 'elephant' : undefined });
      a.update = (dt, t, sp) => el.update(dt, t, sp, a.state === 'graze');
    });
    // Spotted deer herd in the western meadow
    for (let i = 0; i < Math.round(6 * density) + 2; i++) { const q = makeDeer(i % 3 === 0); this.add('deer', q.root, -250 + (this.rnd() - 0.5) * 30, -40 + (this.rnd() - 0.5) * 30, 26, 1.0, 14, { quad: q }); }
    // Water buffalo wallowing by the paddy/reservoir
    for (let i = 0; i < 3; i++) { const q = makeBuffalo(); const p = paddyPlot(4, i + 1); this.add('buffalo', q.root, p.x1 + 14 + i * 4, p.cz, 14, 0.7, 0, { quad: q }); }
    // Peafowl near forest edges and the monastery grounds
    const pea: [number, number][] = [[-60, -110], [40, -110], [-130, 70], [60, 40], [-110, 210]];
    pea.slice(0, Math.max(3, Math.round(5 * density))).forEach(([x, z], i) => { const p = makePeacock(); this.add('peacock', p.root, x, z, 18, 0.9, 6, { peacock: p, update: p.update, sound: i < 2 ? 'peacock' : undefined }); });
    // Toque macaques on the monastery wall and around the Bodhi shrine
    const monk: [number, number][] = [[18, -100], [-25, -100], [-95, -128], [-118, -150], [STUPA.x + 30, STUPA.z + 44]];
    monk.forEach(([x, z]) => { const m = makeMonkey(); this.add('monkey', m.root, x, z, 10, 2.5, 5, { update: m.update }); });
    // Egrets in the paddy
    const egretMat = std('#f6f4ee', 0.6);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), egretMat); b.scale.set(0.8, 0.9, 1.6); b.position.y = 0.55; g.add(b);
      const n = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.35, 5), egretMat); n.position.set(0, 0.75, 0.14); n.rotation.x = 0.4; g.add(n);
      const bk = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.12, 4), std('#e0b030')); bk.rotation.x = Math.PI / 2; bk.position.set(0, 0.92, 0.27); g.add(bk);
      for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.45, 3), std('#222')); l.position.set(s * 0.04, 0.22, 0); g.add(l); }
      g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
      const p = paddyPlot(Math.floor(this.rnd() * 5), Math.floor(this.rnd() * 5));
      const a = this.add('egret', g, p.cx + (this.rnd() - 0.5) * 16, p.cz + (this.rnd() - 0.5) * 14, 10, 0.4, 8, { water: true });
      a.update = (dt, t) => { n.rotation.x = 0.4 + Math.max(0, Math.sin(t * 0.7 + i * 3)) * 1.0; };
    }
    this.buildBirds(Math.round(70 * density) + 20);
  }

  private buildBirds(n: number) {
    // Simple flapping bird: body + two wings in one geometry, wings animated in shader
    const g = new THREE.BufferGeometry();
    const pos = [0, 0, 0.25, -0.05, 0, -0.2, 0.05, 0, -0.2, 0, 0, 0.1, -0.5, 0, -0.05, 0, 0, -0.15, 0, 0, 0.1, 0, 0, -0.15, 0.5, 0, -0.05];
    const wing = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1];
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aWing', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0, 1].map((v, i) => (i === 4 || i === 8 ? 1 : 0)), 1));
    void wing;
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: '#2a2622', side: THREE.DoubleSide, roughness: 0.9 });
    const uni = { uT: { value: 0 } };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = uni.uT;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aWing; uniform float uT;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ph = instanceMatrix[3].x*0.3 + instanceMatrix[3].z*0.2;\ntransformed.y += aWing * sin(uT*12.0 + ph) * 0.35;');
    };
    (m as any).userData.uni = uni;
    this.birds = new THREE.InstancedMesh(g, m, n);
    this.birds.frustumCulled = false;
    for (let i = 0; i < n; i++) {
      const flock = Math.floor(i / 12);
      const centers: [number, number][] = [[RESERVOIR.x, RESERVOIR.z], [0, 20], [-60, 170], [STUPA.x, STUPA.z], [120, 180], [-250, -40], [200, -150]];
      const c = centers[flock % centers.length];
      this.birdState.push({ c: new THREE.Vector3(c[0] + (this.rnd() - 0.5) * 30, 0, c[1] + (this.rnd() - 0.5) * 30), r: 15 + this.rnd() * 40, h: 18 + this.rnd() * 30 + (flock === 3 ? 40 : 0), ph: this.rnd() * 6.28, sp: (0.15 + this.rnd() * 0.15) * (this.rnd() < 0.5 ? 1 : -1) });
    }
    this.group.add(this.birds);
  }

  update(dt: number, t: number, player: THREE.Vector3, isNight: boolean) {
    const hf = this.hf;
    for (const a of this.animals) {
      const dist = a.pos.distanceTo(player);
      if (dist > 220) { a.obj.visible = false; continue; }
      a.obj.visible = true;
      a.timer -= dt;
      // Flee from a close player (shy animals)
      if (a.shy > 0 && dist < a.shy && a.state !== 'flee') {
        a.state = 'flee'; a.timer = 3 + this.rnd() * 2;
        const away = new THREE.Vector2(a.pos.x - player.x, a.pos.z - player.z).normalize().multiplyScalar(18);
        a.target.set(a.pos.x + away.x, a.pos.z + away.y);
        if (a.kind === 'peacock') this.onCall?.('peacock', a.pos);
      }
      if (a.timer <= 0) {
        const r = this.rnd();
        if (a.state === 'flee' || r < 0.45) {
          a.state = 'walk';
          const ang = this.rnd() * Math.PI * 2, rr = this.rnd() * a.range;
          a.target.set(a.home.x + Math.cos(ang) * rr, a.home.y + Math.sin(ang) * rr);
          a.timer = 6 + this.rnd() * 10;
        } else if (r < 0.8) { a.state = 'graze'; a.timer = 5 + this.rnd() * 8; }
        else { a.state = 'idle'; a.timer = 3 + this.rnd() * 6; }
        if (a.peacock) a.peacock.display(a.state === 'idle' && this.rnd() < 0.6);
        if (a.sound && this.rnd() < 0.35) this.onCall?.(a.sound, a.pos);
      }
      let want = 0;
      if (a.state === 'walk' || a.state === 'flee') {
        const dx = a.target.x - a.pos.x, dz = a.target.y - a.pos.z, d = Math.hypot(dx, dz);
        if (d < 0.8) { a.state = 'idle'; a.timer = 2 + this.rnd() * 4; }
        else {
          const ty = Math.atan2(dx, dz);
          a.yaw += angleDiff(a.yaw, ty) * Math.min(1, dt * 2.5);
          want = a.maxSpeed * (a.state === 'flee' ? 3.5 : 1) * clamp(Math.abs(angleDiff(a.yaw, ty)) < 1 ? 1 : 0.3, 0, 1);
        }
      }
      a.speed = damp(a.speed, want, 3, dt);
      const nx = a.pos.x + Math.sin(a.yaw) * a.speed * dt, nz = a.pos.z + Math.cos(a.yaw) * a.speed * dt;
      // stay on land (except egrets/buffalo) and inside the region; avoid steep slopes
      const wl = hf.waterLevel(nx, nz), gh = hf.height(nx, nz);
      const deep = wl - gh > (a.kind === 'buffalo' || a.kind === 'elephant' ? 1.0 : a.water ? 0.4 : 0.05);
      const steep = hf.normal(nx, nz)[1] < 0.8;
      if (!deep && !steep && Math.hypot(nx, nz) < PLAY_RADIUS - 10 && !(a.kind === 'elephant' && Math.hypot(nx - MONASTERY.x, nz - MONASTERY.z) < MONASTERY.r)) { a.pos.x = nx; a.pos.z = nz; }
      else { a.state = 'idle'; a.timer = 0.5; }
      const g = this.world.groundHeight(a.pos.x, a.pos.z, a.pos.y + 0.5, 0.6, 0.2).h;
      a.pos.y = damp(a.pos.y, a.kind === 'monkey' ? g : g, 10, dt);
      if (a.kind === 'buffalo' && wl > gh) a.pos.y = Math.max(gh, wl - 0.9);
      a.obj.position.copy(a.pos);
      a.obj.rotation.y = a.yaw;
      if (a.quad) {
        a.quad.speed = a.speed;
        a.quad.graze = damp(a.quad.graze, a.state === 'graze' ? 1 : 0, 2, dt);
        if (dist < 120) a.quad.animate(dt, t);
      }
      a.update?.(dt, t, a.speed);
    }
    // birds
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const uni = (this.birds.material as any).userData.uni; if (uni) uni.uT.value = t;
    this.birdState.forEach((b, i) => {
      const ang = b.ph + t * b.sp;
      p.set(b.c.x + Math.cos(ang) * b.r, b.h + Math.sin(t * 0.3 + b.ph) * 3 + (isNight ? -200 : 0), b.c.z + Math.sin(ang) * b.r);
      const base = hf.height(p.x, p.z); p.y += base;
      const sg = Math.sign(b.sp);
      e.set(Math.sin(t + b.ph) * 0.1, Math.atan2(-Math.sin(ang) * sg, Math.cos(ang) * sg), sg * 0.25);
      q.setFromEuler(e); s.setScalar(1.4);
      m4.compose(p, q, s); this.birds.setMatrixAt(i, m4);
    });
    this.birds.instanceMatrix.needsUpdate = true;
  }
}
