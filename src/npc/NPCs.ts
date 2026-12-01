// Villagers, farmers, merchants, monks, workers and travellers with simple
// schedules: path walking with pauses, stationary work activities, and talk.
import * as THREE from 'three';
import { CharacterModel, CharacterLook, Activity, Props } from '../player/Character';
import { CollisionWorld } from '../physics/Collision';
import { V2, angleDiff, damp, smoothPolyline } from '../core/noise';
import { STUPA, BODHI, paddyPlot, MARKET, IMAGE_HOUSE } from '../world/Layout';
import { VillageRefs } from '../world/architecture/Village';

type Behaviour =
  | { kind: 'path'; pts: V2[]; loop: boolean; speed: number; stops?: { at: number; activity: Activity; time: number }[] }
  | { kind: 'station'; x: number; z: number; yaw: number; activity: Activity; y?: number };

export interface NPCDef { name: string; role: string; look: CharacterLook; beh: Behaviour; lines: string[]; props?: [string, keyof typeof Props, string][]; walkActivity?: Activity; }

const SKIN = ['#b07a52', '#9c6a44', '#c08a60', '#8a5a3a', '#a87048'];
const robe = (skin: string, h = 1.7): CharacterLook => ({ skin, height: h, lower: { color: '#b8642a', length: 'shin' }, upper: { kind: 'robe', color: '#c46a24' }, hair: { style: 'bald', color: '#222' } });

export class NPC {
  model: CharacterModel;
  pos = new THREE.Vector3();
  yaw = 0;
  private seg = 0; private t = 0; private dir = 1;
  private waitT = 0; private stopIdx = -1;
  talking = 0;
  lineIdx = 0;
  private pts: V2[] = [];
  private cum: number[] = [];
  private s = 0;    // distance along path
  constructor(public def: NPCDef, private world: CollisionWorld) {
    this.model = new CharacterModel(def.look);
    if (def.props) for (const [name, kind, bone] of def.props) this.model.attachProp(name, Props[kind](), bone);
    const b = def.beh;
    if (b.kind === 'path') {
      this.pts = b.pts; this.cum = [0];
      for (let i = 1; i < b.pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(b.pts[i][0] - b.pts[i - 1][0], b.pts[i][1] - b.pts[i - 1][1]));
      this.s = Math.random() * this.cum[this.cum.length - 1];
      const p = this.at(this.s); this.pos.set(p[0], 0, p[1]);
    } else {
      this.pos.set(b.x, 0, b.z); this.yaw = b.yaw;
      this.model.activity = b.activity; this.model.activityBlend = 1;
    }
    this.pos.y = b.kind === 'station' && b.y !== undefined ? b.y : this.ground(this.pos.x, this.pos.z, 50);
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = this.yaw;
  }
  private ground(x: number, z: number, from = 0.5) { return this.world.groundHeight(x, z, (from > 1 ? 200 : this.pos.y), from > 1 ? 400 : 0.6, 0.2).h; }
  private at(s: number): V2 {
    const L = this.cum[this.cum.length - 1];
    s = ((s % L) + L) % L;
    let i = 1; while (i < this.cum.length - 1 && this.cum[i] < s) i++;
    const a = this.pts[i - 1], b = this.pts[i], t = (s - this.cum[i - 1]) / Math.max(1e-6, this.cum[i] - this.cum[i - 1]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  get length() { return this.cum[this.cum.length - 1] ?? 0; }

  update(dt: number, player: THREE.Vector3, detail: boolean) {
    const m = this.model;
    const b = this.def.beh;
    let speed = 0;
    if (this.talking > 0) {
      this.talking -= dt;
      const ty = Math.atan2(player.x - this.pos.x, player.z - this.pos.z);
      this.yaw += angleDiff(this.yaw, ty) * Math.min(1, dt * 5);
      if (b.kind === 'path' || ['none', 'carry', 'potOnHip', 'basketOnHead', 'sell'].includes(b.kind === 'station' ? b.activity : 'none')) m.activity = 'talk';
      if (this.talking <= 0 && b.kind === 'station') m.activity = b.activity;
      if (this.talking <= 0 && b.kind === 'path') m.activity = this.def.walkActivity ?? 'none';
    } else if (b.kind === 'path') {
      if (this.waitT > 0) {
        this.waitT -= dt;
        if (this.waitT <= 0) { m.activity = this.def.walkActivity ?? 'none'; }
      } else {
        // yield if the player is right in front
        const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
        const dx = player.x - this.pos.x, dz = player.z - this.pos.z;
        const dist = Math.hypot(dx, dz);
        const blocked = dist < 1.6 && (dx * fx + dz * fz) > 0.3;
        speed = blocked ? 0 : b.speed;
        const prevS = this.s;
        this.s += speed * dt;
        // scheduled stops
        if (b.stops) for (let i = 0; i < b.stops.length; i++) {
          const st = b.stops[i];
          const L = this.length;
          const a0 = ((prevS % L) + L) % L, a1 = ((this.s % L) + L) % L;
          if (i !== this.stopIdx && ((a0 <= st.at && a1 >= st.at) || (a0 > a1 && (st.at >= a0 || st.at <= a1)))) {
            this.waitT = st.time; this.stopIdx = i; m.activity = st.activity; break;
          }
        }
        const p = this.at(this.s), ahead = this.at(this.s + 1.2);
        this.pos.x = p[0]; this.pos.z = p[1];
        const ty = Math.atan2(ahead[0] - p[0], ahead[1] - p[1]);
        this.yaw += angleDiff(this.yaw, ty) * Math.min(1, dt * 6);
        if (!b.loop && this.s >= this.length - 0.5) this.s = 0;
      }
      this.pos.y = damp(this.pos.y, this.ground(this.pos.x, this.pos.z), 12, dt);
    } else {
      this.yaw += angleDiff(this.yaw, b.yaw) * Math.min(1, dt * 2);
    }
    m.speed = damp(m.speed, speed, 8, dt);
    m.root.position.copy(this.pos);
    m.root.rotation.y = this.yaw;
    m.update(dt, detail);
  }

  talk(): string {
    const line = this.def.lines[this.lineIdx % this.def.lines.length];
    this.lineIdx++;
    this.talking = 6;
    return line;
  }
}

export function npcRoster(v: VillageRefs, hf: { height: (x: number, z: number) => number }): NPCDef[] {
  const terraceY = hf.height(STUPA.x, STUPA.z) + STUPA.terraceH + 0.12;
  const circle = (cx: number, cz: number, r: number, n = 40): V2[] => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.sin(a) * r, cz - Math.cos(a) * r] as V2; });
  const p00 = paddyPlot(1, 1), p01 = paddyPlot(3, 2);
  const houses = v.houses;
  const defs: NPCDef[] = [
    // ---- Monastery ----
    { name: 'Venerable Sumana', role: 'Monk', look: robe(SKIN[1]), beh: { kind: 'path', pts: circle(STUPA.x, STUPA.z, 49), loop: true, speed: 0.75 }, walkActivity: 'pray',
      lines: ['May you be well and happy, traveller.', 'We walk around the stupa keeping it on our right side — an ancient gesture of respect.', 'Within the dome lie sacred relics. Each step of circumambulation is a quiet offering.'] },
    { name: 'Venerable Dhammika', role: 'Monk', look: robe(SKIN[3], 1.66), beh: { kind: 'path', pts: circle(STUPA.x, STUPA.z, 52.5), loop: true, speed: 0.7 }, props: [['bowl', 'bowl', 'handL']], walkActivity: 'potOnHip',
      lines: ['At dawn we walk to the village with our alms bowls. The villagers offer rice, and we offer the teaching.', 'The elephants of the wall carry the terrace on their backs, as the Dhamma carries those who follow it.'] },
    { name: 'Venerable Upatissa', role: 'Elder monk', look: robe(SKIN[0], 1.68), beh: { kind: 'station', x: BODHI.x + 3.2, z: BODHI.z + 3.6, yaw: -Math.PI * 0.75, activity: 'meditate', y: hf.height(BODHI.x, BODHI.z) - 0.2 + 2.05 + 0.02 },
      lines: ['…', 'Breathe in, knowing you breathe in. Breathe out, knowing you breathe out.', 'This tree grew from a branch of the tree of awakening. The nun Sanghamitta carried it across the sea.'] },
    { name: 'Novice Nanda', role: 'Young monk', look: { ...robe(SKIN[4], 1.55) }, beh: { kind: 'station', x: 18, z: -145, yaw: 0.6, activity: 'sweep' }, props: [['broom', 'broom', 'handR']],
      lines: ['Sweeping the sand courtyard is part of our practice. Every grain, every stroke, with attention.', 'The teachers say a clean courtyard is a calm mind.'] },
    { name: 'Venerable Revata', role: 'Monk', look: robe(SKIN[2]), beh: { kind: 'path', pts: smoothPolyline([[-6, -105], [-6, -146], [40, -146], [IMAGE_HOUSE.x - 12, IMAGE_HOUSE.z + 3], [40, -142], [6, -146], [6, -105], [-6, -105]], 6), loop: true, speed: 0.85, stops: [{ at: 140, activity: 'pray', time: 12 }] }, props: [['staff', 'staff', 'handR']],
      lines: ['The image house shelters the Teacher\'s likeness. Many come to sit quietly before it.', 'Look for the moonstone at the foot of each stairway — the craftsmen of Anuradhapura carved them with great care.'] },
    // ---- Village ----
    { name: 'Kumari', role: 'Villager', look: { female: true, skin: SKIN[0], height: 1.58, lower: { color: '#3a5a7a', length: 'ankle', pattern: 'border', accent: '#d8b04a' }, upper: { kind: 'jacket', color: '#e8dcc0', accent: '#a43a28' }, drape: { color: '#a43a28', accent: '#e0c070' }, hair: { style: 'bun', color: '#1a120c' }, gold: true },
      beh: { kind: 'station', x: v.mortarPos.x + 0.8, z: v.mortarPos.z, yaw: -Math.PI / 2, activity: 'pound' }, props: [['pestle', 'pestle', 'handR']],
      lines: ['This paddy came from the fields by the wewa. We pound it to free the rice from its husk.', 'Pounding is easier with a friend — we keep the rhythm together, thud, thud.', 'Mind the mat — the rest of the paddy is drying in the sun.'] },
    { name: 'Anula', role: 'Villager', look: { female: true, skin: SKIN[2], height: 1.6, lower: { color: '#8a2e24', length: 'ankle', pattern: 'border', accent: '#e0c070' }, upper: { kind: 'jacket', color: '#d8c8a0', accent: '#8a2e24' }, drape: { color: '#efe6d2', accent: '#8a2e24' }, hair: { style: 'bun', color: '#140e0a' }, gold: true },
      beh: { kind: 'path', pts: smoothPolyline([[v.wellPos.x + 0.5, v.wellPos.z + 2.2], [-22, 178], [-14, 165], [-20, 150], [-14, 165], [-22, 178], [v.wellPos.x + 0.5, v.wellPos.z + 2.2]], 6), loop: true, speed: 1.0, stops: [{ at: 0.5, activity: 'drawWater', time: 9 }] }, props: [['pot', 'flowers', 'handL']], walkActivity: 'potOnHip',
      lines: ['The well water is cool even in the heat of the dry season.', 'Have you visited the monastery? The great stupa shines white above the trees.', 'My husband works in the fields near the reservoir.'] },
    { name: 'Siva', role: 'Elder', look: { skin: SKIN[3], height: 1.66, lower: { color: '#efe6d2', length: 'shin', pattern: 'border', accent: '#9a5a2a' }, upper: { kind: 'tunic', color: '#efe8da', accent: '#9a5a2a' }, drape: { color: '#e8dcc6', accent: '#9a5a2a' }, hair: { style: 'topknot', color: '#d8d4cc' }, build: 0.95 },
      beh: { kind: 'station', x: houses[0].door.x + Math.sin(houses[0].rot) * 0.2 + Math.cos(houses[0].rot) * 1.8, z: houses[0].door.z + Math.cos(houses[0].rot) * 0.2 - Math.sin(houses[0].rot) * 1.8, yaw: houses[0].rot, activity: 'sit', y: houses[0].pos.y + 0.12 },
      lines: ['Ah, a young traveller! Sit, sit. My knees do not like walking any more.', 'When I was a boy, the king\'s men came to deepen the wewa. Hundreds of us carried baskets of earth to build up the bund.', 'Respect the water, child. Without the wewa there is no rice, and without rice there is no village.'] },
    { name: 'Tissa', role: 'Traveller', look: { skin: SKIN[1], height: 1.74, lower: { color: '#7a6a4a', length: 'knee' }, upper: { kind: 'tunic', color: '#7a5a3a', accent: '#d8b070' }, drape: { color: '#a4653a', accent: '#e0c080' }, hair: { style: 'turban', color: '#1a120c', cloth: '#e6dcc4' }, sandals: true },
      beh: { kind: 'path', pts: smoothPolyline([[-18, 236], [-18, 196], [-12, 150], [-5, 100], [8, 50], [-6, 0], [6, -50], [2, -96], [2, -140], [-2, -96], [6, -50], [-6, 0], [8, 50], [-5, 100], [-12, 150], [-18, 196], [-18, 236]], 6), loop: true, speed: 1.25 }, props: [['staff', 'staff', 'handR']],
      lines: ['I have walked from the port of Mantai. Ships there carry pepper, gems and cloth across the sea.', 'Pilgrims come from all over the island to see the great stupa.', 'The forest path is shady — listen for the koel calling.'] },
    { name: 'Mitta', role: 'Worker', look: { skin: SKIN[4], height: 1.7, lower: { color: '#8a7a5a', length: 'knee' }, upper: { kind: 'vest', color: '#d8ccb0', accent: '#8a6a3a' }, sash: '#5a3a1c', hair: { style: 'topknot', color: '#120c08', cloth: '#c8a060' }, build: 1.1 },
      beh: { kind: 'path', pts: smoothPolyline([[-12, 150], [-50, 135], [MARKET.x + 8, MARKET.z + 4], [-50, 135], [-12, 150], [20, 165], [40, 172], [20, 165], [-12, 150]], 6), loop: true, speed: 1.1, stops: [{ at: 50, activity: 'none', time: 6 }] }, props: [['pingo', 'pingo', 'chest']], walkActivity: 'carry',
      lines: ['Heavy pots today! Water for the potter\'s workshop.', 'The pole balances the load — one pot in front, one behind.'] },
    // ---- Market ----
    ...v.stalls.slice(0, 5).map((s, i): NPCDef => ({
      name: ['Datta', 'Sita', 'Uttara', 'Sumitta', 'Abhaya'][i], role: 'Merchant',
      look: i % 2 ? { female: true, skin: SKIN[(i + 2) % 5], height: 1.6, lower: { color: ['#5a3a6a', '#2f5a5a', '#7a2a2a'][i % 3], length: 'ankle', pattern: 'border', accent: '#d8b04a' }, upper: { kind: 'jacket', color: '#e2d4b4', accent: '#7a2a2a' }, drape: { color: ['#5a3a6a', '#2f5a5a', '#7a2a2a'][(i + 1) % 3], accent: '#d8b04a' }, hair: { style: 'bun', color: '#120c08' }, gold: true }
        : { skin: SKIN[i % 5], height: 1.7, lower: { color: ['#e8dcc4', '#6a4a2a', '#2a3a5a'][i % 3], length: 'shin', pattern: 'border', accent: '#a44a2a' }, upper: { kind: i === 0 ? 'tunic' : 'vest', color: i === 0 ? '#6a2a24' : '#d8c8a8', accent: '#d8b04a' }, drape: i === 0 ? { color: '#c89a5a', accent: '#6a2a24' } : undefined, sash: '#6a3a1c', hair: { style: i === 4 ? 'turban' : 'topknot', color: '#120c08', cloth: '#e0d0b0' }, gold: i === 0, build: 1.08 },
      beh: { kind: 'station', x: s.pos.x, z: s.pos.z, yaw: s.rot, activity: 'sell' },
      lines: ({
        pots: ['Clay pots! For cooking, for water, for storing grain. Fired in our village kiln.', 'Tap it — hear how it rings? A good pot.'],
        coconuts: ['Fresh coconuts from the village gardens. Drink the water, cook with the milk, burn the husk!', 'Every part of the coconut palm is useful — even the fronds make our roofs.'],
        spices: ['Pepper, turmeric, ginger and cardamom. Foreign traders pay well for our pepper.', 'Smell that? Turmeric — it colours the curry like the evening sun.'],
        cloth: ['Cotton cloth, woven and dyed. Indigo, madder red, plain white for the temple.', 'This border was woven by my sister. Fine work, is it not?'],
        bananas: ['Ripe bananas, sweet as honey. And banana leaves to eat from!', 'Take one for your journey — the walk to the reservoir is long.'],
        jaggery: ['Jaggery, made from the sap of the kitul palm. Sweet with a cup of herbal water.'],
      } as Record<string, string[]>)[s.goods] ?? ['Welcome!'],
    })),
    { name: 'Nalini', role: 'Shopper', look: { female: true, skin: SKIN[1], height: 1.57, lower: { color: '#a46a2a', length: 'ankle', pattern: 'border', accent: '#4a2a1a' }, upper: { kind: 'jacket', color: '#efe6d2', accent: '#a46a2a' }, drape: { color: '#c8862a', accent: '#5a2a1a' }, hair: { style: 'bun', color: '#140e0a' } },
      beh: { kind: 'path', pts: Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [MARKET.x + Math.cos(a) * 8.5, MARKET.z + Math.sin(a) * 8.5] as V2; }), loop: true, speed: 0.8, stops: [{ at: 8, activity: 'talk', time: 6 }, { at: 30, activity: 'talk', time: 7 }] }, props: [['basket', 'basket', 'handR']], walkActivity: 'basketOnHead',
      lines: ['I need turmeric and a new pot. My old one cracked in the fire.', 'The market is busiest in the cool of the evening.'] },
    // ---- Paddy fields ----
    { name: 'Bandula', role: 'Farmer', look: { skin: SKIN[3], height: 1.72, lower: { color: '#e0d6c0', length: 'knee' }, upper: { kind: 'vest', color: '#cfc2a2', accent: '#7a5a3a' }, hair: { style: 'topknot', color: '#100a06', cloth: '#e8e0cc' }, build: 1.05 },
      beh: { kind: 'station', x: p00.cx - 3, z: p00.cz + 2, yaw: 0.8, activity: 'plant', y: p00.h - 0.25 },
      lines: ['Transplanting seedlings is back-breaking work, but look how green they grow!', 'The water comes down the canal from the wewa. When the gate is open, the fields drink.'] },
    { name: 'Menika', role: 'Farmer', look: { female: true, skin: SKIN[4], height: 1.56, lower: { color: '#5a4a3a', length: 'shin' }, upper: { kind: 'jacket', color: '#d8ccb0', accent: '#6a4a2a' }, hair: { style: 'bun', color: '#140e0a' } },
      beh: { kind: 'station', x: p01.cx + 4, z: p01.cz - 3, yaw: -2.2, activity: 'plant', y: p01.h - 0.25 },
      lines: ['We sing while we plant — it makes the work go faster.', 'This field will be golden by the next full moon.'] },
    { name: 'Gamini', role: 'Farmer', look: { skin: SKIN[0], height: 1.75, lower: { color: '#cfc4a8', length: 'knee' }, upper: { kind: 'tunic', color: '#e8dcc6', accent: '#7a4a2a' }, hair: { style: 'topknot', color: '#100a06' } },
      beh: { kind: 'path', pts: smoothPolyline([[paddyPlot(0, 0).x0 + 0.1, 104], [paddyPlot(0, 0).x0 + 0.1, 210], [paddyPlot(2, 0).x0, 210], [paddyPlot(2, 0).x0, 104]], 2).concat([[paddyPlot(0, 0).x0 + 0.1, 104]]), loop: true, speed: 0.9, stops: [{ at: 60, activity: 'none', time: 8 }] },
      lines: ['Walk along the niyara — the ridges — or you will sink to your knees in mud!', 'Watch out for elephants near the reservoir at dusk. They love young rice.'] },
  ].filter((d): d is NPCDef => !!d && typeof d === 'object');
  return defs;
}
