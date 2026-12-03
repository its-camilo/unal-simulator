// Origen, proyección y constantes del mundo.
// La proyección es la MISMA que tools/build_world.py (ver data/world-report.md):
//   x = (lon - LON0) * KX   (+x este)
//   z = -(lat - LAT0) * KZ  (+z sur), +y arriba, metros.
// world.json guarda [x, z] en decímetros enteros: metros = v / 10.

export const LAT0 = 4.6354528;
export const LON0 = -74.0827461;
export const KX = 111320 * Math.cos(LAT0 * Math.PI / 180); // m por grado de longitud (110955.88)
export const KZ = 110574;                                   // m por grado de latitud

export function proj(lat, lon) {
  return [(lon - LON0) * KX, -(lat - LAT0) * KZ];
}
export function unproj(x, z) {
  return [LAT0 - z / KZ, LON0 + x / KX];
}

// Límites locales en metros (world.json → meta.bounds, en dm). world.js comprueba que coinciden.
export const BOUNDS = { minX: -996.1, maxX: 1004.0, minZ: -1344.1, maxZ: 373.6 };
export const BOUNDS_W = BOUNDS.maxX - BOUNDS.minX;
export const BOUNDS_H = BOUNDS.maxZ - BOUNDS.minZ;

// Ubicación real para el sol (Plaza Santander) y zona horaria fija de Bogotá (sin horario de verano).
export const SITE = { lat: LAT0, lon: LON0, utcOffsetHours: -5, tz: 'America/Bogota' };

export const WORLD_URL = './data/world.json';

// Lotes espaciales de edificios (performance.md §2).
export const CHUNK_SIZE = 250;

// Vista inicial: dentro de la Plaza Santander (origen), mirando al oeste hacia la Biblioteca Central (102).
// yaw = 0 mira a -z (norte), positivo gira al oeste.
export const SPAWN = { x: 14, y: 5.5, z: 4, yaw: 1.78, pitch: -0.08 };

export const CAMERA = { fovDeg: 55, near: 0.3, far: 16000 };

// Presets de calidad Bajo / Medio / Alto + Auto: src/quality.js (Fase 2c).

export function isPhone() {
  if (typeof navigator === 'undefined') return false;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return coarse && Math.min(screen.width, screen.height) < 900;
}

// Paleta UNAL (DESIGN.md §2 y prompt de Fase 2a). Hex sRGB.
export const PALETTE = {
  brick:    '#9c4a36', // ladrillo rojo (muros)
  tile:     '#a85a3a', // teja
  lawn:     '#6f9a4a', // verde campus
  grey:     '#8d8a84', // gris bogotano
  paving:   '#bcb7ab', // pavimento gris (barrio fuera del campus)
  pavingBrick: '#a06c5c', // piso de ladrillo del campus: ladrillo más claro y apagado (DESIGN.md §2, 2026-12-02 11:38)
  hills:    '#2f4a44', // Cerros Orientales (verde-azulado oscuro)
};

// Hash entero determinista (FNV-1a) para variaciones por id.
export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

// PRNG determinista pequeño (mulberry32).
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
