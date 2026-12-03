// Edificios comunes: extrusión de las huellas de world.json con UN solo ShaderMaterial de fachada.
// Muros como quads con aU (distancia a lo largo del perímetro) + aFloor (altura sobre la plataforma);
// techos planos con parapeto, o a cuatro / dos aguas ('hip' / 'gable', Fase 4) donde la foto lo muestra. Ventanas, líneas de piso, zócalo y alero son procedurales en el shader
// (look.md §8). Lotes por chunks de CHUNK_SIZE m: una geometría y un draw call por chunk.
// Los landmarks registrados (src/landmarks/registry.js) reemplazan su extrusión por OSM id o código.
import * as THREE from 'three';
import { U, COMMON, SHADOW_FRAG, SHADOW_VERT, OUTPUT } from './glsl.js';
import { BOUNDS, CHUNK_SIZE, hashStr } from './config.js';
import { styleFor, windowKind, groundKind } from './styles.js';
import { DETAIL_UNIFORMS } from './building-detail.js';

const SINK = 0.8; // los muros arrancan bajo la plataforma para no dejar rendijas con el terreno

export function signedArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}

export function pointInRing(x, z, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// Anillos de una huella en metros, orientados: exterior con área positiva, huecos con área negativa
// (así la normal (dz, -dx) de cada arista apunta fuera del sólido en ambos casos).
export function footprintRings(b) {
  const outer = b.pts.map(([x, z]) => [x / 10, z / 10]);
  if (signedArea(outer) < 0) outer.reverse();
  const holes = (b.holes || []).map((h) => {
    const r = h.map(([x, z]) => [x / 10, z / 10]);
    if (signedArea(r) > 0) r.reverse();
    return r;
  });
  return { outer: dedupe(outer), holes: holes.map(dedupe).filter((h) => h.length >= 3) };
}

function dedupe(r) {
  const out = [];
  for (const p of r) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) out.push(p);
  }
  while (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 0.05) out.pop();
  return out;
}

// ---------------------------------------------------------------- escritor de geometría
class GeoWriter {
  constructor() {
    this.pos = []; this.nor = []; this.u = []; this.floor = []; this.seg = [];
    this.col = []; this.solid = []; this.trim = []; this.glass = []; this.win = []; this.misc = []; this.idx = [];
    this.n = 0;
  }
  // Un vértice con el estado de superficie actual (this.S).
  v(x, y, z, nx, ny, nz, u, fl) {
    const S = this.S;
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.u.push(u); this.floor.push(fl);
    this.seg.push(S.segU, S.segL);
    this.col.push(S.col.r, S.col.g, S.col.b); this.solid.push(S.solid.r, S.solid.g, S.solid.b);
    this.trim.push(S.trim.r, S.trim.g, S.trim.b);
    this.glass.push(S.glass.r, S.glass.g, S.glass.b);
    this.win.push(S.bay, S.floorH, S.winW, S.winH);
    this.misc.push(S.plinth, S.top, S.kind, S.seed);
    return this.n++;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  toGeometry() {
    const g = new THREE.BufferGeometry();
    const F = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k);
    g.setAttribute('position', F(this.pos, 3));
    g.setAttribute('normal', F(this.nor, 3));
    g.setAttribute('aU', F(this.u, 1));
    g.setAttribute('aFloor', F(this.floor, 1));
    g.setAttribute('aSeg', F(this.seg, 2));
    g.setAttribute('aColor', F(this.col, 3));
    g.setAttribute('aSolid', F(this.solid, 3)); // color sólido del edificio (su muro)
    g.setAttribute('aTrim', F(this.trim, 3));
    g.setAttribute('aGlass', F(this.glass, 3));
    g.setAttribute('aWin', F(this.win, 4));
    g.setAttribute('aMisc', F(this.misc, 4));
    g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// Muro de un anillo entre y0 e y1 (alturas absolutas). pad = plataforma (aFloor = y - pad).
// inward = true dibuja la cara interior (parapeto visto desde el techo).
function wallRing(W, ring, y0, y1, pad, inward) {
  let u = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
    if (L < 0.05) continue;
    let nx = dz / L, nz = -dx / L;
    W.S.segU = u; W.S.segL = L;
    if (inward) { nx = -nx; nz = -nz; }
    const a = W.v(x0, y0, z0, nx, 0, nz, u, y0 - pad);
    const b = W.v(x1, y0, z1, nx, 0, nz, u + L, y0 - pad);
    const c = W.v(x1, y1, z1, nx, 0, nz, u + L, y1 - pad);
    const d = W.v(x0, y1, z0, nx, 0, nz, u, y1 - pad);
    // Cara frontal CCW vista desde fuera (normal (dz,-dx)).
    if (!inward) { W.tri(a, c, b); W.tri(a, d, c); } else { W.tri(a, b, c); W.tri(a, c, d); }
    u += L;
  }
}

// Losa horizontal (techo o plafón) triangulada con earcut. up = +1 mira arriba, -1 abajo.
function slab(W, outer, holes, y, pad, up) {
  const contour = outer.map(([x, z]) => new THREE.Vector2(x, z));
  const hs = holes.map((h) => h.map(([x, z]) => new THREE.Vector2(x, z)));
  let faces;
  try { faces = THREE.ShapeUtils.triangulateShape(contour, hs); } catch (e) { return 0; }
  const all = contour.concat(...hs);
  W.S.segU = 0; W.S.segL = 0;
  const ids = all.map((p) => W.v(p.x, y, p.y, 0, up, 0, 0, y - pad));
  for (const [a, b, c] of faces) {
    const A = all[a], B = all[b], C = all[c];
    const ny = (B.y - A.y) * (C.x - A.x) - (B.x - A.x) * (C.y - A.y); // componente y de (B-A)x(C-A)
    if ((ny > 0) === (up > 0)) W.tri(ids[a], ids[b], ids[c]); else W.tri(ids[a], ids[c], ids[b]);
  }
  return faces.length;
}

function jitterColor(hex, k) { return new THREE.Color(hex).multiplyScalar(k); }

// ---------------------------------------------------------------- cubiertas inclinadas (hip / gable)
// La cubierta es la función de altura r(p) de un tejado sobre el rectángulo orientado mínimo (OBB) de la
// huella: 'gable' = dos aguas con la cumbrera sobre el eje largo; 'hip' = cuatro aguas (los faldones de
// los testeros con la misma pendiente). r(p) es lineal a trozos; sus pliegues son rectas (cumbrera y
// limatesas). La losa triangulada de la huella se parte por esas rectas, así cada triángulo queda plano
// y sombreado plano (misma estética que el resto). Los muros suben hasta la línea del tejado: los
// testeros de 'gable' quedan como hastiales lisos (las ventanas no pasan del alero, top = h).
export const PITCH_DEFAULT = 22; // grados
export const RISE_MAX = 4.5;     // m: tope de la cumbrera sobre el alero (huellas muy anchas)

// Rectángulo orientado mínimo probando la dirección de cada arista del contorno (n pequeño).
export function orientedBox(ring) {
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    const L = Math.hypot(x1 - x0, z1 - z0);
    if (L < 0.5) continue;
    const ux = (x1 - x0) / L, uz = (z1 - z0) / L;
    let a0 = Infinity, a1 = -Infinity, d0 = Infinity, d1 = -Infinity;
    for (const [x, z] of ring) {
      const a = x * ux + z * uz, d = -x * uz + z * ux;
      if (a < a0) a0 = a; if (a > a1) a1 = a; if (d < d0) d0 = d; if (d > d1) d1 = d;
    }
    const area = (a1 - a0) * (d1 - d0);
    if (!best || area < best.area - 1e-6) best = { area, ux, uz, a0, a1, d0, d1 };
  }
  if (!best) return null;
  let { ux, uz, a0, a1, d0, d1 } = best;
  // u = eje largo, v = eje corto.
  if (d1 - d0 > a1 - a0) { [ux, uz] = [-uz, ux]; [a0, a1, d0, d1] = [d0, d1, -a1, -a0]; }
  const am = (a0 + a1) / 2, dm = (d0 + d1) / 2;
  return {
    u: [ux, uz], v: [-uz, ux],
    c: [am * ux - dm * uz, am * uz + dm * ux],
    halfL: (a1 - a0) / 2, halfW: (d1 - d0) / 2,
  };
}

// Tejado: { rise(x, z) -> m sobre el alero, lines: [[nx, nz, c]] pliegues (n·p = c) }.
// riseM (opcional): flecha fija en m (medida en la foto); si no, la da la pendiente pitchDeg.
export function pitchedRoof(shape, ring, pitchDeg = PITCH_DEFAULT, riseM = 0) {
  const box = orientedBox(ring);
  if (!box || box.halfW < 0.5) return null;
  const { u, v, c, halfL, halfW } = box;
  // Pendiente máxima de 45° (los faldones siguen leyéndose como techo en el shader: |n.y| > 0.5).
  const rise = riseM > 0 ? Math.min(riseM, halfW)
    : Math.min(RISE_MAX, halfW * Math.tan(Math.min(45, Math.max(5, pitchDeg)) * Math.PI / 180));
  const loc = (x, z) => { const dx = x - c[0], dz = z - c[1]; return [dx * u[0] + dz * u[1], dx * v[0] + dz * v[1]]; };
  const hip = shape === 'hip';
  const e = halfL - halfW; // medio largo de la cumbrera del 'hip'
  const fn = (x, z) => {
    const [a, d] = loc(x, z);
    let t = 1 - Math.abs(d) / halfW;
    if (hip) t = Math.min(t, (halfL - Math.abs(a)) / halfW);
    return rise * Math.max(0, t);
  };
  // Rectas en coordenadas locales (na·a + nd·d = k) -> mundo.
  const L = [[0, 1, 0]];
  if (hip) L.push([1, -1, e], [1, 1, e], [1, -1, -e], [1, 1, -e]);
  const lines = L.map(([na, nd, k]) => {
    const nx = na * u[0] + nd * v[0], nz = na * u[1] + nd * v[1];
    return [nx, nz, k + nx * c[0] + nz * c[1]];
  });
  return { rise: fn, lines, ridge: rise };
}

// Parte un polígono convexo [[x,z]...] por la recta n·p = c; devuelve las dos mitades (convexas).
function splitConvex(poly, [nx, nz, c]) {
  const s = poly.map(([x, z]) => x * nx + z * nz - c);
  const EPS = 1e-6;
  if (s.every((v) => v >= -EPS) || s.every((v) => v <= EPS)) return [poly];
  const A = [], B = [];
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length, p = poly[i], q = poly[j], si = s[i], sj = s[j];
    if (si >= -EPS) A.push(p);
    if (si <= EPS) B.push(p);
    if ((si > EPS && sj < -EPS) || (si < -EPS && sj > EPS)) {
      const t = si / (si - sj), m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      A.push(m); B.push(m);
    }
  }
  return [A, B].filter((r) => r.length >= 3);
}

// Faldones: la losa de la huella triangulada, partida por los pliegues, a top + rise(p).
function pitchedSlab(W, outer, holes, top, pad, roof) {
  const contour = outer.map(([x, z]) => new THREE.Vector2(x, z));
  const hs = holes.map((h) => h.map(([x, z]) => new THREE.Vector2(x, z)));
  let faces;
  try { faces = THREE.ShapeUtils.triangulateShape(contour, hs); } catch (e) { return; }
  const all = contour.concat(...hs);
  W.S.segU = 0; W.S.segL = 0;
  for (const f of faces) {
    let polys = [f.map((k) => [all[k].x, all[k].y])];
    for (const ln of roof.lines) polys = polys.flatMap((p) => splitConvex(p, ln));
    for (const poly of polys) {
      const P = poly.map(([x, z]) => [x, top + roof.rise(x, z), z]);
      for (let k = 1; k + 1 < P.length; k++) {
        let a = P[0], b = P[k], c = P[k + 1];
        let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        let vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz);
        if (l < 1e-6) continue;
        if (ny < 0) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; }
        nx /= l; ny /= l; nz /= l;
        const ia = W.v(a[0], a[1], a[2], nx, ny, nz, 0, a[1] - pad);
        const ib = W.v(b[0], b[1], b[2], nx, ny, nz, 0, b[1] - pad);
        const ic = W.v(c[0], c[1], c[2], nx, ny, nz, 0, c[1] - pad);
        W.tri(ia, ib, ic);
      }
    }
  }
}

// Muro de un anillo desde y0 hasta la línea del tejado (top + rise), partido donde cruza un pliegue.
function wallRingPitched(W, ring, y0, top, pad, roof) {
  let u = 0;
  for (let i = 0; i < ring.length; i++) {
    const p0 = ring[i], p1 = ring[(i + 1) % ring.length];
    const dx = p1[0] - p0[0], dz = p1[1] - p0[1], L = Math.hypot(dx, dz);
    if (L < 0.05) continue;
    const nx = dz / L, nz = -dx / L;
    W.S.segU = u; W.S.segL = L;
    const ts = [0, 1];
    for (const [lx, lz, c] of roof.lines) {
      const s0 = p0[0] * lx + p0[1] * lz - c, s1 = p1[0] * lx + p1[1] * lz - c;
      if ((s0 > 0 && s1 < 0) || (s0 < 0 && s1 > 0)) ts.push(s0 / (s0 - s1));
    }
    ts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < ts.length; k++) {
      const t0 = ts[k], t1 = ts[k + 1];
      if (t1 - t0 < 1e-4) continue;
      const xa = p0[0] + dx * t0, za = p0[1] + dz * t0, xb = p0[0] + dx * t1, zb = p0[1] + dz * t1;
      const ya = top + roof.rise(xa, za), yb = top + roof.rise(xb, zb);
      const a = W.v(xa, y0, za, nx, 0, nz, u + L * t0, y0 - pad);
      const b = W.v(xb, y0, zb, nx, 0, nz, u + L * t1, y0 - pad);
      const c = W.v(xb, yb, zb, nx, 0, nz, u + L * t1, yb - pad);
      const d = W.v(xa, ya, za, nx, 0, nz, u + L * t0, ya - pad);
      W.tri(a, c, b); W.tri(a, d, c);
    }
    u += L;
  }
}

// Construye un edificio dentro del escritor W.
function emitBuilding(W, b, rings, style) {
  const s = style;
  const seed = (hashStr(b.id) % 1000) / 1000;
  const vj = 0.93 + 0.14 * ((hashStr(b.id + 'v') % 1000) / 1000); // variación de valor por edificio
  const pad = b.pad;
  const H = s.h > 0 ? s.h : b.h; // altura medida en la foto (by-code.js) o la de world.json
  const top = pad + H;
  const wall = jitterColor(s.wall, vj), roof = jitterColor(s.roof, 0.95 + 0.1 * seed);
  const trim = jitterColor(s.trim, 0.97 + 0.06 * seed), glass = new THREE.Color(s.glass);
  const floors = s.floors > 0 ? s.floors : Math.max(1, Math.round(H / s.floorH));
  const floorH = H / floors;
  W.S = {
    segU: 0, segL: 0, col: wall, solid: wall, trim, glass,
    bay: s.bay, floorH, winW: s.winW, winH: s.winH,
    plinth: s.plinth, top: H, kind: windowKind(s) + 8 * groundKind(s), seed,
  };
  if (s.roofShape === 'canopy') {
    const t = 0.45;
    W.S.col = trim;
    for (const r of [rings.outer, ...rings.holes]) wallRing(W, r, top - t, top, pad, false);
    W.S.col = roof;
    slab(W, rings.outer, rings.holes, top, pad, 1);
    slab(W, rings.outer, rings.holes, top - t, pad, -1);
    return H;
  }
  if (s.roofShape === 'hip' || s.roofShape === 'gable') {
    const pr = pitchedRoof(s.roofShape, rings.outer, s.pitch ?? PITCH_DEFAULT, s.rise);
    if (pr) {
      for (const r of [rings.outer, ...rings.holes]) wallRingPitched(W, r, pad - SINK, top, pad, pr);
      W.S.col = roof;
      pitchedSlab(W, rings.outer, rings.holes, top, pad, pr);
      return H;
    }
    // Huella degenerada para un tejado: cae a techo plano sin parapeto.
  }
  const par = s.roofShape === 'flat' ? s.parapet : 0;
  for (const r of [rings.outer, ...rings.holes]) wallRing(W, r, pad - SINK, top + par, pad, false);
  if (par > 0) {
    W.S.col = wall;
    for (const r of [rings.outer, ...rings.holes]) wallRing(W, r, top, top + par, pad, true);
  }
  W.S.col = roof;
  slab(W, rings.outer, rings.holes, top, pad, 1);
  return H;
}

// ---------------------------------------------------------------- shader de fachada
const facadeVert = SHADOW_VERT + /* glsl */`
attribute float aU;
attribute float aFloor;
attribute vec2 aSeg;
attribute vec3 aColor;
attribute vec3 aTrim;
attribute vec3 aGlass;
attribute vec4 aWin;
attribute vec4 aMisc;
attribute vec3 aSolid;
varying vec3 vSolid;
varying vec3 vWorld;
varying vec3 vN;
varying float vU;
varying float vFloor;
varying vec2 vSeg;
varying vec3 vColor;
varying vec3 vTrim;
varying vec3 vGlass;
varying vec4 vWin;
varying vec4 vMisc;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz; vN = normal;
  vU = aU; vFloor = aFloor; vSeg = aSeg;
  vColor = aColor; vSolid = aSolid; vTrim = aTrim; vGlass = aGlass; vWin = aWin; vMisc = aMisc;
  vShadow = shadowCoord(w.xyz, normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const facadeFrag = COMMON + SHADOW_FRAG + /* glsl */`
uniform vec3 uWindowGlow;
uniform float uBldDetail; // 0 = color sólido, 1 = con detalle (building-detail.js)
varying vec3 vSolid;
varying vec3 vWorld;
varying vec3 vN;
varying float vU;
varying float vFloor;
varying vec2 vSeg;
varying vec3 vColor;
varying vec3 vTrim;
varying vec3 vGlass;
varying vec4 vWin;
varying vec4 vMisc;

// Caja suavizada 1D: 1 dentro de [a,b], con borde del ancho de un píxel.
float band(float x, float a, float b, float fw) {
  return clamp((x - a) / fw + 0.5, 0.0, 1.0) * clamp((b - x) / fw + 0.5, 0.0, 1.0);
}

void main() {
  vec3 n = normalize(vN);
  vec3 alb;
  vec3 emis = vec3(0.0);
  float bias = 0.0012;
  if (uBldDetail < 0.5) {
    // Color sólido: un color plano por edificio (su muro), sin ventanas, molduras ni vidrio.
    alb = vSolid;
  } else if (abs(n.y) > 0.5) {
    // Techo o plafón: color plano con paneles grandes de 4 m apenas distintos.
    float pn = cellNoise(ivec2(floor(vWorld.xz / 4.0)));
    alb = vColor * (0.94 + 0.1 * pn);
    if (n.y < 0.0) alb *= 0.8;
    bias = 0.0008;
  } else {
    float h = vFloor;              // altura sobre la plataforma
    float top = vMisc.y;           // altura del muro (sin parapeto)
    float plinth = vMisc.x;
    float kind = mod(vMisc.z, 8.0);
    float gkind = floor(vMisc.z / 8.0);
    float seed = vMisc.w;
    float bayW = vWin.x, floorH = vWin.y;
    float L = vSeg.y;
    float u = vU - vSeg.x;
    float nb = max(1.0, floor(L / bayW + 0.5));
    float bw = L / nb;
    float fu = max(fwidth(vU), 1e-4), fh = max(fwidth(h), 1e-4);

    float fx = u / bw;
    float bayIdx = floor(fx); fx -= bayIdx;
    float fy = h / floorH;
    float flIdx = floor(fy); fy -= flIdx;

    // Ventana del piso actual.
    float ww = vWin.z, wy0 = 0.30, wy1 = 0.30 + vWin.w;
    if (kind > 1.5 && kind < 2.5) { ww = 1.0; }                        // franja corrida
    if (kind > 2.5 && kind < 3.5) { ww = vWin.z * 0.6; wy0 = 0.14; wy1 = 0.86; } // vertical
    if (kind > 3.5) { ww = vWin.z; wy0 = 0.06; wy1 = 0.94; }            // muro cortina
    if (flIdx < 0.5) {
      if (gkind > 0.5 && gkind < 1.5) { ww = 0.86; wy0 = 0.08; wy1 = 0.86; } // planta baja vidriada
      if (gkind > 1.5) ww = 0.0;                                            // planta baja ciega
    }
    float has = (kind > 0.5 && L > 1.4) ? 1.0 : 0.0;
    // Zona válida: sobre el zócalo, bajo la cornisa.
    float valid = step(plinth + 0.15, h) * step(h, top - 0.35);
    float wx0 = 0.5 - ww * 0.5, wx1 = 0.5 + ww * 0.5;
    float pxU = fu / bw, pxH = fh / floorH;
    float win = has * valid * band(fx, wx0, wx1, pxU * 1.5) * band(fy, wy0, wy1, pxH * 1.5);
    // Montantes de la franja corrida y del muro cortina.
    if (kind > 1.5 && kind < 2.5 || kind > 3.5) win *= 1.0 - band(fract(u / 1.6), 0.0, 0.06, fu / 1.6 * 1.5);
    float sill = has * valid * band(fx, wx0 - 0.03, wx1 + 0.03, pxU * 1.5) * band(fy, wy0 - 0.05, wy0, pxH * 1.5) * (1.0 - win);

    // Muro: zócalo, líneas de piso, cornisa y remate del parapeto.
    vec3 wall = vColor;
    float isPlinth = 1.0 - smoothstep(plinth - fh, plinth + fh, h);
    float floorLine = (flIdx > 0.5 && h < top - 0.2) ? band(fy, 0.0, 0.035, pxH * 1.5) : 0.0;
    float cornice = band(h, top - 0.45, top + 0.02, fh * 1.5);
    wall = mix(wall, vTrim * 0.86, isPlinth);
    wall = mix(wall, mix(vColor, vTrim, 0.55), floorLine);
    wall = mix(wall, vTrim, max(cornice, sill));

    // Vidrio: gris oscuro algo teñido, más claro arriba, con un toque del horizonte.
    float gy = clamp((fy - wy0) / max(wy1 - wy0, 1e-3), 0.0, 1.0);
    vec3 glass = vGlass * (0.8 + 0.45 * gy) + horizonColor(reflect(normalize(vWorld - uCamPos), n)) * 0.07;

    // Ventanas encendidas de noche (fracción por edificio, hash pintado por vano/piso).
    float r1 = cellNoise(ivec2(int(bayIdx) + int(seed * 991.0), int(flIdx) * 7 + int(seed * 577.0)));
    float r2 = cellNoise(ivec2(int(bayIdx) * 3 + 11, int(flIdx) + int(seed * 313.0)));
    float lit = step(r1, 0.5);
    vec3 glow = uWindowGlow * (0.55 + 0.7 * r2) * lit;

    alb = mix(wall, glass, win);
    emis = glow * win * uNight;

    // Lejos (vano de menos de ~3 píxeles) se pasa al color promedio para que no titile.
    float lod = smoothstep(0.18, 0.45, max(pxU, pxH));
    float cover = has * (kind > 0.5 ? ww * (wy1 - wy0) : 0.0) * clamp((top - plinth - 0.5) / max(top, 1.0), 0.0, 1.0);
    vec3 avg = mix(vColor, vGlass * 1.1, cover * 0.85);
    alb = mix(alb, avg, lod);
    emis = mix(emis, uWindowGlow * 0.5 * 0.85 * cover * uNight, lod);
    // Gradiente vertical suave: base un poco más oscura (asienta el edificio).
    alb *= mix(0.9, 1.0, smoothstep(0.0, 6.0, h));
  }
  float sh = shadowAt(bias);
  vec3 col = twoTone(alb, n, sh);
  col = applyFog(col, vWorld) + emis;
  gl_FragColor = vec4(col, 1.0);
  ${OUTPUT}
}`;

export function createFacadeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, ...DETAIL_UNIFORMS }, vertexShader: facadeVert, fragmentShader: facadeFrag,
  });
}

// ---------------------------------------------------------------- ensamblaje por chunks
// opts.replaced: Set de OSM ids y códigos que reemplazan los landmarks registrados.
// opts.inCampus(x, z): para elegir el arquetipo de los building=yes.
export function buildBuildingGeometries(world, { replaced = new Set(), inCampus = () => false } = {}) {
  const writers = new Map();
  const info = [];
  let tris = 0;
  for (const b of world.buildings) {
    if (replaced.has(b.id) || (b.code && replaced.has(b.code))) {
      info.push({ id: b.id, code: b.code, name: b.name, replaced: true });
      continue;
    }
    const rings = footprintRings(b);
    if (rings.outer.length < 3 || !(b.h > 0)) continue;
    const cx = b.c[0] / 10, cz = b.c[1] / 10;
    const ci = Math.floor((cx - BOUNDS.minX) / CHUNK_SIZE), cj = Math.floor((cz - BOUNDS.minZ) / CHUNK_SIZE);
    const key = ci + ',' + cj;
    if (!writers.has(key)) writers.set(key, new GeoWriter());
    const W = writers.get(key);
    const { archetype, style, styleStatus } = styleFor(b, inCampus(cx, cz));
    const before = W.idx.length;
    const h = emitBuilding(W, b, rings, style);
    tris += (W.idx.length - before) / 3;
    info.push({ id: b.id, code: b.code, name: b.name, chunk: key, archetype, styleStatus, roofShape: style.roofShape, h, pad: b.pad, outer: rings.outer, holes: rings.holes });
  }
  const chunks = [];
  for (const [key, W] of writers) chunks.push({ key, geometry: W.toGeometry() });
  chunks.sort((a, b) => (a.key < b.key ? -1 : 1));
  return { chunks, info, tris };
}

export function createBuildings(world, opts) {
  const { chunks, info, tris } = buildBuildingGeometries(world, opts);
  const material = createFacadeMaterial();
  const group = new THREE.Group();
  group.name = 'buildings';
  for (const c of chunks) {
    const mesh = new THREE.Mesh(c.geometry, material);
    mesh.name = 'chunk ' + c.key;
    mesh.matrixAutoUpdate = false;
    mesh.userData.castShadow = true;
    group.add(mesh);
  }
  return { group, material, info, tris, chunkCount: chunks.length };
}
