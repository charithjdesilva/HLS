// Graphics presets + automatic device-tier detection.
export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  level: QualityLevel;
  pixelRatio: number;      // max device pixel ratio used
  renderScale: number;     // multiplier on top (user adjustable)
  shadowSize: number;      // 0 = shadows off
  shadowExtent: number;
  terrainStep: number;     // 1 = full resolution
  vegetation: number;      // density multiplier
  grass: number;           // number of grass instances
  drawDistance: number;    // camera far / fog scale
  textureSize: number;
  bloom: boolean;
  npcDistance: number;
  antialias: boolean;
}

export const PRESETS: Record<QualityLevel, QualitySettings> = {
  low: { level: 'low', pixelRatio: 1, renderScale: 0.85, shadowSize: 1024, shadowExtent: 45, terrainStep: 2, vegetation: 0.45, grass: 6000, drawDistance: 650, textureSize: 256, bloom: false, npcDistance: 70, antialias: false },
  medium: { level: 'medium', pixelRatio: 1.5, renderScale: 1, shadowSize: 2048, shadowExtent: 60, terrainStep: 1, vegetation: 0.75, grass: 16000, drawDistance: 900, textureSize: 512, bloom: true, npcDistance: 110, antialias: false },
  high: { level: 'high', pixelRatio: 2, renderScale: 1, shadowSize: 4096, shadowExtent: 80, terrainStep: 1, vegetation: 1, grass: 34000, drawDistance: 1200, textureSize: 512, bloom: true, npcDistance: 160, antialias: true },
};

export function isTouchDevice(): boolean {
  return (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;
}

export function isMobile(): boolean {
  const ua = navigator.userAgent;
  const iPadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || iPadOS || isTouchDevice();
}

export function detectQuality(gl?: WebGLRenderingContext | WebGL2RenderingContext | null): QualityLevel {
  const mobile = isMobile();
  let renderer = '';
  try {
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    }
  } catch { /* ignore */ }
  const mem = (navigator as any).deviceMemory as number | undefined;
  const cores = navigator.hardwareConcurrency || 4;
  if (/SwiftShader|llvmpipe|Software/i.test(renderer)) return 'low';
  if (mobile) {
    if ((mem !== undefined && mem <= 3) || cores <= 4) return 'low';
    if (/Apple GPU/i.test(renderer) && Math.min(screen.width, screen.height) >= 768) return 'medium';
    if (/Adreno \(TM\) (7[3-9]\d|8\d\d)|Mali-G7[1-9]|Mali-G[0-9]{3}|Immortalis|Xclipse/i.test(renderer)) return 'medium';
    return 'low';
  }
  if (/Intel/i.test(renderer) && !/Arc/i.test(renderer)) return 'medium';
  if ((mem !== undefined && mem <= 4) || cores <= 2) return 'medium';
  return 'high';
}
