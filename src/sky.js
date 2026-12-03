// Cielo: domo pintado (look.md §5), estrellas, Cerros Orientales y la tabla de hora del día (look.md §6).
// Reloj = hora real de Bogotá (UTC-5 fijo, sin horario de verano), en vivo. El sol sale de una fórmula
// de posición solar simple para la Plaza Santander (lat 4.635, lon -74.083).
import * as THREE from 'three';
import { U, COMMON, OUTPUT } from './glsl.js';
import { SITE, PALETTE, rng } from './config.js';

const DEG = Math.PI / 180;

// ---------------------------------------------------------------- reloj de Bogotá
let forcedHour = null; // null = hora real en vivo

export const clock = {
  set(hour) { forcedHour = hour == null ? null : ((Number(hour) % 24) + 24) % 24; },
  live() { forcedHour = null; },
  get forced() { return forcedHour != null; },
};

// Devuelve { ms (UTC), hour (0..24 hora local de Bogotá), y, m, d, hh, mm } para ahora (o la hora forzada).
export function bogotaNow(nowMs = Date.now()) {
  const off = SITE.utcOffsetHours * 3600e3;
  const local = new Date(nowMs + off); // campos UTC de este Date = hora de pared en Bogotá
  const y = local.getUTCFullYear(), m = local.getUTCMonth(), d = local.getUTCDate();
  let hour = local.getUTCHours() + local.getUTCMinutes() / 60 + local.getUTCSeconds() / 3600;
  let ms = nowMs;
  if (forcedHour != null) {
    hour = forcedHour;
    ms = Date.UTC(y, m, d) - off + hour * 3600e3;
  }
  const hh = Math.floor(hour), mm = Math.floor((hour - hh) * 60);
  return { ms, hour, y, m: m + 1, d, hh, mm };
}

// ---------------------------------------------------------------- posición solar
// Fórmula de baja precisión (~0.5°): anomalía media, longitud eclíptica, oblicuidad, tiempo sidéreo.
// Devuelve { alt, az } en radianes (az desde el norte, positivo hacia el este) y la dirección en el
// marco del mundo (+x este, +y arriba, +z sur).
export function sunPosition(ms, lat = SITE.lat, lon = SITE.lon, out = new THREE.Vector3()) {
  const d = ms / 86400000 + 2440587.5 - 2451545.0; // días desde J2000
  const g = (357.529 + 0.98560028 * d) * DEG;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * DEG;
  const e = (23.439 - 0.00000036 * d) * DEG;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = 18.697374558 + 24.06570982441908 * d;              // horas
  const H = ((gmst * 15 + lon) * DEG - ra);                        // ángulo horario
  const phi = lat * DEG;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(H));
  const ca = Math.cos(alt);
  out.set(ca * Math.sin(az), Math.sin(alt), -ca * Math.cos(az));
  return { alt, az, dir: out };
}

// ---------------------------------------------------------------- tabla de hora del día
// Horas locales de Bogotá. Bogotá está a 4.6° N: sale el sol ~5:40-6:15 y se pone ~17:45-18:15 todo el año.
// Colores del cielo en hex sRGB; multiplicadores (sunTint, shadeMul, bounce) lineales.
const KEYS = [
  { name: 'noche', hour: 4.9,
    skyTop: '#0a1838', skyMid: '#142a5c', horizon: '#2b4377', horizonSun: '#344a80', sunColor: '#8fa6d8',
    sunTint: [0.42, 0.5, 0.74], shadeMul: [0.26, 0.32, 0.52], bounce: [0.02, 0.02, 0.03],
    fog: [0.00032, 0.0001, 1 / 35, 0.85], night: 1 },
  { name: 'amanecer', hour: 6.0,
    skyTop: '#3a5a92', skyMid: '#8f93bd', horizon: '#dba98f', horizonSun: '#ffb46e', sunColor: '#ffae6a',
    sunTint: [1.1, 0.74, 0.52], shadeMul: [0.4, 0.43, 0.62], bounce: [0.09, 0.05, 0.03],
    fog: [0.00036, 0.00013, 1 / 35, 0.9], night: 0.3 },
  { name: 'mañana', hour: 8.0,
    skyTop: '#3d76c2', skyMid: '#86afe0', horizon: '#c8d9e8', horizonSun: '#f1e4cb', sunColor: '#fff0d0',
    sunTint: [1.12, 1.02, 0.9], shadeMul: [0.42, 0.5, 0.66], bounce: [0.1, 0.07, 0.04],
    fog: [0.00026, 0.00009, 1 / 35, 0.88], night: 0 },
  { name: 'mediodía', hour: 12.0,
    skyTop: '#2f6ec6', skyMid: '#7eafe6', horizon: '#c2d8ec', horizonSun: '#e4ebee', sunColor: '#fff6e6',
    sunTint: [1.16, 1.1, 1.02], shadeMul: [0.42, 0.5, 0.64], bounce: [0.1, 0.07, 0.04],
    fog: [0.0002, 0.00007, 1 / 35, 0.9], night: 0 },
  { name: 'tarde', hour: 15.0,
    skyTop: '#3270c0', skyMid: '#84afe0', horizon: '#c9d9e7', horizonSun: '#f1e5cf', sunColor: '#fff0d8',
    sunTint: [1.14, 1.05, 0.93], shadeMul: [0.42, 0.5, 0.65], bounce: [0.1, 0.07, 0.04],
    fog: [0.00022, 0.00008, 1 / 35, 0.9], night: 0 },
  { name: 'hora dorada', hour: 16.9,
    skyTop: '#3a66ae', skyMid: '#98b1d6', horizon: '#e2cab0', horizonSun: '#ffc27e', sunColor: '#ffc078',
    sunTint: [1.22, 0.92, 0.62], shadeMul: [0.42, 0.45, 0.63], bounce: [0.12, 0.07, 0.03],
    fog: [0.00028, 0.0001, 1 / 35, 0.9], night: 0 },
  { name: 'atardecer', hour: 17.9,
    skyTop: '#33508f', skyMid: '#a08aaa', horizon: '#eea47e', horizonSun: '#ff9a52', sunColor: '#ff8c46',
    sunTint: [1.12, 0.64, 0.42], shadeMul: [0.37, 0.37, 0.56], bounce: [0.1, 0.05, 0.03],
    fog: [0.00034, 0.00012, 1 / 35, 0.9], night: 0.35 },
  { name: 'anochecer', hour: 18.5,
    skyTop: '#16285a', skyMid: '#34437e', horizon: '#76688e', horizonSun: '#a87a7a', sunColor: '#c08aa0',
    sunTint: [0.46, 0.5, 0.72], shadeMul: [0.28, 0.32, 0.5], bounce: [0.03, 0.025, 0.03],
    fog: [0.00034, 0.00011, 1 / 35, 0.88], night: 0.8 },
  { name: 'noche', hour: 19.4 }, // igual a la clave de noche (se rellena abajo)
];
KEYS[KEYS.length - 1] = { ...KEYS[0], hour: 19.4 };

const toLin = (hex) => new THREE.Color(hex); // Color() convierte hex sRGB a lineal (ColorManagement)
const TABLE = KEYS.map((k) => ({
  name: k.name, hour: k.hour,
  skyTop: toLin(k.skyTop), skyMid: toLin(k.skyMid), horizon: toLin(k.horizon),
  horizonSun: toLin(k.horizonSun), sunColor: toLin(k.sunColor),
  sunTint: new THREE.Color(...k.sunTint), shadeMul: new THREE.Color(...k.shadeMul),
  bounce: new THREE.Color(...k.bounce), fog: new THREE.Vector4(...k.fog), night: k.night,
}));

export const TOD_KEYS = TABLE.map((k) => ({ name: k.name, hour: k.hour }));

const _cur = {
  skyTop: new THREE.Color(), skyMid: new THREE.Color(), horizon: new THREE.Color(),
  horizonSun: new THREE.Color(), sunColor: new THREE.Color(), sunTint: new THREE.Color(),
  shadeMul: new THREE.Color(), bounce: new THREE.Color(), fog: new THREE.Vector4(), night: 0, name: '',
};

// Interpola la tabla para una hora (cíclica: la noche cubre 19.4 -> 24 -> 4.9).
export function sampleTOD(hour, out = _cur) {
  let a = TABLE[TABLE.length - 1], b = TABLE[0], t;
  if (hour >= TABLE[0].hour && hour < TABLE[TABLE.length - 1].hour) {
    let i = 0;
    while (hour >= TABLE[i + 1].hour) i++;
    a = TABLE[i]; b = TABLE[i + 1];
    t = (hour - a.hour) / (b.hour - a.hour);
  } else {
    t = 0; // noche cerrada
  }
  t = t * t * (3 - 2 * t);
  for (const f of ['skyTop', 'skyMid', 'horizon', 'horizonSun', 'sunColor', 'sunTint', 'shadeMul', 'bounce']) {
    out[f].copy(a[f]).lerp(b[f], t);
  }
  out.fog.copy(a.fog).lerp(b.fog, t);
  out.night = a.night + (b.night - a.night) * t;
  out.name = t < 0.5 ? a.name : b.name;
  return out;
}

const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- domo
const DOME_R = 10500;

const domeVert = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // en el plano lejano
}`;

const domeFrag = COMMON + /* glsl */`
uniform vec3 uSkyTop, uSkyMid, uSunColor, uSunDisc, uMoonDir;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.2, 1.0);
  vec3 hor = horizonColor(d);
  vec3 sky = h < 0.16
    ? mix(hor, uSkyMid, smoothstep(0.0, 0.16, h))
    : mix(uSkyMid, uSkyTop, smoothstep(0.16, 0.85, h));
  // Más oscuro y profundo del lado opuesto al sol.
  vec2 a = d.xz, b = uSunDir.xz;
  float side = (length(a) > 1e-4 && length(b) > 1e-4) ? dot(normalize(a), normalize(b)) : 0.0;
  sky *= 1.0 - 0.10 * (0.5 - 0.5 * side) * smoothstep(0.0, 0.5, h);
  // Halo y disco del sol (dirección real; se apaga bajo el horizonte).
  float above = smoothstep(-0.06, 0.02, uSunDisc.y);
  float c = max(dot(d, uSunDisc), 0.0);
  float c2 = c * c, c4 = c2 * c2, c8 = c4 * c4, c16 = c8 * c8, c64 = c16 * c16 * c16 * c16;
  sky += uSunColor * (0.22 * c8 + 0.32 * c64) * above;
  sky += uSunColor * smoothstep(0.99955, 0.9998, c) * 5.0 * above;
  // Luna (luz de noche estilizada, opuesta al sol): disco pálido y halo suave.
  float m = max(dot(d, uMoonDir), 0.0);
  float m2 = m * m, m4 = m2 * m2, m8 = m4 * m4, m32 = m8 * m8 * m8 * m8;
  sky += vec3(0.75, 0.82, 1.0) * (0.06 * m32 + smoothstep(0.99975, 0.99988, m) * 1.6) * uNight;
  // Bajo el horizonte: color de horizonte (lo cubre el suelo lejano).
  gl_FragColor = vec4(sky, 1.0);
  ${OUTPUT}
}`;

// ---------------------------------------------------------------- estrellas
const starVert = /* glsl */`
attribute float aSeed;
uniform float uNight;
uniform float uTime;
uniform float uPx;
varying float vA;
void main() {
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
  float tw = fract(aSeed * 7.13 + uTime * (0.15 + aSeed * 0.25));
  tw = abs(tw * 2.0 - 1.0);
  vA = uNight * uNight * (0.55 + 0.45 * tw) * smoothstep(0.02, 0.2, normalize(position).y);
  gl_PointSize = (1.2 + 1.6 * fract(aSeed * 13.7)) * uPx;
}`;
const starFrag = /* glsl */`
varying float vA;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  gl_FragColor = vec4(vec3(0.9, 0.93, 1.0) * vA * (1.0 - r), 1.0);
}`;

// ---------------------------------------------------------------- Cerros Orientales
// Silueta aproximada de la cresta (sin DEM): puntos de la cresta en coordenadas locales tomados de la
// posición de cerros conocidos (Monserrate ~[2930, 3280], Guadalupe al sur, el norte hacia Usaquén).
// Alturas relativas al campus (~2560 m s. n. m.): Monserrate 3152 m (+590), Guadalupe 3317 m (+750).
const RIDGE = [
  [700, 10500, 520], [1400, 7250, 640], [2200, 5000, 760], [2700, 4100, 700], [2930, 3280, 590],
  [3500, 1500, 560], [4300, 0, 610], [5300, -2700, 600], [5900, -5000, 560], [6400, -7100, 540],
  [6900, -10500, 500],
];

function ridgePolyline(step = 120) {
  const pts = [];
  for (let i = 0; i < RIDGE.length - 1; i++) {
    const [x0, z0, h0] = RIDGE[i], [x1, z1, h1] = RIDGE[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      pts.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, h0 + (h1 - h0) * t]);
    }
  }
  pts.push(RIDGE[RIDGE.length - 1]);
  return pts;
}

// Cortina con perfil: base -> falda -> cresta, más una fila de estribaciones más baja delante.
function buildHillsGeometry() {
  const r = rng(52);
  const ridge = ridgePolyline();
  // Ruido 1D suave para la cresta (dos octavas de valores interpolados).
  const oct = (n, amp) => {
    const v = Array.from({ length: n + 2 }, () => r() * 2 - 1);
    return (t) => { const x = t * n, i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return amp * (v[i] + (v[i + 1] - v[i]) * s); };
  };
  const n1 = oct(14, 0.16), n2 = oct(45, 0.06), n3 = oct(30, 0.12);
  const pos = [], nor = [], idx = [];
  const rows = [
    // [desplazamiento al oeste (m), fracción de altura, ruido]
    [0, 1.0, (t) => 1 + n1(t) + n2(t)],
    [-650, 0.42, (t) => 1 + n3(t) * 1.6 + n2(t)],
  ];
  for (const [off, hf, nz] of rows) {
    const base = pos.length / 3;
    const N = ridge.length;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const [x, z, h] = ridge[i];
      // Dirección perpendicular aproximada hacia el oeste (hacia el campus).
      const j = Math.min(N - 1, i + 1), k = Math.max(0, i - 1);
      let tx = ridge[j][0] - ridge[k][0], tz = ridge[j][1] - ridge[k][1];
      const tl = Math.hypot(tx, tz); tx /= tl; tz /= tl;
      let wx = tz, wz = -tx; // perpendicular
      if (wx > 0) { wx = -wx; wz = -wz; } // que apunte al oeste
      const top = h * hf * nz(t);
      const cx = x + wx * off, cz = z + wz * off;
      // Tres vértices por columna: pie (lejos al oeste, bajo), falda, cresta.
      const foot = [cx + wx * 1400, -30, cz + wz * 1400];
      const mid = [cx + wx * 500, top * 0.45, cz + wz * 500];
      const crest = [cx, top, cz];
      for (const p of [foot, mid, crest]) pos.push(...p);
      // Normales: hacia el oeste y arriba (la cara que ve el campus).
      const ny = 0.55;
      for (let q = 0; q < 3; q++) { const l = Math.hypot(wx, ny, wz); nor.push(wx / l, ny / l, wz / l); }
    }
    for (let i = 0; i < N - 1; i++) {
      for (let q = 0; q < 2; q++) {
        const a = base + i * 3 + q, b = a + 1, c = a + 3, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

const hillsVert = /* glsl */`
varying vec3 vWorld;
varying vec3 vN;
varying float vH;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz; vN = normal; vH = position.y;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const hillsFrag = COMMON + /* glsl */`
uniform vec3 uHills;
varying vec3 vWorld;
varying vec3 vN;
varying float vH;
void main() {
  // Bosque de los cerros: más oscuro al pie, un poco más claro y azulado hacia la cresta.
  vec3 alb = mix(uHills * 0.8, uHills * vec3(1.05, 1.1, 1.18), smoothstep(0.0, 650.0, vH));
  vec3 col = twoTone(alb, normalize(vN), 1.0);
  // Perspectiva aérea propia: a 3-7 km la niebla general llega a su tope y borraría la silueta.
  vec3 v = vWorld - uCamPos;
  float d = length(v);
  float f = min(1.0 - exp(-d * uFog.x * 0.55), 0.62);
  vec3 grey = vec3(dot(col, vec3(0.299, 0.587, 0.114)));
  col = mix(mix(col, grey, uFogDesat * f), horizonColor(v / d), f);
  gl_FragColor = vec4(col, 1.0);
  ${OUTPUT}
}`;

// ---------------------------------------------------------------- ensamblaje
export function createSky() {
  const group = new THREE.Group();
  group.name = 'sky';

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(DOME_R, 48, 24),
    new THREE.ShaderMaterial({
      uniforms: U, vertexShader: domeVert, fragmentShader: domeFrag,
      side: THREE.BackSide, depthWrite: false, depthTest: false,
    }),
  );
  dome.name = 'dome';
  dome.renderOrder = -100;
  dome.frustumCulled = false;
  group.add(dome);

  // Estrellas: hemisferio superior, distribución uniforme en la esfera.
  const r = rng(7);
  const NS = 1800;
  const sp = new Float32Array(NS * 3), ss = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    const y = 0.03 + 0.97 * r();
    const a = r() * Math.PI * 2, s = Math.sqrt(1 - y * y);
    sp[i * 3] = Math.cos(a) * s * DOME_R * 0.98; sp[i * 3 + 1] = y * DOME_R * 0.98; sp[i * 3 + 2] = Math.sin(a) * s * DOME_R * 0.98;
    ss[i] = r();
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('aSeed', new THREE.BufferAttribute(ss, 1));
  const starU = { uNight: U.uNight, uTime: U.uTime, uPx: { value: 1 } };
  const stars = new THREE.Points(sg, new THREE.ShaderMaterial({
    uniforms: starU, vertexShader: starVert, fragmentShader: starFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  stars.name = 'stars';
  stars.frustumCulled = false;
  stars.renderOrder = 10;
  group.add(stars);

  const hills = new THREE.Mesh(buildHillsGeometry(), new THREE.ShaderMaterial({
    uniforms: Object.assign({ uHills: { value: new THREE.Color(PALETTE.hills) } }, U),
    vertexShader: hillsVert, fragmentShader: hillsFrag,
  }));
  hills.name = 'cerros';
  hills.frustumCulled = false;

  const state = { hour: 0, sunAlt: 0, sunAz: 0, name: '', date: null };
  const sunDir = new THREE.Vector3();
  const moon = new THREE.Vector3();
  const tint = new THREE.Color();

  function update(camera, pixelRatio = 1) {
    dome.position.copy(camera.position);
    stars.position.copy(camera.position);
    starU.uPx.value = pixelRatio;

    const now = bogotaNow();
    const { alt, az } = sunPosition(now.ms, SITE.lat, SITE.lon, sunDir);
    const k = sampleTOD(now.hour);
    state.hour = now.hour; state.sunAlt = alt / DEG; state.sunAz = az / DEG; state.name = k.name; state.date = now;

    U.uSkyTop.value.copy(k.skyTop);
    U.uSkyMid.value.copy(k.skyMid);
    U.uHorizon.value.copy(k.horizon);
    U.uHorizonSun.value.copy(k.horizonSun);
    U.uSunColor.value.copy(k.sunColor);
    U.uShadeMul.value.copy(k.shadeMul);
    U.uBounce.value.copy(k.bounce);
    U.uFog.value.copy(k.fog);
    U.uNight.value = k.night;
    U.uSunDisc.value.copy(sunDir);

    // Luna estilizada: opuesta al sol en acimut, siempre alta de noche.
    moon.set(-sunDir.x, 0.0, -sunDir.z);
    if (moon.lengthSq() < 1e-6) moon.set(0.3, 0, 0.4);
    moon.normalize().multiplyScalar(0.62);
    moon.y = 0.78;
    moon.normalize();
    U.uMoonDir.value.copy(moon);

    // Luz principal: sol si está sobre el horizonte, luna si no. En el cruce (-0.5°) el tinte baja al
    // nivel de la sombra, así el cambio de dirección no se ve.
    const altDeg = alt / DEG;
    if (altDeg >= -0.5) {
      const L = U.uSunDir.value.copy(sunDir);
      if (L.y < 0.05) { L.y = 0.05; L.normalize(); }
      const f = smooth(-0.5, 5, altDeg);
      tint.copy(k.shadeMul).lerp(k.sunTint, f);
    } else {
      U.uSunDir.value.copy(moon);
      const f = smooth(-0.5, -8, altDeg);
      tint.copy(k.shadeMul).lerp(k.sunTint, f);
    }
    U.uSunTint.value.copy(tint);
  }

  return { group, dome, stars, hills, update, state };
}
