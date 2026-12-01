// DOM user interface: loading, main menu, panels (settings/controls/about/credits),
// pause menu, HUD (location, prompts, info cards, dialogue, compass, map), touch.
import { LORE } from '../data/lore';
import { TIME_PRESETS } from '../world/Sky';
import { QualityLevel } from '../core/Quality';

export interface Settings {
  quality: QualityLevel; renderScale: number; sensitivity: number; invertY: boolean; fov: number;
  master: number; music: number; ambience: number; sfx: number; muted: boolean;
  timeOfDay: string; timeFlow: boolean; showFps: boolean; autoQuality: boolean; shadows: boolean;
}

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;

export class UI {
  onAction: (a: string) => void = () => {};
  onSetting: (k: keyof Settings, v: unknown) => void = () => {};
  private toastT = 0;
  private panelReturn: 'menu' | 'pause' = 'menu';

  constructor(public settings: Settings) {
    document.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
      if (el) { e.preventDefault(); this.onAction(el.dataset.action!); }
    });
    // keep touch on menus from scrolling the page
    document.addEventListener('touchmove', (e) => { if (!(e.target as HTMLElement).closest('.panel-card, .info-card, .menu-inner')) e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  show(id: string, v = true) { $(id).classList.toggle('show', v); }
  isShown(id: string) { return $(id).classList.contains('show'); }

  loading(p: number, text: string) {
    $('#load-bar').style.width = `${Math.round(p * 100)}%`;
    $('#load-text').textContent = text;
  }
  tip(t: string) { $('#load-tip').textContent = t; }

  fatal(msg: string) { $('#fatal-msg').textContent = msg; this.show('#fatal'); this.show('#loading', false); }

  // ---------- panels ----------
  openPanel(kind: 'settings' | 'controls' | 'about' | 'credits', from: 'menu' | 'pause') {
    this.panelReturn = from;
    const title = $('#panel-title'), body = $('#panel-body');
    if (kind === 'settings') { title.textContent = 'Settings'; body.innerHTML = this.settingsHTML(); this.bindSettings(body); }
    if (kind === 'controls') { title.textContent = 'Controls'; body.innerHTML = CONTROLS_HTML; }
    if (kind === 'about') { title.textContent = 'About'; body.innerHTML = ABOUT_HTML; }
    if (kind === 'credits') { title.textContent = 'Credits'; body.innerHTML = CREDITS_HTML; }
    this.show('#panel');
  }
  closePanel() { this.show('#panel', false); return this.panelReturn; }

  private settingsHTML(): string {
    const s = this.settings;
    const seg = (key: string, opts: [string, string][], cur: string) => `<div class="seg" data-key="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${v === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const range = (key: string, min: number, max: number, step: number, v: number, fmt = (x: number) => `${Math.round(x * 100)}%`) =>
      `<div class="ctl"><input type="range" data-key="${key}" min="${min}" max="${max}" step="${step}" value="${v}"><span class="val" data-val="${key}">${fmt(v)}</span></div>`;
    const check = (key: string, v: boolean) => `<input type="checkbox" data-key="${key}" ${v ? 'checked' : ''}>`;
    return `
      <h4>Graphics</h4>
      <div class="setting"><label>Quality preset</label>${seg('quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], s.quality)}</div>
      <div class="setting"><label>Render resolution</label>${range('renderScale', 0.5, 1, 0.05, s.renderScale)}</div>
      <div class="setting"><label>Shadows</label>${check('shadows', s.shadows)}</div>
      <div class="setting"><label>Adaptive performance</label>${check('autoQuality', s.autoQuality)}</div>
      <div class="setting"><label>Show FPS</label>${check('showFps', s.showFps)}</div>
      <p class="note" style="font-size:13px;opacity:.7;margin:6px 0 0">Resolution, shadows, grass and effects change immediately; tree density follows the preset after a reload.</p>
      <h4>Time of day</h4>
      <div class="setting"><label>Light</label>${seg('timeOfDay', Object.keys(TIME_PRESETS).map((k) => [k, k] as [string, string]), s.timeOfDay)}</div>
      <div class="setting"><label>Let time pass</label>${check('timeFlow', s.timeFlow)}</div>
      <h4>Camera</h4>
      <div class="setting"><label>Look sensitivity</label>${range('sensitivity', 0.2, 2.5, 0.05, s.sensitivity, (x) => x.toFixed(2))}</div>
      <div class="setting"><label>Field of view</label>${range('fov', 50, 85, 1, s.fov, (x) => `${x}°`)}</div>
      <div class="setting"><label>Invert vertical look</label>${check('invertY', s.invertY)}</div>
      <h4>Audio</h4>
      <div class="setting"><label>Master volume</label>${range('master', 0, 1, 0.01, s.master)}</div>
      <div class="setting"><label>Music</label>${range('music', 0, 1, 0.01, s.music)}</div>
      <div class="setting"><label>Ambience</label>${range('ambience', 0, 1, 0.01, s.ambience)}</div>
      <div class="setting"><label>Effects</label>${range('sfx', 0, 1, 0.01, s.sfx)}</div>
      <div class="setting"><label>Mute all</label>${check('muted', s.muted)}</div>`;
  }
  private bindSettings(root: HTMLElement) {
    root.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((el) => el.addEventListener('input', () => {
      const k = el.dataset.key as keyof Settings, v = parseFloat(el.value);
      const out = root.querySelector(`[data-val="${k}"]`)!;
      out.textContent = k === 'sensitivity' ? v.toFixed(2) : k === 'fov' ? `${v}°` : `${Math.round(v * 100)}%`;
      (this.settings as any)[k] = v; this.onSetting(k, v);
    }));
    root.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach((el) => el.addEventListener('change', () => {
      const k = el.dataset.key as keyof Settings; (this.settings as any)[k] = el.checked; this.onSetting(k, el.checked);
    }));
    root.querySelectorAll<HTMLElement>('.seg').forEach((seg) => seg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      seg.querySelectorAll('button').forEach((x) => x.classList.remove('on')); b.classList.add('on');
      const k = seg.dataset.key as keyof Settings; (this.settings as any)[k] = b.dataset.v; this.onSetting(k, b.dataset.v);
    })));
  }
  refreshSettingsPanel() { if (this.isShown('#panel') && $('#panel-title').textContent === 'Settings') { const body = $('#panel-body'); body.innerHTML = this.settingsHTML(); this.bindSettings(body); } }

  // ---------- HUD ----------
  setLocation(name: string) {
    const el = $('#location');
    $('#loc-name').textContent = name;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }
  prompt(text: string | null) {
    const el = $('#prompt');
    if (!text) { el.classList.remove('show'); return; }
    $('#prompt-text').textContent = text; el.classList.add('show');
  }
  toast(msg: string, secs = 3.5) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); this.toastT = secs; }
  showLore(id: string): boolean {
    const l = LORE[id]; if (!l) return false;
    $('#info-kicker').textContent = l.kicker; $('#info-title').textContent = l.title;
    $('#info-body').innerHTML = l.body.map((p) => `<p>${p}</p>`).join('') + (l.note ? `<p class="note">Artistic interpretation: ${l.note}</p>` : '');
    (document.querySelector('#info') as HTMLElement).scrollTop = 0;
    this.show('#info'); return true;
  }
  hideInfo() { this.show('#info', false); }
  dialog(name: string, role: string, text: string) { $('#dlg-name').textContent = `${name} · ${role}`; $('#dlg-text').textContent = text; this.show('#dialog'); }
  hideDialog() { this.show('#dialog', false); }
  fps(v: number | null) { const el = $('#fps'); el.style.display = v === null ? 'none' : 'block'; if (v !== null) el.textContent = `${v.toFixed(0)} fps`; }
  clickHint(v: boolean) { this.show('#click-hint', v); }

  compass(yaw: number, pois: { label: string; angle: number }[]) {
    // yaw: camera facing angle (0 = north). Strip shows ±90°.
    const strip = $('#compass-strip');
    const w = ($('#compass').clientWidth || 300);
    const items: string[] = [];
    const cards: [string, number][] = [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]];
    const place = (deg: number) => { let d = ((deg - yaw + 540) % 360) - 180; return Math.abs(d) > 95 ? null : w / 2 + (d / 90) * (w / 2); };
    for (const [l, d] of cards) { const x = place(d); if (x !== null) items.push(`<span class="card" style="left:${x}px">${l}</span>`); }
    for (let d = 0; d < 360; d += 15) { if (d % 45 === 0) continue; const x = place(d); if (x !== null) items.push(`<span style="left:${x}px;opacity:.5">·</span>`); }
    for (const p of pois) { const x = place(p.angle); if (x !== null) items.push(`<span class="poi" style="left:${x}px" title="${p.label}">${p.label}</span>`); }
    strip.innerHTML = items.join('');
  }

  update(dt: number) {
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) $('#toast').classList.remove('show'); }
  }
}

const CONTROLS_HTML = `
<h4>Desktop</h4>
<table class="ctrl-table">
<tr><td>Move</td><td><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> / arrow keys</td></tr>
<tr><td>Look around</td><td>Mouse (click the view to capture the mouse)</td></tr>
<tr><td>Run</td><td>Hold <kbd>Shift</kbd></td></tr>
<tr><td>Jump</td><td><kbd>Space</kbd></td></tr>
<tr><td>Interact / talk / continue</td><td><kbd>E</kbd></td></tr>
<tr><td>World map</td><td><kbd>M</kbd> or click the mini map</td></tr>
<tr><td>First / third person camera</td><td><kbd>V</kbd></td></tr>
<tr><td>Pause</td><td><kbd>Esc</kbd></td></tr>
</table>
<h4>Touch (phones &amp; tablets)</h4>
<table class="ctrl-table">
<tr><td>Move</td><td>Drag anywhere on the left side (virtual joystick)</td></tr>
<tr><td>Look around</td><td>Drag on the right side</td></tr>
<tr><td>Run</td><td>RUN button (toggle) or push the joystick to its edge</td></tr>
<tr><td>Jump</td><td>⤒ button</td></tr>
<tr><td>Interact</td><td>E button</td></tr>
<tr><td>Map · Camera · Pause</td><td>⌖ · ◉ · ❚❚ buttons (top right)</td></tr>
</table>
<p>Landscape orientation is recommended on phones.</p>`;

const ABOUT_HTML = `
<p><em>Ancient Sri Lanka</em> is an exploration game set in an imagined region inspired by the Anuradhapura Kingdom (c. 4th century BCE – 11th century CE), the first great capital of the island.</p>
<p>Wander freely: a village of wattle-and-daub houses, a market, paddy fields fed by a canal from a great reservoir (wewa), a Buddhist monastery with a bubble-shaped stupa, a Bodhi tree shrine, carved moonstones and guardstones, a royal garden among boulders, and a hill shrine above the forest.</p>
<p>Glowing points of interest explain the history behind what you see. Where evidence is uncertain — roofs, timber superstructures, the exact look of daily life — the game says so and offers an artistic interpretation rather than a claim of fact.</p>
<h4>Historical references</h4>
<ul>
<li>Ruwanwelisaya (Mahathupa) and its elephant wall — Anuradhapura</li>
<li>Jaya Sri Maha Bodhi — Anuradhapura</li>
<li>Anuradhapura-period moonstones and guardstones</li>
<li>Kuttam Pokuna (Twin Ponds) — Abhayagiri</li>
<li>Lovamahapaya (Brazen Palace) pillars</li>
<li>Samadhi Statue — Abhayagiri</li>
<li>Tissa Wewa, Basawakkulama and the bisokotuwa (valve pit)</li>
<li>Ranmasu Uyana and the Isurumuniya elephant relief</li>
</ul>`;

const CREDITS_HTML = `
<p><strong>Design, code, art &amp; sound</strong><br>Created as an original browser game. All 3D models, textures, characters, animals and audio are generated procedurally in code at load time — characters are sculpted from signed-distance fields and dressed in garments fitted to their bodies. No third-party art or sound assets are used.</p>
<p><strong>Technology</strong><br>Three.js (MIT licence), TypeScript, Vite, Web Audio API, WebGL 2.</p>
<p><strong>Fonts</strong><br>Cinzel, Cormorant Garamond and Inter via Google Fonts (SIL Open Font License).</p>
<p><strong>Music</strong><br>Original generative score in a pentatonic mode with drone, plucked string, bamboo-flute voice and hand drum, synthesised live.</p>
<p><strong>History</strong><br>Historical notes draw on widely published scholarship about the Anuradhapura period. Any errors are our own; architectural reconstructions are artistic interpretations.</p>`;

export function defaultSettings(q: QualityLevel): Settings {
  return { quality: q, renderScale: 1, sensitivity: 1, invertY: false, fov: 62, master: 0.8, music: 0.45, ambience: 0.8, sfx: 0.8, muted: false, timeOfDay: 'Golden Hour', timeFlow: false, showFps: false, autoQuality: true, shadows: true };
}
export function loadSettings(q: QualityLevel): Settings {
  const d = defaultSettings(q);
  try { const s = localStorage.getItem('asl-settings'); if (s) return { ...d, ...JSON.parse(s) }; } catch { /* storage unavailable */ }
  return d;
}
export function saveSettings(s: Settings) { try { localStorage.setItem('asl-settings', JSON.stringify(s)); } catch { /* ignore */ } }
