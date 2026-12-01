// Procedurally built, GPU-skinned humanoid characters with a procedural
// animation system (idle / walk / run / jump / land / interact + NPC activities).
// Proportions are realistic (≈7.3 heads tall); faces are painted in an anime style.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { faceTexture, Tex } from '../render/textures';
import { clamp, damp, smoothstep, lerp } from '../core/noise';
import { fixNormals } from '../world/architecture/Kit';

export type Activity = 'none' | 'pound' | 'plant' | 'sweep' | 'meditate' | 'talk' | 'carry' | 'drawWater' | 'sell' | 'sit' | 'pray' | 'potOnHip' | 'basketOnHead';

export interface CharacterLook {
  female?: boolean;
  skin: string;
  height?: number;           // metres (scale applied to whole rig)
  lower: { color: string; length: 'knee' | 'shin' | 'ankle'; pattern?: 'plain' | 'border' | 'stripe'; accent?: string };
  upper?: { kind: 'none' | 'shawl' | 'wrap' | 'robe' | 'jacket'; color: string; accent?: string };
  sash?: string;
  hair: { style: 'topknot' | 'bald' | 'bun' | 'short' | 'turban'; color: string; cloth?: string };
  gold?: boolean;            // earrings / armlets / necklace
  sandals?: boolean;
  eye?: string;
  build?: number;            // 0.9 slim .. 1.15 stocky
}

interface BoneDef { name: string; parent: string | null; pos: [number, number, number]; }

// Bind pose (feet at origin, facing +Z, character's left = +X)
const BONES: BoneDef[] = [
  { name: 'hips', parent: null, pos: [0, 0.95, 0] },
  { name: 'spine', parent: 'hips', pos: [0, 0.11, 0] },
  { name: 'chest', parent: 'spine', pos: [0, 0.2, 0] },
  { name: 'neck', parent: 'chest', pos: [0, 0.22, 0] },
  { name: 'head', parent: 'neck', pos: [0, 0.09, 0.0] },
  { name: 'shoulderL', parent: 'chest', pos: [0.08, 0.17, 0] },
  { name: 'upperArmL', parent: 'shoulderL', pos: [0.12, 0, 0] },
  { name: 'foreArmL', parent: 'upperArmL', pos: [0, -0.29, 0] },
  { name: 'handL', parent: 'foreArmL', pos: [0, -0.25, 0] },
  { name: 'shoulderR', parent: 'chest', pos: [-0.08, 0.17, 0] },
  { name: 'upperArmR', parent: 'shoulderR', pos: [-0.12, 0, 0] },
  { name: 'foreArmR', parent: 'upperArmR', pos: [0, -0.29, 0] },
  { name: 'handR', parent: 'foreArmR', pos: [0, -0.25, 0] },
  { name: 'thighL', parent: 'hips', pos: [0.095, -0.04, 0] },
  { name: 'shinL', parent: 'thighL', pos: [0, -0.43, 0] },
  { name: 'footL', parent: 'shinL', pos: [0, -0.41, 0] },
  { name: 'thighR', parent: 'hips', pos: [-0.095, -0.04, 0] },
  { name: 'shinR', parent: 'thighR', pos: [0, -0.43, 0] },
  { name: 'footR', parent: 'shinR', pos: [0, -0.41, 0] },
];

// World-space bind positions
const BIND = new Map<string, THREE.Vector3>();
(() => {
  for (const b of BONES) {
    const p = new THREE.Vector3(...b.pos);
    if (b.parent) p.add(BIND.get(b.parent)!);
    BIND.set(b.name, p);
  }
})();
const BONE_INDEX = new Map(BONES.map((b, i) => [b.name, i]));

// ---------------- geometry builders ----------------
type Chain = { bone: string; y: number }[]; // sorted from top (high y) to bottom

class PartBuilder {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; si: number[] = []; sw: number[] = []; idx: number[] = [];
  add(geo: THREE.BufferGeometry, weightFn: (v: THREE.Vector3) => [string, number][]) {
    geo = geo.index ? geo : geo;
    const base = this.pos.length / 3;
    const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      this.pos.push(v.x, v.y, v.z);
      this.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      this.uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
      const w = weightFn(v).filter((e) => e[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
      let tot = w.reduce((s, e) => s + e[1], 0) || 1;
      for (let k = 0; k < 4; k++) {
        this.si.push(w[k] ? BONE_INDEX.get(w[k][0])! : 0);
        this.sw.push(w[k] ? w[k][1] / tot : 0);
      }
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    fixNormals(g);
    g.computeBoundingSphere();
    return g;
  }
}

function chainWeights(chain: Chain, blend = 0.05) {
  return (v: THREE.Vector3): [string, number][] => {
    // chain entries: bone influences start at y downward until next entry
    for (let i = 0; i < chain.length; i++) {
      const cur = chain[i], next = chain[i + 1];
      if (!next || v.y > next.y) {
        // within cur segment; blend with previous near top boundary and next near bottom
        const out: [string, number][] = [[cur.bone, 1]];
        if (i > 0 && v.y > cur.y - blend) {
          const t = smoothstep(cur.y - blend, cur.y + blend, v.y);
          out[0][1] = 1 - t * 0.5; out.push([chain[i - 1].bone, t * 0.5]);
        }
        if (next && v.y < next.y + blend) {
          const t = smoothstep(next.y + blend, next.y - blend, v.y);
          out[0][1] *= 1 - t * 0.5; out.push([next.bone, t * 0.5]);
        }
        return out;
      }
    }
    return [[chain[chain.length - 1].bone, 1]];
  };
}

/** Lathe around a vertical axis at (cx, cz); profile = [radius, y] from top to bottom. */
function lathe(profile: [number, number][], cx: number, cz: number, sx = 1, sz = 1, segs = 14, phiStart = 0, phiLen = Math.PI * 2): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)).reverse();
  const g = new THREE.LatheGeometry(pts, segs, phiStart, phiLen);
  g.scale(sx, 1, sz);
  g.translate(cx, 0, cz);
  g.computeVertexNormals();
  return g;
}

// ------------- materials -------------
const rimInject = (m: THREE.MeshStandardMaterial, rim = 0.35) => {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float rimF = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
      totalEmissiveRadiance += diffuseColor.rgb * rimF * ${rim.toFixed(2)};`);
  };
  return m;
};
const matCache = new Map<string, THREE.Material>();
function mat(key: string, make: () => THREE.MeshStandardMaterial): THREE.Material {
  let m = matCache.get(key);
  if (!m) { m = rimInject(make()); matCache.set(key, m); }
  return m;
}

export class CharacterModel {
  root = new THREE.Group();
  rig = new THREE.Group();     // scaled container
  bones = new Map<string, THREE.Bone>();
  skeleton: THREE.Skeleton;
  meshes: THREE.Mesh[] = [];
  props = new Map<string, THREE.Object3D>();
  look: CharacterLook;

  // animation state
  speed = 0;            // m/s actual horizontal
  runBlend = 0;
  phase = Math.random() * 6;
  airborne = false;
  vy = 0;
  landImpulse = 0;
  interactT = 0;
  turnRate = 0;
  activity: Activity = 'none';
  activityBlend = 0;
  swimming = false;
  private t = Math.random() * 10;
  private cur = new Map<string, THREE.Euler>();
  private hipsY = 0.95;
  private blinkT = 2;
  private headMesh!: THREE.Mesh;
  private faceOpen!: THREE.Texture;
  private faceClosed!: THREE.Texture;
  lookYaw = 0;          // head look offset
  private headAcc = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private accHead(g: THREE.BufferGeometry, m: THREE.Material) { let a = this.headAcc.get(m); if (!a) { a = []; this.headAcc.set(m, a); } a.push(g.index ? g.toNonIndexed() : g); }

  constructor(look: CharacterLook) {
    this.look = look;
    const boneObjs: THREE.Bone[] = [];
    for (const b of BONES) {
      const bone = new THREE.Bone(); bone.name = b.name;
      bone.position.set(...b.pos);
      this.bones.set(b.name, bone); boneObjs.push(bone);
      if (b.parent) this.bones.get(b.parent)!.add(bone);
      this.cur.set(b.name, new THREE.Euler());
    }
    const hips = this.bones.get('hips')!;
    this.rig.add(hips);
    this.root.add(this.rig);
    const s = (look.height ?? 1.72) / 1.74;
    this.rig.scale.setScalar(s);
    this.rig.updateMatrixWorld(true);
    // Inverse bind matrices relative to the rig
    this.skeleton = new THREE.Skeleton(boneObjs);
    // Skeleton computes inverses from world matrices; make them relative to rig space
    const rigInv = new THREE.Matrix4().copy(this.rig.matrixWorld).invert();
    this.skeleton.boneInverses = boneObjs.map((b) => new THREE.Matrix4().multiplyMatrices(rigInv, b.matrixWorld).invert());
    this.buildBody();
  }

  private addSkinned(geo: THREE.BufferGeometry, material: THREE.Material) {
    const m = new THREE.SkinnedMesh(geo, material);
    m.bind(this.skeleton, new THREE.Matrix4());
    m.castShadow = true; m.receiveShadow = false;
    m.frustumCulled = false;
    this.rig.add(m);
    this.meshes.push(m);
    return m;
  }

  private buildBody() {
    const L = this.look, B = L.build ?? 1, fem = !!L.female;
    const skinM = mat('skin' + L.skin, () => new THREE.MeshStandardMaterial({ color: L.skin, roughness: 0.62, metalness: 0 }));
    const skin = new PartBuilder();
    const P = (n: string) => BIND.get(n)!;

    // Torso: hips -> chest -> neck. Elliptical cross-section.
    const tw = fem ? 0.95 : 1.0;
    const torsoProfile: [number, number][] = fem
      ? [[0.055, 1.56], [0.06, 1.5], [0.13, 1.45], [0.155, 1.38], [0.15, 1.28], [0.12, 1.14], [0.135, 1.04], [0.165, 0.95], [0.16, 0.88], [0.12, 0.84]]
      : [[0.06, 1.57], [0.065, 1.5], [0.16, 1.45], [0.175, 1.38], [0.165, 1.28], [0.14, 1.15], [0.14, 1.05], [0.15, 0.95], [0.145, 0.88], [0.11, 0.84]];
    const torso = lathe(torsoProfile.map(([r, y]) => [r * B * tw, y] as [number, number]), 0, 0, 1.12, 0.68, 18);
    skin.add(torso, (v) => {
      const base = chainWeights([{ bone: 'neck', y: 1.58 }, { bone: 'chest', y: 1.5 }, { bone: 'spine', y: 1.27 }, { bone: 'hips', y: 1.07 }], 0.06)(v);
      // bottom of pelvis follows thighs slightly for natural hip motion
      if (v.y < 0.92) {
        const side = v.x > 0 ? 'thighL' : 'thighR';
        const t = smoothstep(0.92, 0.84, v.y) * smoothstep(0.02, 0.1, Math.abs(v.x)) * 0.6;
        base.forEach((e) => (e[1] *= 1 - t)); base.push([side, t]);
      }
      return base;
    });
    // Shoulder caps
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      const g = new THREE.SphereGeometry(0.06 * B, 12, 8); g.scale(1, 0.9, 0.95); g.translate(sx * 0.19, 1.425, 0);
      skin.add(g, (v) => [[`upperArm${side}`, 0.6], ['chest', 0.4]]);
    }
    // Neck
    const neck = lathe([[0.048, 1.66], [0.05, 1.6], [0.056, 1.53]], 0, 0.005, 1, 1, 12);
    skin.add(neck, chainWeights([{ bone: 'head', y: 1.66 }, { bone: 'neck', y: 1.62 }, { bone: 'chest', y: 1.54 }], 0.03));

    // Arms
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      const ax = P(`upperArm${side}`).x;
      const armTop = P(`upperArm${side}`).y, elb = P(`foreArm${side}`).y, wr = P(`hand${side}`).y;
      const arm = lathe([
        [0.05 * B, armTop + 0.02], [0.047 * B, armTop - 0.06], [0.042 * B, armTop - 0.17], [0.036 * B, elb + 0.02], [0.035 * B, elb - 0.02],
        [0.037 * B, elb - 0.08], [0.031 * B, wr + 0.08], [0.024, wr + 0.01], [0.022, wr - 0.01],
      ], ax, 0, 1, 0.92, 12);
      skin.add(arm, chainWeights([{ bone: `upperArm${side}`, y: armTop + 0.1 }, { bone: `foreArm${side}`, y: elb }, { bone: `hand${side}`, y: wr }], 0.035));
      // Hand: palm + fingers block + thumb
      const palm = new THREE.SphereGeometry(0.042, 10, 8); palm.scale(0.55, 1.15, 1.0); palm.translate(ax, wr - 0.06, 0.005);
      skin.add(palm, () => [[`hand${side}`, 1]]);
      const thumb = new THREE.CapsuleGeometry(0.011, 0.035, 3, 6); thumb.rotateX(-0.5); thumb.translate(ax - sx * 0.004, wr - 0.045, 0.03);
      skin.add(thumb, () => [[`hand${side}`, 1]]);
    }
    // Legs
    for (const side of ['L', 'R']) {
      const lx = P(`thigh${side}`).x, top = P(`thigh${side}`).y, knee = P(`shin${side}`).y, ank = P(`foot${side}`).y;
      const leg = lathe([
        [0.085 * B, top + 0.04], [0.082 * B, top - 0.06], [0.07 * B, top - 0.22], [0.053 * B, knee + 0.04], [0.05 * B, knee - 0.02],
        [0.052 * B, knee - 0.1], [0.04 * B, knee - 0.22], [0.028, ank + 0.06], [0.03, ank],
      ], lx, 0, 1, 1.0, 12);
      skin.add(leg, chainWeights([{ bone: `thigh${side}`, y: top + 0.1 }, { bone: `shin${side}`, y: knee }, { bone: `foot${side}`, y: ank }], 0.04));
      const foot = new THREE.CapsuleGeometry(0.036, 0.13, 4, 8); foot.rotateX(Math.PI / 2); foot.scale(1, 0.62, 1); foot.translate(lx + (side === 'L' ? 0.005 : -0.005), 0.03, 0.05);
      skin.add(foot, () => [[`foot${side}`, 1]]);
    }
    this.addSkinned(skin.build(), skinM);

    // ---------- head (rigid, textured face) ----------
    const headBone = this.bones.get('head')!;
    const hg = new THREE.SphereGeometry(0.1, 28, 20);
    // anime-realistic head shaping: narrow chin, flatter sides
    const hp = hg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < hp.count; i++) {
      let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
      x *= 0.86; z *= 1.0; y *= 1.14;
      if (y < 0) { const k = 1 - smoothstep(0, -0.12, y) * 0.38; x *= k; if (z > 0) z *= 1 - smoothstep(0, -0.12, y) * 0.12; }
      if (z < -0.02 && y > -0.02) z *= 1.05;
      hp.setXYZ(i, x, y, z);
    }
    hg.computeVertexNormals();
    hg.rotateY(Math.PI); // face (u = 0.75) towards +Z
    this.faceOpen = faceTexture(L.skin, { female: fem, eye: L.eye });
    this.faceClosed = faceTexture(L.skin, { female: fem, eye: L.eye, closed: true });
    const headMat = rimInject(new THREE.MeshStandardMaterial({ map: this.faceOpen, roughness: 0.6 }));
    this.headMesh = new THREE.Mesh(hg, headMat);
    this.headMesh.position.set(0, 0.075, 0.012);
    this.headMesh.castShadow = true;
    headBone.add(this.headMesh);
    // ears
    for (const sx of [1, -1]) {
      const e = new THREE.SphereGeometry(0.022, 8, 6); e.scale(0.45, 1, 0.8); e.translate(sx * 0.084, 0.07, 0.0);
      this.accHead(e, skinM);
      if (L.gold) {
        const ring = new THREE.TorusGeometry(0.014, 0.004, 6, 12); ring.rotateY(Math.PI / 2); ring.translate(sx * 0.088, 0.035, 0.0);
        this.accHead(ring, mat('gold', () => new THREE.MeshStandardMaterial({ color: '#d9a640', metalness: 0.9, roughness: 0.3 })));
      }
    }
    this.buildHair(headBone);
    // merge rigid head attachments into one mesh per material (fewer draw calls)
    for (const [m, list] of this.headAcc) {
      const g = mergeGeometries(list.map((x) => { for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(k)) x.deleteAttribute(k); return x; }), false);
      if (!g) continue;
      const mesh = new THREE.Mesh(fixNormals(g), m); mesh.castShadow = true; headBone.add(mesh);
    }
    this.headAcc.clear();
    this.buildClothes();
  }

  private buildHair(head: THREE.Bone) {
    const H = this.look.hair;
    const hairM = mat('hair' + H.color, () => new THREE.MeshStandardMaterial({ color: H.color, roughness: 0.45, metalness: 0.05 }));
    const add = (g: THREE.BufferGeometry, m: THREE.Material = hairM) => { this.accHead(g, m); };
    void head;
    if (H.style === 'bald') {
      const g = new THREE.SphereGeometry(0.103, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5); g.scale(0.87, 1.12, 1.03); g.translate(0, 0.078, 0.008);
      add(g, mat('stubble', () => new THREE.MeshStandardMaterial({ color: new THREE.Color(this.look.skin).multiplyScalar(0.8), roughness: 0.7 })));
      return;
    }
    // hair cap covering crown and back, with a hairline at the forehead
    const cap = new THREE.SphereGeometry(0.108, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const cp = cap.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      let x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      // pull the front edge up to reveal forehead
      if (z > 0.03 && y < 0.05) y += (0.05 - y) * smoothstep(0.03, 0.1, z) * 0.9;
      cp.setXYZ(i, x * 0.9, y * 1.12, z * 1.04);
    }
    cap.computeVertexNormals(); cap.translate(0, 0.08, -0.002);
    add(cap);
    // anime-style forelock strands
    for (let i = 0; i < 5; i++) {
      const g = new THREE.ConeGeometry(0.018, 0.07, 5); g.rotateX(Math.PI + 0.35); g.translate((i - 2) * 0.022, 0.15, 0.082 - Math.abs(i - 2) * 0.008);
      add(g);
    }
    if (H.style === 'topknot') {
      const k = new THREE.SphereGeometry(0.048, 14, 10); k.scale(1, 0.85, 1); k.translate(0, 0.2, -0.035); add(k);
      if (H.cloth) {
        const band = new THREE.TorusGeometry(0.098, 0.012, 6, 24); band.rotateX(Math.PI / 2 - 0.25); band.translate(0, 0.135, 0.0);
        add(band, mat('band' + H.cloth, () => new THREE.MeshStandardMaterial({ color: H.cloth!, roughness: 0.8 })));
      }
    } else if (H.style === 'bun') {
      const k = new THREE.SphereGeometry(0.06, 14, 10); k.scale(1.15, 0.9, 0.9); k.translate(0, 0.1, -0.11); add(k);
      // flowers in the bun
      const fl = mat('flowerWhite', () => new THREE.MeshStandardMaterial({ color: '#fff6e8', roughness: 0.6, emissive: '#302820' }));
      for (let i = 0; i < 5; i++) { const g = new THREE.SphereGeometry(0.012, 6, 4); const a = i / 5 * Math.PI * 2; g.translate(Math.cos(a) * 0.06, 0.1 + Math.sin(a) * 0.04, -0.12); add(g, fl); }
      // long side locks
      for (const sx of [1, -1]) { const g = new THREE.CapsuleGeometry(0.02, 0.08, 3, 6); g.translate(sx * 0.085, 0.06, 0.03); add(g); }
    } else if (H.style === 'turban') {
      const tm = mat('turban' + (H.cloth ?? '#eee'), () => new THREE.MeshStandardMaterial({ color: H.cloth ?? '#efe6d2', roughness: 0.85 }));
      for (let i = 0; i < 3; i++) { const g = new THREE.TorusGeometry(0.1 - i * 0.012, 0.025, 8, 20); g.rotateX(Math.PI / 2 - 0.2); g.translate(0, 0.14 + i * 0.03, -0.005); add(g, tm); }
      const top = new THREE.SphereGeometry(0.075, 12, 8); top.scale(1, 0.6, 1); top.translate(0, 0.2, -0.01); add(top, tm);
    } else {
      const g = new THREE.SphereGeometry(0.11, 16, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.3); g.scale(0.9, 1.05, 1.05); g.translate(0, 0.07, -0.01); add(g);
    }
  }

  private buildClothes() {
    const L = this.look, B = L.build ?? 1;
    const clothMat = (color: string, pattern: 'plain' | 'border' | 'stripe' = 'plain', accent?: string, rough = 0.88) =>
      mat('cloth' + color + pattern + accent, () => new THREE.MeshStandardMaterial({ color: '#ffffff', map: Tex.cloth(color, pattern, accent), roughness: rough, side: THREE.DoubleSide }));

    // ---- lower garment (wrapped cloth) ----
    const lw = L.lower;
    const hem = lw.length === 'knee' ? 0.5 : lw.length === 'shin' ? 0.3 : 0.08;
    const flare = lw.length === 'ankle' ? 0.26 : lw.length === 'shin' ? 0.24 : 0.22;
    const fem = !!L.female;
    const prof: [number, number][] = [];
    const top = fem ? 1.06 : 1.02;
    const N = 9;
    for (let i = 0; i <= N; i++) {
      const t = i / N, y = lerp(top, hem, t);
      const hipR = (y > 0.88 ? lerp(0.15, 0.172, smoothstep(top, 0.92, y)) : lerp(0.172, flare, smoothstep(0.88, hem, y))) * B;
      prof.push([hipR + 0.008, y]);
    }
    const skirtGeo = lathe(prof, 0, 0, 1.08, 0.82, 22);
    const sk = new PartBuilder();
    sk.add(skirtGeo, (v) => {
      const f = smoothstep(0.95, hem + 0.05, v.y) * 0.82;
      const wl = smoothstep(-0.07, 0.07, v.x);
      return [['hips', 1 - f], ['thighL', f * wl], ['thighR', f * (1 - wl)]];
    });
    // waist fold / knot (characteristic front tuck)
    const fold = new THREE.TorusGeometry(0.16 * B, 0.018, 6, 24); fold.rotateX(Math.PI / 2); fold.scale(1.1, 1, 0.84); fold.translate(0, top - 0.02, 0);
    sk.add(fold, () => [['hips', 1]]);
    if (!fem) { const knot = new THREE.ConeGeometry(0.035, 0.16, 6); knot.rotateX(Math.PI); knot.translate(0.02, top - 0.1, 0.15 * B); sk.add(knot, () => [['hips', 1]]); }
    this.addSkinned(sk.build(), clothMat(lw.color, lw.pattern ?? 'plain', lw.accent));

    if (L.sash) {
      const s = new PartBuilder();
      const g = new THREE.TorusGeometry(0.158 * B, 0.022, 6, 24); g.rotateX(Math.PI / 2); g.scale(1.1, 1.2, 0.85); g.translate(0, top - 0.06, 0);
      s.add(g, () => [['hips', 1]]);
      const tail = new THREE.BoxGeometry(0.06, 0.25, 0.01); tail.translate(-0.08, top - 0.2, 0.14 * B); s.add(tail, (v) => [['hips', 0.7], ['thighR', 0.3]]);
      this.addSkinned(s.build(), clothMat(L.sash, 'plain'));
    }

    // ---- upper garments ----
    const U = L.upper;
    if (U && U.kind !== 'none') {
      const um = clothMat(U.color, U.kind === 'robe' ? 'plain' : 'border', U.accent ?? '#c9a24a');
      const up = new PartBuilder();
      const torsoW = chainWeights([{ bone: 'neck', y: 1.58 }, { bone: 'chest', y: 1.5 }, { bone: 'spine', y: 1.27 }, { bone: 'hips', y: 1.07 }], 0.06);
      if (U.kind === 'robe') {
        // Monastic robe (civara) — covers torso and left shoulder, right shoulder bare.
        const prof2: [number, number][] = [[0.17, 1.47], [0.186, 1.4], [0.176, 1.28], [0.16, 1.15], [0.165, 1.04], [0.18, 0.95]];
        const g = lathe(prof2.map(([r, y]) => [r * B, y] as [number, number]), 0, 0, 1.12, 0.7, 20);
        // remove triangles over the right shoulder/chest diagonal
        const pos = g.attributes.position as THREE.BufferAttribute;
        const keep: number[] = [];
        const idx = g.index!;
        for (let i = 0; i < idx.count; i += 3) {
          let cut = true;
          for (let k = 0; k < 3; k++) {
            const vi = idx.getX(i + k), x = pos.getX(vi), y = pos.getY(vi);
            // diagonal from left shoulder (x>0, high) to right waist (x<0, low)
            const lineY = 1.25 + (x + 0.18) * 0.62;
            if (y < lineY || x > 0.02) cut = false;
          }
          if (!cut) keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
        }
        g.setIndex(keep);
        up.add(g, torsoW);
        // left shoulder drape over upper arm
        const ax = BIND.get('upperArmL')!.x;
        const sl = lathe([[0.062, 1.47], [0.058, 1.38], [0.052, 1.27]], ax, 0, 1, 1, 12);
        up.add(sl, chainWeights([{ bone: 'upperArmL', y: 1.48 }], 0.02));
        const cap = new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5); cap.scale(1.2, 0.6, 1); cap.translate(ax - 0.03, 1.44, 0);
        up.add(cap, () => [['upperArmL', 0.5], ['chest', 0.5]]);
        // long robe hanging to shins over the lower cloth
        const lower = lathe([[0.185, 1.0], [0.2, 0.85], [0.235, 0.6], [0.26, 0.35], [0.265, 0.25]].map(([r, y]) => [r * B, y] as [number, number]), 0, 0, 1.08, 0.85, 22);
        up.add(lower, (v) => { const f = smoothstep(0.95, 0.3, v.y) * 0.8; const wl = smoothstep(-0.07, 0.07, v.x); return [['hips', 1 - f], ['thighL', f * wl], ['thighR', f * (1 - wl)]]; });
      } else if (U.kind === 'wrap' || U.kind === 'jacket') {
        // Women's breast-cloth wrap / short fitted jacket
        const prof2: [number, number][] = U.kind === 'jacket'
          ? [[0.14, 1.47], [0.165, 1.42], [0.165, 1.33], [0.15, 1.24], [0.13, 1.18]]
          : [[0.15, 1.43], [0.165, 1.36], [0.158, 1.27], [0.14, 1.2]];
        up.add(lathe(prof2.map(([r, y]) => [r * B, y] as [number, number]), 0, 0, 1.12, 0.72, 20), torsoW);
        if (U.kind === 'jacket') for (const side of ['L', 'R']) {
          const ax = BIND.get(`upperArm${side}`)!.x;
          up.add(lathe([[0.058, 1.46], [0.054, 1.38], [0.05, 1.32]], ax, 0, 1, 1, 10), chainWeights([{ bone: `upperArm${side}`, y: 1.48 }], 0.02));
        }
      }
      if (U.kind === 'shawl' || U.kind === 'wrap') {
        // Upper cloth (uttariya) draped diagonally from left shoulder to right hip
        // ribbon following the torso surface on a tilted plane
        const N2 = 40, pos: number[] = [], idx: number[] = [], uvs: number[] = [];
        const torsoR = (y: number) => (y > 1.42 ? 0.17 : y > 1.3 ? 0.18 : y > 1.15 ? 0.168 : 0.15) * B;
        for (let i = 0; i <= N2; i++) {
          const th = (i / N2) * Math.PI * 2;
          const yc = 1.27 + Math.cos(th) * 0.19;
          for (const off of [-0.055, 0.055]) {
            const y = yc + off;
            const r = torsoR(y) + 0.018 + (Math.cos(th) > 0.7 ? 0.03 : 0);
            pos.push(Math.cos(th) * r * 1.12, y, Math.sin(th) * r * 0.72);
            uvs.push(i / N2, off > 0 ? 1 : 0);
          }
          if (i < N2) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        g.setIndex(idx); g.computeVertexNormals();
        // hanging end at the back
        const tail = new THREE.PlaneGeometry(0.12, 0.42); tail.translate(0.1, 1.2, -0.13); tail.rotateY(0.1);
        up.add(g, (v) => torsoW(v));
        up.add(tail, (v) => torsoW(v));
      }
      if (up.pos.length) this.addSkinned(up.build(), um);
    }

    // ---- jewellery ----
    if (L.gold) {
      const gm = mat('gold', () => new THREE.MeshStandardMaterial({ color: '#d9a640', metalness: 0.9, roughness: 0.3 }));
      const j = new PartBuilder();
      for (const side of ['L', 'R']) {
        const ax = BIND.get(`upperArm${side}`)!.x;
        const a = new THREE.TorusGeometry(0.046 * B, 0.008, 6, 16); a.rotateX(Math.PI / 2); a.translate(ax, 1.29, 0);
        j.add(a, () => [[`upperArm${side}`, 1]]);
        const w = new THREE.TorusGeometry(0.03, 0.007, 6, 16); w.rotateX(Math.PI / 2); w.translate(ax, BIND.get(`hand${side}`)!.y + 0.04, 0);
        j.add(w, () => [[`foreArm${side}`, 1]]);
      }
      const n = new THREE.TorusGeometry(0.085, 0.007, 6, 24); n.rotateX(Math.PI / 2 - 0.5); n.scale(1.1, 1, 1); n.translate(0, 1.47, 0.04);
      j.add(n, () => [['chest', 1]]);
      this.addSkinned(j.build(), gm);
    }
    if (L.sandals) {
      const sm = mat('leather', () => new THREE.MeshStandardMaterial({ color: '#5a3a22', roughness: 0.8 }));
      const s = new PartBuilder();
      for (const side of ['L', 'R']) {
        const lx = BIND.get(`thigh${side}`)!.x + (side === 'L' ? 0.005 : -0.005);
        const g = new THREE.BoxGeometry(0.085, 0.014, 0.25); g.translate(lx, 0.007, 0.05);
        s.add(g, () => [[`foot${side}`, 1]]);
      }
      this.addSkinned(s.build(), sm);
    }
  }

  // ---------- props ----------
  attachProp(name: string, obj: THREE.Object3D, bone: string) {
    this.bones.get(bone)!.add(obj);
    this.props.set(name, obj);
  }

  // ---------- animation ----------
  private target = new Map<string, [number, number, number]>();
  private setT(name: string, x = 0, y = 0, z = 0) { this.target.set(name, [x, y, z]); }

  update(dt: number, visibleDetail = true) {
    this.t += dt;
    const t = this.t;
    for (const b of BONES) this.setT(b.name);

    const spd = this.speed;
    const moving = smoothstep(0.15, 0.9, spd);
    this.runBlend = damp(this.runBlend, smoothstep(2.8, 5.2, spd), 6, dt);
    const run = this.runBlend;
    const stride = lerp(1.35, 2.4, run);       // metres per full cycle
    if (!this.airborne) this.phase += (spd / stride) * Math.PI * 2 * dt;
    const p = this.phase;
    let hipsY = 0.95;
    let rootLean = 0;

    // ---- Idle (breathing, weight shift) ----
    const breathe = Math.sin(t * 1.7) * 0.5 + 0.5;
    this.setT('chest', -0.02 + breathe * 0.025, 0, 0);
    this.setT('upperArmL', 0.04, 0, -0.09 - breathe * 0.01);
    this.setT('upperArmR', 0.04, 0, 0.09 + breathe * 0.01);
    this.setT('foreArmL', -0.18); this.setT('foreArmR', -0.18);
    const shift = Math.sin(t * 0.45) * 0.035;
    this.setT('hips', 0, 0, shift);
    this.setT('thighL', 0, 0, -shift); this.setT('thighR', 0, 0, -shift);
    this.setT('head', 0.04 + Math.sin(t * 0.3) * 0.03, Math.sin(t * 0.21) * 0.12 + this.lookYaw, 0);
    hipsY -= breathe * 0.004;

    // ---- Locomotion ----
    if (moving > 0.001 && !this.airborne) {
      const A = lerp(0.42, 0.75, run) * moving;
      const sL = Math.sin(p), sR = Math.sin(p + Math.PI);
      const cL = Math.cos(p), cR = Math.cos(p + Math.PI);
      const knee = (c: number, s: number) => (lerp(0.12, 0.25, run) + Math.max(0, c) * lerp(0.85, 1.55, run) + Math.max(0, -s) * 0.1) * moving;
      this.mixT('thighL', -sL * A, 0, 0, moving); this.mixT('thighR', -sR * A, 0, 0, moving);
      this.mixT('shinL', knee(cL, sL), 0, 0, moving); this.mixT('shinR', knee(cR, sR), 0, 0, moving);
      this.mixT('footL', (sL * 0.25 - Math.max(0, cL) * 0.3) * moving, 0, 0, moving);
      this.mixT('footR', (sR * 0.25 - Math.max(0, cR) * 0.3) * moving, 0, 0, moving);
      const armA = lerp(0.35, 0.8, run) * moving;
      this.mixT('upperArmL', sL * armA + 0.05, 0, -0.09, moving);
      this.mixT('upperArmR', sR * armA + 0.05, 0, 0.09, moving);
      this.mixT('foreArmL', -lerp(0.25, 1.45, run) - Math.max(0, -sL) * 0.25, 0, 0, moving);
      this.mixT('foreArmR', -lerp(0.25, 1.45, run) - Math.max(0, -sR) * 0.25, 0, 0, moving);
      this.mixT('spine', lerp(0.03, 0.12, run), sL * 0.07, 0, moving);
      this.mixT('chest', lerp(0.0, 0.1, run), sL * 0.08, 0, moving);
      this.mixT('hips', 0, -sL * lerp(0.1, 0.14, run), Math.cos(p * 2) * 0.03, moving);
      this.mixT('head', -lerp(0.02, 0.1, run), -sL * 0.05 + this.lookYaw, 0, moving);
      hipsY -= (Math.sin(p) ** 2) * lerp(0.035, 0.07, run) * moving + run * 0.04 * moving;
      hipsY += Math.abs(Math.cos(p)) * 0.02 * run * moving;
      rootLean = clamp(-this.turnRate * 0.06 * (0.4 + run), -0.25, 0.25);
    }
    if (this.swimming) {
      const s = Math.sin(t * 3);
      this.setT('thighL', -0.3 + s * 0.3); this.setT('thighR', -0.3 - s * 0.3);
      this.setT('shinL', 0.6); this.setT('shinR', 0.6);
      this.setT('upperArmL', -1.3 + Math.sin(t * 2.5) * 0.4, 0, -0.6); this.setT('upperArmR', -1.3 - Math.sin(t * 2.5) * 0.4, 0, 0.6);
      this.setT('foreArmL', -0.5); this.setT('foreArmR', -0.5);
      this.setT('spine', 0.35); this.setT('head', -0.4);
    }

    // ---- Airborne / landing ----
    if (this.airborne) {
      const up = clamp(this.vy / 5, -1, 1);
      this.setT('thighL', -0.7 + up * 0.15, 0, 0.02); this.setT('thighR', -0.15 - up * 0.1, 0, -0.02);
      this.setT('shinL', 1.1); this.setT('shinR', 0.6);
      this.setT('footL', 0.3); this.setT('footR', 0.2);
      this.setT('upperArmL', -0.4, 0, -0.45 - up * 0.2); this.setT('upperArmR', 0.3, 0, 0.45 + up * 0.2);
      this.setT('foreArmL', -0.6); this.setT('foreArmR', -0.5);
      this.setT('spine', 0.08);
    }
    if (this.landImpulse > 0) {
      const k = this.landImpulse;
      hipsY -= k * 0.16;
      this.addT('thighL', -0.55 * k); this.addT('thighR', -0.55 * k);
      this.addT('shinL', 1.0 * k); this.addT('shinR', 1.0 * k);
      this.addT('footL', -0.45 * k); this.addT('footR', -0.45 * k);
      this.addT('spine', 0.25 * k);
      this.landImpulse = Math.max(0, this.landImpulse - dt * 3.2);
    }

    // ---- Activities (NPC work / poses) ----
    const carryLike = this.activity === 'carry' || this.activity === 'potOnHip' || this.activity === 'basketOnHead' || this.activity === 'pray';
    const actTarget = this.activity !== 'none' && (spd < 0.3 || carryLike) ? 1 : 0;
    this.activityBlend = damp(this.activityBlend, actTarget, 4, dt);
    if (this.activityBlend > 0.01) hipsY = lerp(hipsY, this.activityPose(t, hipsY), this.activityBlend);

    // ---- Interaction gesture ----
    if (this.interactT > 0) {
      const k = Math.sin(clamp(1 - this.interactT / 1.0, 0, 1) * Math.PI);
      this.mixT('upperArmR', -1.15, 0.25, 0.15, k);
      this.mixT('foreArmR', -0.35, 0, 0, k);
      this.mixT('handR', 0.2, 0, 0, k);
      this.mixT('spine', 0.12, -0.1, 0, k);
      this.mixT('head', 0.25, 0, 0, k);
      this.interactT = Math.max(0, this.interactT - dt);
    }

    // ---- Apply with smoothing ----
    const lam = this.airborne ? 10 : 14;
    for (const b of BONES) {
      const tg = this.target.get(b.name)!;
      const e = this.cur.get(b.name)!;
      e.x = damp(e.x, tg[0], lam, dt); e.y = damp(e.y, tg[1], lam, dt); e.z = damp(e.z, tg[2], lam, dt);
      this.bones.get(b.name)!.rotation.set(e.x, e.y, e.z);
    }
    this.hipsY = damp(this.hipsY, hipsY, 16, dt);
    this.bones.get('hips')!.position.y = this.hipsY;
    this.rig.rotation.z = damp(this.rig.rotation.z, rootLean, 6, dt);

    // Blink
    if (visibleDetail) {
      this.blinkT -= dt;
      const m = this.headMesh.material as THREE.MeshStandardMaterial;
      if (this.blinkT < 0) { m.map = this.faceClosed; if (this.blinkT < -0.12) { this.blinkT = 2 + Math.random() * 4; } }
      else if (m.map !== this.faceOpen && this.activity !== 'meditate') m.map = this.faceOpen;
      if (this.activity === 'meditate' && this.activityBlend > 0.5) m.map = this.faceClosed;
    }
  }

  private mixT(name: string, x: number, y: number, z: number, k: number) {
    const tg = this.target.get(name)!;
    tg[0] = lerp(tg[0], x, k); tg[1] = lerp(tg[1], y, k); tg[2] = lerp(tg[2], z, k);
  }
  private addT(name: string, x: number, y = 0, z = 0) { const tg = this.target.get(name)!; tg[0] += x; tg[1] += y; tg[2] += z; }

  /** Returns hips height for the activity, sets bone targets (blended by activityBlend). */
  private activityPose(t: number, hipsY: number): number {
    const k = this.activityBlend;
    const m = (n: string, x: number, y = 0, z = 0) => this.mixT(n, x, y, z, k);
    switch (this.activity) {
      case 'pound': { // rice pounding with a long pestle (mol gaha)
        const c = (Math.sin(t * 3.2) * 0.5 + 0.5);
        m('upperArmL', -2.1 + c * 0.9, 0, -0.25); m('upperArmR', -2.0 + c * 0.9, 0, 0.25);
        m('foreArmL', -0.7 + c * 0.2); m('foreArmR', -0.7 + c * 0.2);
        m('spine', 0.06 + c * 0.12); m('chest', 0.05); m('head', 0.2);
        m('thighL', -0.08, 0, 0.05); m('thighR', 0.08, 0, -0.05); m('shinL', 0.15 + c * 0.1); m('shinR', 0.15 + c * 0.1);
        const pestle = this.props.get('pestle'); if (pestle) pestle.position.y = 0;
        return hipsY - c * 0.04;
      }
      case 'plant': { // transplanting rice seedlings, bent at the waist
        const c = Math.sin(t * 2.1);
        m('spine', 0.75); m('chest', 0.35); m('head', -0.35);
        m('thighL', -0.35, 0, 0.12); m('thighR', -0.3, 0, -0.12); m('shinL', 0.35); m('shinR', 0.3);
        m('upperArmL', -0.9 + c * 0.25, 0, -0.1); m('upperArmR', -0.8 - c * 0.25, 0, 0.1);
        m('foreArmL', -0.3); m('foreArmR', -0.3 + c * 0.2);
        return hipsY - 0.08;
      }
      case 'sweep': { // sweeping the sand courtyard with a coconut-rib broom (ekel)
        const c = Math.sin(t * 2.4);
        m('spine', 0.4, c * 0.15); m('chest', 0.15, c * 0.1); m('head', -0.1);
        m('upperArmL', -0.9, 0, -0.2 + c * 0.3); m('upperArmR', -0.6, 0, 0.3 + c * 0.3);
        m('foreArmL', -0.5); m('foreArmR', -0.8);
        m('thighL', -0.25); m('thighR', 0.1); m('shinL', 0.3); m('shinR', 0.15);
        return hipsY - 0.05;
      }
      case 'meditate': case 'sit': { // seated cross-legged
        m('thighL', -1.45, -0.0, -1.05); m('thighR', -1.45, 0.0, 1.05);
        m('shinL', 2.5, 0, 0); m('shinR', 2.5, 0, 0);
        m('footL', -0.3, 0, 0.6); m('footR', -0.3, 0, -0.6);
        m('spine', -0.02); m('chest', 0.0);
        if (this.activity === 'meditate') {
          m('upperArmL', -0.35, 0, -0.18); m('upperArmR', -0.35, 0, 0.18);
          m('foreArmL', -1.05, 0.55, 0); m('foreArmR', -1.05, -0.55, 0);
          m('head', 0.18, 0, 0);
        } else {
          m('upperArmL', -0.3, 0, -0.25); m('upperArmR', -0.3 + Math.sin(t) * 0.05, 0, 0.25);
          m('foreArmL', -0.9); m('foreArmR', -0.9 - Math.sin(t * 0.7) * 0.2);
          m('head', 0.1, Math.sin(t * 0.3) * 0.3);
        }
        return 0.24;
      }
      case 'talk': {
        const g = Math.sin(t * 2.3), g2 = Math.sin(t * 1.3 + 1);
        m('upperArmR', -0.35 + g * 0.2, 0, 0.25); m('foreArmR', -1.2 + g2 * 0.25, -0.3);
        m('upperArmL', -0.15, 0, -0.2); m('foreArmL', -0.6 + g * 0.1);
        m('head', 0.02, Math.sin(t * 0.8) * 0.2, Math.sin(t * 1.1) * 0.05);
        return hipsY;
      }
      case 'sell': {
        const g = Math.max(0, Math.sin(t * 0.9));
        m('upperArmR', -0.5 - g * 0.5, 0, 0.3); m('foreArmR', -1.0, -0.2);
        m('upperArmL', 0.1, 0, -0.15); m('foreArmL', -0.4);
        m('head', 0.05, Math.sin(t * 0.5) * 0.35);
        return hipsY;
      }
      case 'carry': { // carrying pole (kada) across the right shoulder
        m('upperArmR', -2.6, 0, 0.35); m('foreArmR', -1.0); m('handR', 0.3);
        m('upperArmL', -0.4, 0, -0.1); m('foreArmL', -0.8);
        return hipsY;
      }
      case 'drawWater': {
        const c = Math.sin(t * 1.8);
        m('spine', 0.35 + c * 0.1); m('head', 0.3);
        m('upperArmL', -1.3 + c * 0.5, 0, -0.1); m('upperArmR', -1.0 - c * 0.5, 0, 0.1);
        m('foreArmL', -0.6); m('foreArmR', -0.6);
        m('thighL', -0.2); m('shinL', 0.3);
        return hipsY - 0.03;
      }
      case 'pray': { // hands together in respect (anjali)
        m('upperArmL', -0.75, 0, -0.38); m('upperArmR', -0.75, 0, 0.38);
        m('foreArmL', -1.55, 0.6, 0); m('foreArmR', -1.55, -0.6, 0);
        m('head', 0.25);
        return hipsY;
      }
      case 'potOnHip': {
        m('upperArmL', -0.1, 0, -0.5); m('foreArmL', -1.6, 0.4, 0); m('spine', 0, 0, -0.06);
        return hipsY;
      }
      case 'basketOnHead': {
        m('upperArmR', -2.85, 0, 0.3); m('foreArmR', -0.6);
        return hipsY;
      }
    }
    return hipsY;
  }

  setVisible(v: boolean) { this.root.visible = v; }
  private shadowOn = true;
  /** Toggle shadow casting (distance-based LOD for NPCs). */
  setShadow(on: boolean) {
    if (on === this.shadowOn) return;
    this.shadowOn = on;
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = on; });
  }
}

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
