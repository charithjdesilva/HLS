// Third-person kinematic character controller with acceleration, gravity,
// jumping, step-up, slope limits, wading/swimming and footstep events.
import * as THREE from 'three';
import { CharacterModel } from './Character';
import { CollisionWorld } from '../physics/Collision';
import { Input } from '../input/Input';
import { clamp, damp, angleDiff } from '../core/noise';
import { Surface } from '../world/Heightfield';
import { PLAY_RADIUS } from '../world/Layout';

export class Player {
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;                 // facing
  grounded = true;
  model: CharacterModel;
  radius = 0.32;
  height = 1.75;
  step = 0.42;
  walkSpeed = 2.0;
  runSpeed = 5.6;
  jumpSpeed = 5.0;
  gravity = 15;
  swimming = false;
  waterDepth = 0;
  surface: Surface = 'grass';
  onFootstep?: (surface: Surface, run: boolean) => void;
  onLand?: (surface: Surface, strength: number) => void;
  onJump?: () => void;
  onBoundary?: () => void;
  private lastFootPhase = 0;
  private coyote = 0;
  private jumpBuffer = 0;
  private fallStart = 0;
  locked = false;          // during dialogues / info panels

  constructor(public world: CollisionWorld, model: CharacterModel) {
    this.model = model;
  }

  spawn(x: number, z: number, yaw: number) {
    this.pos.set(x, this.world.hf.height(x, z) + 0.05, z);
    const g = this.world.groundHeight(x, z, this.pos.y + 20, 40, this.radius);
    this.pos.y = g.h;
    this.vel.set(0, 0, 0); this.yaw = yaw; this.grounded = true;
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = yaw;
  }

  update(dt: number, input: Input, camYaw: number) {
    // Desired move direction relative to camera
    let mx = input.moveX, my = input.moveY;
    if (this.locked) { mx = 0; my = 0; }
    const mag = Math.min(1, Math.hypot(mx, my));
    const fwdX = -Math.sin(camYaw), fwdZ = -Math.cos(camYaw);   // camera forward on ground
    const rightX = Math.cos(camYaw), rightZ = -Math.sin(camYaw);
    let dx = fwdX * my + rightX * mx, dz = fwdZ * my + rightZ * mx;
    const dl = Math.hypot(dx, dz); if (dl > 0) { dx /= dl; dz /= dl; }

    const running = input.run && !this.swimming;
    let maxSpeed = (running ? this.runSpeed : this.walkSpeed) * (input.touchMode && !running ? Math.max(0.35, mag) : mag > 0 ? 1 : 0);
    if (this.swimming) maxSpeed = 1.6 * mag;
    else if (this.waterDepth > 0.35) maxSpeed *= 0.6;          // wading
    if (this.surface === 'mud') maxSpeed *= 0.8;

    // Acceleration / deceleration (less control in the air)
    const accel = this.grounded || this.swimming ? (mag > 0 ? 14 : 10) : 3;
    const tvx = dx * maxSpeed, tvz = dz * maxSpeed;
    this.vel.x = damp(this.vel.x, tvx, accel, dt);
    this.vel.z = damp(this.vel.z, tvz, accel, dt);

    // Facing: turn towards movement
    const hs = Math.hypot(this.vel.x, this.vel.z);
    let turnRate = 0;
    if (hs > 0.2 && mag > 0.05) {
      const targetYaw = Math.atan2(dx, dz);
      const d = angleDiff(this.yaw, targetYaw);
      const step = clamp(d, -10 * dt, 10 * dt) * (this.grounded ? 1 : 0.5);
      const before = this.yaw;
      this.yaw += d * (1 - Math.exp(-(this.grounded ? 11 : 4) * dt));
      turnRate = (this.yaw - before) / Math.max(dt, 1e-4);
      void step;
    }

    // Jump (with coyote time + input buffering)
    this.coyote = this.grounded ? 0.12 : Math.max(0, this.coyote - dt);
    this.jumpBuffer = input.jumpPressed && !this.locked ? 0.15 : Math.max(0, this.jumpBuffer - dt);
    if (this.jumpBuffer > 0 && this.coyote > 0 && !this.swimming) {
      this.vel.y = this.jumpSpeed; this.grounded = false; this.coyote = 0; this.jumpBuffer = 0;
      this.fallStart = this.pos.y;
      this.onJump?.();
    }

    // Integrate horizontal with collision
    const prevX = this.pos.x, prevZ = this.pos.z;
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    // Slope limit on terrain: refuse steep climbs
    const hf = this.world.hf;
    const h0 = hf.height(prevX, prevZ), h1 = hf.height(nx, nz);
    const run = Math.hypot(nx - prevX, nz - prevZ);
    let okX = nx, okZ = nz;
    if (run > 1e-4 && (h1 - h0) / run > 1.1 && this.pos.y < h1 - 0.05) { okX = prevX; okZ = prevZ; this.vel.x *= 0.3; this.vel.z *= 0.3; }
    this.pos.x = okX; this.pos.z = okZ;
    this.world.resolve(this.pos, this.radius, this.height, this.grounded ? this.step : 0.15);

    // Soft world boundary
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > PLAY_RADIUS) {
      const k = PLAY_RADIUS / r; this.pos.x *= k; this.pos.z *= k; this.onBoundary?.();
    }

    // Vertical
    const g = this.world.groundHeight(this.pos.x, this.pos.z, this.pos.y, this.grounded ? this.step : 0.12, this.radius);
    const water = hf.waterLevel(this.pos.x, this.pos.z);
    const groundY = g.h;
    this.waterDepth = Math.max(0, water - groundY);
    const swimY = water - 1.25;
    this.swimming = this.waterDepth > 1.3;

    if (this.swimming) {
      this.vel.y = damp(this.vel.y, 0, 4, dt);
      this.pos.y = damp(this.pos.y, swimY, 5, dt);
      if (this.pos.y < groundY) this.pos.y = groundY;
      this.grounded = false;
    } else {
      this.vel.y -= this.gravity * dt;
      this.pos.y += this.vel.y * dt;
      const ceil = this.world.ceiling(this.pos.x, this.pos.z, this.pos.y + 0.5, this.radius);
      if (this.pos.y + this.height > ceil) { this.pos.y = ceil - this.height; if (this.vel.y > 0) this.vel.y = 0; }
      const wasGrounded = this.grounded;
      if (this.pos.y <= groundY + (wasGrounded ? 0.25 : 0) && this.vel.y <= 0.01) {
        // snap to ground (follows slopes / step-down)
        if (!wasGrounded) {
          const fall = Math.max(0, this.fallStart - groundY);
          const impact = clamp(-this.vel.y / 9 + fall * 0.04, 0, 1);
          this.model.landImpulse = Math.max(this.model.landImpulse, impact);
          this.onLand?.(this.surface, impact);
        }
        this.pos.y = groundY; this.vel.y = 0; this.grounded = true;
      } else {
        if (wasGrounded) this.fallStart = this.pos.y;
        this.grounded = false;
        this.fallStart = Math.max(this.fallStart, this.pos.y);
      }
    }
    if (g.collider?.surface) this.surface = g.collider.surface === 'wood' ? 'wood' : g.collider.surface === 'stone' ? 'stone' : 'dirt';
    else this.surface = this.waterDepth > 0.08 ? 'water' : hf.surfaceAt(this.pos.x, this.pos.z);

    // Animate model
    const m = this.model;
    const actual = Math.hypot(this.pos.x - prevX, this.pos.z - prevZ) / Math.max(dt, 1e-4);
    m.speed = damp(m.speed, Math.min(actual, hs + 0.2), 12, dt);
    m.airborne = !this.grounded && !this.swimming;
    m.swimming = this.swimming;
    m.vy = this.vel.y;
    m.turnRate = turnRate;
    m.root.position.copy(this.pos);
    if (this.swimming) m.root.position.y += 0.0;
    m.root.rotation.y = this.yaw;

    // Footsteps from animation phase (two per cycle)
    if (this.grounded && m.speed > 0.4) {
      const fp = Math.floor(m.phase / Math.PI);
      if (fp !== this.lastFootPhase) { this.lastFootPhase = fp; this.onFootstep?.(this.surface, m.runBlend > 0.5); }
    }
  }
}
