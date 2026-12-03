// Terreno: LA función de altura. Misma fórmula y parámetros que data/world.json → terrain
// (tools/build_world.py, terrain_h), más los rebajes locales TERRAIN_CUTS (Fase 4). La malla del terreno es esta función horneada en los vértices.
import * as THREE from 'three';
import { BOUNDS } from './config.js';

// Parámetros por defecto = los de world.json; setTerrain() los reemplaza con los que trae el archivo.
const P = { A1: 0.9, L1: 760.0, L2: 620.0, A2: 0.6, L3: 1100.0, DX: 0.6, DZ: 0.8 };
const TAU = Math.PI * 2;

export function setTerrain(terrain) {
  if (!terrain) return;
  if (terrain.kind !== 'analytic') throw new Error('terrain.kind no soportado: ' + terrain.kind);
  Object.assign(P, terrain.params);
}

export function terrainParams() { return { ...P }; }

function natural(x, z) {
  return P.A1 * Math.sin(TAU * x / P.L1) * Math.cos(TAU * z / P.L2)
       + P.A2 * Math.sin(TAU * (P.DX * x + P.DZ * z) / P.L3);
}

// Rebajes locales del terreno (Fase 4). El terreno es sintético; donde un GLB tiene escalinata hasta su
// borde, el terreno natural la enterraba. Dentro del rectángulo orientado (c, u, half) más `flat` m el
// terreno queda a `y` (absoluto); de `flat` a `flat + blend` m vuelve suave al natural. Solo rebaja
// (min con el natural). `flat` cubre la escalinata + una celda de la malla (8 m, diagonal 11,3 m) para
// que los triángulos del suelo sobre los peldaños queden planos.
//   104 León de Greiff: pad 0,35 m (world.json); peldaños del GLB de y = 0 a −0,48 m y 1,65 m de vuelo
//   (runs/blender/leon-de-greiff.py); terreno natural en el frente 0,50-0,63 m → peldaños enterrados.
//   y = 0,35 − 0,45 = −0,10 (3 cm sobre el fondo del último peldaño). Ver runs/phase4-log.md, paso 4.
//
export const TERRAIN_CUTS = [
  { name: '104', c: [46.46, -28.08], u: [0.9473, 0.3202], half: [29.92, 28.84], y: -0.10, flat: 13, blend: 16 },
  //   731 Estadio: el GLB (pista y cancha a y = +0,04/+0,05) va en el pad de la huella oeste (0,87 m); el
  //   terreno bajo el estadio va de 0,12 a 1,22 m y el césped del suelo asomaba sobre la cancha en el lado
  //   oeste. Rectángulo de las dos huellas 731; y = 0,80 (5-7 cm bajo la cancha). El lado este ya era más bajo.
  { name: '731', c: [-413.76, -544.49], u: [0.9613, 0.2756], half: [80.38, 99.6], y: 0.80, flat: 2, blend: 20 },
];

export function heightAt(x, z) {
  let h = natural(x, z);
  for (const k of TERRAIN_CUTS) {
    const dx = x - k.c[0], dz = z - k.c[1];
    const a = Math.abs(dx * k.u[0] + dz * k.u[1]) - k.half[0];
    const b = Math.abs(-dx * k.u[1] + dz * k.u[0]) - k.half[1];
    const d = Math.hypot(Math.max(a, 0), Math.max(b, 0));
    if (d >= k.flat + k.blend) continue;
    const t = d <= k.flat ? 0 : (d - k.flat) / k.blend;
    const s = t * t * (3 - 2 * t);
    h = Math.min(h, k.y + (h - k.y) * s);
  }
  return h;
}

// Plataforma de un edificio: la mediana del terreno en su contorno. world.json ya la trae como `pad`;
// esta función solo es el respaldo para huellas nuevas (landmarks de Fase 3 sin pad).
export function padFor(footprint) {
  if (footprint && typeof footprint.pad === 'number') return footprint.pad;
  const ring = footprint.pts || footprint; // [[x,z], ...] en metros
  const hs = [];
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      hs.push(heightAt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t));
    }
  }
  hs.sort((a, b) => a - b);
  const m = hs.length >> 1;
  return hs.length % 2 ? hs[m] : (hs[m - 1] + hs[m]) / 2;
}

// Malla del terreno (la función de altura horneada en los vértices): rejilla fina horneada (terrain.js) + anillo exterior grueso hasta el horizonte + faldón
// en la unión. Una sola geometría, un draw call.
export function buildTerrainGeometry(step = 8) {
  const ALIGN = 128; // la rejilla fina termina en múltiplos de la celda gruesa: sin solapes ni huecos
  const x0 = Math.floor((BOUNDS.minX - 64) / ALIGN) * ALIGN, x1 = Math.ceil((BOUNDS.maxX + 64) / ALIGN) * ALIGN;
  const z0 = Math.floor((BOUNDS.minZ - 64) / ALIGN) * ALIGN, z1 = Math.ceil((BOUNDS.maxZ + 64) / ALIGN) * ALIGN;
  const pos = [], nor = [], idx = [];
  const e = 0.5;
  const pushV = (x, z, yOff = 0) => {
    const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    const l = Math.hypot(dx, 1, dz);
    pos.push(x, heightAt(x, z) + yOff, z); nor.push(-dx / l, 1 / l, -dz / l);
    return pos.length / 3 - 1;
  };
  const grid = (gx0, gz0, gx1, gz1, st, skip) => {
    const nx = Math.round((gx1 - gx0) / st) + 1, nz = Math.round((gz1 - gz0) / st) + 1;
    const base = pos.length / 3;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) pushV(gx0 + i * st, gz0 + j * st);
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const cx = gx0 + (i + 0.5) * st, cz = gz0 + (j + 0.5) * st;
      if (skip && skip(cx, cz)) continue;
      const a = base + j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  };
  grid(x0, z0, x1, z1, step, null);
  // Faldón vertical de 2 m bajo el borde de la rejilla fina (tapa grietas con el anillo grueso).
  const edge = [];
  for (let x = x0; x < x1; x += step) edge.push([x, z0]);
  for (let z = z0; z < z1; z += step) edge.push([x1, z]);
  for (let x = x1; x > x0; x -= step) edge.push([x, z1]);
  for (let z = z1; z > z0; z -= step) edge.push([x0, z]);
  for (let i = 0; i < edge.length; i++) {
    const [ax, az] = edge[i], [bx, bz] = edge[(i + 1) % edge.length];
    const a = pushV(ax, az), b = pushV(bx, bz), c = pushV(ax, az, -2), d = pushV(bx, bz, -2);
    idx.push(a, b, c, b, d, c, a, c, b, b, c, d); // dos caras
  }
  // Anillo grueso: celdas de 128 m hasta ±7 km, sin las celdas que cubre la rejilla fina.
  const R = 7040; // 55 * 128
  grid(-R, -R, R, R, ALIGN, (cx, cz) => cx > x0 && cx < x1 && cz > z0 && cz < z1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

