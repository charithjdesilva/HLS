// Smooth, collision-aware third-person camera with optional first-person mode.
import * as THREE from 'three';
import { CollisionWorld } from '../physics/Collision';
import { clamp, damp, angleLerp } from '../core/noise';

export class CameraRig {
  yaw = 0; pitch = -0.12;
  distance = 4.4;
  firstPerson = false;
  private curDist = 4.4;
  private target = new THREE.Vector3();
  private fpBlend = 0;
  shake = 0;
  autoFollow = true;
  private idleLook = 0;

  constructor(public camera: THREE.PerspectiveCamera, private world: CollisionWorld) {}

  snap(focus: THREE.Vector3, yaw: number) {
    this.yaw = yaw + Math.PI; this.pitch = -0.12;
    this.target.copy(focus).add(new THREE.Vector3(0, 1.55, 0));
    this.curDist = this.distance;
  }

  update(dt: number, look: [number, number], focus: THREE.Vector3, playerYaw: number, moving: boolean, swimming: boolean) {
    const sens = 0.0032;
    this.yaw -= look[0] * sens;
    this.pitch -= look[1] * sens;
    this.pitch = clamp(this.pitch, this.firstPerson ? -1.3 : -1.15, this.firstPerson ? 1.3 : 0.75);
    if (Math.abs(look[0]) + Math.abs(look[1]) > 0.5) this.idleLook = 0; else this.idleLook += dt;
    // Gentle auto-align behind the player while walking and not steering the camera
    if (this.autoFollow && moving && this.idleLook > 1.6 && !this.firstPerson) {
      this.yaw = angleLerp(this.yaw, playerYaw + Math.PI, 1 - Math.exp(-0.6 * dt));
    }
    this.fpBlend = damp(this.fpBlend, this.firstPerson ? 1 : 0, 8, dt);

    const headY = swimming ? 0.55 : 1.55;
    const desiredTarget = focus.clone().add(new THREE.Vector3(0, headY, 0));
    this.target.x = damp(this.target.x, desiredTarget.x, 18, dt);
    this.target.z = damp(this.target.z, desiredTarget.z, 18, dt);
    this.target.y = damp(this.target.y, desiredTarget.y, 10, dt);

    const dist = THREE.MathUtils.lerp(this.distance, 0.01, this.fpBlend);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    // camera offset from target (behind = +dir of yaw)
    const off = new THREE.Vector3(Math.sin(this.yaw) * cp, -sp, Math.cos(this.yaw) * cp);
    // shoulder offset for a cinematic framing
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const shoulder = 0.35 * (1 - this.fpBlend);
    const pivot = this.target.clone().addScaledVector(right, shoulder);
    if (this.fpBlend > 0.5) {
      pivot.copy(this.target).add(new THREE.Vector3(-Math.sin(playerYaw) * -0.12, 0.1, -Math.cos(playerYaw) * -0.12));
    }
    // Collision
    const want = pivot.clone().addScaledVector(off, dist);
    const f = this.world.raycast(this.target.x, this.target.y, this.target.z, want.x, want.y, want.z, 0.3);
    const allowed = Math.max(0.6, dist * f - 0.1);
    this.curDist = allowed < this.curDist ? allowed : damp(this.curDist, allowed, 3, dt);
    if (dist < 0.1) this.curDist = dist;
    const camPos = pivot.clone().addScaledVector(off, this.curDist);
    // keep above terrain
    const gh = this.world.hf.height(camPos.x, camPos.z) + 0.35;
    if (camPos.y < gh) camPos.y = gh;
    this.camera.position.copy(camPos);
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.05;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.05;
      this.shake = Math.max(0, this.shake - dt * 4);
    }
    const lookAt = pivot.clone().addScaledVector(off, -10);
    this.camera.lookAt(lookAt);
  }

  get forwardYaw() { return this.yaw; }
}
