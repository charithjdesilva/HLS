// Game orchestrator: renderer, world construction, game states, interaction,
// HUD updates, adaptive quality and the main loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Heightfield } from '../world/Heightfield';
import { Terrain } from '../world/Terrain';
import { SkySystem, TIME_PRESETS } from '../world/Sky';
import { WaterSystem } from '../world/Water';
import { Vegetation, GrassField, buildGrassMask, windUniforms, LOD } from '../world/Vegetation';
import { Exclusions, forestDensity } from '../world/Biomes';
import { AmbientParticles } from '../world/Particles';
import { CollisionWorld } from '../physics/Collision';
import { StaticBatcher, mergeStatic } from '../world/architecture/Kit';
import { buildMonastery } from '../world/architecture/Monastery';
import { buildVillage, VillageRefs } from '../world/architecture/Village';
import { buildLandscape } from '../world/architecture/Landscape';
import { CharacterModel } from '../player/Character';
import { setAnatomyQuality } from '../player/Anatomy';
import { Player } from '../player/Player';
import { CameraRig } from '../player/CameraRig';
import { Input } from '../input/Input';
import { NPC, npcRoster } from '../npc/NPCs';
import { Wildlife } from '../npc/Wildlife';
import { AudioEngine } from '../audio/AudioEngine';
import { UI, Settings, loadSettings, saveSettings } from '../ui/UI';
import { PRESETS, QualitySettings, detectQuality, isTouchDevice } from './Quality';
import { setTextureSize, setMaxAnisotropy } from '../render/textures';
import { BuildContext, Interactable, SoundEmitter } from './Context';
import { REGIONS, SPAWN, STUPA, RESERVOIR, VILLAGE, HILL_STUPA, MONASTERY, PADDY, MARKET, BODHI, POND, ROYAL_GARDEN, PATHS, STREAM, CANAL } from '../world/Layout';
import { LOADING_TIPS } from '../data/lore';
import { clamp, damp, smoothstep } from './noise';

type Mode = 'loading' | 'menu' | 'play' | 'paused';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uWarm: { value: 0.5 }, uVignette: { value: 0.32 }, uSat: { value: 1.08 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uWarm; uniform float uVignette; uniform float uSat; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299,0.587,0.114));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      // filmic split-tone: warm highlights, cool-teal shadows (anime sky look)
      c.rgb += vec3(0.045,0.022,-0.025) * uWarm * smoothstep(0.15, 1.1, l);
      c.rgb += vec3(-0.008,0.004,0.016) * (1.0 - smoothstep(0.0, 0.35, l));
      vec2 d = vUv - 0.5; c.rgb *= 1.0 - dot(d,d) * uVignette * 1.6;
      gl_FragColor = c;
    }`,
};

export class Game {
  renderer!: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(62, 1, 0.15, 2400);
  composer?: EffectComposer;
  bloom?: UnrealBloomPass;
  grade?: ShaderPass;
  hf = new Heightfield();
  sky!: SkySystem;
  water!: WaterSystem;
  terrain!: Terrain;
  veg!: Vegetation;
  grass?: GrassField;
  particles?: AmbientParticles;
  world!: CollisionWorld;
  player!: Player;
  cam!: CameraRig;
  input!: Input;
  npcs: NPC[] = [];
  wildlife!: Wildlife;
  audio = new AudioEngine();
  ui: UI;
  settings: Settings;
  q: QualitySettings;
  mode: Mode = 'loading';
  interactables: Interactable[] = [];
  updaters: ((dt: number, t: number) => void)[] = [];
  sounds: SoundEmitter[] = [];
  lights: THREE.PointLight[] = [];
  village!: VillageRefs;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private currentRegion = '';
  private regionTimer = 0;
  private activeInteract: Interactable | null = null;
  private activeNpc: NPC | null = null;
  private infoOpen = false;
  private dialogNpc: NPC | null = null;
  private dialogCamYaw = 0;
  private mapOpen = false;
  private mapBase?: HTMLCanvasElement;
  private markers: THREE.Sprite[] = [];
  private fpsAcc = 0; private fpsFrames = 0; private fpsShown = 60;
  private perfScale = 1;
  private touch = isTouchDevice();
  private menuT = 0;
  private boundaryMsgT = 0;
  private rotateDismissed = false;

  constructor(private canvas: HTMLCanvasElement) {
    // WebGL2 availability check before anything else
    const test = document.createElement('canvas').getContext('webgl2');
    const level = detectQuality(test);
    this.settings = loadSettings(level);
    this.q = { ...PRESETS[this.settings.quality] };
    this.ui = new UI(this.settings);
    if (!test) throw new Error('This game needs WebGL 2, which your browser or device does not support. Try an up-to-date Chrome, Edge, Firefox or Safari.');
  }

  private frame() { return new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0))); }

  async init() {
    const ui = this.ui;
    let tip = 0; ui.tip(LOADING_TIPS[0]);
    const tipTimer = setInterval(() => { tip = (tip + 1) % LOADING_TIPS.length; ui.tip(LOADING_TIPS[tip]); }, 4000);
    const step = async (p: number, t: string) => { ui.loading(p, t); await this.frame(); };
    try {
      await step(0.02, 'Waking the renderer…');
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.q.bloom, powerPreference: 'high-performance', stencil: false });
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.05;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      setTextureSize(this.q.textureSize);
      setMaxAnisotropy(Math.min(this.q.level === 'low' ? 2 : 8, this.renderer.capabilities.getMaxAnisotropy()));
      this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ui.fatal('The graphics context was lost (the device may be low on memory). Please reload the page, and try the Low quality preset.'); });

      await step(0.06, 'Raising the land…');
      this.hf.build();
      await step(0.2, 'Lighting the sky…');
      this.sky = new SkySystem(this.scene);
      this.applyShadowSetting();
      this.sky.setHour(TIME_PRESETS[this.settings.timeOfDay] ?? TIME_PRESETS['Golden Hour']);
      this.sky.timeFlow = this.settings.timeFlow;
      await step(0.26, 'Painting the ground…');
      this.terrain = new Terrain(this.hf, this.q.terrainStep, forestDensity);
      this.scene.add(this.terrain.group);
      this.world = new CollisionWorld(this.hf);
      this.water = new WaterSystem(this.sky, this.hf, this.terrain.heightTex);
      this.scene.add(this.water.group);

      await step(0.36, 'Building the monastery…');
      const excl = new Exclusions();
      const group = new THREE.Group(); this.scene.add(group);
      const batch = new StaticBatcher(this.world, excl, this.hf);
      const ctx: BuildContext = {
        scene: this.scene, group, batch, world: this.world, excl, hf: this.hf,
        interact: (i) => this.interactables.push(i), updaters: this.updaters, sounds: this.sounds,
        showLore: (id) => this.openLore(id), toast: (m) => this.ui.toast(m), lights: this.lights,
      };
      for (const p of PATHS) for (let i = 0; i < p.pts.length; i += 2) excl.circle(p.pts[i][0], p.pts[i][1], p.width * 0.7);
      buildMonastery(ctx);
      await step(0.46, 'Settling the village…');
      this.village = buildVillage(ctx);
      await step(0.54, 'Filling the reservoir…');
      buildLandscape(ctx, this.water);
      batch.build(group);
      mergeStatic(group);
      // keep vegetation off the channel water
      for (let i = 0; i < CANAL.length; i += 2) excl.circle(CANAL[i][0], CANAL[i][1], 5.5);

      await step(0.62, 'Growing the forest…');
      this.veg = new Vegetation(this.hf, this.world, excl, this.q.vegetation);
      this.veg.renderer = this.renderer; this.veg.impostorRes = this.q.level === 'low' ? 128 : 256;
      this.veg.buildBodhi(BODHI.x, BODHI.z, this.hf.height(BODHI.x, BODHI.z) - 0.2 + 2.05);
      LOD.dist = this.q.level === 'low' ? 50 : this.q.level === 'medium' ? 75 : 110;
      this.veg.build(this.q.level === 'low' ? 0.6 : 1, this.q.level === 'low' ? 1 : this.q.level === 'medium' ? 2 : 4, this.q.level !== 'low');
      await step(0.74, 'Planting the paddy…');
      this.veg.buildRice(this.q.level === 'low' ? 0.5 : this.q.level === 'medium' ? 0.75 : 1);
      this.veg.buildLilies();
      this.scene.add(this.veg.group);
      const gmask = buildGrassMask(this.hf, excl, 512);
      this.grass = new GrassField(this.hf, this.terrain.heightTex, gmask, PRESETS.high.grass, this.q.level === 'low' ? 46 : 70);
      this.grass.mesh.count = this.q.grass;
      this.scene.add(this.grass.mesh);
      this.particles = new AmbientParticles(this.hf, this.terrain.heightTex, gmask, this.q.level === 'low' ? 120 : 320);
      this.scene.add(this.particles.points);
      void STREAM;

      await step(0.82, 'Gathering the villagers…');
      this.input = new Input(this.canvas);
      if (this.touch) { this.input.setupTouch(document.querySelector('#touch') as HTMLElement); document.body.classList.add('touch'); }
      this.input.sensitivity = this.settings.sensitivity; this.input.invertY = this.settings.invertY;
      setAnatomyQuality(this.q.level === 'low' ? 0 : this.q.level === 'medium' ? 1 : 2);
      const playerModel = new CharacterModel({
        skin: '#b5835a', height: 1.75, eye: '#4a2a14',
        lower: { color: '#efe7d6', length: 'shin', pattern: 'border', accent: '#8e2f1e' },
        upper: { kind: 'tunic', color: '#2e4a6b', accent: '#d8b058' },
        drape: { color: '#b85a2e', accent: '#e8c060' },
        sash: '#7a2a1c', hair: { style: 'topknot', color: '#17100b', cloth: '#a83a22' }, gold: true, sandals: true, build: 1.0,
      });
      this.scene.add(playerModel.root);
      this.player = new Player(this.world, playerModel);
      this.player.spawn(SPAWN.x, SPAWN.z, SPAWN.yaw);
      this.cam = new CameraRig(this.camera, this.world);
      this.cam.snap(this.player.pos, SPAWN.yaw);
      this.player.onFootstep = (s, r) => this.audio.footstep(s, r);
      this.player.onLand = (s, k) => { this.audio.land(s, k); if (k > 0.6) this.cam.shake = k; };
      this.player.onJump = () => this.audio.jump();
      this.player.onBoundary = () => { if (this.boundaryMsgT <= 0) { this.ui.toast('The wilderness grows too dense to go further.'); this.boundaryMsgT = 6; } };
      for (const def of npcRoster(this.village, this.hf)) {
        const n = new NPC(def, this.world); this.npcs.push(n); this.scene.add(n.model.root);
      }
      await step(0.9, 'Calling the wildlife…');
      this.wildlife = new Wildlife(this.hf, this.world);
      this.wildlife.build(this.q.level === 'low' ? 0.6 : 1);
      this.wildlife.onCall = (k, p) => this.audio.animalCall(k, p);
      this.scene.add(this.wildlife.group);

      await step(0.93, 'Drawing the map…');
      this.miniBase = this.buildMapBase(this.q.level === 'low' ? 640 : 900);
      await step(0.95, 'Preparing the light…');
      this.buildMarkers();
      this.setupPost();
      this.resize();
      window.addEventListener('resize', () => this.resize());
      window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 300));
      document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.mode === 'play') this.pause(); this.audio.suspend(); } else if (this.mode !== 'paused') this.audio.resume(); });
      document.addEventListener('pointerlockchange', () => { if (this.mode === 'play' && !this.input.locked && !this.touch && !this.infoOpen && !this.mapOpen && !this.dialogNpc) this.ui.clickHint(true); else this.ui.clickHint(false); });
      this.wireUI();
      // warm-up: compile shaders by rendering once from the menu camera
      // compile from the in-game viewpoint first (play-only objects), then from the menu camera
      this.markers.forEach((m) => m && (m.visible = true));
      this.cam.update(0.016, [0, 0], this.player.pos, this.player.yaw, false, false);
      this.camera.updateMatrixWorld();
      this.renderer.compile(this.scene, this.camera);
      if (this.composer) this.composer.render(0.016);
      this.updateMenuCamera(0);
      this.renderer.compile(this.scene, this.camera);
      await step(1, 'Ready');
      this.mode = 'menu';
      this.ui.show('#loading', false); this.ui.show('#menu');
      this.clock.start();
      this.renderer.setAnimationLoop(() => this.loop());
    } finally { clearInterval(tipTimer); }
  }

  // ---------- rendering setup ----------
  private setupPost() {
    if (!this.q.bloom) { this.composer = undefined; return; }
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // guard: a single NaN pixel would otherwise be smeared across the screen by bloom
    this.composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0,0.0,0.0,1.0); gl_FragColor = clamp(c, 0.0, 64.0); }`,
    }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.25, 0.5, 1.05);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }
  private applyShadowSetting() {
    const on = this.settings.shadows && this.q.shadowSize > 0;
    this.renderer.shadowMap.enabled = on;
    this.sky.sun.castShadow = on;
    if (on) this.sky.setShadowQuality(this.q.shadowSize, this.q.shadowExtent);
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true)); });
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, this.q.pixelRatio) * this.settings.renderScale * this.q.renderScale * this.perfScale;
    this.renderer.setPixelRatio(Math.max(0.4, pr));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = this.settings.fov * (w < h ? 1.25 : 1);
    this.camera.far = this.q.drawDistance * 1.8;
    this.camera.updateProjectionMatrix();
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
    // portrait hint on phones
    if (this.touch && this.mode === 'play') this.ui.show('#rotate', h > w && !this.rotateDismissed);
  }

  // ---------- UI wiring ----------
  private wireUI() {
    const ui = this.ui;
    ui.onAction = (a) => {
      this.audio.click();
      switch (a) {
        case 'play': this.startPlay(); break;
        case 'resume': this.resume(); break;
        case 'settings': ui.openPanel('settings', this.mode === 'paused' ? 'pause' : 'menu'); if (this.mode === 'paused') ui.show('#pause', false); break;
        case 'controls': ui.openPanel('controls', this.mode === 'paused' ? 'pause' : 'menu'); if (this.mode === 'paused') ui.show('#pause', false); break;
        case 'about': ui.openPanel('about', 'menu'); break;
        case 'credits': ui.openPanel('credits', 'menu'); break;
        case 'close-panel': { const back = ui.closePanel(); if (back === 'pause') ui.show('#pause'); break; }
        case 'restart': this.player.spawn(SPAWN.x, SPAWN.z, SPAWN.yaw); this.cam.snap(this.player.pos, SPAWN.yaw); this.resume(); ui.toast('You return to the village.'); break;
        case 'mainmenu': this.toMenu(); break;
        case 'close-info': this.closeInfo(); break;
        case 'dialog-next': this.advanceDialog(); break;
        case 'map': ui.show('#pause', false); this.openMap(); break;
        case 'close-map': this.closeMap(); break;
        case 'dismiss-rotate': this.rotateDismissed = true; ui.show('#rotate', false); break;
      }
    };
    ui.onSetting = (k, v) => {
      saveSettings(this.settings);
      const s = this.settings;
      if (k === 'master' || k === 'music' || k === 'ambience' || k === 'sfx') { (this.audio.volumes as any)[k] = v; this.audio.applyVolumes(); }
      if (k === 'muted') { this.audio.muted = !!v; this.audio.applyVolumes(); }
      if (k === 'sensitivity') this.input.sensitivity = v as number;
      if (k === 'invertY') this.input.invertY = !!v;
      if (k === 'fov' || k === 'renderScale') this.resize();
      if (k === 'timeOfDay') this.sky.setHour(TIME_PRESETS[v as string]);
      if (k === 'timeFlow') this.sky.timeFlow = !!v;
      if (k === 'shadows') this.applyShadowSetting();
      if (k === 'quality') this.applyQuality(v as any);
      if (k === 'autoQuality' && !v) { this.perfScale = 1; this.resize(); }
      void s;
    };
    const s = this.settings;
    this.audio.volumes = { master: s.master, music: s.music, ambience: s.ambience, sfx: s.sfx };
    this.audio.muted = s.muted;
  }

  /** Live-apply a quality preset (vegetation density stays as built). */
  private applyQuality(level: 'low' | 'medium' | 'high') {
    const old = this.q.bloom;
    this.q = { ...PRESETS[level] };
    if (this.grass) this.grass.mesh.count = this.q.grass;
    this.applyShadowSetting();
    if (old !== this.q.bloom) this.setupPost();
    this.resize();
    this.ui.toast(`Graphics set to ${level}. Vegetation density changes apply after reloading the page.`);
  }

  private startPlay() {
    this.audio.init(this.sounds);
    this.audio.resume();
    this.audio.applyVolumes();
    this.ui.show('#menu', false);
    this.ui.show('#hud');
    if (this.touch) this.ui.show('#touch');
    this.mode = 'play';
    this.input.enabled = true;
    this.cam.snap(this.player.pos, this.player.yaw);
    this.currentRegion = '';
    if (!this.touch) { this.input.requestLock(); this.ui.clickHint(!this.input.locked); }
    this.resize();
    this.ui.toast('Golden hour in the village. The great stupa rises to the north.', 5);
    if (!this.hintShown) {
      this.hintShown = true;
      const hint = this.touch ? 'Left side: move · Right side: look · E: interact · ⌖: map' : 'WASD move · Mouse look · Shift run · Space jump · E interact · M map';
      setTimeout(() => { if (this.mode === 'play') this.ui.toast(hint, 6); }, 5500);
    }
  }
  private hintShown = false;
  private pause() {
    if (this.mode !== 'play') return;
    this.mode = 'paused'; this.input.enabled = false; this.input.clear(); this.input.exitLock();
    this.closeMap(); this.ui.show('#pause'); this.ui.prompt(null); this.ui.clickHint(false);
  }
  private resume() {
    this.ui.show('#pause', false); this.ui.show('#panel', false);
    this.mode = 'play'; this.input.enabled = true; this.input.clear();
    if (!this.touch) this.input.requestLock();
    this.clock.getDelta();
    this.resize();
  }
  private toMenu() {
    this.ui.show('#pause', false); this.ui.show('#hud', false); this.ui.show('#touch', false); this.ui.show('#rotate', false);
    this.closeInfo(); this.ui.hideDialog(); this.dialogNpc = null;
    this.mode = 'menu'; this.input.enabled = false; this.input.exitLock();
    this.ui.show('#menu');
  }

  // ---------- interactions ----------
  private openLore(id: string) {
    if (this.ui.showLore(id)) { this.infoOpen = true; this.player.locked = true; this.audio.chime(); this.player.model.interactT = 1.0; this.ui.prompt(null); }
  }
  private closeInfo() { if (!this.infoOpen) return; this.ui.hideInfo(); this.infoOpen = false; this.player.locked = false; }
  private advanceDialog() {
    if (!this.dialogNpc) return;
    const n = this.dialogNpc;
    if (n.lineIdx >= n.def.lines.length) { this.ui.hideDialog(); this.dialogNpc = null; this.player.locked = false; n.talking = 0.5; n.lineIdx = 0; return; }
    this.ui.dialog(n.def.name, n.def.role, n.talk());
  }
  private openMap() {
    this.mapOpen = true; this.player.locked = true; this.drawMap(); this.ui.show('#map');
    if (this.mode === 'paused') { this.mode = 'play'; this.input.enabled = true; }
  }
  private closeMap() { if (!this.mapOpen) return; this.mapOpen = false; this.player.locked = false; this.ui.show('#map', false); }

  private buildMarkers() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
    gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.25, 'rgba(255,210,120,0.8)'); gr.addColorStop(1, 'rgba(255,180,80,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    for (const it of this.interactables) {
      if (it.id.startsWith('door')) { this.markers.push(null as any); continue; }
      const s = new THREE.Sprite(mat.clone()); s.position.copy(it.pos).add(new THREE.Vector3(0, 0.9, 0)); s.scale.setScalar(0.5);
      this.scene.add(s); this.markers.push(s);
    }
  }

  private updateInteraction() {
    const p = this.player.pos;
    let best: Interactable | null = null, bestScore = Infinity;
    const fx = Math.sin(this.player.yaw), fz = Math.cos(this.player.yaw);
    for (const it of this.interactables) {
      if (it.enabled && !it.enabled()) continue;
      const dx = it.pos.x - p.x, dz = it.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d > it.radius || Math.abs(it.pos.y - p.y) > 3.2) continue;
      const facing = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      const score = d - facing * 0.8;
      if (score < bestScore) { bestScore = score; best = it; }
    }
    // NPCs take priority when close
    let npc: NPC | null = null, nd = 2.6;
    for (const n of this.npcs) { const d = n.pos.distanceTo(p); if (d < nd && Math.abs(n.pos.y - p.y) < 1.5) { nd = d; npc = n; } }
    this.activeNpc = npc;
    this.activeInteract = npc ? null : best;
    let promptText: string | null = null;
    if (npc) promptText = `Talk to ${npc.def.name}`;
    else if (best) promptText = typeof best.prompt === 'function' ? best.prompt() : best.prompt;
    else if (this.player.waterDepth > 0.05 && !this.player.swimming) promptText = 'Touch the water';
    this.ui.prompt(this.infoOpen || this.dialogNpc || this.mapOpen ? null : promptText);

    if (this.input.interactPressed) {
      if (this.infoOpen) { this.closeInfo(); return; }
      if (this.dialogNpc) { this.advanceDialog(); return; }
      if (this.mapOpen) return;
      if (npc) {
        this.dialogNpc = npc; npc.lineIdx = 0; this.player.locked = true; this.player.model.interactT = 0.6; this.audio.chime();
        // face each other and frame the conversation over the player's shoulder
        this.player.yaw = Math.atan2(npc.pos.x - p.x, npc.pos.z - p.z);
        this.dialogCamYaw = this.player.yaw + Math.PI + 0.55;
        this.advanceDialog(); return;
      }
      if (best) {
        this.player.model.interactT = 1.0;
        best.action();
        if (best.id.startsWith('door')) this.audio.door();
        if (best.id === 'sluiceGate') this.audio.gate();
        if (best.id === 'well') { this.village.drawWater?.(); this.audio.waterDraw(); }
        return;
      }
      if (this.player.waterDepth > 0.05) {
        this.water.ripple(p.x + fx * 0.6, p.z + fz * 0.6, 1.2); this.audio.splash(1); this.player.model.interactT = 1.0;
        this.ui.toast('Cool water ripples away across the surface.', 2.5);
      }
    }
  }

  private updateRegion(dt: number) {
    this.regionTimer -= dt;
    if (this.regionTimer > 0) return;
    this.regionTimer = 0.5;
    const p = this.player.pos;
    let best = '', bp = -1;
    for (const r of REGIONS) if (Math.hypot(p.x - r.x, p.z - r.z) < r.r && r.priority > bp) { bp = r.priority; best = r.name; }
    if (!best) best = 'The Dry-Zone Plains';
    if (best !== this.currentRegion) { this.currentRegion = best; this.ui.setLocation(best); }
    // audio context amounts
    this.audio.forestAmount = forestDensity(p.x, p.z);
    this.audio.villageAmount = smoothstep(120, 40, Math.hypot(p.x - VILLAGE.x, p.z - VILLAGE.z));
    this.audio.nightAmount = this.sky.isNight ? 1 : smoothstep(0.15, -0.02, this.sky.sunDir.y);
  }

  private updateCompass() {
    const p = this.player.pos;
    const yawDeg = ((-this.cam.yaw * 180) / Math.PI % 360 + 360) % 360;
    const ang = (x: number, z: number) => ((Math.atan2(x - p.x, -(z - p.z)) * 180) / Math.PI + 360) % 360;
    const pois = [
      { label: '△ Stupa', angle: ang(STUPA.x, STUPA.z), d: Math.hypot(STUPA.x - p.x, STUPA.z - p.z) },
      { label: '≈ Wewa', angle: ang(RESERVOIR.x - 60, RESERVOIR.z), d: 200 },
      { label: '⌂ Village', angle: ang(VILLAGE.x, VILLAGE.z), d: Math.hypot(VILLAGE.x - p.x, VILLAGE.z - p.z) },
    ].filter((x) => x.d > 40);
    this.ui.compass(yawDeg, pois);
  }

  /** Paint the world map base image once (north up). Used by the mini map and the full map. */
  private buildMapBase(size: number) {
    const base = document.createElement('canvas'); base.width = base.height = size;
    const bg = base.getContext('2d')!;
    const img = bg.createImageData(size, size);
    const half = 560, scale = size / (half * 2);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const x = i / scale - half, z = j / scale - half;
      const h = this.hf.height(x, z), wl = this.hf.waterLevel(x, z);
      let r: number, gg: number, b: number;
      const paddy = this.hf.maskSample(this.hf.mud, x, z) > 128;
      if (paddy) { const ridge = (Math.abs(((x - PADDY.x0) / ((PADDY.x1 - PADDY.x0) / PADDY.cols)) % 1 - 0.5) > 0.47) || (Math.abs(((z - PADDY.z0) / ((PADDY.z1 - PADDY.z0) / PADDY.rows)) % 1 - 0.5) > 0.47); r = ridge ? 120 : 172; gg = ridge ? 136 : 182; b = ridge ? 70 : 84; }
      else if (wl > h + 0.05) { const dpt = Math.min(1, (wl - h) / 4); r = 92 - dpt * 40; gg = 146 - dpt * 40; b = 160 - dpt * 20; }
      else {
        const fd = forestDensity(x, z), shade = clamp(0.8 + (h - 5) * 0.011, 0.65, 1.25);
        r = (176 - fd * 92) * shade; gg = (182 - fd * 58) * shade; b = (112 - fd * 52) * shade;
        const path = Math.max(this.hf.maskSample(this.hf.dirt, x, z), this.hf.maskSample(this.hf.stone, x, z)) / 255;
        const sand = this.hf.maskSample(this.hf.sand, x, z) / 255;
        r += (226 - r) * sand * 0.55; gg += (214 - gg) * sand * 0.55; b += (176 - b) * sand * 0.55;
        r += (214 - r) * path * 0.8; gg += (180 - gg) * path * 0.8; b += (128 - b) * path * 0.8;
      }
      const k = (j * size + i) * 4; img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = 255;
    }
    bg.putImageData(img, 0, 0);
    // building footprints and landmarks
    const toX = (x: number) => (x + half) * scale, toY = (z: number) => (z + half) * scale;
    bg.fillStyle = 'rgba(120,78,46,0.9)';
    for (const h of this.village.houses) { bg.save(); bg.translate(toX(h.pos.x), toY(h.pos.z)); bg.rotate(-h.rot); bg.fillRect(-3.6 * scale, -3.6 * scale, 7.2 * scale, 7.2 * scale); bg.restore(); }
    bg.fillStyle = '#f4efe4'; bg.strokeStyle = 'rgba(80,60,40,0.6)'; bg.lineWidth = Math.max(1, scale);
    bg.fillRect(toX(STUPA.x - STUPA.terrace / 2), toY(STUPA.z - STUPA.terrace / 2), STUPA.terrace * scale, STUPA.terrace * scale);
    bg.fillStyle = '#ffffff'; bg.beginPath(); bg.arc(toX(STUPA.x), toY(STUPA.z), STUPA.baseR * scale, 0, 7); bg.fill(); bg.stroke();
    bg.beginPath(); bg.arc(toX(HILL_STUPA.x), toY(HILL_STUPA.z), 5.5 * scale, 0, 7); bg.fill(); bg.stroke();
    bg.fillStyle = 'rgba(150,140,124,0.95)';
    for (const [x, z, w, d] of [[BODHI.x, BODHI.z, 22, 22], [92, -150, 13, 17], [-105, -275, 24, 18]] as [number, number, number, number][]) bg.fillRect(toX(x - w / 2), toY(z - d / 2), w * scale, d * scale);
    bg.fillStyle = '#3d7a2c'; bg.beginPath(); bg.arc(toX(BODHI.x), toY(BODHI.z), 6 * scale, 0, 7); bg.fill();
    return base;
  }

  private drawMap() {
    const cv = document.querySelector('#map-canvas') as HTMLCanvasElement;
    const g = cv.getContext('2d')!;
    const S = cv.width, half = 560, scale = S / (half * 2);
    const toX = (x: number) => (x + half) * scale, toY = (z: number) => (z + half) * scale;
    if (!this.mapBase) {
      const base = document.createElement('canvas'); base.width = base.height = S;
      const bg = base.getContext('2d')!;
      bg.drawImage(this.miniBase!, 0, 0, S, S);
      const vg = bg.createRadialGradient(S / 2, S / 2, S * 0.3, S / 2, S / 2, S * 0.72); vg.addColorStop(0, 'rgba(60,40,20,0)'); vg.addColorStop(1, 'rgba(40,24,10,0.65)');
      bg.fillStyle = vg; bg.fillRect(0, 0, S, S);
      bg.font = '600 15px Cinzel, Georgia, serif'; bg.textAlign = 'center';
      const label = (t: string, x: number, z: number, dy = -12, dx = 0) => { bg.fillStyle = 'rgba(30,18,8,0.85)'; bg.fillText(t, toX(x) + dx + 1, toY(z) + dy + 1); bg.fillStyle = '#fbe9c4'; bg.fillText(t, toX(x) + dx, toY(z) + dy); };
      label('Maha Thupa', STUPA.x, STUPA.z, -26); label('Bodhi Tree', BODHI.x, BODHI.z);
      label('Monastery', MONASTERY.x, MONASTERY.z - 95); label('Village', VILLAGE.x, VILLAGE.z, 24, 18); label('Market', MARKET.x, MARKET.z, -10, -34);
      label('Tisa Wewa', RESERVOIR.x, RESERVOIR.z, 4); label('Paddy Fields', (PADDY.x0 + PADDY.x1) / 2, (PADDY.z0 + PADDY.z1) / 2, 4);
      label('Hill Shrine', HILL_STUPA.x, HILL_STUPA.z); label('Royal Garden', ROYAL_GARDEN.x, ROYAL_GARDEN.z, 20, 26); label('Stone Pond', POND.x, POND.z, 24, 22);
      label('Western Forest', -300, 60, 0);
      bg.font = '700 18px Cinzel, Georgia, serif'; bg.fillStyle = '#fbe9c4'; bg.fillText('N', S - 26, 30); bg.fillText('↑', S - 26, 50);
      this.mapBase = base;
    }
    g.drawImage(this.mapBase, 0, 0);
    const p = this.player.pos;
    g.save(); g.translate(toX(p.x), toY(p.z)); g.rotate(-this.player.yaw + Math.PI);
    g.fillStyle = '#ff5a3a'; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -11); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  private miniBase?: HTMLCanvasElement;
  private miniT = 0;
  /** Rotating mini map: camera forward is up; shows nearby people, animals and points of interest. */
  private drawMiniMap(dt: number) {
    this.miniT -= dt;
    if (this.miniT > 0 || !this.miniBase) return;
    this.miniT = 1 / 20;
    const cv = document.querySelector('#minimap-canvas') as HTMLCanvasElement;
    const g = cv.getContext('2d')!;
    const S = cv.width, R = S / 2;
    const half = 560, bs = this.miniBase.width / (half * 2);      // base px per metre
    const k = 0.95;                                              // minimap px per metre (~115 m radius)
    const p = this.player.pos;
    const heading = -this.cam.yaw;                               // 0 = facing north
    g.save();
    g.clearRect(0, 0, S, S);
    g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#26361e'; g.fillRect(0, 0, S, S);
    g.translate(R, R); g.rotate(-heading);
    const sc = k / bs;
    g.drawImage(this.miniBase, -(p.x + half) * bs * sc, -(p.z + half) * bs * sc, this.miniBase.width * sc, this.miniBase.height * sc);
    const W = (x: number, z: number): [number, number] => [(x - p.x) * k, (z - p.z) * k];
    // points of interest (gold), people (warm), animals (grey)
    for (const it of this.interactables) {
      if (it.id.startsWith('door')) continue;
      const [x, y] = W(it.pos.x, it.pos.z); if (x * x + y * y > R * R) continue;
      g.fillStyle = 'rgba(255,214,120,0.95)'; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill();
    }
    for (const n of this.npcs) {
      const [x, y] = W(n.pos.x, n.pos.z); if (x * x + y * y > R * R) continue;
      g.fillStyle = '#ffe9c4'; g.strokeStyle = 'rgba(60,30,10,0.9)'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill(); g.stroke();
    }
    for (const a of this.wildlife.animals) {
      if (a.kind === 'egret' || a.kind === 'monkey') continue;
      const [x, y] = W(a.pos.x, a.pos.z); if (x * x + y * y > R * R) continue;
      g.fillStyle = a.kind === 'elephant' ? '#c8c0b8' : '#d8b080'; g.beginPath(); g.arc(x, y, a.kind === 'elephant' ? 3.6 : 2.2, 0, 7); g.fill();
    }
    // distant landmark pointers on the rim
    const rimMark = (x: number, z: number, label: string) => {
      const [dx, dy] = W(x, z), d = Math.hypot(dx, dy);
      if (d < R - 10) return;
      const ux = dx / d, uy = dy / d;
      g.save(); g.translate(ux * (R - 11), uy * (R - 11)); g.rotate(heading);
      g.fillStyle = 'rgba(20,12,6,0.75)'; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill();
      g.fillStyle = '#ffe6a8'; g.font = '700 10px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, 0, 0.5);
      g.restore();
    };
    rimMark(STUPA.x, STUPA.z, '△'); rimMark(VILLAGE.x, VILLAGE.z, '⌂'); rimMark(RESERVOIR.x - 80, RESERVOIR.z, '≈');
    // north marker
    g.save(); g.translate(0, 0);
    const nx = 0, ny = -(R - 11);
    g.translate(nx, ny); g.rotate(heading);
    g.fillStyle = '#b8302a'; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = '700 10px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', 0, 0.5);
    g.restore();
    g.restore();
    // player arrow (fixed, pointing up) + view cone
    g.save(); g.translate(R, R);
    const rel = Math.PI - this.player.yaw + this.cam.yaw; // player facing relative to camera forward
    g.fillStyle = 'rgba(255,240,200,0.14)'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R * 0.55, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); g.closePath(); g.fill();
    g.rotate(rel);
    g.fillStyle = '#ff5a3a'; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3.5); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
    g.restore();
    // vignette rim
    const vg = g.createRadialGradient(R, R, R * 0.7, R, R, R); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,6,2,0.45)');
    g.fillStyle = vg; g.beginPath(); g.arc(R, R, R, 0, 7); g.fill();
  }

  // ---------- menu camera ----------
  private updateMenuCamera(dt: number) {
    this.menuT += dt;
    // Two slow cinematic drifts: across the reservoir towards the backlit stupa, then over the monastery grounds
    const cycle = 70, k = (this.menuT % cycle) / cycle, shotB = Math.floor(this.menuT / cycle) % 2 === 1;
    const e = k * k * (3 - 2 * k);
    let from: THREE.Vector3, to: THREE.Vector3, look: THREE.Vector3;
    if (!shotB) { from = new THREE.Vector3(272, 12, -96); to = new THREE.Vector3(232, 15, -150); look = new THREE.Vector3(STUPA.x, 24, STUPA.z); }
    else { from = new THREE.Vector3(64, 9, -92); to = new THREE.Vector3(26, 13, -118); look = new THREE.Vector3(STUPA.x, 26, STUPA.z); }
    const p = from.clone().lerp(to, e);
    p.y = Math.max(p.y, this.hf.height(p.x, p.z) + 4);
    this.camera.position.copy(p);
    this.camera.lookAt(look);
  }

  // ---------- main loop ----------
  private loop() {
    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 1 / 20);
    this.elapsed += dt;
    const t = this.elapsed;
    const input = this.input;
    input.poll();

    if (this.mode === 'play') {
      if (input.pausePressed) {
        if (this.infoOpen) this.closeInfo();
        else if (this.dialogNpc) { this.ui.hideDialog(); this.dialogNpc = null; this.player.locked = false; }
        else if (this.mapOpen) this.closeMap();
        else this.pause();
      }
      if (input.mapPressed) { if (this.mapOpen) this.closeMap(); else if (!this.infoOpen && !this.dialogNpc) this.openMap(); }
      if (input.cameraTogglePressed) { this.cam.firstPerson = !this.cam.firstPerson; this.ui.toast(this.cam.firstPerson ? 'First-person view' : 'Third-person view', 1.5); }
    }
    if (this.mode === 'play') {
      const look = input.consumeLook();
      this.player.update(dt, input, this.cam.yaw);
      if (this.dialogNpc) {
        let d = ((this.dialogCamYaw - this.cam.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        this.cam.yaw += d * Math.min(1, dt * 3);
        this.cam.pitch += (-0.08 - this.cam.pitch) * Math.min(1, dt * 3);
      }
      this.cam.update(dt, (this.infoOpen || this.mapOpen) && this.touch ? [0, 0] : look, this.player.pos, this.player.yaw, this.player.model.speed > 0.5, this.player.swimming);
      this.player.model.setVisible(!this.cam.firstPerson || true);
      this.player.model.root.visible = !(this.cam.firstPerson);
      this.player.model.update(dt, true);
      this.updateInteraction();
      this.updateRegion(dt);
      this.updateCompass();
      this.drawMiniMap(rawDt);
      if (this.mapOpen) this.drawMap();
      this.boundaryMsgT -= dt;
    } else if (this.mode === 'menu') {
      this.updateMenuCamera(dt);
      input.consumeLook();
    } else {
      input.consumeLook();
    }

    if (this.mode !== 'paused') {
      const focus = this.mode === 'play' ? this.player.pos : new THREE.Vector3(STUPA.x, 10, STUPA.z + 60);
      const camPos = this.camera.position;
      for (const n of this.npcs) {
        const d = n.pos.distanceTo(camPos);
        const vis = d < this.q.npcDistance;
        n.model.root.visible = vis;
        n.model.setShadow(d < (this.q.level === 'low' ? 22 : 40));
        if (vis || n.def.beh.kind === 'path') n.update(d < 45 ? dt : dt, this.player.pos, d < 40);
      }
      this.wildlife.update(dt, t, this.player.pos, this.sky.isNight);
      for (const u of this.updaters) u(dt, t);
      windUniforms.uWindTime.value = t;
      this.sky.update(dt, t, focus);
      this.sky.mesh.position.copy(camPos);
      // night lamps
      const night = smoothstep(0.12, -0.05, this.sky.sunDir.y);
      for (const l of this.lights) if (l.userData.base === undefined) l.userData.base = l.intensity;
      for (const l of this.lights) l.intensity = (l.userData.base || 3) * (0.25 + night * 1.2);
      this.grass?.update(camPos);
      this.terrain.updateLOD(camPos);
      this.particles?.update(t, camPos, night > 0.5 ? 1 : 0, this.sky.goldenAmount, this.renderer.getPixelRatio());
      this.veg.set.cull(camPos, this.q.drawDistance);
      // markers pulse
      const pp = this.player.pos;
      this.markers.forEach((s, i) => {
        if (!s) return;
        const it = this.interactables[i];
        const d = s.position.distanceTo(pp);
        s.visible = this.mode === 'play' && d < 26 && d > 1.2 && !(it === this.activeInteract && this.infoOpen);
        const k = 0.35 + Math.sin(t * 3 + i) * 0.08;
        s.scale.setScalar(k * (it === this.activeInteract ? 1.5 : 1));
        (s.material as THREE.SpriteMaterial).opacity = smoothstep(26, 14, d) * 0.9;
      });
      {
        const fwd = new THREE.Vector3(); this.camera.getWorldDirection(fwd);
        const toSun = Math.max(0, fwd.x * this.sky.sunDir.x + fwd.z * this.sky.sunDir.z) / Math.max(0.2, Math.hypot(this.sky.sunDir.x, this.sky.sunDir.z));
        const glow = Math.pow(toSun, 3) * (0.35 + this.sky.goldenAmount * 0.65);
        this.sky.fog.color.copy(this.sky.baseFog).lerp(this.sky.uniforms.uGlow.value, glow * 0.55);
      }
      if (this.grade) (this.grade.uniforms as any).uWarm.value = 0.3 + this.sky.goldenAmount * 0.9;
      if (this.bloom) this.bloom.strength = 0.14 + this.sky.goldenAmount * 0.12 + night * 0.3;
    }
    this.audio.update(dt, this.camera, this.mode === 'play');
    this.ui.update(dt);

    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
    input.endFrame();

    // FPS + adaptive resolution
    this.fpsAcc += rawDt; this.fpsFrames++;
    if (this.fpsAcc > 2) {
      const fps = this.fpsFrames / this.fpsAcc; this.fpsShown = fps;
      this.fpsAcc = 0; this.fpsFrames = 0;
      if (this.settings.autoQuality && this.mode === 'play') {
        const target = this.touch ? 30 : 50;
        if (fps < target * 0.85 && this.perfScale > 0.55) { this.perfScale = Math.max(0.55, this.perfScale - 0.1); this.resize(); }
        else if (fps > target * 1.35 && this.perfScale < 1) { this.perfScale = Math.min(1, this.perfScale + 0.05); this.resize(); }
      }
    }
    this.ui.fps(this.settings.showFps ? this.fpsShown : null);
    void damp;
  }

  /** Debug/test hook: teleport the player. */
  teleport(x: number, z: number, yaw = 0) { this.player.spawn(x, z, yaw); this.cam.snap(this.player.pos, yaw); }
}
