// Sky dome, sun, lighting rig and time-of-day controller.
import * as THREE from 'three';
import { clamp, smoothstep, lerp } from '../core/noise';

export const TIME_PRESETS: Record<string, number> = {
  Sunrise: 6.1, Morning: 8.5, Midday: 12.3, 'Golden Hour': 17.15, Sunset: 18.05,
};

const skyVert = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = normalize((modelMatrix * vec4(position,0.0)).xyz);
  vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position,1.0);
  gl_Position = p.xyww;
}`;

export const skyFunctionsGLSL = /* glsl */`
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uSunColor;
uniform float uTime;
uniform float uCloudCover;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5;} return s; }
vec3 skyColor(vec3 dir, bool withSun){
  float y = max(dir.y, -0.1);
  float h = pow(1.0 - clamp(y,0.0,1.0), 3.0);
  vec3 col = mix(uZenith, uHorizon, h);
  float sd = max(dot(dir, uSunDir), 0.0);
  col += uGlow * pow(sd, 6.0) * 0.55 * (0.4 + h);
  col += uGlow * pow(sd, 32.0) * 0.5;
  if (withSun) {
    col += uSunColor * smoothstep(0.9993, 0.99965, sd) * 6.0;
  }
  // below horizon fade to haze
  col = mix(col, uHorizon * 0.9, smoothstep(0.0, -0.1, dir.y));
  return col;
}
`;

const skyFrag = /* glsl */`
${skyFunctionsGLSL}
varying vec3 vDir;
void main(){
  vec3 dir = normalize(vDir);
  vec3 col = skyColor(dir, true);
  // Painterly anime cumulus clouds on a virtual plane
  if (dir.y > 0.0) {
    vec2 uv = dir.xz / (dir.y + 0.12) * 1.4 + vec2(uTime*0.004, uTime*0.0015);
    float n = fbm(uv*0.9);
    float n2 = fbm(uv*2.3 + 7.0);
    float c = smoothstep(0.56 - uCloudCover*0.18, 0.78, n*0.75 + n2*0.35);
    float shade = smoothstep(0.35, 0.9, fbm(uv*0.9 + uSunDir.xz*0.06));
    float sd = max(dot(dir, uSunDir), 0.0);
    vec3 lit = mix(uHorizon*1.05 + uSunColor*0.25, uSunColor*1.25 + vec3(0.1), pow(sd, 3.0)*0.8 + 0.2);
    vec3 dark = mix(uZenith, uHorizon, 0.55) * 0.82;
    vec3 cloud = mix(lit, dark, shade*0.6);
    // silver lining near sun
    cloud += uSunColor * pow(sd, 12.0) * (1.0 - c) * 1.5;
    float fade = smoothstep(0.0, 0.2, dir.y);
    col = mix(col, cloud, c * fade * 0.92);
  }
  // stars when the sun is down
  float night = smoothstep(0.02, -0.12, uSunDir.y);
  if (night > 0.0 && dir.y > 0.0) {
    vec3 sd = dir * 300.0;
    vec3 cell = floor(sd);
    float h = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    vec3 fp = fract(sd) - 0.5;
    float star = step(0.985, h) * smoothstep(0.2, 0.0, length(fp)) * (0.6 + 0.4 * sin(uTime * 2.0 + h * 50.0));
    col += vec3(0.9, 0.95, 1.0) * star * night * smoothstep(0.0, 0.2, dir.y) * 2.0;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class SkySystem {
  mesh: THREE.Mesh;
  sun = new THREE.DirectionalLight(0xffffff, 3);
  hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a4a30, 1.0);
  ambient = new THREE.AmbientLight(0xffffff, 0.15);
  uniforms = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGlow: { value: new THREE.Color() },
    uSunColor: { value: new THREE.Color() },
    uTime: { value: 0 },
    uCloudCover: { value: 0.5 },
  };
  hour = TIME_PRESETS['Golden Hour'];
  timeFlow = false;           // whether time advances
  dayLengthMinutes = 24;      // real minutes per in-game day when flowing
  fog: THREE.Fog;
  baseFog = new THREE.Color();
  sunDir = new THREE.Vector3();
  private shadowTarget = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.SphereGeometry(1, 32, 16);
    const mat = new THREE.ShaderMaterial({
      vertexShader: skyVert, fragmentShader: skyFrag, uniforms: this.uniforms,
      side: THREE.BackSide, depthWrite: false, depthTest: true,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.scale.setScalar(2000);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    scene.add(this.mesh);

    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target, this.hemi, this.ambient);
    scene.add(this.shadowTarget);
    this.fog = new THREE.Fog(0xcccccc, 80, 900);
    scene.fog = this.fog;
    this.apply();
  }

  setShadowQuality(size: number, extent: number) {
    const s = this.sun.shadow;
    s.mapSize.set(size, size);
    const cam = s.camera as THREE.OrthographicCamera;
    cam.left = -extent; cam.right = extent; cam.top = extent; cam.bottom = -extent;
    cam.near = 1; cam.far = 600;
    cam.updateProjectionMatrix();
    if (s.map) { s.map.dispose(); (s as any).map = null; }
    this.sunExtent = extent;
  }
  private sunExtent = 60;

  setHour(h: number) { this.hour = ((h % 24) + 24) % 24; this.apply(); }

  /** Compute sun direction & palette for current hour. */
  apply() {
    const h = this.hour;
    // Simple solar arc: rises in the east (+x) at 6, sets in the west (-x) at 18.2; tilted to the south.
    const t = (h - 6.0) / 12.2;
    const ang = t * Math.PI;
    const elev = Math.sin(ang);
    this.sunDir.set(Math.cos(ang), elev * 0.92, 0.38).normalize();
    if (elev < -0.05) this.sunDir.set(Math.cos(ang), -0.05, 0.38).normalize();
    this.uniforms.uSunDir.value.copy(this.sunDir);

    const e = this.sunDir.y;
    const day = smoothstep(-0.05, 0.35, e);
    const golden = smoothstep(0.45, 0.06, e) * smoothstep(-0.08, 0.04, e);
    const night = smoothstep(0.02, -0.15, e);

    const zenith = new THREE.Color().setRGB(0.03, 0.12, 0.45).lerp(new THREE.Color(0.04, 0.14, 0.4), golden * 0.6).lerp(new THREE.Color(0.03, 0.05, 0.12), night);
    const horizon = new THREE.Color().setRGB(0.36, 0.52, 0.76).lerp(new THREE.Color(1.0, 0.6, 0.26), golden).lerp(new THREE.Color(0.10, 0.10, 0.18), night);
    const glow = new THREE.Color().setRGB(1.0, 0.92, 0.7).lerp(new THREE.Color(1.0, 0.58, 0.22), golden);
    const sunCol = new THREE.Color().setRGB(1.0, 0.96, 0.88).lerp(new THREE.Color(1.0, 0.62, 0.32), golden).lerp(new THREE.Color(0.9, 0.35, 0.2), smoothstep(0.1, -0.02, e));
    this.uniforms.uZenith.value.copy(zenith);
    this.uniforms.uHorizon.value.copy(horizon);
    this.uniforms.uGlow.value.copy(glow);
    this.uniforms.uSunColor.value.copy(sunCol);

    this.sun.color.copy(sunCol);
    this.sun.intensity = lerp(0.0, 3.2, smoothstep(-0.04, 0.2, e)) * (1 - golden * 0.15);
    this.hemi.color.copy(zenith).lerp(new THREE.Color(1, 1, 1), 0.35);
    this.hemi.groundColor.setRGB(0.36, 0.28, 0.18).lerp(new THREE.Color(0.5, 0.3, 0.2), golden * 0.5).multiplyScalar(lerp(0.25, 1, day));
    this.hemi.intensity = lerp(0.18, 1.05, day) + golden * 0.15;
    this.ambient.intensity = lerp(0.12, 0.18, day);
    this.ambient.color.copy(horizon);

    const fogCol = horizon.clone().lerp(zenith, 0.22);
    this.fog.color.copy(fogCol); this.baseFog.copy(fogCol);
    this.fog.near = lerp(60, 160, day) - golden * 20;
    this.fog.far = lerp(500, 1500, day) - golden * 250;
  }

  get isNight() { return this.sunDir.y < -0.02; }
  get goldenAmount() { const e = this.sunDir.y; return smoothstep(0.45, 0.06, e) * smoothstep(-0.08, 0.04, e); }

  update(dt: number, elapsed: number, focus: THREE.Vector3) {
    this.uniforms.uTime.value = elapsed;
    if (this.timeFlow) { this.setHour(this.hour + (dt / 60) * (24 / this.dayLengthMinutes)); }
    // Shadow camera follows focus, snapped to texel grid to avoid shimmering
    const ext = this.sunExtent;
    const texel = (ext * 2) / this.sun.shadow.mapSize.x;
    const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx + this.sunDir.x * 250, focus.y + Math.max(this.sunDir.y, 0.08) * 250, fz + this.sunDir.z * 250);
    this.sun.target.updateMatrixWorld();
    this.mesh.position.copy(focus);
  }
}

export function skyColorCPU(sky: SkySystem, dirY: number): THREE.Color {
  const u = sky.uniforms;
  const h = Math.pow(1 - clamp(dirY, 0, 1), 3);
  return u.uZenith.value.clone().lerp(u.uHorizon.value, h);
}
