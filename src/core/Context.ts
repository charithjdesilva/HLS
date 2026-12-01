import * as THREE from 'three';
import { StaticBatcher } from '../world/architecture/Kit';
import { CollisionWorld } from '../physics/Collision';
import { Exclusions } from '../world/Biomes';
import { Heightfield } from '../world/Heightfield';

export interface Interactable {
  id: string;
  pos: THREE.Vector3;
  radius: number;
  prompt: string | (() => string);
  action: () => void;
  enabled?: () => boolean;
  facing?: boolean; // require player to roughly face it
}

export interface SoundEmitter { kind: 'water' | 'stream' | 'market' | 'village' | 'monastery' | 'fire'; pos: THREE.Vector3; radius: number; gain: number; }

export interface BuildContext {
  scene: THREE.Scene;
  group: THREE.Group;
  batch: StaticBatcher;
  world: CollisionWorld;
  excl: Exclusions;
  hf: Heightfield;
  interact: (i: Interactable) => void;
  updaters: ((dt: number, t: number) => void)[];
  sounds: SoundEmitter[];
  showLore: (id: string) => void;
  toast: (msg: string) => void;
  lights: THREE.PointLight[];
}
