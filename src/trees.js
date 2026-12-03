// Árboles instanciados (3 prototipos: frondoso, conífera, palma) e hierba en manchones cerca del jugador.
// Los árboles se reparten en grupos dentro de las zonas verdes y junto a las vías (nunca en rejilla), con
// variación de tono/valor/escala por árbol. Dos niveles: malla completa cerca + mancha barata lejos.
// El paquete de datos no trae árboles de OSM: la ubicación de cada árbol es procedural (determinista).
import * as THREE from 'three';
import { U, COMMON, SHADOW_FRAG, SHADOW_VERT, OUTPUT } from './glsl.js';
import { BOUNDS, rng, hashStr } from './config.js';
import { heightAt } from './terrain.js';
import { CLASS, ROAD_WIDTH } from './ground.js';

// ---------------------------------------------------------------- geometría de prototipos
// Cada prototipo: position, normal, aTone (0 tronco, 1 follaje), aAO (0 corazón de la copa .. 1 borde).
class Builder {
  constructor() { this.pos = []; this.nor = []; this.tone = []; this.ao = []; this.idx = []; }
  add(geo, { tone, matrix, center = null, radius = 1, bend = 0.6 }) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(matrix);
    const p = g.attributes.position, n = g.attributes.normal;
    const base = this.pos.length / 3;
    const v = new THREE.Vector3(), nn = new THREE.Vector3(), d = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); nn.fromBufferAttribute(n, i);
      let ao = 1;
      if (center) {
        // Normales dobladas hacia el centro de la copa: la copa se sombrea como una masa.
        d.copy(v).sub(center);
        const l = d.length();
        ao = Math.min(1, l / radius);
        d.normalize();
        nn.lerp(d, bend).normalize();
      }
      this.pos.push(v.x, v.y, v.z); this.nor.push(nn.x, nn.y, nn.z);
      this.tone.push(tone); this.ao.push(ao);
      this.idx.push(base + i);
    }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aTone', new THREE.Float32BufferAttribute(this.tone, 1));
    g.setAttribute('aAO', new THREE.Float32BufferAttribute(this.ao, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const M = () => new THREE.Matrix4();
const TRS = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  M().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

function broadleaf() {
  const r = rng(11);
  const B = new Builder();
  B.add(new THREE.CylinderGeometry(0.16, 0.3, 4.2, 7, 1, true), { tone: 0, matrix: TRS(0, 2.1, 0) });
  // Ramas principales que asoman entre las masas de la copa.
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + 0.4;
    B.add(new THREE.CylinderGeometry(0.06, 0.12, 2.6, 5, 1, true), { tone: 0, matrix: TRS(Math.cos(a) * 0.7, 4.6, Math.sin(a) * 0.7, Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7) });
  }
  const c = new THREE.Vector3(0, 6.4, 0);
  const blobs = [[0, 6.9, 0, 2.3], [1.6, 6.0, 0.4, 1.7], [-1.4, 6.2, -0.8, 1.8], [0.3, 5.7, -1.7, 1.6], [-0.6, 5.6, 1.6, 1.6], [0.9, 7.6, 1.0, 1.5], [-0.9, 7.8, -0.2, 1.4]];
  for (const [x, y, z, s] of blobs) {
    B.add(new THREE.IcosahedronGeometry(1, 1), { tone: 1, matrix: TRS(x, y, z, r(), r(), r(), s, s * 0.82, s), center: c, radius: 3.6 });
  }
  return B.geometry();
}

function conifer() {
  const B = new Builder();
  B.add(new THREE.CylinderGeometry(0.14, 0.26, 3, 6, 1, true), { tone: 0, matrix: TRS(0, 1.5, 0) });
  const c = new THREE.Vector3(0, 7, 0);
  const tiers = [[2.0, 3.6, 4.6], [4.3, 2.9, 4.2], [6.5, 2.2, 3.8], [8.6, 1.4, 3.2]];
  tiers.forEach(([y, rad, h], i) => {
    B.add(new THREE.ConeGeometry(rad, h, 9, 1, false), { tone: 1, matrix: TRS(0, y + h / 2, 0, 0, i * 0.7), center: c, radius: 5, bend: 0.35 });
  });
  return B.geometry();
}

function palm() {
  const B = new Builder();
  B.add(new THREE.CylinderGeometry(0.17, 0.24, 10, 7, 4, true), { tone: 0, matrix: TRS(0, 5, 0) });
  const c = new THREE.Vector3(0, 10.2, 0);
  B.add(new THREE.IcosahedronGeometry(0.55, 0), { tone: 1, matrix: TRS(0, 10.1, 0), center: c, radius: 1 });
  // Hojas: tiras arqueadas (planas, dobles caras en el material).
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const g = new THREE.PlaneGeometry(4.2, 0.9, 4, 1);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k) + 2.1; // 0..4.2 a lo largo de la hoja
      const t = x / 4.2;
      p.setXYZ(k, x, -1.6 * t * t + 0.5 * t, p.getY(k) * (1 - 0.7 * t));
    }
    g.computeVertexNormals();
    B.add(g, { tone: 1, matrix: TRS(0, 10.2, 0, 0, a + (i % 2) * 0.2, 0.12), center: c, radius: 4.2, bend: 0.5 });
  }
  return B.geometry();
}

function blobFar(kind) {
  const B = new Builder();
  if (kind === 'conifer') {
    B.add(new THREE.ConeGeometry(3.2, 9, 6, 1, false), { tone: 1, matrix: TRS(0, 6.5, 0), center: new THREE.Vector3(0, 6, 0), radius: 4, bend: 0.3 });
    B.add(new THREE.CylinderGeometry(0.2, 0.25, 2.2, 4, 1, true), { tone: 0, matrix: TRS(0, 1.1, 0) });
  } else if (kind === 'palm') {
    B.add(new THREE.IcosahedronGeometry(2.4, 0), { tone: 1, matrix: TRS(0, 9.8, 0, 0, 0, 0, 1, 0.45, 1), center: new THREE.Vector3(0, 9.8, 0), radius: 2.4 });
    B.add(new THREE.CylinderGeometry(0.2, 0.24, 10, 4, 1, true), { tone: 0, matrix: TRS(0, 5, 0) });
  } else {
    B.add(new THREE.IcosahedronGeometry(3.2, 0), { tone: 1, matrix: TRS(0, 6.5, 0, 0, 0, 0, 1, 0.85, 1), center: new THREE.Vector3(0, 6.5, 0), radius: 3.2 });
    B.add(new THREE.CylinderGeometry(0.2, 0.3, 4, 4, 1, true), { tone: 0, matrix: TRS(0, 2, 0) });
  }
  return B.geometry();
}

// ---------------------------------------------------------------- material de árboles
const treeVert = SHADOW_VERT + /* glsl */`
attribute float aTone;
attribute float aAO;
uniform float uTime;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vCol;
varying float vTone;
varying float vAO;
uniform vec3 uTrunk;
void main() {
  mat4 im = instanceMatrix;
  vec4 w = modelMatrix * im * vec4(position, 1.0);
  // Viento: ráfaga lenta (fase por posición) más aleteo pequeño; solo mueve el follaje y crece con la altura.
  vec3 o = im[3].xyz;
  float t = uTime;
  float gust = 0.5 + 0.5 * sin(t * 0.45 + o.x * 0.013 + o.z * 0.021) * sin(t * 0.21 + o.z * 0.009);
  float flutter = sin(t * 2.1 + position.y * 1.7 + o.x) * 0.25;
  float k = aTone * clamp(position.y / 10.0, 0.0, 1.0);
  w.xz += k * (gust * 0.35 + flutter * 0.08) * vec2(0.8, 0.6);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(im) * normal);
#ifdef USE_INSTANCING_COLOR
  vCol = mix(uTrunk, instanceColor, aTone);
#else
  vCol = mix(uTrunk, vec3(0.2, 0.35, 0.12), aTone);
#endif
  vTone = aTone; vAO = aAO;
  vShadow = shadowCoord(w.xyz, vN);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const treeFrag = COMMON + SHADOW_FRAG + /* glsl */`
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vCol;
varying float vTone;
varying float vAO;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 alb = vCol;
  // Más oscuro hacia el corazón de la copa; pinceladas de hoja en espacio de mundo (celdas de 0.7 m).
  float dab = cellNoise(ivec2(floor(vWorld.xz * 1.4 + vWorld.y * 0.9)));
  alb *= mix(1.0, mix(0.62, 1.0, vAO) * (0.9 + 0.2 * dab), vTone);
  float sh = shadowAt(0.002);
  vec3 col = twoTone(alb, n, sh);
  // Borde más claro a contraluz.
  vec3 v = normalize(vWorld - uCamPos);
  float rim = pow(1.0 - abs(dot(n, v)), 3.0) * max(dot(v, uSunDir), 0.0) * vTone;
  col += alb * uSunTint * rim * 0.5 * sh;
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  ${OUTPUT}
}`;

function treeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({ uTrunk: { value: new THREE.Color('#5e4a3a') } }, U),
    vertexShader: treeVert, fragmentShader: treeFrag, side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------- ubicación
export const SPECIES = {
  broadleaf: { color: '#4d7a37', scale: [0.8, 1.45], weight: 0.6 },
  conifer:   { color: '#3b5f3c', scale: [0.8, 1.5], weight: 0.3 },
  palm:      { color: '#678a3c', scale: [0.85, 1.2], weight: 0.1 },
};
const KINDS = Object.keys(SPECIES);

function pickKind(r) {
  let x = r();
  for (const k of KINDS) { if ((x -= SPECIES[k].weight) <= 0) return k; }
  return KINDS[0];
}

function ringArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return Math.abs(a / 2);
}
function inRing(x, z, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// Devuelve [{ x, z, kind, s (escala), rot, tint: [r,g,b] lineal }]. classGrid: ground.buildClassGrid().
export function placeTrees(world, classGrid, { density = 1 } = {}) {
  const r = rng(4646);
  const out = [];
  const taken = new Set();
  const SP = 3.2; // separación mínima (m)
  const ok = (x, z, street) => {
    const c = classGrid.at(x, z);
    if (c !== CLASS.LAWN && c !== CLASS.BASE && !(street && c === CLASS.URBAN)) return false;
    // Lejos de huellas de edificios y de vías: también se miran las celdas vecinas a 2.5 m.
    for (const [dx, dz] of [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) {
      const n = classGrid.at(x + dx, z + dz);
      if (n === CLASS.BUILDING || n === CLASS.ROAD || n === CLASS.PITCH) return false;
    }
    const k = Math.floor(x / SP) + ',' + Math.floor(z / SP);
    if (taken.has(k)) return false;
    taken.add(k);
    return true;
  };
  const tint = (kind) => {
    const c = new THREE.Color(SPECIES[kind].color);
    const hsl = {}; c.getHSL(hsl);
    c.setHSL(hsl.h + (r() * 2 - 1) * 0.035, Math.min(1, hsl.s * (0.8 + r() * 0.4)), hsl.l * (0.78 + r() * 0.44));
    return [c.r, c.g, c.b];
  };
  const add = (x, z, kind, street = false) => {
    if (x < BOUNDS.minX || x > BOUNDS.maxX || z < BOUNDS.minZ || z > BOUNDS.maxZ) return;
    if (!ok(x, z, street)) return;
    const [s0, s1] = SPECIES[kind].scale;
    out.push({ x, z, kind, s: s0 + (s1 - s0) * r() * r() + (s1 - s0) * 0.3 * r(), rot: r() * Math.PI * 2, tint: tint(kind) });
  };
  const gauss = () => (r() + r() + r() - 1.5) / 1.5;

  // 1) Arboledas dentro de polígonos verdes (pasto, parque, jardín).
  for (const g of world.green) {
    if (!(g.kind === 'grass' || g.kind === 'park' || g.kind === 'garden')) continue;
    const ring = g.pts.map(([x, z]) => [x / 10, z / 10]);
    const A = ringArea(ring);
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    for (const [x, z] of ring) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); minz = Math.min(minz, z); maxz = Math.max(maxz, z); }
    const clusters = Math.round(A / 1100 * density + r());
    for (let c = 0; c < clusters; c++) {
      let cx, cz, tries = 0;
      do { cx = minx + r() * (maxx - minx); cz = minz + r() * (maxz - minz); } while (!inRing(cx, cz, ring) && ++tries < 20);
      if (tries >= 20) continue;
      const kind = pickKind(r); // especie dominante del grupo
      const n = 2 + Math.floor(r() * r() * 9);
      const spread = 4 + r() * 8;
      for (let i = 0; i < n; i++) {
        const x = cx + gauss() * spread, z = cz + gauss() * spread;
        if (!inRing(x, z, ring)) continue;
        add(x, z, r() < 0.8 ? kind : pickKind(r));
      }
    }
    // Algunos árboles sueltos.
    const solo = Math.round(A / 3000 * density);
    for (let i = 0; i < solo; i++) {
      const x = minx + r() * (maxx - minx), z = minz + r() * (maxz - minz);
      if (inRing(x, z, ring)) add(x, z, pickKind(r));
    }
  }
  // 2) Junto a vías: hileras con huecos (ruido 1D por tramo), a ambos lados.
  const ROADSIDE = new Set(['residential', 'tertiary', 'secondary', 'unclassified', 'service', 'footway', 'pedestrian', 'cycleway', 'trunk']);
  for (const rd of world.roads) {
    if (!ROADSIDE.has(rd.hw)) continue;
    const pts = rd.pts.map(([x, z]) => [x / 10, z / 10]);
    if (pts.length > 3 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1] && rd.hw === 'pedestrian') continue;
    const w = ROAD_WIDTH[rd.hw] ?? 3;
    const footway = rd.hw === 'footway' || rd.hw === 'cycleway' || rd.hw === 'pedestrian';
    const keep = (footway ? 0.35 : 0.55) * density;
    const seedRoad = hashStr(JSON.stringify(rd.pts[0]));
    let run = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      const L = Math.hypot(x1 - x0, z1 - z0);
      if (L < 1) continue;
      const tx = (x1 - x0) / L, tz = (z1 - z0) / L;
      let s = r() * 8;
      while (s < L) {
        run += 1;
        // Tramos con árboles y tramos vacíos: cambia de estado cada ~6 posiciones.
        const on = ((Math.floor(run / 6) * 2654435761 + seedRoad) >>> 0) % 1000 / 1000 < keep;
        if (on) {
          for (const side of [-1, 1]) {
            if (r() < 0.25) continue;
            const off = w / 2 + 2.2 + r() * 1.8;
            add(x0 + tx * s - tz * off * side, z0 + tz * s + tx * off * side, footway ? pickKind(r) : (r() < 0.7 ? 'broadleaf' : 'conifer'), true);
          }
        }
        s += 9 + r() * 7;
      }
    }
  }
  // 3) Bordes de las plazas peatonales cerradas (ladrillo): árboles fuera del contorno, nunca dentro.
  //    Muestras cada ~3,5 m sobre el anillo, desplazadas 3–6 m hacia fuera. Va al final: no altera las pasadas
  //    anteriores (mismo generador, mismo orden de llamadas hasta aquí).
  for (const rd of world.roads) {
    if (rd.hw !== 'pedestrian') continue;
    const P = rd.pts;
    if (!(P.length > 3 && P[0][0] === P[P.length - 1][0] && P[0][1] === P[P.length - 1][1])) continue;
    const ring = P.map(([x, z]) => [x / 10, z / 10]);
    if (ringArea(ring) < 400) continue;
    // Sentido del anillo: normal hacia fuera = la que cae fuera del polígono.
    let sgn = 1;
    {
      const [x0, z0] = ring[0], [x1, z1] = ring[1];
      const tx = x1 - x0, tz = z1 - z0, L = Math.hypot(tx, tz) || 1;
      const nx = tz / L, nz = -tx / L;
      if (inRing(x0 + nx * 0.5 + tx * 0.5 / L, z0 + nz * 0.5 + tz * 0.5 / L, ring)) sgn = -1;
    }
    let acc = 0;
    for (let i = 0; i + 1 < ring.length; i++) {
      const [x0, z0] = ring[i], [x1, z1] = ring[i + 1];
      const L = Math.hypot(x1 - x0, z1 - z0);
      if (L < 1e-3) continue;
      const tx = (x1 - x0) / L, tz = (z1 - z0) / L;
      const nx = tz * sgn, nz = -tx * sgn;
      let s = acc;
      while (s < L) {
        if (r() < 0.6) {
          const off = 3 + r() * 3;
          const x = x0 + tx * s + nx * off, z = z0 + tz * s + nz * off;
          if (!inRing(x, z, ring)) add(x, z, r() < 0.7 ? 'broadleaf' : 'conifer', true);
        }
        s += 3.5;
      }
      acc = s - L;
    }
  }
  // 4) Bosquecillos en las franjas de pasto sin mapear (BASE) lejos de edificios, vías y ladrillo: cuadrícula
  //    de 45 m con jitter; en el 15 % de los nodos que cumplen, grupo de 4–7 árboles (dispersión 4–6 m).
  //    Va al final: no altera las pasadas anteriores.
  {
    const STEP = 45;
    const clear = (x, z) => {
      for (const [dx, dz] of [[10, 0], [-10, 0], [0, 10], [0, -10], [7, 7], [-7, -7], [7, -7], [-7, 7]]) {
        const c = classGrid.at(x + dx, z + dz);
        if (c === CLASS.BUILDING || c === CLASS.ROAD || c === CLASS.PATH || c === CLASS.PLAZA || c === CLASS.PITCH) return false;
      }
      return true;
    };
    for (let gx = BOUNDS.minX; gx < BOUNDS.maxX; gx += STEP) for (let gz = BOUNDS.minZ; gz < BOUNDS.maxZ; gz += STEP) {
      const x = gx + r() * STEP, z = gz + r() * STEP;
      if (r() > 0.15) continue;
      if (classGrid.at(x, z) !== CLASS.BASE || !clear(x, z)) continue;
      const n = 4 + Math.floor(r() * 4);
      const kind = r() < 0.6 ? 'broadleaf' : 'conifer';
      for (let i = 0; i < n; i++) {
        const tx = x + gauss() * 5, tz = z + gauss() * 5;
        if (classGrid.at(tx, tz) === CLASS.BASE && clear(tx, tz)) add(tx, tz, r() < 0.8 ? kind : pickKind(r));
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- árboles con LOD
export function createTrees(world, classGrid, { detail = 1 } = {}) {
  const trees = placeTrees(world, classGrid);
  const mat = treeMaterial();
  const protos = { broadleaf: broadleaf(), conifer: conifer(), palm: palm() };
  const group = new THREE.Group();
  group.name = 'trees';
  const byKind = {};
  for (const k of KINDS) byKind[k] = trees.filter((t) => t.kind === k);
  const meshes = {};
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  const Y = new THREE.Vector3(0, 1, 0);
  for (const k of KINDS) {
    const list = byKind[k];
    const n = Math.max(1, list.length);
    const near = new THREE.InstancedMesh(protos[k], mat, n);
    const far = new THREE.InstancedMesh(blobFar(k), mat, n);
    near.name = 'trees near ' + k; far.name = 'trees far ' + k;
    for (const m of [near, far]) {
      m.frustumCulled = false; // las instancias cubren todo el mundo; el conteo lo decide el LOD
      m.userData.castShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.add(m);
    }
    // Colores por instancia (fijos): se escriben en el orden de la lista y se reordenan con las matrices.
    near.setColorAt(0, _c.setRGB(1, 1, 1)); far.setColorAt(0, _c);
    near.instanceColor.setUsage(THREE.DynamicDrawUsage); far.instanceColor.setUsage(THREE.DynamicDrawUsage);
    for (const t of list) {
      t.y = heightAt(t.x, t.z) - 0.15;
      _q.setFromAxisAngle(Y, t.rot);
      _s.set(t.s, t.s * (0.9 + 0.2 * ((t.rot * 1000) % 1)), t.s);
      _p.set(t.x, t.y, t.z);
      t.matrix = new THREE.Matrix4().compose(_p, _q, _s).elements;
    }
    meshes[k] = { near, far, list };
  }

  const last = new THREE.Vector3(1e9, 0, 1e9);
  let radius = 140 * detail;
  function relod(camPos, force = false) {
    if (!force && Math.hypot(camPos.x - last.x, camPos.z - last.z) < 25) return false;
    last.copy(camPos);
    const r2 = radius * radius;
    for (const k of KINDS) {
      const { near, far, list } = meshes[k];
      let a = 0, b = 0;
      const nm = near.instanceMatrix.array, fm = far.instanceMatrix.array;
      const nc = near.instanceColor.array, fc = far.instanceColor.array;
      for (const t of list) {
        const dx = t.x - camPos.x, dz = t.z - camPos.z;
        if (dx * dx + dz * dz < r2) { nm.set(t.matrix, a * 16); nc.set(t.tint, a * 3); a++; }
        else { fm.set(t.matrix, b * 16); fc.set(t.tint, b * 3); b++; }
      }
      near.count = a; far.count = b;
      near.instanceMatrix.needsUpdate = true; far.instanceMatrix.needsUpdate = true;
      near.instanceColor.needsUpdate = true; far.instanceColor.needsUpdate = true;
    }
    return true;
  }
  function setDetail(d) { radius = 140 * d; relod(last, true); }
  const counts = Object.fromEntries(KINDS.map((k) => [k, byKind[k].length]));
  return { group, relod, setDetail, count: trees.length, counts, trees, material: mat };
}

// ---------------------------------------------------------------- hierba
// Mechón: 5 hojas triangulares en abanico. aH: 0 raíz .. 1 punta.
function tuftGeometry() {
  const pos = [], h = [], idx = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + i * 0.4;
    const ca = Math.cos(a), sa = Math.sin(a);
    const lean = 0.12 + 0.05 * (i % 2), H = 0.32 + 0.1 * ((i * 3) % 5) / 4, W = 0.05;
    const base = pos.length / 3;
    pos.push(-sa * W, 0, ca * W, sa * W, 0, -ca * W, ca * lean, H, sa * lean);
    h.push(0, 0, 1);
    idx.push(base, base + 1, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return g;
}

const grassVert = SHADOW_VERT + /* glsl */`
attribute float aH;
attribute vec4 aInst;   // x, z, y, escala
uniform sampler2D uGround;
uniform vec4 uBounds;
uniform float uRadius;
uniform vec3 uCamPos;
uniform float uTime;
varying vec3 vWorld;
varying vec3 vRoot;
varying float vH;
void main() {
  vec3 o = vec3(aInst.x, aInst.z, aInst.y);
  float s = aInst.w;
  // Se encoge hacia el borde del radio para que no haya un anillo visible.
  float d = length(o.xz - uCamPos.xz);
  s *= 1.0 - smoothstep(uRadius * 0.7, uRadius, d);
  vec3 p = position * s;
  float t = uTime;
  float gust = 0.5 + 0.5 * sin(t * 0.7 + o.x * 0.05 + o.z * 0.03);
  p.xz += aH * s * (gust * 0.14 + 0.04 * sin(t * 3.1 + o.x * 2.0)) * vec2(0.8, 0.6);
  vec4 w = vec4(o + p, 1.0);
  vWorld = w.xyz; vH = aH;
  vec2 uv = (o.xz - uBounds.xy) * uBounds.zw;
  vRoot = texture(uGround, uv).rgb;
  vShadow = shadowCoord(w.xyz, vec3(0.0, 1.0, 0.0));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const grassFrag = COMMON + SHADOW_FRAG + /* glsl */`
varying vec3 vWorld;
varying vec3 vRoot;
varying float vH;
void main() {
  // La raíz toma el color del suelo (el borde del manchón desaparece); la punta, más clara y cálida.
  vec3 tip = vRoot * vec3(1.25, 1.3, 0.95) + vec3(0.02, 0.025, 0.0);
  vec3 alb = mix(vRoot, tip, vH * vH);
  float sh = shadowAt(0.001);
  vec3 col = twoTone(alb, vec3(0.0, 1.0, 0.0), sh);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  ${OUTPUT}
}`;

export function createGrass(classGrid, groundUniforms, { detail = 1, max = 14000 } = {}) {
  const geo = new THREE.InstancedBufferGeometry();
  const tuft = tuftGeometry();
  geo.setIndex(tuft.index);
  geo.setAttribute('position', tuft.attributes.position);
  geo.setAttribute('aH', tuft.attributes.aH);
  const inst = new Float32Array(max * 4);
  const aInst = new THREE.InstancedBufferAttribute(inst, 4);
  aInst.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aInst', aInst);
  geo.instanceCount = 0;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const gU = { uRadius: { value: 45 * detail } };
  const mat = new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, groundUniforms, gU),
    vertexShader: grassVert, fragmentShader: grassFrag, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'grass';
  mesh.frustumCulled = false;

  // Hash entero por celda (sin estado: mismas celdas, mismos mechones).
  const h2 = (i, j, s) => {
    let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  // Ruido de valores de baja frecuencia (celdas de 9 m) para formar manchones.
  const vnoise = (x, z) => {
    const S = 9, gx = x / S, gz = z / S, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    const a = h2(i, j, 7), b = h2(i + 1, j, 7), c = h2(i, j + 1, 7), d = h2(i + 1, j + 1, 7);
    return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
  };
  const last = { x: 1e9, z: 1e9 };
  const CELL = 0.9;
  function update(camPos, force = false) {
    if (!force && Math.hypot(camPos.x - last.x, camPos.z - last.z) < 6) return;
    last.x = camPos.x; last.z = camPos.z;
    const R = gU.uRadius.value;
    const i0 = Math.floor((camPos.x - R) / CELL), i1 = Math.floor((camPos.x + R) / CELL);
    const j0 = Math.floor((camPos.z - R) / CELL), j1 = Math.floor((camPos.z + R) / CELL);
    let n = 0;
    const R2 = R * R;
    for (let j = j0; j <= j1 && n < max; j++) {
      for (let i = i0; i <= i1 && n < max; i++) {
        const x = (i + h2(i, j, 1)) * CELL, z = (j + h2(i, j, 2)) * CELL;
        const dx = x - camPos.x, dz = z - camPos.z;
        if (dx * dx + dz * dz > R2) continue;
        const c = classGrid.at(x, z);
        if (c !== CLASS.LAWN && c !== CLASS.BASE) continue;
        const patch = vnoise(x, z);
        const thr = c === CLASS.LAWN ? 0.42 : 0.62;
        if (patch < thr || h2(i, j, 3) > (patch - thr) * 3.2) continue;
        const k = n * 4;
        inst[k] = x; inst[k + 1] = z; inst[k + 2] = heightAt(x, z) - 0.03; inst[k + 3] = 0.7 + 0.6 * h2(i, j, 4);
        n++;
      }
    }
    geo.instanceCount = n;
    aInst.needsUpdate = true;
    aInst.clearUpdateRanges?.();
  }
  function setDetail(d) { gU.uRadius.value = 45 * d; update(camPosLast(), true); }
  const camPosLast = () => ({ x: last.x, z: last.z });
  return { mesh, update, setDetail, get count() { return geo.instanceCount; } };
}
