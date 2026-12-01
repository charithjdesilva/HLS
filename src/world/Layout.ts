// Central definition of the demo region's geography. All world systems read
// positions from here so that terrain, architecture, paths, NPCs and audio stay
// consistent with each other. +X = east, -Z = north.
import { smoothPolyline, V2 } from '../core/noise';

export const WORLD_SIZE = 1400;          // terrain edge length in metres
export const PLAY_RADIUS = 520;          // soft exploration boundary

export const SPAWN = { x: -18, z: 196, yaw: Math.PI }; // facing north towards the stupa

export const RESERVOIR = { x: 300, z: -40, rx: 140, rz: 105, level: 5.6 };
export const BUND_ARC = { from: 1.85, to: 4.05 }; // radians around the ellipse (west/south-west side)

export const VILLAGE = { x: -30, z: 170, r: 95, h: 4.6 };
export const MARKET = { x: -92, z: 118, r: 26 };
export const MONASTERY = { x: 0, z: -205, r: 165, h: 6.2 };
export const STUPA = { x: 0, z: -215, terrace: 118, terraceH: 3.0, baseR: 40, domeR: 35 };
export const BODHI = { x: -105, z: -140 };
export const IMAGE_HOUSE = { x: 92, z: -150 };
export const CHAPTER_HOUSE = { x: -105, z: -275 };
export const POND = { x: 110, z: -285, w: 34, d: 22, depth: 3.2 };
export const KUTIS: V2[] = [[-160, -205], [-168, -240], [-150, -170]];
export const ROYAL_GARDEN = { x: 150, z: -150, r: 38, h: 6.6 };
export const HILL_STUPA = { x: -330, z: -110, h: 34 };   // small stupa on a rocky hill to the west

export const PADDY = { x0: 40, x1: 214, z0: 104, z1: 252, cols: 5, rows: 5, topH: 3.9 };
export const SLUICE = { x: 157, z: 2 };

export function paddyPlot(c: number, r: number) {
  const w = (PADDY.x1 - PADDY.x0) / PADDY.cols;
  const d = (PADDY.z1 - PADDY.z0) / PADDY.rows;
  const x0 = PADDY.x0 + c * w, z0 = PADDY.z0 + r * d;
  return { x0, z0, x1: x0 + w, z1: z0 + d, cx: x0 + w / 2, cz: z0 + d / 2, w, d, h: PADDY.topH - c * 0.24 - r * 0.16 };
}

// Main dirt / stone roads.
export interface PathDef { pts: V2[]; width: number; kind: 'dirt' | 'stone' | 'sand'; }

export const PATHS: PathDef[] = [
  // Village south edge -> through forest -> monastery gate
  { pts: smoothPolyline([[-18, 240], [-18, 196], [-12, 150], [-5, 100], [8, 50], [-6, 0], [6, -50], [0, -96]], 10), width: 5, kind: 'dirt' },
  // Monastery stone processional way gate -> stupa steps
  { pts: [[0, -96], [0, -151]], width: 7, kind: 'stone' },
  // Village -> market
  { pts: smoothPolyline([[-12, 150], [-50, 135], [-92, 118]], 8), width: 4, kind: 'dirt' },
  // Village -> paddy fields (east) along the bund
  { pts: smoothPolyline([[-12, 160], [20, 165], [42, 175]], 8), width: 3.6, kind: 'dirt' },
  // Paddy -> reservoir bund / sluice
  { pts: smoothPolyline([[42, 96], [80, 86], [132, 62], [142, 30], [152, 6]], 8), width: 3.4, kind: 'dirt' },
  // Forest path fork -> paddy north edge
  { pts: smoothPolyline([[8, 50], [40, 72], [42, 100]], 8), width: 3.2, kind: 'dirt' },
  // Monastery -> royal garden -> reservoir shore
  { pts: smoothPolyline([[45, -140], [90, -118], [124, -138], [150, -150]], 8), width: 3.6, kind: 'dirt' },
  // Monastery inner stone walks
  { pts: [[-62, -150], [-90, -142]], width: 3.2, kind: 'stone' },
  { pts: [[50, -150], [80, -150]], width: 3.2, kind: 'stone' },
  { pts: [[-50, -265], [-80, -272]], width: 3.2, kind: 'stone' },
  { pts: [[52, -268], [90, -280]], width: 3.2, kind: 'stone' },
  // Monastery -> western forest -> hill stupa
  { pts: smoothPolyline([[-62, -150], [-130, -160], [-200, -150], [-260, -128], [-300, -112]], 8), width: 3.2, kind: 'dirt' },
  // Market -> western forest loop
  { pts: smoothPolyline([[-92, 118], [-150, 96], [-215, 92], [-262, 40], [-250, -30], [-215, -90], [-200, -150]], 10), width: 3, kind: 'dirt' },
];

// Stream from the western hills, under the forest path, out to the south-east.
export const STREAM: V2[] = smoothPolyline([
  [-560, -250], [-470, -190], [-400, -130], [-320, -40], [-240, 40], [-188, 112],
  [-176, 200], [-150, 300], [-110, 420], [-70, 560],
], 12);
export const STREAM_BED_START = 22;  // bed height at western source
export const STREAM_BED_END = 0.6;

// Irrigation canal from the sluice to the top edge of the paddy fields.
export const CANAL: V2[] = smoothPolyline([[129, 12], [121, 48], [112, 78], [100, 96], [70, 100], [42, 102]], 8);
export const CANAL_LEVEL_START = 5.0;
export const CANAL_LEVEL_END = 4.05;

export interface Region { name: string; x: number; z: number; r: number; priority: number; }
export const REGIONS: Region[] = [
  { name: 'Maha Thupa', x: STUPA.x, z: STUPA.z, r: 82, priority: 5 },
  { name: 'Bodhi Tree Shrine', x: BODHI.x, z: BODHI.z, r: 28, priority: 6 },
  { name: 'Image House', x: IMAGE_HOUSE.x, z: IMAGE_HOUSE.z, r: 24, priority: 6 },
  { name: 'Uposatha Hall', x: CHAPTER_HOUSE.x, z: CHAPTER_HOUSE.z, r: 30, priority: 6 },
  { name: 'Twin Stone Pond', x: POND.x, z: POND.z, r: 30, priority: 6 },
  { name: 'Forest Hermitage', x: -158, z: -205, r: 40, priority: 6 },
  { name: 'Abhaya Vihara Monastery', x: MONASTERY.x, z: MONASTERY.z, r: 160, priority: 3 },
  { name: 'Royal Pleasure Garden', x: ROYAL_GARDEN.x, z: ROYAL_GARDEN.z, r: 42, priority: 6 },
  { name: 'Tisa Wewa Reservoir', x: RESERVOIR.x, z: RESERVOIR.z, r: 170, priority: 2 },
  { name: 'Bisokotuwa Sluice', x: SLUICE.x, z: SLUICE.z, r: 18, priority: 7 },
  { name: 'Village Market', x: MARKET.x, z: MARKET.z, r: 30, priority: 6 },
  { name: 'Irrigation Canal', x: 118, z: 55, r: 34, priority: 4 },
  { name: 'Forest Stream', x: -230, z: 60, r: 45, priority: 4 },
  { name: 'Kumbukgama Village', x: VILLAGE.x, z: VILLAGE.z, r: 100, priority: 3 },
  { name: 'Paddy Fields', x: 127, z: 178, r: 105, priority: 3 },
  { name: 'Hill Shrine', x: HILL_STUPA.x, z: HILL_STUPA.z, r: 50, priority: 5 },
  { name: 'Forest Path', x: 0, z: 0, r: 110, priority: 1 },
  { name: 'Western Forest', x: -260, z: 0, r: 260, priority: 1 },
];
