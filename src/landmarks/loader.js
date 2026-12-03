// Cargador de landmarks modelados en Blender (Fase 3-GLB). Ver runs/blender-pipeline.md.
//
//   loadLandmarkGLBs('./data/models.json')  ->  Promise<stats[]>   (nunca rechaza)
//
// Por cada entrada del manifiesto ([{ slug, code, file, doubleSided?, replaces? }]):
//   1. Carga el GLB con GLTFLoader (three r160, vendor/GLTFLoader.js), con tope de GLB_TIMEOUT_MS.
//   2. Mapea cada material POR NOMBRE a un rol del juego (MATERIAL_ROLES) y conserva su color base.
//      Nada de materiales PBR: todos los landmarks GLB comparten DOS ShaderMaterial (una cara y doble
//      cara) con el mismo two-tone + niebla + sombra de src/glsl.js. El color y el rol viajan por vértice.
//   3. Funde la geometría estática por cara (mergeGeometries): 1 draw call por landmark, 2 si el
//      manifiesto pide materiales de doble cara (`doubleSided`, p. ej. la cubierta y la concha de madera
//      de la 761, que no tienen envés).
//   4. Registra un landmark (registry.js) por código: su extrusión genérica desaparece vía replacedKeys().
//      build() lo coloca en c + pad de world.json, SIN rotación (los GLB ya traen su giro horneado).
// GLB ausente, corrupto o lento: console.warn y el edificio sigue como extrusión genérica.
import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/GLTFLoader.js';
import { mergeGeometries } from '../../vendor/BufferGeometryUtils.js';
import { U, COMMON, SHADOW_VERT, SHADOW_FRAG, OUTPUT } from '../glsl.js';
import { registerLandmark } from './registry.js';
import { DETAIL_UNIFORMS } from '../building-detail.js';

export const GLB_TIMEOUT_MS = 10000;

// Roles del shader: 0 = opaco pintado, 1 = vidrio (reflejo de horizonte + ventanas encendidas de noche),
// 2 = letrero (brilla un poco de noche).
const OPAQUE = 0, GLASS = 1, SIGN = 2;
export const MATERIAL_ROLES = {
  wall: OPAQUE, wall_white: OPAQUE, brick: OPAQUE, roof: OPAQUE, roof_terracotta: OPAQUE,
  glass: GLASS, glass_light: GLASS, trim: OPAQUE, concrete: OPAQUE, wood: OPAQUE,
  metal: OPAQUE, metal_dark: OPAQUE, plinth: OPAQUE, ground: OPAQUE, sign: SIGN, strip: OPAQUE,
  court_blue: OPAQUE, paint_blue: OPAQUE, paint_red: OPAQUE, paint_yellow: OPAQUE, wall_joint: OPAQUE,
};
// Nombre desconocido: muro blanco (DESIGN.md §2: blanco por defecto).
const FALLBACK = 'wall_white';
const FALLBACK_COLOR = new THREE.Color(0xf2f0ea);
// Materiales que cuentan como muro para el color sólido del edificio (el de mayor área entre ellos).
// Si no hay ninguno, el color sólido es el blanco por defecto.
const WALL_MATERIALS = ['wall', 'wall_white', 'brick'];

// Resultado por landmark (también en unal.stats.glb vía world.js).
export const GLB_STATS = [];

// ---------------------------------------------------------------- materiales compartidos
const vert = SHADOW_VERT + /* glsl */`
attribute vec3 aColor;
attribute float aRole;
attribute vec3 aSolid;
varying vec3 vWorld; varying vec3 vN; varying vec3 vColor; varying float vRole; varying float vH; varying vec3 vSolid;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vWorld = w.xyz; vN = n; vColor = aColor; vRole = aRole; vSolid = aSolid;
  vH = position.y; // altura sobre la plataforma (suelo del GLB en y = 0)
  vShadow = shadowCoord(w.xyz, n);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const frag = COMMON + SHADOW_FRAG + /* glsl */`
uniform vec3 uWindowGlow;
uniform float uBldDetail; // 0 = color sólido, 1 = con detalle (building-detail.js)
varying vec3 vWorld; varying vec3 vN; varying vec3 vColor; varying float vRole; varying float vH; varying vec3 vSolid;
void main() {
  vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 emis = vec3(0.0);
  vec3 alb;
  if (uBldDetail < 0.5) {
    // Color sólido: un color plano por edificio (el de su muro principal), sin vidrio ni letrero.
    alb = vSolid;
  } else {
    // Gradiente vertical pintado (base un poco más oscura) y ruido sutil por celda de 2 m.
    alb = vColor * mix(0.88, 1.04, clamp(vH / 12.0, 0.0, 1.0));
    alb *= 0.96 + 0.07 * cellNoise(ivec2(floor(vWorld.xz / 2.0)));
    if (vRole > 0.5 && vRole < 1.5) {
      // Vidrio: color propio, algo más claro arriba, con un toque del horizonte reflejado.
      vec3 v = normalize(vWorld - uCamPos);
      alb = vColor * (0.85 + 0.3 * clamp(n.y + 0.5, 0.0, 1.0)) + horizonColor(reflect(v, n)) * 0.07;
      // De noche: la mitad de los paños (celdas de 3 m x 3,5 m) encendidos.
      float r = cellNoise(ivec2(floor((vWorld.x + vWorld.z) / 3.0), floor(vH / 3.5) * 7.0));
      emis = uWindowGlow * (0.45 + 0.4 * r) * step(r, 0.5) * uNight;
    } else if (vRole > 1.5) {
      emis = vColor * 0.5 * uNight;
    }
  }
  float sh = shadowAt(0.0012);
  vec3 col = twoTone(alb, n, sh);
  col = applyFog(col, vWorld) + emis;
  gl_FragColor = vec4(col, 1.0);
  ${OUTPUT}
}`;

let MATS = null;
export function landmarkMaterials() {
  if (!MATS) {
    const mk = (side, name) => {
      const m = new THREE.ShaderMaterial({ uniforms: { ...U, ...DETAIL_UNIFORMS }, vertexShader: vert, fragmentShader: frag, side });
      m.name = name;
      return m;
    };
    MATS = { front: mk(THREE.FrontSide, 'landmark-glb'), double: mk(THREE.DoubleSide, 'landmark-glb-2side') };
  }
  return MATS;
}

// ---------------------------------------------------------------- horneado de un GLB
// Área total de los triángulos (no indexados, en coordenadas del GLB ya transformadas).
function triArea(g) {
  const p = g.attributes.position.array;
  let a = 0;
  for (let i = 0; i + 8 < p.length; i += 9) {
    const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2];
    const vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
    a += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  return a;
}

const baseName = (n) => String(n || '').replace(/\.\d{3}$/, ''); // Blender: "wall.001" -> "wall"

// Triángulos [start, start+count) de `src` en coordenadas del GLB (matrixWorld), sin índice,
// con aColor/aRole constantes. Solo position + normal: UV y demás atributos no se usan.
function extract(src, start, count, matrix, color, role) {
  const pos = src.attributes.position;
  if (!pos) return null;
  const nor = src.attributes.normal;
  const idx = src.index;
  const total = idx ? idx.count : pos.count;
  const end = Math.min(total, start + count);
  const n = Math.max(0, Math.floor((end - start) / 3) * 3);
  if (!n) return null;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), R = new Float32Array(n);
  const flip = matrix.determinant() < 0; // espejo: invertir el winding
  const nm = new THREE.Matrix3().getNormalMatrix(matrix);
  const v = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    const kk = flip ? k - (k % 3) + [0, 2, 1][k % 3] : k; // destino
    const i = idx ? idx.getX(start + k) : start + k;
    v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
    P[kk * 3] = v.x; P[kk * 3 + 1] = v.y; P[kk * 3 + 2] = v.z;
    if (nor) {
      v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      N[kk * 3] = v.x; N[kk * 3 + 1] = v.y; N[kk * 3 + 2] = v.z;
    }
    C[kk * 3] = color.r; C[kk * 3 + 1] = color.g; C[kk * 3 + 2] = color.b;
    R[kk] = role;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(C, 3));
  g.setAttribute('aRole', new THREE.BufferAttribute(R, 1));
  if (!nor) g.computeVertexNormals();
  return g;
}

function bake(gltf, entry) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const dbl = new Set(Array.isArray(entry.doubleSided) ? entry.doubleSided : []);
  const parts = { front: [], double: [] };
  const stat = { drawCallsBefore: 0, meshesBefore: 0, materials: [], unknown: [] };
  const seen = new Set();
  const wallByName = {}; // muro: nombre -> { area, color } (para el color sólido)
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    stat.meshesBefore++;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = Array.isArray(o.material) && o.geometry.groups.length
      ? o.geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
    for (const gr of groups) {
      stat.drawCallsBefore++;
      const m = mats[gr.materialIndex] || mats[0];
      let name = baseName(m && m.name);
      let color = m && m.color ? m.color : FALLBACK_COLOR; // GLTFLoader: color lineal = el de los shaders
      const wallLike = WALL_MATERIALS.includes(name);
      if (!(name in MATERIAL_ROLES)) {
        if (!stat.unknown.includes(name)) {
          stat.unknown.push(name);
          console.warn(`[unal] GLB ${entry.slug}: material "${name}" sin mapa; se usa ${FALLBACK}`);
        }
        name = FALLBACK; color = FALLBACK_COLOR;
      }
      if (!seen.has(name)) { seen.add(name); stat.materials.push(name); }
      const g = extract(o.geometry, gr.start, gr.count, o.matrixWorld, color, MATERIAL_ROLES[name]);
      if (g && wallLike) {
        const w = wallByName[name] || (wallByName[name] = { name, area: 0, color: new THREE.Color().copy(color) });
        w.area += triArea(g);
      }
      if (g) (dbl.has(name) ? parts.double : parts.front).push(g);
    }
  });
  // Libera lo que trajo el GLTFLoader: solo queda la geometría fundida.
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) m.dispose();
  });

  // Color sólido: el color del muro de mayor área; sin muro, blanco por defecto.
  let wall = null;
  for (const k in wallByName) if (!wall || wallByName[k].area > wall.area) wall = wallByName[k];
  const solid = wall ? wall.color : FALLBACK_COLOR;
  stat.solid = '#' + solid.getHexString();
  stat.solidFrom = wall ? wall.name : 'sin muro: blanco por defecto';
  for (const side of ['front', 'double']) {
    for (const g of parts[side]) {
      const n = g.attributes.position.count, A = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { A[i * 3] = solid.r; A[i * 3 + 1] = solid.g; A[i * 3 + 2] = solid.b; }
      g.setAttribute('aSolid', new THREE.BufferAttribute(A, 3));
    }
  }
  const group = new THREE.Group();
  group.name = `landmark ${entry.code} ${entry.slug} (glb)`;
  const M = landmarkMaterials();
  let tris = 0;
  for (const side of ['front', 'double']) {
    if (!parts[side].length) continue;
    const g = parts[side].length === 1 ? parts[side][0] : mergeGeometries(parts[side], false);
    for (const p of parts[side]) if (p !== g) p.dispose();
    if (!g) throw new Error('mergeGeometries falló');
    g.computeBoundingBox(); g.computeBoundingSphere();
    tris += g.attributes.position.count / 3;
    const mesh = new THREE.Mesh(g, M[side]);
    mesh.name = `${entry.slug} ${side}`;
    mesh.userData.castShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  if (!group.children.length) throw new Error('el GLB no tiene mallas');
  stat.drawCallsAfter = group.children.length;
  stat.tris = tris;
  return { group, stat };
}

// ---------------------------------------------------------------- carga
// Espera `ms` de tiempo en que el hilo principal estuvo libre. Un setTimeout(10 s) simple vence en falso
// cuando el hilo pasa >10 s bloqueado (SwiftShader, teléfonos lentos): el GLB ya bajó pero su parseo no
// tuvo turno. Aquí cada tic de 250 ms cuenta como mucho 300 ms, aunque haya llegado tarde.
function responsiveDelay(ms, tick = 250) {
  return new Promise((resolve) => {
    let acc = 0, last = performance.now();
    const step = () => {
      const now = performance.now();
      acc += Math.min(now - last, tick + 50); last = now;
      if (acc >= ms) resolve(); else setTimeout(step, tick);
    };
    setTimeout(step, tick);
  });
}

// `deadline` se resuelve cuando vence el tope; la carrera rechaza con { timeout: true }.
function withTimeout(promise, deadline, label) {
  const timer = deadline.then(() => { throw Object.assign(new Error(`${label}: venció el tope de espera`), { timeout: true }); });
  return Promise.race([promise, timer]);
}

function validEntry(e) {
  return e && typeof e.slug === 'string' && typeof e.file === 'string' && /\.glb$/i.test(e.file)
    && (typeof e.code === 'string' || typeof e.osmId === 'string');
}

async function loadOne(loader, entry, deadline, clockState) {
  const t0 = performance.now();
  const stat = { slug: entry.slug, code: entry.code || null, file: entry.file, status: 'ok' };
  let late = false;
  const p = loader.loadAsync(entry.file);
  // Si llega después del tope, se descarta (el edificio ya quedó como extrusión).
  p.then((g) => {
    if (!late) return;
    console.info(`[unal] GLB ${entry.slug} llegó tarde (${Math.round(performance.now() - t0)} ms); se descarta`);
    g.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }, () => {});
  try {
    const gltf = await withTimeout(p, deadline, entry.file);
    const { group, stat: s } = bake(gltf, entry);
    const now = performance.now();
    // ms: desde que arrancó la descarga; waitMs: desde que world.js empezó a esperar (lo que cuenta el tope).
    Object.assign(stat, s, { ms: Math.round(now - t0), waitMs: clockState.at === null ? 0 : Math.round(now - clockState.at) });
    return { entry, group, stat };
  } catch (e) {
    late = !!e.timeout;
    stat.status = e.timeout ? 'timeout' : 'error';
    stat.error = String(e && e.message ? e.message : e);
    console.warn(`[unal] GLB ${entry.slug} no se cargó (${stat.error}); queda la extrusión genérica`);
    return { entry, group: null, stat };
  }
}

// manifest: URL del manifiesto (string) o el arreglo ya leído. Nunca rechaza.
// La descarga arranca ya; el tope de timeoutMs corre desde que se resuelve `startClock` (por defecto,
// desde ya). world.js lo arranca cuando empieza a esperar, para no contar el tiempo que el hilo principal
// pasa construyendo cielo y suelo (en teléfonos y SwiftShader son >10 s).
export async function loadLandmarkGLBs(manifest, { timeoutMs = GLB_TIMEOUT_MS, startClock = Promise.resolve() } = {}) {
  const clockState = { at: null };
  const deadline = startClock.then(() => { clockState.at = performance.now(); return responsiveDelay(timeoutMs); });
  let list = manifest;
  try {
    if (typeof manifest === 'string') {
      const res = await withTimeout(fetch(manifest, { cache: 'no-cache' }), deadline, manifest);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      list = await res.json();
    }
    if (!Array.isArray(list)) throw new Error('el manifiesto no es un arreglo');
  } catch (e) {
    console.warn('[unal] manifiesto de modelos no disponible:', manifest, String(e && e.message ? e.message : e));
    return GLB_STATS;
  }
  const loader = new GLTFLoader();
  const jobs = [];
  for (const entry of list) {
    if (!validEntry(entry)) { console.warn('[unal] entrada de models.json inválida, se salta:', entry); continue; }
    jobs.push(loadOne(loader, entry, deadline, clockState));
  }
  const results = await Promise.all(jobs);
  for (const { entry, group, stat } of results) {
    GLB_STATS.push(stat);
    if (!group) continue;
    registerLandmark({
      code: entry.code || null, osmId: entry.osmId || null, name: entry.slug, source: 'glb', file: entry.file,
      replaces: Array.isArray(entry.replaces) ? entry.replaces.filter((k) => typeof k === 'string') : [],
      build({ footprint, padFor }) {
        if (!footprint || !footprint.c) {
          stat.status = 'no-footprint';
          console.warn(`[unal] GLB ${entry.slug}: sin huella ${entry.code || entry.osmId} en world.json; no se coloca`);
          return null;
        }
        // Origen del GLB = centroide de la huella, suelo en y = 0 → c + pad. Sin rotación.
        group.position.set(footprint.c[0] / 10, padFor(footprint), footprint.c[1] / 10);
        group.updateMatrix();
        group.matrixAutoUpdate = false;
        stat.placed = group.position.toArray().map((v) => +v.toFixed(2));
        return group;
      },
    });
  }
  const ok = GLB_STATS.filter((s) => s.status === 'ok');
  console.info('[unal] GLB cargados', ok.length + '/' + GLB_STATS.length,
    ok.map((s) => `${s.slug}: ${s.drawCallsBefore}→${s.drawCallsAfter} draw calls, ${s.tris} tri`).join('; '));
  return GLB_STATS;
}
