// Unified input: keyboard + mouse (pointer lock) on desktop, virtual joystick +
// touch-drag camera + buttons on touch devices. Supports multi-touch.
export class Input {
  moveX = 0; moveY = 0;          // -1..1 (x = right, y = forward)
  lookDX = 0; lookDY = 0;        // accumulated pixels this frame
  run = false;
  jumpPressed = false;
  interactPressed = false;
  pausePressed = false;
  cameraTogglePressed = false;
  mapPressed = false;
  enabled = false;
  touchMode = false;
  sensitivity = 1;
  invertY = false;
  private keys = new Set<string>();
  private runToggle = false;
  private joyId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  joyEl?: HTMLElement; joyKnob?: HTMLElement;

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat && (e.code === 'Space' || e.code === 'KeyE')) return;
      this.keys.add(e.code);
      if (!this.enabled && e.code !== 'Escape') return;
      if (e.code === 'Space') { this.jumpPressed = true; e.preventDefault(); }
      if (e.code === 'KeyE' || e.code === 'KeyF') this.interactPressed = true;
      if (e.code === 'Escape' || e.code === 'KeyP') this.pausePressed = true;
      if (e.code === 'KeyV') this.cameraTogglePressed = true;
      if (e.code === 'KeyM') this.mapPressed = true;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled || this.touchMode) return;
      if (document.pointerLockElement === this.canvas) { this.lookDX += e.movementX; this.lookDY += e.movementY; }
    });
    canvas.addEventListener('click', () => { if (this.enabled && !this.touchMode) this.requestLock(); });
  }

  requestLock() {
    try { const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* ignore */ }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  get locked() { return document.pointerLockElement === this.canvas; }

  setupTouch(root: HTMLElement) {
    this.touchMode = true;
    const joy = root.querySelector('#joy') as HTMLElement, knob = root.querySelector('#joy-knob') as HTMLElement;
    const lookZone = root.querySelector('#look-zone') as HTMLElement;
    this.joyEl = joy; this.joyKnob = knob;
    const joyZone = root.querySelector('#joy-zone') as HTMLElement;
    const R = 56;
    joyZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.joyId !== null) return;
      const t = e.changedTouches[0];
      this.joyId = t.identifier; this.joyOrigin = { x: t.clientX, y: t.clientY };
      joy.style.left = `${t.clientX}px`; joy.style.top = `${t.clientY}px`; joy.classList.add('active');
    }, { passive: false });
    const joyMove = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.joyId) continue;
        let dx = t.clientX - this.joyOrigin.x, dy = t.clientY - this.joyOrigin.y;
        const d = Math.hypot(dx, dy);
        if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.moveX = dx / R; this.moveY = -dy / R;
        const mag = Math.hypot(this.moveX, this.moveY);
        if (mag < 0.12) { this.moveX = 0; this.moveY = 0; }
        if (mag > 0.97 && this.runToggle === false) this.autoRun = true; else if (mag < 0.85) this.autoRun = false;
        e.preventDefault();
      }
    };
    const joyEnd = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) if (t.identifier === this.joyId) {
        this.joyId = null; this.moveX = this.moveY = 0; this.autoRun = false;
        knob.style.transform = ''; joy.classList.remove('active');
        joy.style.left = ''; joy.style.top = '';
      }
    };
    joyZone.addEventListener('touchmove', joyMove, { passive: false });
    joyZone.addEventListener('touchend', joyEnd); joyZone.addEventListener('touchcancel', joyEnd);

    lookZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.lookId !== null) return;
      const t = e.changedTouches[0]; this.lookId = t.identifier; this.lookLast = { x: t.clientX, y: t.clientY };
    }, { passive: false });
    lookZone.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) if (t.identifier === this.lookId) {
        this.lookDX += (t.clientX - this.lookLast.x) * 1.6; this.lookDY += (t.clientY - this.lookLast.y) * 1.6;
        this.lookLast = { x: t.clientX, y: t.clientY };
      }
      e.preventDefault();
    }, { passive: false });
    const lookEnd = (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) if (t.identifier === this.lookId) this.lookId = null; };
    lookZone.addEventListener('touchend', lookEnd); lookZone.addEventListener('touchcancel', lookEnd);

    const btn = (id: string, down: () => void, up?: () => void) => {
      const el = root.querySelector(id) as HTMLElement | null; if (!el) return;
      el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('pressed'); down(); }, { passive: false });
      const end = (e: Event) => { e.preventDefault(); el.classList.remove('pressed'); up?.(); };
      el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
    };
    btn('#btn-jump', () => (this.jumpPressed = true));
    btn('#btn-act', () => (this.interactPressed = true));
    btn('#btn-run', () => { this.runToggle = !this.runToggle; (root.querySelector('#btn-run') as HTMLElement).classList.toggle('on', this.runToggle); });
    btn('#btn-pause', () => (this.pausePressed = true));
    btn('#btn-cam', () => (this.cameraTogglePressed = true));
    btn('#btn-map', () => (this.mapPressed = true));
  }
  private autoRun = false;

  /** Called once per frame before game logic. */
  poll() {
    if (!this.touchMode) {
      const k = this.keys;
      let x = 0, y = 0;
      if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
      const l = Math.hypot(x, y) || 1;
      this.moveX = x / l; this.moveY = y / l;
      this.run = k.has('ShiftLeft') || k.has('ShiftRight');
    } else {
      this.run = this.runToggle || this.autoRun;
    }
  }
  consumeLook(): [number, number] {
    const r: [number, number] = [this.lookDX * this.sensitivity, this.lookDY * this.sensitivity * (this.invertY ? -1 : 1)];
    this.lookDX = this.lookDY = 0;
    return r;
  }
  endFrame() { this.jumpPressed = false; this.interactPressed = false; this.pausePressed = false; this.cameraTogglePressed = false; this.mapPressed = false; }
  clear() { this.keys.clear(); this.moveX = this.moveY = 0; this.lookDX = this.lookDY = 0; this.endFrame(); }
}
