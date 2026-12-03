// Jugador: avatar low-poly propio en tercera persona, física simple y colisión.
//   - Avatar: torso, cabeza, pelo, brazos y piernas como piezas rígidas con pivote (5 mallas, un material
//     de dos tonos con color por vértice; mismo sombreado, niebla y sombras que el mundo).
//     Ropa con verde UNAL (provisional; Fase 2c lo hace personalizable).
//   - Camina hacia donde va: el cuerpo gira hacia la dirección de avance. La fase del paso avanza por
//     DISTANCIA recorrida (no por tiempo), así los pies no patinan.
//   - Colisión 2D (círculo contra las aristas de las huellas de world.json, en una rejilla uniforme) +
//     altura del terreno (heightAt) o del techo si se aterriza encima volando.
//   - Gravedad y salto. Correr abre un poco el FOV (lo aplica camera.js con player.sprinting).
// Nada se asigna por frame: vectores y escalares de trabajo creados una vez.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { U, COMMON, SHADOW_VERT, SHADOW_FRAG, OUTPUT } from './glsl.js';
import { BOUNDS } from './config.js';
import { heightAt } from './terrain.js';
import { footprintRings, pointInRing } from './buildings.js';
import { ARCHETYPES } from './styles.js';

// ---------------------------------------------------------------- material de dos tonos (color por vértice)
const toonVert = SHADOW_VERT + /* glsl */`
attribute vec3 color;
varying vec3 vColor;
varying vec3 vN;
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vColor = color;
  vShadow = shadowCoord(w.xyz, vN);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const toonFrag = COMMON + SHADOW_FRAG + /* glsl */`
uniform float uOpacity;
varying vec3 vColor;
varying vec3 vN;
varying vec3 vWorld;
void main() {
  vec3 n = normalize(vN);
  vec3 col = twoTone(vColor, n, shadowAt(0.0015));
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, uOpacity);
  ${OUTPUT}
}`;

export function createToonMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, { uOpacity: { value: 1 } }),
    vertexShader: toonVert, fragmentShader: toonFrag,
  });
}

// Pieza con color plano: geometría no indexada (normales planas, look low-poly) + atributo color.
const _c = new THREE.Color();
export function part(geo, hex, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz);
  g.translate(x, y, z);
  _c.set(hex);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
export function merge(parts) { const g = mergeGeometries(parts, false); for (const p of parts) p.dispose(); return g; }

// ---------------------------------------------------------------- colisionador (huellas de edificios)
// Rejilla uniforme de CELL m sobre BOUNDS. Cada celda lista aristas (para empujar) y edificios (para la
// altura del techo y la prueba punto-en-polígono). Formato CSR en arreglos tipados.
const CELL = 8;
// Perímetro del campus (rev1b): muro invisible sobre world.meta.campusPolygon (dm → m), el mismo polígono
// de prep_data.py. Bloquea a pie, en bici y volando, a cualquier altura. No entra en segmentFree (la cámara
// no se encoge por el muro). Normal de cada arista apuntando AL INTERIOR del campus.
function buildPerimeter(poly) {
  const edges = [];
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length];
    const L = Math.hypot(bx - ax, bz - az);
    let nx = (bz - az) / L, nz = -(bx - ax) / L;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (!pointInRing(mx + nx, mz + nz, poly)) { nx = -nx; nz = -nz; }
    edges.push({ ax, az, bx, bz, nx, nz });
  }
  return edges;
}

export function createCollider(world) {
  const campusPoly = ((world.meta && world.meta.campusPolygon) || []).map(([x, z]) => [x / 10, z / 10]);
  const perim = campusPoly.length >= 3 ? buildPerimeter(campusPoly) : [];
  const insideCampus = (x, z) => perim.length === 0 || pointInRing(x, z, campusPoly);
  // Punto del interior más cercano a un punto de fuera: sobre la arista más cercana, metido d metros.
  function clampInside(x, z, d = 1) {
    if (insideCampus(x, z)) return [x, z];
    let best = null;
    for (const e of perim) {
      const ex = e.bx - e.ax, ez = e.bz - e.az, L2 = ex * ex + ez * ez;
      const t = Math.max(0, Math.min(1, ((x - e.ax) * ex + (z - e.az) * ez) / L2));
      const cx = e.ax + ex * t, cz = e.az + ez * t, dd = (x - cx) ** 2 + (z - cz) ** 2;
      if (!best || dd < best.dd) best = { dd, cx, cz, nx: e.nx, nz: e.nz };
    }
    return [best.cx + best.nx * d, best.cz + best.nz * d];
  }
  const nx = Math.ceil((BOUNDS.maxX - BOUNDS.minX) / CELL), nz = Math.ceil((BOUNDS.maxZ - BOUNDS.minZ) / CELL);
  const edges = [];   // x0, z0, x1, z1, nx, nz, top, bIdx
  const blds = [];    // { ring(Float32Array), holes, top, minX, minZ, maxX, maxZ }
  for (const b of world.buildings) {
    if (b.type === 'roof') continue; // cubiertas sin muros: se pasa por debajo
    if (!(b.h > 0) || !b.pts || b.pts.length < 3) continue;
    const r = footprintRings(b);
    if (r.outer.length < 3) continue;
    const arch = ARCHETYPES[b.type === 'stadium' ? 'stadium' : 'campus'];
    const top = b.pad + b.h + (arch.roofShape === 'flat' ? arch.parapet : 0);
    const bi = blds.length;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const flat = (ring) => { const a = new Float32Array(ring.length * 2); ring.forEach(([x, z], i) => { a[i * 2] = x; a[i * 2 + 1] = z; }); return a; };
    for (const ring of [r.outer, ...r.holes]) {
      for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 0.05) continue;
        edges.push(ax, az, bx, bz, (bz - az) / L, -(bx - ax) / L, top, bi);
        x0 = Math.min(x0, ax); z0 = Math.min(z0, az); x1 = Math.max(x1, ax); z1 = Math.max(z1, az);
      }
    }
    blds.push({ ring: flat(r.outer), holes: r.holes.map(flat), top, minX: x0, minZ: z0, maxX: x1, maxZ: z1, code: b.code || null, name: b.name || null });
  }
  const E = new Float32Array(edges);
  const nE = E.length / 8;
  const cellOf = (x, z) => [Math.floor((x - BOUNDS.minX) / CELL), Math.floor((z - BOUNDS.minZ) / CELL)];
  const build = (count, bbox) => {
    const cnt = new Uint32Array(nx * nz + 1);
    const visit = (k, fn) => {
      const [a0, b0, a1, b1] = bbox(k);
      const [i0, j0] = cellOf(a0 - 1, b0 - 1), [i1, j1] = cellOf(a1 + 1, b1 + 1);
      for (let j = Math.max(0, j0); j <= Math.min(nz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) fn(j * nx + i);
    };
    for (let k = 0; k < count; k++) visit(k, (c) => cnt[c + 1]++);
    for (let c = 0; c < nx * nz; c++) cnt[c + 1] += cnt[c];
    const items = new Uint32Array(cnt[nx * nz]), fill = cnt.slice(0, nx * nz);
    for (let k = 0; k < count; k++) visit(k, (c) => { items[fill[c]++] = k; });
    return { start: cnt, items };
  };
  const eg = build(nE, (k) => { const o = k * 8; return [Math.min(E[o], E[o + 2]), Math.min(E[o + 1], E[o + 3]), Math.max(E[o], E[o + 2]), Math.max(E[o + 1], E[o + 3])]; });
  const bg = build(blds.length, (k) => { const b = blds[k]; return [b.minX, b.minZ, b.maxX, b.maxZ]; });

  const cellIndex = (x, z) => {
    const i = Math.floor((x - BOUNDS.minX) / CELL), j = Math.floor((z - BOUNDS.minZ) / CELL);
    return (i < 0 || j < 0 || i >= nx || j >= nz) ? -1 : j * nx + i;
  };
  const inRing = (x, z, a) => {
    let c = false;
    for (let i = 0, n = a.length / 2, j = n - 1; i < n; j = i++) {
      const xi = a[i * 2], zi = a[i * 2 + 1], xj = a[j * 2], zj = a[j * 2 + 1];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  function insideBuilding(x, z, k) {
    const b = blds[k];
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ || !inRing(x, z, b.ring)) return false;
    for (const h of b.holes) if (inRing(x, z, h)) return false;
    return true;
  }
  // Índice del edificio que contiene (x, z), o -1.
  function buildingAt(x, z) {
    const c = cellIndex(x, z);
    if (c < 0) return -1;
    for (let q = bg.start[c]; q < bg.start[c + 1]; q++) if (insideBuilding(x, z, bg.items[q])) return bg.items[q];
    return -1;
  }
  // Suelo bajo (x, z) para unos pies a altura y: terreno, o el techo si está por debajo de los pies.
  function groundAt(x, z, y = Infinity) {
    const t = heightAt(x, z);
    const k = buildingAt(x, z);
    if (k >= 0 && blds[k].top <= y + 0.35) return blds[k].top;
    return t;
  }
  // Empuja el círculo (p.x, p.z, radio r) fuera de los muros cuya parte alta supera los pies (y).
  // Escribe en p; devuelve true si hubo contacto.
  function push(p, r, y) {
    let hit = false;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      // Muro del perímetro: siempre activo (cualquier altura). Del lado de dentro, el círculo sale radialmente;
      // si ya está fuera, sale por la normal interior.
      for (const e of perim) {
        const ex = e.bx - e.ax, ez = e.bz - e.az, L2 = ex * ex + ez * ez;
        let t = ((p.x - e.ax) * ex + (p.z - e.az) * ez) / L2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const cx = e.ax + ex * t, cz = e.az + ez * t;
        const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        const side = dx * e.nx + dz * e.nz;
        if (side < 0 || d2 < 1e-8) { p.x = cx + e.nx * r; p.z = cz + e.nz * r; }
        else { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
        hit = moved = true;
      }
      const c = cellIndex(p.x, p.z);
      if (c < 0) { if (moved) continue; return hit; }
      for (let q = eg.start[c]; q < eg.start[c + 1]; q++) {
        const o = eg.items[q] * 8;
        if (E[o + 6] <= y + 0.3) continue; // ya está por encima de este edificio
        const ax = E[o], az = E[o + 1], bx = E[o + 2], bz = E[o + 3], nxx = E[o + 4], nzz = E[o + 5];
        const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez;
        let t = ((p.x - ax) * ex + (p.z - az) * ez) / L2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const cx = ax + ex * t, cz = az + ez * t;
        const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        const side = dx * nxx + dz * nzz;
        if (side < 0 || d2 < 1e-8) { p.x = cx + nxx * r; p.z = cz + nzz * r; } // del lado de dentro: sale por la normal
        else { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
        hit = moved = true;
      }
      if (!moved) break;
    }
    return hit;
  }
  // Fracción [0..1] del segmento a->b (3D) libre antes de cruzar un muro (para la cámara).
  function segmentFree(ax, ay, az, bx, by, bz) {
    let best = 1;
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(len / CELL));
    let lastCell = -2;
    for (let s = 0; s <= steps; s++) {
      const f = s / steps, c = cellIndex(ax + dx * f, az + dz * f);
      if (c < 0 || c === lastCell) continue;
      lastCell = c;
      for (let q = eg.start[c]; q < eg.start[c + 1]; q++) {
        const o = eg.items[q] * 8;
        const px = E[o], pz = E[o + 1], qx = E[o + 2] - px, qz = E[o + 3] - pz;
        const den = dx * qz - dz * qx;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((px - ax) * qz - (pz - az) * qx) / den, u = ((px - ax) * dz - (pz - az) * dx) / den;
        if (t < 0 || t > best || u < 0 || u > 1) continue;
        const yy = ay + (by - ay) * t;
        if (yy < E[o + 6]) best = t;
      }
    }
    return best;
  }
  // Punto libre más cercano a (x, z) en espiral (teletransporte, aparición). Solo dentro del perímetro:
  // un destino fuera se lleva al interior más cercano.
  function freeSpot(x, z, r = 0.6) {
    [x, z] = clampInside(x, z, r + 1);
    const p = { x, z };
    for (let ring = 0; ring < 60; ring++) {
      const n = ring === 0 ? 1 : ring * 8;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, d = ring * 2;
        p.x = x + Math.cos(a) * d; p.z = z + Math.sin(a) * d;
        if (buildingAt(p.x, p.z) >= 0 || !insideCampus(p.x, p.z)) continue;
        const qx = p.x, qz = p.z;
        push(p, r, -Infinity);
        if (Math.hypot(p.x - qx, p.z - qz) < 0.01 && insideCampus(p.x, p.z)) return [p.x, p.z];
      }
    }
    return [x, z];
  }
  return { push, groundAt, buildingAt, segmentFree, freeSpot, insideCampus, clampInside, campusPoly, buildings: blds, edgeCount: nE };
}

// ---------------------------------------------------------------- avatar
// Aspecto por defecto. Camiseta en el verde institucional UNAL (Pantone 376 C, RGB 148 180 59, paleta
// oficial: identidad.unal.edu.co, PALETA_DE_COLOR_INTITUCIONAL-2016.pdf). customize.js lo cambia (setLook).
// build: 'slim' | 'mid' | 'broad' (complexión), height: escala de estatura 0.94..1.06.
export const LOOK = {
  skin: '#c99a76', hair: '#2a1f1a', shirt: '#94b43b', shirtTrim: '#e9e6dd', pants: '#2f3a4c', shoes: '#1f1f22',
  build: 'mid', height: 1,
};
const BUILD_W = { slim: 0.9, mid: 1, broad: 1.13 };

function avatarGeos(look) {
  const torso = merge([
    part(new THREE.BoxGeometry(0.40, 0.52, 0.22), look.shirt, { y: 1.24 }),
    part(new THREE.BoxGeometry(0.42, 0.06, 0.24), look.shirtTrim, { y: 1.01 }),           // ruedo de la camiseta
    part(new THREE.BoxGeometry(0.36, 0.12, 0.20), look.pants, { y: 0.93 }),               // cadera
    part(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 6), look.skin, { y: 1.53 }),        // cuello
    part(new THREE.IcosahedronGeometry(0.135, 1), look.skin, { y: 1.67 }),                // cabeza
    part(new THREE.BoxGeometry(0.28, 0.1, 0.29), look.hair, { y: 1.78, z: 0.01 }),        // pelo: copa
    part(new THREE.BoxGeometry(0.28, 0.2, 0.1), look.hair, { y: 1.69, z: 0.1 }),          // pelo: nuca (+z = atrás)
  ]);
  const limb = (w, h, d, top, bottom, end, endH) => merge([
    part(new THREE.BoxGeometry(w, h * 0.5, d), top, { y: -h * 0.25 }),
    part(new THREE.BoxGeometry(w * 0.94, h * 0.5, d * 0.94), bottom, { y: -h * 0.75 }),
    part(new THREE.BoxGeometry(w * 1.02, endH, d * 1.45), end, { y: -h - endH * 0.5 + 0.01, z: -d * 0.2 }),
  ]);
  const legGeo = limb(0.15, 0.82, 0.16, look.pants, look.pants, look.shoes, 0.08);
  const armGeo = limb(0.11, 0.56, 0.12, look.shirt, look.skin, look.skin, 0.07);
  return { torso, legGeo, armGeo };
}

function buildAvatar(mat, look = LOOK) {
  const root = new THREE.Group(); root.name = 'player';
  const body = new THREE.Group(); root.add(body); // gira con el rumbo; se inclina en la bici
  const { torso, legGeo, armGeo } = avatarGeos(look);
  const tm = new THREE.Mesh(torso, mat); body.add(tm);
  const pivot = (geo, x, y) => { const g = new THREE.Group(); g.position.set(x, y, 0); g.add(new THREE.Mesh(geo, mat)); body.add(g); return g; };
  const legL = pivot(legGeo, -0.1, 0.9), legR = pivot(legGeo, 0.1, 0.9);
  const armL = pivot(armGeo, -0.27, 1.46), armR = pivot(armGeo, 0.27, 1.46);
  armL.rotation.z = -0.08; armR.rotation.z = 0.08;
  root.traverse((o) => { if (o.isMesh) { o.userData.castShadow = true; o.frustumCulled = false; } });
  const av = { root, body, torso: tm, legL, legR, armL, armR };
  applyBuild(av, look);
  return av;
}

// Complexión y estatura: escala del cuerpo desde los pies (y = 0), así siguen tocando el suelo.
function applyBuild(av, look) {
  const w = BUILD_W[look.build] || 1, h = Math.max(0.94, Math.min(1.06, +look.height || 1));
  av.body.scale.set(w, h, (1 + w) / 2);
}

// Re-pinta el avatar con otro aspecto: geometrías nuevas en las mismas mallas (sin tocar pivotes ni pose).
function setAvatarLook(av, look) {
  const { torso, legGeo, armGeo } = avatarGeos(look);
  const swap = (mesh, g) => { const old = mesh.geometry; mesh.geometry = g; if (old !== g) old.dispose(); };
  swap(av.torso, torso);
  const legOld = av.legL.children[0].geometry, armOld = av.armL.children[0].geometry;
  av.legL.children[0].geometry = legGeo; av.legR.children[0].geometry = legGeo;
  av.armL.children[0].geometry = armGeo; av.armR.children[0].geometry = armGeo;
  legOld.dispose(); armOld.dispose();
  applyBuild(av, look);
}

// ---------------------------------------------------------------- jugador
export const SPEED = { walk: 3.2, run: 6.4, bike: 8.5, bikeRun: 12.5, fly: 14, flyRun: 32, flyVert: 8 };
const GRAVITY = 18, JUMP_V = 5.4, RADIUS = 0.35, RADIUS_BIKE = 0.55, STRIDE = 1.35;

export function createPlayer({ collider, x = 0, z = 0, heading = 0 } = {}) {
  const mat = createToonMaterial();
  const av = buildAvatar(mat);
  const s = {
    pos: new THREE.Vector3(x, heightAt(x, z), z),
    vel: new THREE.Vector3(),   // horizontal (x, z) + vertical (y)
    heading, onGround: true, mode: 'walk', sprinting: false, speed: 0,
    phase: 0, wheel: 0, gesture: 0, lean: 0, airTime: 0,
  };
  const want = new THREE.Vector2(), P = { x: 0, z: 0 };
  let bike = null; // bike.js lo engancha con attachBike

  function teleport(tx, tz, ty = null) {
    // Radio 2,5 m: el punto de llegada debe tener espacio libre alrededor (no solo fuera del muro).
    const [fx, fz] = collider.freeSpot(tx, tz, 2.5);
    s.pos.set(fx, ty == null ? collider.groundAt(fx, fz) : ty, fz);
    s.vel.set(0, 0, 0); s.onGround = ty == null;
    av.root.position.copy(s.pos);
  }

  // dt: s. move: {x: derecha, y: adelante} en -1..1 (relativo a la cámara). camYaw: rumbo de la cámara.
  // ctl: { sprint, jump (flanco), up, down }
  function update(dt, move, camYaw, ctl) {
    const flying = s.mode === 'fly', riding = s.mode === 'bike';
    const mag = Math.min(1, Math.hypot(move.x, move.y));
    s.sprinting = ctl.sprint && mag > 0.1;
    const vmax = flying ? (s.sprinting ? SPEED.flyRun : SPEED.fly)
      : riding ? (s.sprinting ? SPEED.bikeRun : SPEED.bike) : (s.sprinting ? SPEED.run : SPEED.walk);
    // Dirección deseada en el mundo (forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw)).
    const sy = Math.sin(camYaw), cy = Math.cos(camYaw);
    want.set(move.x * cy - move.y * sy, -move.x * sy - move.y * cy);
    if (mag > 1) want.multiplyScalar(1 / mag);
    // El cuerpo gira hacia donde camina (en bici, más despacio: radio de giro).
    if (mag > 0.05) {
      const target = Math.atan2(-want.x, -want.y);
      let d = target - s.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
      const turn = riding ? 3.2 : 12;
      const step = Math.sign(d) * Math.min(Math.abs(d), turn * dt * (riding ? 1 : Math.abs(d) + 0.5));
      s.heading += step;
      s.lean += ((riding ? -d * 0.5 : 0) - s.lean) * Math.min(1, dt * 6);
    } else s.lean += (0 - s.lean) * Math.min(1, dt * 6);
    // Velocidad horizontal: en bici avanza hacia el rumbo; a pie/volando, hacia la dirección deseada.
    let tvx, tvz;
    if (riding) { const sp = vmax * mag; tvx = -Math.sin(s.heading) * sp; tvz = -Math.cos(s.heading) * sp; }
    else { tvx = want.x * vmax; tvz = want.y * vmax; }
    const acc = riding ? 2.2 : flying ? 3 : (s.onGround ? 12 : 3);
    const k = Math.min(1, dt * acc);
    s.vel.x += (tvx - s.vel.x) * k; s.vel.z += (tvz - s.vel.z) * k;

    // Vertical.
    if (flying) {
      const vy = (ctl.up ? 1 : 0) - (ctl.down ? 1 : 0);
      s.vel.y += (vy * SPEED.flyVert - s.vel.y) * Math.min(1, dt * 5);
    } else {
      if (ctl.jump && s.onGround) { s.vel.y = riding ? JUMP_V * 0.6 : JUMP_V; s.onGround = false; }
      s.vel.y -= GRAVITY * dt;
    }

    // Integración en sub-pasos de <= 0.25 m (sin atravesar muros).
    const r = riding ? RADIUS_BIKE : RADIUS;
    const dist = Math.hypot(s.vel.x, s.vel.z) * dt;
    const n = Math.max(1, Math.ceil(dist / 0.25));
    const x0 = s.pos.x, z0 = s.pos.z;
    for (let i = 0; i < n; i++) {
      P.x = s.pos.x + s.vel.x * dt / n; P.z = s.pos.z + s.vel.z * dt / n;
      collider.push(P, r, s.pos.y);
      s.pos.x = P.x; s.pos.z = P.z;
    }
    // Límites del mapa.
    s.pos.x = Math.max(BOUNDS.minX + 2, Math.min(BOUNDS.maxX - 2, s.pos.x));
    s.pos.z = Math.max(BOUNDS.minZ + 2, Math.min(BOUNDS.maxZ - 2, s.pos.z));
    const moved = Math.hypot(s.pos.x - x0, s.pos.z - z0);
    // Velocidad real tras chocar (para animación y para no acumular empuje contra la pared).
    if (dt > 0) { const rv = moved / dt, cv = Math.hypot(s.vel.x, s.vel.z); if (cv > rv + 0.5 && cv > 0) { s.vel.x *= rv / cv; s.vel.z *= rv / cv; } }
    s.speed = dt > 0 ? moved / dt : 0;

    s.pos.y += s.vel.y * dt;
    const g = collider.groundAt(s.pos.x, s.pos.z, s.pos.y);
    if (s.pos.y <= g) {
      s.pos.y = g;
      if (s.vel.y < 0) s.vel.y = 0;
      s.onGround = true;
    } else if (!flying && s.onGround && s.pos.y - g < 0.45 && s.vel.y <= 0) {
      s.pos.y = g; s.vel.y = 0; // pegado al suelo bajando pendientes/escalones pequeños
    } else s.onGround = false;
    if (flying) s.onGround = s.pos.y <= g + 0.01;
    if (s.pos.y > 420) { s.pos.y = 420; s.vel.y = Math.min(0, s.vel.y); }

    // Animación: fase por distancia.
    s.phase += (moved / STRIDE) * Math.PI;
    s.wheel += moved;
    s.gesture = Math.max(0, s.gesture - dt);
    pose(dt);
    av.root.position.copy(s.pos);
    av.root.rotation.y = s.heading;
    if (bike) bike.update(s, dt);
  }

  function pose(dt) {
    const { legL, legR, armL, armR, body } = av;
    const sp = Math.min(1, s.speed / SPEED.run);
    const k = Math.min(1, dt * 12);
    let lL = 0, lR = 0, aL = 0, aR = 0, aLz = -0.08, aRz = 0.08, bob = 0, tilt = 0;
    if (s.mode === 'fly') {
      tilt = -0.25 - 0.6 * Math.min(1, s.speed / SPEED.fly);
      aL = aR = Math.PI * 0.9 * Math.min(1, 0.3 + s.speed / SPEED.fly); lL = 0.08; lR = -0.08;
    } else if (s.mode === 'bike') {
      const c = s.wheel / 0.9; // pedalear sigue a la rueda
      lL = -1.0 + Math.sin(c) * 0.5; lR = -1.0 - Math.sin(c) * 0.5; aL = aR = -1.0; tilt = -0.3;
    } else if (!s.onGround) {
      lL = -0.5; lR = 0.3; aL = 0.6; aR = -0.4; aLz = -0.4; aRz = 0.4;
    } else if (s.speed > 0.15) {
      const sw = Math.sin(s.phase), amp = 0.35 + 0.45 * sp;
      lL = sw * amp; lR = -sw * amp; aL = -sw * amp * 0.8; aR = sw * amp * 0.8;
      bob = Math.abs(Math.cos(s.phase)) * 0.05 * (0.5 + sp); tilt = -0.12 * sp;
    }
    if (s.gesture > 0 && s.mode !== 'bike') { // Q: saludo con la mano derecha
      aR = -Math.PI * 0.92; aRz = 0.35 + Math.sin(s.gesture * 14) * 0.35;
    }
    legL.rotation.x += (-lL - legL.rotation.x) * k; legR.rotation.x += (-lR - legR.rotation.x) * k;
    armL.rotation.x += (-aL - armL.rotation.x) * k; armR.rotation.x += (-aR - armR.rotation.x) * k;
    armL.rotation.z += (aLz - armL.rotation.z) * k; armR.rotation.z += (aRz - armR.rotation.z) * k;
    body.position.y += ((s.mode === 'bike' ? 0.18 : bob) - body.position.y) * k;
    body.rotation.x += (tilt - body.rotation.x) * k;
    body.rotation.z += (s.lean - body.rotation.z) * k;
  }

  return {
    state: s, object: av.root, avatar: av, material: mat, update, teleport,
    gesture() { s.gesture = 1.6; },
    stop() { s.vel.x = 0; s.vel.z = 0; },
    attachBike(b) { bike = b; av.root.add(b.group); },
    setVisible(v) { av.body.visible = v; },
    setLook(look) { setAvatarLook(av, { ...LOOK, ...look }); },
    radius: () => (s.mode === 'bike' ? RADIUS_BIKE : RADIUS),
  };
}
