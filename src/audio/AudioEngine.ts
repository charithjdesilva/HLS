// Fully procedural Web Audio soundscape (no audio files): wind, birdsong, koel
// calls, insects, water, streams, market murmur, village sounds, monastery bell,
// footsteps per surface, animal calls and a generative traditional-style score.
import * as THREE from 'three';
import { SoundEmitter } from '../core/Context';
import { Surface } from '../world/Heightfield';

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode; private music!: GainNode; private amb!: GainNode; private sfx!: GainNode;
  private noiseBuf!: AudioBuffer; private brownBuf!: AudioBuffer;
  private emitters: { e: SoundEmitter; gain: GainNode; panner: PannerNode; extra?: (t: number, g: GainNode) => void }[] = [];
  private windGain!: GainNode; private windFilter!: BiquadFilterNode;
  private insectGain!: GainNode;
  private nextBird = 0; private nextKoel = 4; private nextMusic = 0; private nextBell = 20; private nextThud = 0;
  volumes = { master: 0.8, music: 0.45, ambience: 0.8, sfx: 0.8 };
  muted = false;
  forestAmount = 0; villageAmount = 0; nightAmount = 0;
  private scale = [146.83, 164.81, 185.0, 220.0, 246.94, 293.66, 329.63, 369.99, 440.0]; // D E F# A B (pentatonic)
  private phraseIdx = 0;

  init(emitters: SoundEmitter[]) {
    if (this.ctx) return;
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    this.master = ctx.createGain(); this.master.connect(comp); comp.connect(ctx.destination);
    this.music = ctx.createGain(); this.amb = ctx.createGain(); this.sfx = ctx.createGain();
    [this.music, this.amb, this.sfx].forEach((g) => g.connect(this.master));
    this.applyVolumes();
    // noise buffers
    const len = ctx.sampleRate * 3;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.brownBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brownBuf.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    // wind bed
    const w = this.loopNoise(this.noiseBuf);
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 500; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.05;
    w.connect(this.windFilter).connect(this.windGain).connect(this.amb);
    // cicadas / crickets
    const ins = this.loopNoise(this.noiseBuf);
    const insF = ctx.createBiquadFilter(); insF.type = 'bandpass'; insF.frequency.value = 5200; insF.Q.value = 8;
    const am = ctx.createGain(); am.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 28; const lfoG = ctx.createGain(); lfoG.gain.value = 0.5; lfo.connect(lfoG).connect(am.gain); lfo.start();
    this.insectGain = ctx.createGain(); this.insectGain.gain.value = 0;
    ins.connect(insF).connect(am).connect(this.insectGain).connect(this.amb);
    for (const e of emitters) this.addEmitter(e);
  }

  private loopNoise(buf: AudioBuffer, rate = 1): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    s.loopStart = Math.random(); s.start(0, Math.random() * 2); return s;
  }

  private addEmitter(e: SoundEmitter) {
    const ctx = this.ctx!;
    const panner = ctx.createPanner();
    panner.panningModel = 'equalpower'; panner.distanceModel = 'linear';
    panner.refDistance = 2; panner.maxDistance = e.radius; panner.rolloffFactor = 1;
    panner.positionX.value = e.pos.x; panner.positionY.value = e.pos.y; panner.positionZ.value = e.pos.z;
    const gain = ctx.createGain(); gain.gain.value = 0;
    gain.connect(panner).connect(this.amb);
    let extra: ((t: number, g: GainNode) => void) | undefined;
    if (e.kind === 'water') {
      const n = this.loopNoise(this.brownBuf, 0.7);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
      const lap = ctx.createGain(); lap.gain.value = 0.6;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.18; const lg = ctx.createGain(); lg.gain.value = 0.4; lfo.connect(lg).connect(lap.gain); lfo.start();
      n.connect(f).connect(lap).connect(gain);
    } else if (e.kind === 'stream') {
      const n = this.loopNoise(this.noiseBuf);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.7;
      const f2 = ctx.createBiquadFilter(); f2.type = 'peaking'; f2.frequency.value = 600; f2.gain.value = 6;
      n.connect(f).connect(f2).connect(gain);
      extra = (t) => { f.frequency.value = 1200 + Math.sin(t * 3.1) * 200 + Math.sin(t * 7.3) * 150; };
    } else if (e.kind === 'market') {
      // crowd murmur: noise through moving formant filters
      for (let k = 0; k < 3; k++) {
        const n = this.loopNoise(this.noiseBuf, 0.9 + k * 0.05);
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 6; f.frequency.value = 400 + k * 500;
        const g = ctx.createGain(); g.gain.value = 0.3;
        n.connect(f).connect(g).connect(gain);
        const base = 350 + k * 450;
        const prevExtra = extra;
        extra = (t, gg) => { prevExtra?.(t, gg); f.frequency.value = base + Math.sin(t * (2.1 + k) + k) * 120 + Math.sin(t * 5.3 + k * 2) * 60; g.gain.value = 0.18 + Math.abs(Math.sin(t * (1.3 + k * 0.7))) * 0.3; };
      }
    } else if (e.kind === 'fire') {
      const n = this.loopNoise(this.noiseBuf);
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800;
      const g = ctx.createGain(); g.gain.value = 0.15;
      n.connect(f).connect(g).connect(gain);
      extra = () => { g.gain.value = Math.random() < 0.08 ? 0.8 : 0.08; };
    } else if (e.kind === 'monastery' || e.kind === 'village') {
      // quiet bed; event sounds triggered elsewhere (bells / pestle)
      const n = this.loopNoise(this.brownBuf, 0.5);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 250;
      const g = ctx.createGain(); g.gain.value = 0.15; n.connect(f).connect(g).connect(gain);
    }
    this.emitters.push({ e, gain, panner, extra });
  }

  applyVolumes() {
    if (!this.ctx) return;
    const m = this.muted ? 0 : this.volumes.master;
    this.master.gain.setTargetAtTime(m, this.ctx.currentTime, 0.1);
    this.music.gain.setTargetAtTime(this.volumes.music * 0.5, this.ctx.currentTime, 0.1);
    this.amb.gain.setTargetAtTime(this.volumes.ambience, this.ctx.currentTime, 0.1);
    this.sfx.gain.setTargetAtTime(this.volumes.sfx, this.ctx.currentTime, 0.1);
  }
  resume() { this.ctx?.resume().catch(() => {}); }
  suspend() { this.ctx?.suspend().catch(() => {}); }

  // ----------------- one-shots -----------------
  private env(g: GainNode, t0: number, a: number, peak: number, dcy: number) {
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dcy);
  }
  private noiseHit(dest: AudioNode, t0: number, type: BiquadFilterType, freq: number, q: number, peak: number, dcy: number, rate = 1) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = rate;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); this.env(g, t0, 0.004, peak, dcy);
    s.connect(f).connect(g).connect(dest); s.start(t0, Math.random() * 2, dcy + 0.05);
  }
  private tone(dest: AudioNode, t0: number, type: OscillatorType, f0: number, f1: number, peak: number, a: number, dur: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = ctx.createGain(); this.env(g, t0, a, peak, dur);
    o.connect(g).connect(dest); o.start(t0); o.stop(t0 + a + dur + 0.05);
    return o;
  }
  private spatial(pos: THREE.Vector3, maxD: number): AudioNode {
    const ctx = this.ctx!;
    const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 6; p.maxDistance = maxD; p.rolloffFactor = 1.2;
    p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
    p.connect(this.amb); return p;
  }

  footstep(surface: Surface, run: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = run ? 1.3 : 1;
    switch (surface) {
      case 'stone': this.noiseHit(this.sfx, t, 'bandpass', 2600, 1.2, 0.16 * v, 0.06); this.noiseHit(this.sfx, t, 'lowpass', 400, 1, 0.12 * v, 0.05); break;
      case 'wood': this.tone(this.sfx, t, 'sine', 190, 120, 0.2 * v, 0.003, 0.09); this.noiseHit(this.sfx, t, 'bandpass', 900, 1, 0.08 * v, 0.06); break;
      case 'water': this.noiseHit(this.sfx, t, 'bandpass', 1500, 0.8, 0.22 * v, 0.25, 0.8); this.noiseHit(this.sfx, t + 0.03, 'highpass', 3000, 0.5, 0.06 * v, 0.2); break;
      case 'mud': this.noiseHit(this.sfx, t, 'lowpass', 600, 2, 0.25 * v, 0.14, 0.6); break;
      case 'sand': this.noiseHit(this.sfx, t, 'highpass', 2500, 0.7, 0.09 * v, 0.1); break;
      case 'grass': this.noiseHit(this.sfx, t, 'highpass', 3200, 0.6, 0.07 * v, 0.09); this.noiseHit(this.sfx, t, 'lowpass', 300, 1, 0.08 * v, 0.06); break;
      default: this.noiseHit(this.sfx, t, 'bandpass', 900, 0.9, 0.13 * v, 0.08); this.noiseHit(this.sfx, t, 'lowpass', 220, 1, 0.12 * v, 0.06);
    }
  }
  land(surface: Surface, k: number) { if (!this.ctx) return; this.footstep(surface, true); this.noiseHit(this.sfx, this.ctx.currentTime, 'lowpass', 180, 1, 0.25 * k + 0.05, 0.15); }
  jump() { if (!this.ctx) return; this.noiseHit(this.sfx, this.ctx.currentTime, 'bandpass', 700, 1, 0.06, 0.08); }
  splash(strength = 1) { if (!this.ctx) return; const t = this.ctx.currentTime; this.noiseHit(this.sfx, t, 'bandpass', 1200, 0.6, 0.35 * strength, 0.5, 0.7); this.noiseHit(this.sfx, t + 0.08, 'bandpass', 2600, 1, 0.12 * strength, 0.35); }
  chime() { if (!this.ctx) return; const t = this.ctx.currentTime; [587.3, 880].forEach((f, i) => this.tone(this.sfx, t + i * 0.07, 'sine', f, f * 0.998, 0.08, 0.005, 1.4)); }
  click() { if (!this.ctx) return; this.tone(this.sfx, this.ctx.currentTime, 'triangle', 1200, 900, 0.05, 0.002, 0.05); }
  door() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(this.sfx, t, 'sawtooth', 160, 120, 0.04, 0.05, 0.35); this.noiseHit(this.sfx, t + 0.3, 'lowpass', 300, 1, 0.15, 0.1); }
  waterDraw() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(this.sfx, t, 'sawtooth', 300, 260, 0.03, 0.2, 1.0); this.noiseHit(this.sfx, t + 1.4, 'bandpass', 1300, 0.7, 0.3, 0.6, 0.6); }
  gate() { if (!this.ctx) return; const t = this.ctx.currentTime; for (let i = 0; i < 6; i++) this.noiseHit(this.sfx, t + i * 0.18, 'bandpass', 500, 3, 0.12, 0.08); this.noiseHit(this.sfx, t + 1.2, 'lowpass', 900, 0.6, 0.3, 1.5, 0.5); }

  animalCall(kind: string, pos: THREE.Vector3) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, dst = this.spatial(pos, 160);
    if (kind === 'peacock') { // loud two-part "may-awe"
      for (const [d, f0, f1] of [[0, 620, 900], [0.42, 900, 520]] as [number, number, number][]) {
        const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t + d); o.frequency.linearRampToValueAtTime(f1, t + d + 0.32);
        const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 3;
        const g = this.ctx.createGain(); this.env(g, t + d, 0.03, 0.22, 0.33);
        o.connect(f).connect(g).connect(dst); o.start(t + d); o.stop(t + d + 0.45);
      }
    } else if (kind === 'elephant') { // low rumble with a short trumpet
      this.tone(dst, t, 'sine', 42, 36, 0.5, 0.4, 2.2);
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t + 1.2); o.frequency.linearRampToValueAtTime(760, t + 1.5); o.frequency.linearRampToValueAtTime(520, t + 2.1);
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 2;
      const g = this.ctx.createGain(); this.env(g, t + 1.2, 0.08, 0.18, 0.9);
      o.connect(f).connect(g).connect(dst); o.start(t + 1.2); o.stop(t + 2.3);
    } else if (kind === 'monkey') {
      for (let i = 0; i < 4; i++) this.tone(dst, t + i * 0.12, 'square', 900 + Math.random() * 300, 600, 0.05, 0.01, 0.08);
    }
  }

  private bird(t: number, gain: number) {
    // varied songbird phrase (bulbul / magpie-robin like whistles)
    const dst = this.amb, n = 2 + Math.floor(Math.random() * 5), base = 1800 + Math.random() * 2200;
    const pan = this.ctx!.createStereoPanner(); pan.pan.value = Math.random() * 2 - 1; pan.connect(dst);
    for (let i = 0; i < n; i++) {
      const f0 = base * (0.8 + Math.random() * 0.5), f1 = f0 * (0.7 + Math.random() * 0.7);
      this.tone(pan, t + i * (0.09 + Math.random() * 0.08), 'sine', f0, f1, 0.03 * gain, 0.01, 0.06 + Math.random() * 0.08);
    }
  }
  private koel(t: number, gain: number) {
    // Asian koel: rising "ku-oo" repeated with increasing pitch
    const pan = this.ctx!.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(this.amb);
    for (let i = 0; i < 4; i++) {
      const p = 1 + i * 0.06, d = i * 0.85;
      this.tone(pan, t + d, 'sine', 640 * p, 660 * p, 0.05 * gain, 0.02, 0.18);
      this.tone(pan, t + d + 0.22, 'sine', 700 * p, 980 * p, 0.06 * gain, 0.04, 0.32);
    }
  }
  private bell(t: number) {
    const dst = this.amb;
    [196, 392.4, 588, 790].forEach((f, i) => this.tone(dst, t, 'sine', f, f * 0.999, [0.08, 0.04, 0.025, 0.012][i], 0.005, 5 - i));
  }
  private thud(t: number, dst: AudioNode) { this.tone(dst, t, 'sine', 110, 60, 0.25, 0.003, 0.18); this.noiseHit(dst, t, 'lowpass', 500, 1, 0.1, 0.08); }

  private musicStep(t: number) {
    const ctx = this.ctx!;
    // drone (tanpura-like): root + fifth, slow beating
    if (this.phraseIdx % 4 === 0) {
      for (const [f, gv] of [[73.42, 0.06], [110.0, 0.04], [146.83, 0.03], [73.6, 0.04]] as [number, number][]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 0.3;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gv, t + 3); g.gain.setValueAtTime(gv, t + 13); g.gain.linearRampToValueAtTime(0.0001, t + 16.5);
        o.connect(lp).connect(g).connect(this.music); o.start(t); o.stop(t + 17);
      }
    }
    // melodic phrase on a plucked string / bamboo flute voice
    const notes = 3 + Math.floor(Math.random() * 4);
    let idx = Math.floor(Math.random() * 5) + 2;
    let tt = t + 0.5;
    const flute = Math.random() < 0.45;
    for (let i = 0; i < notes; i++) {
      idx = Math.max(0, Math.min(this.scale.length - 1, idx + Math.floor(Math.random() * 5) - 2));
      const f = this.scale[idx] * (flute ? 2 : 1);
      const dur = flute ? 0.9 + Math.random() * 1.2 : 0.35 + Math.random() * 0.4;
      if (flute) {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
        const vib = ctx.createOscillator(); vib.frequency.value = 5; const vg = ctx.createGain(); vg.gain.value = f * 0.006; vib.connect(vg).connect(o.frequency); vib.start(tt); vib.stop(tt + dur + 0.3);
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.06, tt + 0.15); g.gain.linearRampToValueAtTime(0.045, tt + dur * 0.8); g.gain.linearRampToValueAtTime(0.0001, tt + dur + 0.25);
        o.connect(g).connect(this.music); o.start(tt); o.stop(tt + dur + 0.3);
        this.noiseHit(this.music, tt, 'bandpass', f * 2, 3, 0.01, dur);
      } else {
        // Karplus-ish pluck via fast-decay triangle + harmonic
        this.tone(this.music, tt, 'triangle', f, f * 0.995, 0.09, 0.004, 1.4);
        this.tone(this.music, tt, 'sine', f * 2, f * 1.99, 0.03, 0.004, 0.8);
      }
      tt += dur;
    }
    // soft hand drum (bera-like) pattern
    if (Math.random() < 0.6) for (let k = 0; k < 8; k++) {
      if (Math.random() < 0.55) { const dt = t + 0.5 + k * 0.5; if (k % 4 === 0) this.tone(this.music, dt, 'sine', 95, 55, 0.12, 0.003, 0.3); else this.noiseHit(this.music, dt, 'bandpass', 1800, 2, 0.025, 0.06); }
    }
    this.phraseIdx++;
  }

  update(dt: number, listener: THREE.Camera, playing: boolean) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx, t = ctx.currentTime;
    const L = ctx.listener;
    const p = listener.position; const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(listener.quaternion);
    if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else (L as any).setPosition(p.x, p.y, p.z);
    for (const em of this.emitters) {
      const d = p.distanceTo(em.e.pos);
      const target = d < em.e.radius * 1.1 ? em.e.gain : 0;
      em.gain.gain.setTargetAtTime(target, t, 0.5);
      if (target > 0) em.extra?.(t, em.gain);
    }
    // wind gusts stronger with altitude and in open areas
    const gust = 0.04 + 0.03 * Math.sin(t * 0.13) * Math.sin(t * 0.31) + Math.max(0, p.y - 12) * 0.002;
    this.windGain.gain.setTargetAtTime(gust * (1 - this.forestAmount * 0.4), t, 0.8);
    this.windFilter.frequency.setTargetAtTime(420 + Math.sin(t * 0.21) * 140, t, 1);
    this.insectGain.gain.setTargetAtTime((0.008 + this.forestAmount * 0.02) * (0.4 + this.nightAmount), t, 1);
    if (!playing) { this.nextMusic = Math.min(this.nextMusic, t + 2); }
    if (t > this.nextBird) { this.bird(t + 0.05, 0.4 + this.forestAmount * 0.9 + this.villageAmount * 0.3); this.nextBird = t + (1 - this.forestAmount * 0.6) * (1.5 + Math.random() * 4) * (1 + this.nightAmount * 6); }
    if (t > this.nextKoel) { if (this.nightAmount < 0.5) this.koel(t + 0.1, 0.6 + this.forestAmount * 0.6); this.nextKoel = t + 25 + Math.random() * 35; }
    if (t > this.nextMusic) { this.musicStep(t + 0.1); this.nextMusic = t + 4.5 + Math.random() * 4; }
    if (t > this.nextBell) {
      const mon = this.emitters.find((e) => e.e.kind === 'monastery');
      if (mon && p.distanceTo(mon.e.pos) < 260) { const s = this.spatial(mon.e.pos, 400); this.bell(t); void s; }
      this.nextBell = t + 40 + Math.random() * 40;
    }
    if (t > this.nextThud) {
      const vil = this.emitters.find((e) => e.e.kind === 'village');
      if (vil && p.distanceTo(vil.e.pos) < 70) { const s = this.spatial(new THREE.Vector3(-33, 5, 194), 70); for (let i = 0; i < 6; i++) this.thud(t + i * 0.98, s); }
      this.nextThud = t + 6;
    }
    void dt;
  }
}
