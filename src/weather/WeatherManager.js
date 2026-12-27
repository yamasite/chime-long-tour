import * as THREE from 'three';
import { clamp, lerp } from '../utils.js';

const LAT = 23.004, LON = 113.318; // 长隆度假区中心（广州番禺）

export function wmoToKind(code) {
  code = Number(code);
  if (code === 0) return 'clear';
  if (code === 1 || code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 51 && code <= 57) || code === 80) return 'drizzle';
  if ((code >= 61 && code <= 65) || code === 81) return 'rain';
  if (code === 66 || code === 67 || code === 82) return 'heavy_rain';
  if (code >= 71 && code <= 86) return 'snow';
  if (code >= 95 && code <= 99) return 'thunderstorm';
  return 'partly';
}

export const KIND_META = {
  clear: { label: '晴朗', iconDay: '☀️', iconNight: '🌙', cloud: 0.12, rain: 0, fogAdd: 0 },
  partly: { label: '多云间晴', iconDay: '⛅', iconNight: '🌙', cloud: 0.38, rain: 0, fogAdd: 0.00004 },
  cloudy: { label: '多云', iconDay: '☁️', iconNight: '☁️', cloud: 0.76, rain: 0, fogAdd: 0.00012 },
  overcast: { label: '阴天', iconDay: '☁️', iconNight: '☁️', cloud: 0.95, rain: 0, fogAdd: 0.00028 },
  fog: { label: '雾/霾', iconDay: '🌫️', iconNight: '🌫️', cloud: 0.86, rain: 0, fogAdd: 0.0038 },
  drizzle: { label: '小雨', iconDay: '🌦️', iconNight: '🌧️', cloud: 0.88, rain: 0.5, fogAdd: 0.0005 },
  rain: { label: '中雨', iconDay: '🌧️', iconNight: '🌧️', cloud: 0.96, rain: 0.95, fogAdd: 0.0009 },
  heavy_rain: { label: '大到暴雨', iconDay: '🌧️', iconNight: '🌧️', cloud: 1.0, rain: 1.5, fogAdd: 0.0014 },
  thunderstorm: { label: '雷雨', iconDay: '⛈️', iconNight: '⛈️', cloud: 1.0, rain: 1.35, fogAdd: 0.0011, lightning: true },
  snow: { label: '降雪', iconDay: '❄️', iconNight: '❄️', cloud: 0.92, rain: 0, snow: 1.0, fogAdd: 0.0007 }
};

export const WEATHER_PRESETS = [
  { key: 'live', label: '📡 跟随实时天气', desc: '实时读取广州番禺气象数据' },
  { key: 'sunny_day', label: '☀️ 晴朗正午（演示）', desc: '阳光灿烂、蓝天积云', kind: 'clear', hour: 12.5, wind: 10 },
  { key: 'sunset', label: '🌇 金色黄昏', desc: '晚霞漫天、暖色夕阳', kind: 'clear', hour: 17.45, cloud: 0.28, wind: 12 },
  { key: 'partly', label: '⛅ 多云间晴', desc: '云层流动、光影斑驳', kind: 'partly', hour: 13.2, wind: 15 },
  { key: 'overcast', label: '☁️ 阴云密布', desc: '低垂厚云、柔和漫射光', kind: 'overcast', hour: 13.5, wind: 18 },
  { key: 'light_rain', label: '🌦️ 绵绵小雨', desc: '细雨飘落、地面积水涟漪', kind: 'drizzle', hour: 14.5, wind: 16 },
  { key: 'heavy_rain', label: '🌧️ 大到暴雨', desc: '密集雨幕、湿滑地面与浓雾', kind: 'heavy_rain', hour: 15.2, wind: 34 },
  { key: 'storm', label: '⛈️ 雷雨交加', desc: '暴雨 + 闪电划破天空 + 雷鸣声', kind: 'thunderstorm', hour: 15.6, wind: 42 },
  { key: 'fog', label: '🌫️ 大雾弥漫', desc: '能见度降低、雾中漫游', kind: 'fog', hour: 10.5, wind: 5 },
  { key: 'snow', label: '❄️ 浪漫飘雪（彩蛋）', desc: '雪花纷飞、南国飘雪奇景', kind: 'snow', hour: 11.5, wind: 12 },
  { key: 'night', label: '🌃 璀璨夜景', desc: '星空明月、园区灯光全开', kind: 'clear', hour: 20.6, wind: 12 }
];

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
}
`;

const SKY_FRAG = `
precision highp float;
varying vec3 vDir;
uniform vec3 uTopColor;
uniform vec3 uHorizonColor;
uniform vec3 uBottomColor;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uSunColor;
uniform vec3 uCloudLit;
uniform vec3 uCloudShadow;
uniform vec3 uFogColor;
uniform vec3 uGroundBounce;
uniform float uNight;
uniform float uCloudCover;
uniform float uTime;
uniform float uLightning;
uniform float uSunStrength;
uniform float uSunsetGlow;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise2(p);
    p = p * 2.03 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vDir);
  vec3 sd = normalize(uSunDir);
  float y = dir.y;
  float sunDot = max(dot(dir, sd), 0.0);

  // Sky base gradient with smooth atmospheric horizon blend to fog color
  float t1 = smoothstep(-0.02, 0.48, y);
  vec3 sky = mix(uHorizonColor, uTopColor, t1);
  // Localized warm sunset scattering halo near setting sun
  float sunHaloLow = pow(sunDot, 5.0) * exp(-abs(y - 0.04) * 5.5) * uSunsetGlow;
  sky += vec3(1.0, 0.42, 0.12) * sunHaloLow * (1.0 - uCloudCover * 0.55) * 0.42;
  sky += uSunColor * pow(sunDot, 16.0) * 0.22 * uSunStrength * (1.0 - uCloudCover * 0.8) * (1.0 - uNight);

  if (y < 0.02) {
    float g = smoothstep(0.02, -0.25, y);
    sky = mix(sky, uGroundBounce, g);
  }

  // Stars at night
  if (uNight > 0.05 && y > 0.03) {
    vec3 sdv = dir * 320.0;
    vec2 cell = floor(sdv.xz / max(0.35, dir.y + 0.45));
    float h = hash21(cell + floor(sdv.xy * 0.13));
    if (h > 0.993) {
      vec2 f = fract(sdv.xz / max(0.35, dir.y + 0.45)) - 0.5;
      float star = smoothstep(0.26, 0.0, length(f)) * (0.7 + 0.3 * sin(uTime * 3.0 + h * 100.0));
      sky += vec3(0.92, 0.96, 1.0) * star * uNight * (1.0 - uCloudCover * 0.92) * smoothstep(0.03, 0.18, y) * 2.2;
    }
  }

  // Sun disc & corona
  float sunMask = (1.0 - uCloudCover * 0.85) * uSunStrength * (1.0 - uNight);
  sky += uSunColor * pow(sunDot, 10.0) * 0.3 * sunMask;
  sky += uSunColor * pow(sunDot, 260.0) * 2.0 * sunMask;
  sky += vec3(1.0, 0.97, 0.88) * smoothstep(0.9991, 0.9997, sunDot) * sunMask * 4.0;

  // Moon disc & soft halo
  float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
  sky += vec3(0.5, 0.62, 0.85) * pow(moonDot, 24.0) * 0.35 * uNight * (1.0 - uCloudCover * 0.8);
  sky += vec3(0.94, 0.96, 1.0) * smoothstep(0.9991, 0.9996, moonDot) * uNight * (1.0 - uCloudCover * 0.85) * 2.0;

  // Multi-tone cumulus clouds with silver lining
  if (y > -0.02) {
    float safeY = max(y, 0.04);
    vec2 cp = dir.xz / safeY * 1.25 + vec2(uTime * 0.0055, uTime * 0.0028);
    float n = fbm(cp);
    float threshold = mix(0.59, 0.19, uCloudCover);
    float cloud = smoothstep(threshold, threshold + 0.22, n) * smoothstep(-0.01, 0.13, y);
    float shadeN = fbm(cp * 1.8 + 4.2);
    float shadeFactor = smoothstep(0.22, 0.86, shadeN);
    vec3 cloudCol = mix(uCloudLit, uCloudShadow, shadeFactor * (0.28 + uCloudCover * 0.62));
    // Silver lining rim when cloud edge faces sun
    float silver = pow(sunDot, 10.0) * (1.0 - cloud) * smoothstep(threshold - 0.06, threshold + 0.08, n);
    cloudCol += vec3(1.0, 0.96, 0.86) * silver * uSunStrength * (1.0 - uNight) * 0.55;
    sky = mix(sky, cloudCol, clamp(cloud * (0.78 + uCloudCover * 0.22), 0.0, 1.0));
    float blanket = smoothstep(0.74, 1.0, uCloudCover) * smoothstep(-0.02, 0.35, y);
    sky = mix(sky, uCloudShadow, blanket * 0.5);
    // Horizon mist softening above horizon so cloud bottom melts into haze
    sky = mix(uFogColor, sky, smoothstep(-0.02, 0.09, y));
  } else {
    sky = mix(uFogColor, sky, smoothstep(-0.12, 0.0, y));
  }

  sky += vec3(0.8, 0.88, 1.0) * uLightning * 0.9;
  gl_FragColor = vec4(sky, 1.0);
}
`;

const RAIN_VERT = `
attribute vec3 aSeed;
attribute float aEnd;
uniform float uTime;
uniform vec3 uCamPos;
uniform float uWindX;
uniform float uWindZ;
uniform float uRainAmount;
varying float vAlpha;
void main() {
  if (aSeed.x > uRainAmount) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }
  float boxW = 130.0;
  float boxH = 95.0;
  float fallSpeed = 48.0;
  float x = mod(aSeed.x * boxW + uTime * uWindX, boxW) - boxW * 0.5;
  float y = mod(aSeed.y * boxH - uTime * fallSpeed, boxH) - 20.0;
  float z = mod(aSeed.z * boxW + uTime * uWindZ, boxW) - boxW * 0.5;
  vec3 base = vec3(uCamPos.x + x, uCamPos.y + y, uCamPos.z + z);
  vec3 vel = normalize(vec3(uWindX, -fallSpeed, uWindZ));
  vec3 pos = base + vel * (aEnd * 1.85);
  vec4 mv = viewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float distFade = 1.0 - clamp(length(mv.xyz) / 85.0, 0.0, 1.0);
  vAlpha = 0.56 * distFade;
}
`;

const RAIN_FRAG = `
precision mediump float;
varying float vAlpha;
uniform vec3 uColor;
void main() {
  if (vAlpha < 0.01) discard;
  gl_FragColor = vec4(uColor, vAlpha);
}
`;

const SNOW_VERT = `
attribute vec3 aSeed;
uniform float uTime;
uniform vec3 uCamPos;
uniform float uWindX;
varying float vAlpha;
void main() {
  float boxW = 110.0;
  float boxH = 80.0;
  float x = mod(aSeed.x * boxW + uTime * (uWindX * 0.5 + sin(uTime * 0.7 + aSeed.z * 30.0) * 2.0), boxW) - boxW * 0.5;
  float y = mod(aSeed.y * boxH - uTime * 5.5, boxH) - 10.0;
  float z = mod(aSeed.z * boxW + cos(uTime * 0.5 + aSeed.x * 20.0) * 2.0, boxW) - boxW * 0.5;
  vec3 pos = vec3(uCamPos.x + x, uCamPos.y + y, uCamPos.z + z);
  vec4 mv = viewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(160.0 / max(2.0, -mv.z), 2.0, 10.0);
  vAlpha = 1.0 - clamp(length(mv.xyz) / 65.0, 0.0, 1.0);
}
`;

const SNOW_FRAG = `
precision mediump float;
varying float vAlpha;
void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  float a = smoothstep(0.5, 0.12, d) * vAlpha * 0.9;
  if (a < 0.02) discard;
  gl_FragColor = vec4(0.96, 0.98, 1.0, a);
}
`;

export class WeatherManager {
  constructor({ scene, camera, renderer, onChange, onThunder }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.onChange = onChange || (() => {});
    this.onThunder = onThunder || (() => {});

    this.liveData = null; // { kind, temp, humidity, windKmph, windDir, cloudCover, isDay, high, low, sunrise, sunset, hourly, code, precip, pressure, visibilityKm, updatedAt }
    this.dataSource = 'Open-Meteo';
    this.lastFetchTime = 0;
    this.mode = 'live'; // 'live' or preset key
    this.activeKind = 'clear';
    this.timeOverride = null; // null = real Guangzhou clock

    // Smoothed params
    this.curCloud = 0.15;
    this.curRain = 0;
    this.curSnow = 0;
    this.curFogAdd = 0;
    this.curWind = 12;
    this.lightningVal = 0;
    this.nextLightningAt = 6;
    this.clockAccum = 0;

    this.materials = { ground: [], buildings: [], lamps: [], accents: [] };
    this._initLightsAndSky();
    this._initPrecipitation();
    this.fetchLiveWeather();
  }

  registerMaterial(type, mat) {
    if (this.materials[type]) this.materials[type].push(mat);
  }

  _initLightsAndSky() {
    this.hemi = new THREE.HemisphereLight(0xcce6ff, 0x56724b, 1.05);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff5dc, 2.2);
    this.sun.position.set(200, 380, 150);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -175; sc.right = 175; sc.top = 175; sc.bottom = -175;
    sc.near = 10; sc.far = 1300;
    this.sun.shadow.bias = -0.00015;
    this.sun.shadow.normalBias = 0.45;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    // Moon fill directional for night
    this.moonLight = new THREE.DirectionalLight(0x7fa4ff, 0.0);
    this.moonLight.position.set(-120, 220, -150);
    this.scene.add(this.moonLight);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.18);
    this.scene.add(this.ambient);
    // Lightning flash light (no shadow)
    this.flashLight = new THREE.DirectionalLight(0xdceaff, 0);
    this.flashLight.position.set(100, 400, 50);
    this.scene.add(this.flashLight);

    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(0x1c72d8) },
      uHorizonColor: { value: new THREE.Color(0xb4dcff) },
      uBottomColor: { value: new THREE.Color(0x9fc3e8) },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
      uMoonDir: { value: new THREE.Vector3(-0.4, 0.65, -0.4).normalize() },
      uSunColor: { value: new THREE.Color(0xffe6b8) },
      uCloudLit: { value: new THREE.Color(0xffffff) },
      uCloudShadow: { value: new THREE.Color(0xd0d8e4) },
      uNight: { value: 0 },
      uCloudCover: { value: 0.12 },
      uTime: { value: 0 },
      uLightning: { value: 0 },
      uSunStrength: { value: 1 },
      uFogColor: { value: new THREE.Color(0xcfe6ff) },
      uGroundBounce: { value: new THREE.Color(0x5d6e46) },
      uSunsetGlow: { value: 0 }
    };
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
      uniforms: this.skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(9000, 40, 24), this.skyMat);
    this.skyMesh.renderOrder = -100;
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);
    this.scene.fog = new THREE.FogExp2(0xcfe6ff, 0.00032);

    // Sky-driven IBL environment (bakes current sky shader into PMREM so metal/glass/water reflect real sky!)
    this.envScene = new THREE.Scene();
    const envSphere = new THREE.Mesh(new THREE.SphereGeometry(80, 32, 20), this.skyMat);
    this.envScene.add(envSphere);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this._envRT = null;
    this._pmremTimer = 99;
  }

  _initPrecipitation() {
    // Rain lines
    const count = 6500;
    const positions = new Float32Array(count * 2 * 3);
    const seeds = new Float32Array(count * 2 * 3);
    const ends = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const sx = Math.random(), sy = Math.random(), sz = Math.random();
      for (let k = 0; k < 2; k++) {
        const idx = i * 2 + k;
        seeds[idx * 3] = sx; seeds[idx * 3 + 1] = sy; seeds[idx * 3 + 2] = sz;
        ends[idx] = k;
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    rg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    rg.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    this.rainUniforms = {
      uTime: { value: 0 }, uCamPos: { value: new THREE.Vector3() },
      uWindX: { value: 6 }, uWindZ: { value: 2 }, uRainAmount: { value: 0 },
      uColor: { value: new THREE.Color(0xbfd9f2) }
    };
    this.rainMat = new THREE.ShaderMaterial({
      vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG,
      uniforms: this.rainUniforms, transparent: true, depthWrite: false
    });
    this.rainLines = new THREE.LineSegments(rg, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // Snow points
    const scount = 3500;
    const spos = new Float32Array(scount * 3);
    const sseeds = new Float32Array(scount * 3);
    for (let i = 0; i < scount * 3; i++) sseeds[i] = Math.random();
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(spos, 3));
    sg.setAttribute('aSeed', new THREE.BufferAttribute(sseeds, 3));
    this.snowUniforms = {
      uTime: { value: 0 }, uCamPos: { value: new THREE.Vector3() }, uWindX: { value: 4 }
    };
    this.snowMat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERT, fragmentShader: SNOW_FRAG,
      uniforms: this.snowUniforms, transparent: true, depthWrite: false
    });
    this.snowPoints = new THREE.Points(sg, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);

    // Ground rain splash rings (instanced)
    const ringGeo = new THREE.RingGeometry(0.55, 0.78, 18);
    ringGeo.rotateX(-Math.PI / 2);
    this.splashMat = new THREE.MeshBasicMaterial({ color: 0xd9eeff, transparent: true, opacity: 0.35, depthWrite: false });
    this.splashMesh = new THREE.InstancedMesh(ringGeo, this.splashMat, 130);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.visible = false;
    this.splashSeeds = Array.from({ length: 130 }, () => ({
      dx: (Math.random() - 0.5) * 56, dz: (Math.random() - 0.5) * 56, phase: Math.random()
    }));
    this.scene.add(this.splashMesh);
    this._dummy = new THREE.Object3D();
  }

  _getGuangzhouHour() {
    // Convert current UTC instant to Asia/Shanghai (UTC+8) hour fraction
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    const gz = new Date(utcMs + 8 * 3600000);
    return gz.getHours() + gz.getMinutes() / 60 + gz.getSeconds() / 3600;
  }

  async fetchLiveWeather() {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    this.lastFetchTime = performance.now();
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,relative_humidity_2m,is_day,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m,cloud_cover,surface_pressure,visibility,apparent_temperature&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset&forecast_days=2&timezone=Asia%2FShanghai`;
      const r = await fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const c = j.current || {};
      const d = j.daily || {};
      const parseH = (s, def) => {
        if (!s) return def;
        const m = /T(\d+):(\d+)/.exec(s);
        return m ? parseInt(m[1]) + parseInt(m[2]) / 60 : def;
      };
      // hourly next 8 slots
      const hourly = [];
      if (j.hourly && Array.isArray(j.hourly.time)) {
        const nowIso = c.time || '';
        let startIdx = j.hourly.time.findIndex(t => t >= nowIso.slice(0, 13));
        if (startIdx < 0) startIdx = 0;
        for (let i = startIdx; i < Math.min(j.hourly.time.length, startIdx + 8); i += 2) {
          hourly.push({
            time: j.hourly.time[i].slice(11, 16),
            temp: j.hourly.temperature_2m[i],
            pop: j.hourly.precipitation_probability ? j.hourly.precipitation_probability[i] : null,
            kind: wmoToKind(j.hourly.weather_code[i])
          });
        }
      }
      this.liveData = {
        code: c.weather_code ?? 0,
        kind: wmoToKind(c.weather_code ?? 0),
        temp: Math.round((c.temperature_2m ?? 20) * 10) / 10,
        feelsLike: c.apparent_temperature != null ? Math.round(c.apparent_temperature) : Math.round(c.temperature_2m ?? 20),
        humidity: c.relative_humidity_2m ?? 60,
        windKmph: c.wind_speed_10m ?? 10,
        windDir: c.wind_direction_10m ?? 0,
        cloudCover: (c.cloud_cover ?? 10) / 100,
        precip: c.precipitation ?? 0,
        pressure: c.surface_pressure ?? 1013,
        visibilityKm: c.visibility != null ? Math.round(c.visibility / 100) / 10 : 10,
        high: d.temperature_2m_max ? d.temperature_2m_max[0] : null,
        low: d.temperature_2m_min ? d.temperature_2m_min[0] : null,
        sunrise: parseH(d.sunrise ? d.sunrise[0] : '', 7.08),
        sunset: parseH(d.sunset ? d.sunset[0] : '', 17.8),
        sunriseStr: d.sunrise ? d.sunrise[0].slice(11, 16) : '07:05',
        sunsetStr: d.sunset ? d.sunset[0].slice(11, 16) : '17:48',
        updatedAt: (c.time || '').replace('T', ' ') || '刚刚',
        hourly
      };
      this.dataSource = 'Open-Meteo 实时气象';
    } catch (e) {
      clearTimeout(timer);
      try {
        const ctrl2 = new AbortController();
        const t2 = setTimeout(() => ctrl2.abort(), 8000);
        const r2 = await fetch('https://wttr.in/Guangzhou?format=j1', { signal: ctrl2.signal });
        clearTimeout(t2);
        const j2 = await r2.json();
        const cc = j2.current_condition[0];
        const w = j2.weather[0];
        const codeMap = { '113': 0, '116': 2, '119': 3, '122': 3, '143': 45, '176': 61, '200': 95, '296': 61, '302': 63, '356': 82, '386': 95 };
        const code = codeMap[cc.weatherCode] ?? 2;
        this.liveData = {
          code, kind: wmoToKind(code), temp: Number(cc.temp_C), feelsLike: Number(cc.FeelsLikeC),
          humidity: Number(cc.humidity), windKmph: Number(cc.windspeedKmph), windDir: 90,
          cloudCover: Number(cc.cloudcover || 0) / 100, precip: Number(cc.precipMM || 0), pressure: Number(cc.pressure || 1013),
          visibilityKm: Number(cc.visibility || 10), high: Number(w.maxtempC), low: Number(w.mintempC),
          sunrise: 7.08, sunset: 17.8, sunriseStr: '07:05', sunsetStr: '17:48',
          updatedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' }), hourly: []
        };
        this.dataSource = 'wttr.in 实时气象（备用源）';
      } catch (_) {
        // Offline default fallback
        this.liveData = {
          code: 0, kind: 'clear', temp: 16, feelsLike: 16, humidity: 52, windKmph: 12, windDir: 45, cloudCover: 0.12,
          precip: 0, pressure: 1018, visibilityKm: 12, high: 21, low: 11,
          sunrise: 7.08, sunset: 17.8, sunriseStr: '07:05', sunsetStr: '17:48',
          updatedAt: '离线默认', hourly: []
        };
        this.dataSource = '离线默认气候值（未连上天气服务）';
      }
    }
    if (this.mode === 'live') this.onChange(this.getInfo());
  }

  setMode(modeKey) {
    this.mode = modeKey;
    if (modeKey === 'live') {
      this.timeOverride = null;
      if (this.liveData) this.activeKind = this.liveData.kind;
      this.onChange(this.getInfo());
      return;
    }
    const preset = WEATHER_PRESETS.find(p => p.key === modeKey);
    if (!preset) return;
    this.activeKind = preset.kind;
    this.timeOverride = preset.hour !== undefined ? preset.hour : this._getGuangzhouHour();
    if (preset.key === 'night') this.timeOverride = 20.6;
    this.onChange(this.getInfo());
  }

  setTimeHour(h) {
    this.timeOverride = h;
    this.onChange(this.getInfo());
  }

  setDayOrNight(wantDay) {
    // toggle between bright noon and pleasant night, preserving live kind when live
    this.timeOverride = wantDay ? 12.2 : 20.3;
    if (this.mode !== 'live') {
      // keep current weather kind unless preset forces specific kind
      if (this.mode === 'night' && wantDay) this.mode = 'custom_day';
    }
    this.onChange(this.getInfo());
  }

  getEffectiveKind() {
    if (this.mode === 'live') return this.liveData ? this.liveData.kind : 'clear';
    return this.activeKind || 'clear';
  }

  getInfo() {
    const kind = this.getEffectiveKind();
    const meta = KIND_META[kind] || KIND_META.clear;
    const isLive = this.mode === 'live';
    const d = this.liveData;
    const simHour = this.timeOverride !== null ? this.timeOverride : this._getGuangzhouHour();
    const sr = d ? d.sunrise : 7.08, ss = d ? d.sunset : 17.8;
    const isDay = simHour >= sr - 0.2 && simHour <= ss + 0.2;
    const hh = Math.floor(simHour) % 24;
    const mm = Math.floor((simHour - Math.floor(simHour)) * 60);
    return {
      isLive, mode: this.mode, kind, kindLabel: meta.label,
      icon: isDay ? meta.iconDay : meta.iconNight,
      temp: d ? d.temp : 20, feelsLike: d ? d.feelsLike : 20,
      humidity: d ? d.humidity : 60, windKmph: d ? d.windKmph : 12,
      cloudCover: d ? d.cloudCover : 0.15,
      precip: d ? d.precip : 0, pressure: d ? d.pressure : 1013, visibilityKm: d ? d.visibilityKm : 10,
      high: d ? d.high : null, low: d ? d.low : null,
      sunriseStr: d ? d.sunriseStr : '07:05', sunsetStr: d ? d.sunsetStr : '17:48',
      updatedAt: d ? d.updatedAt : '--', source: this.dataSource,
      hourly: d ? d.hourly : [],
      simHourText: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
      simHour, isDay,
      timeOverridden: this.timeOverride !== null
    };
  }

  update(dt, elapsed) {
    const kind = this.getEffectiveKind();
    const meta = KIND_META[kind] || KIND_META.clear;
    const d = this.liveData;
    const isLive = this.mode === 'live';

    const targetCloud = (isLive && d) ? lerp(meta.cloud, d.cloudCover, 0.65) : meta.cloud;
    const targetRain = meta.rain || 0;
    const targetSnow = meta.snow || 0;
    const targetFogAdd = meta.fogAdd || 0;
    let targetWind = (isLive && d) ? d.windKmph : 14;
    if (!isLive) {
      const p = WEATHER_PRESETS.find(p => p.key === this.mode);
      if (p && p.wind !== undefined) targetWind = p.wind;
    }

    const k = Math.min(1, dt * 1.4);
    this.curCloud = lerp(this.curCloud, clamp(targetCloud, 0.03, 1), k);
    this.curRain = lerp(this.curRain, targetRain, k);
    this.curSnow = lerp(this.curSnow, targetSnow, k);
    this.curFogAdd = lerp(this.curFogAdd, targetFogAdd, k);
    this.curWind = lerp(this.curWind, targetWind, k);

    const simHour = this.timeOverride !== null ? this.timeOverride : this._getGuangzhouHour();
    const sr = d ? d.sunrise : 7.08, ss = d ? d.sunset : 17.8;

    // Sun position & day/night factor
    let dayProgress = (simHour - sr) / (ss - sr);
    const alt = dayProgress >= 0 && dayProgress <= 1 ? Math.sin(dayProgress * Math.PI) : -0.25;
    // dayFactor ramps 0 at night to 1 when sun well above horizon; twilight around sunrise/sunset
    let dayFactor = clamp((alt + 0.12) / 0.42, 0, 1);
    let sunsetFactor = 0;
    if (alt > -0.22 && alt < 0.32) {
      sunsetFactor = Math.sin(clamp((alt + 0.22) / 0.54, 0, 1) * Math.PI);
    }
    const nightFactor = 1 - dayFactor;
    const overcastDim = clamp(this.curCloud * 0.65 + this.curRain * 0.25, 0, 0.82);

    // Sky colors
    const clearTop = new THREE.Color(0x2b82e6);
    const clearHor = new THREE.Color(0xcbe9ff);
    const nightTop = new THREE.Color(0x040918);
    const nightHor = new THREE.Color(0x112540);
    const duskTop = new THREE.Color(0x33518f);
    const duskHor = new THREE.Color(0xff9859);
    const greyTop = new THREE.Color(kind === 'rain' || kind === 'heavy_rain' || kind === 'thunderstorm' ? 0x3e4b5c : 0x758495);
    const greyHor = new THREE.Color(kind === 'fog' ? 0xb8c1cc : 0xaab6c4);

    const topC = clearTop.clone().lerp(greyTop, clamp(overcastDim, 0, 1));
    const horC = clearHor.clone().lerp(greyHor, clamp(overcastDim, 0, 1));
    // apply dusk tint
    if (sunsetFactor > 0.01) {
      topC.lerp(duskTop, sunsetFactor * 0.65 * (1 - overcastDim * 0.6));
      horC.lerp(duskHor, sunsetFactor * 0.85 * (1 - overcastDim * 0.5));
    }
    // apply night blend
    topC.lerp(nightTop, nightFactor);
    horC.lerp(nightHor, nightFactor);

    const u = this.skyUniforms;
    u.uTopColor.value.copy(topC);
    u.uHorizonColor.value.copy(horC);
    u.uBottomColor.value.copy(horC).multiplyScalar(0.85);
    u.uNight.value = nightFactor;
    u.uCloudCover.value = this.curCloud;
    u.uTime.value = elapsed;

    // Sun direction vector
    const pProg = clamp(dayProgress, 0, 1);
    const sunDir = new THREE.Vector3(Math.cos(pProg * Math.PI) * 0.88, Math.max(0.03, alt), 0.52).normalize();
    u.uSunDir.value.copy(sunDir);

    // Cloud lit / shadow colors
    const litDay = new THREE.Color(0xffffff).lerp(new THREE.Color(0xffc890), sunsetFactor * 0.75);
    const litNight = new THREE.Color(0x24344f);
    u.uCloudLit.value.copy(litDay).lerp(litNight, nightFactor).multiplyScalar(1 - overcastDim * 0.28);
    const shDay = new THREE.Color(0xc8d3e2).lerp(greyTop, 0.4).lerp(new THREE.Color(0x3d4a5c), overcastDim * 0.6);
    u.uCloudShadow.value.copy(shDay).lerp(new THREE.Color(0x121d30), nightFactor);

    // Lightning flashes for thunderstorm
    if (meta.lightning || kind === 'thunderstorm') {
      this.nextLightningAt -= dt;
      if (this.nextLightningAt <= 0) {
        this.lightningVal = 1.0;
        this.nextLightningAt = 4.5 + Math.random() * 10;
        const delay = 500 + Math.random() * 1800;
        setTimeout(() => this.onThunder(), delay);
      }
    }
    if (this.lightningVal > 0.01) {
      this.lightningVal *= Math.pow(0.08, dt); // fast decay with flicker
      if (Math.random() < 0.18) this.lightningVal = Math.min(1, this.lightningVal + 0.35);
    } else this.lightningVal = 0;
    u.uLightning.value = this.lightningVal;
    this.flashLight.intensity = this.lightningVal * 4.0;
    u.uFogColor.value.copy(horC);
    u.uSunsetGlow.value = sunsetFactor;
    u.uGroundBounce.value.setHex(0x5f7048).multiplyScalar(1 - overcastDim * 0.35).lerp(new THREE.Color(0x111b2a), nightFactor);

    // Fog & lighting
    const fogDensity = 0.00028 + this.curFogAdd + nightFactor * 0.00012 + this.curCloud * 0.00008;
    this.scene.fog.density = fogDensity;
    this.scene.fog.color.copy(horC).lerp(new THREE.Color(0xffffff), this.lightningVal * 0.6);

    // Directional sun/moon light follows player so shadows stay crisp nearby
    const camP = this.camera.position;
    this.skyMesh.position.set(camP.x, 0, camP.z);
    this.sun.position.set(camP.x + sunDir.x * 440, Math.max(95, sunDir.y * 520), camP.z + sunDir.z * 440);
    this.sun.target.position.set(camP.x, 0, camP.z);
    this.sun.target.updateMatrixWorld();
    this.sun.color.setHex(0xffeed2).lerp(new THREE.Color(0xffab5e), sunsetFactor * 0.85);
    const sunDayInt = (1 - nightFactor) * (2.75 * (1 - overcastDim * 0.86)) + 0.2 * (1 - nightFactor);
    this.sun.intensity = sunDayInt;
    this.sun.castShadow = nightFactor < 0.85 && overcastDim < 0.82;

    this.moonLight.intensity = nightFactor * (0.55 - this.curCloud * 0.25);
    this.hemi.intensity = lerp(1.05, 0.56, nightFactor) * (1 - overcastDim * 0.22);
    this.hemi.color.copy(horC).lerp(new THREE.Color(0xffffff), 0.4);
    this.hemi.groundColor.setHex(0x5a7352).lerp(new THREE.Color(0x162030), nightFactor * 0.8);
    this.ambient.intensity = lerp(0.16, 0.28, nightFactor);

    // Precipitation updates
    this.rainUniforms.uTime.value = elapsed;
    this.rainUniforms.uCamPos.value.copy(camP);
    const wRad = (d ? d.windDir : 45) * Math.PI / 180;
    this.rainUniforms.uWindX.value = Math.sin(wRad) * this.curWind * 0.35;
    this.rainUniforms.uWindZ.value = -Math.cos(wRad) * this.curWind * 0.35;
    this.rainUniforms.uRainAmount.value = clamp(this.curRain, 0, 1.5) / 1.5;
    this.rainLines.visible = this.curRain > 0.03;
    this.rainLines.material.opacity = clamp(this.curRain, 0, 1);

    this.snowUniforms.uTime.value = elapsed;
    this.snowUniforms.uCamPos.value.copy(camP);
    this.snowUniforms.uWindX.value = this.curWind * 0.3;
    this.snowPoints.visible = this.curSnow > 0.1;

    // Splash ripples on ground around player (only near ground level)
    if (this.curRain > 0.2 && camP.y < 12) {
      this.splashMesh.visible = true;
      this.splashMat.opacity = clamp(this.curRain * 0.3, 0.1, 0.5);
      const t = elapsed * 1.6;
      for (let i = 0; i < this.splashSeeds.length; i++) {
        const s = this.splashSeeds[i];
        const ph = (t + s.phase) % 1;
        const sc = 0.25 + ph * 1.8;
        // wrap offsets around player so ripples stay near player as they walk
        const wrap = (v) => ((v % 56) + 56) % 56 - 28;
        const x = camP.x + wrap(s.dx - camP.x * 0.2);
        const z = camP.z + wrap(s.dz - camP.z * 0.2);
        this._dummy.position.set(x, 0.18, z);
        this._dummy.scale.set(sc, 1, sc);
        this._dummy.updateMatrix();
        this.splashMesh.setMatrixAt(i, this._dummy.matrix);
      }
      this.splashMesh.instanceMatrix.needsUpdate = true;
    } else {
      this.splashMesh.visible = false;
    }

    // Ground wetness: darken ground & make it glossy
    const wet = clamp(this.curRain, 0, 1);
    for (const m of this.materials.ground) {
      if (!m.userData.baseColor) m.userData.baseColor = m.color.clone();
      if (!m.userData.baseRough) m.userData.baseRough = m.roughness ?? 0.92;
      m.roughness = lerp(m.userData.baseRough, 0.28, wet);
      m.color.copy(m.userData.baseColor).multiplyScalar(lerp(1.0, 0.74, wet));
    }
    // Building window lights & lamp glow at night
    const nightGlow = clamp(nightFactor * 1.15 + overcastDim * 0.25 * nightFactor, 0, 1);
    for (const m of this.materials.buildings) {
      m.emissiveIntensity = nightGlow * 1.35;
    }
    for (const m of this.materials.lamps) {
      m.emissiveIntensity = 0.3 + nightGlow * 3.2;
    }
    for (const m of this.materials.accents) {
      if (m.emissive) m.emissiveIntensity = nightGlow * 1.6;
    }

    // Expose wind factor for trees flags
    this.windStrength = clamp(this.curWind / 22, 0.2, 2.6);
    this.nightFactor = nightFactor;
    this.simHourValue = simHour;

    // Periodic Sky IBL refresh (smooth reflections following weather & time of day)
    this._pmremTimer += dt;
    if (this._pmremTimer > 5.0 && this.pmrem) {
      this._pmremTimer = 0;
      try {
        const rt = this.pmrem.fromScene(this.envScene, 0, 0.5, 300);
        if (this._envRT) this._envRT.dispose();
        this._envRT = rt;
        this.scene.environment = rt.texture;
      } catch (e) {
        // keep previous environment on failure
      }
    }
    this.scene.environmentIntensity = lerp(0.9, 0.36, nightFactor) * (1 - overcastDim * 0.25);

    // Periodically refresh live data (every 10 min)
    this.clockAccum += dt;
    if (this.clockAccum > 600) {
      this.clockAccum = 0;
      this.fetchLiveWeather();
    }
  }
}
