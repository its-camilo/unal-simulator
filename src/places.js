// Lugares con nombre: resuelve la posición del jugador al área con nombre MÁS PEQUEÑA que la contiene,
// como máximo 4 veces por segundo, con una rejilla uniforme y sin asignar memoria al consultar.
// Al entrar a un lugar importante muestra el banner de título (hud.js). Sin buscador de lugares ni
// etiquetas sobre edificios en 3D: el nombre solo sale en el minimapa, el mapa y el banner.
//
// Áreas (todas de data/world.json):
//   - plazas: polígono peatonal OSM con el mismo nombre (roads, highway=pedestrian) o círculo de 22 m
//   - verdes con nombre (green), estadios y canchas con nombre
//   - edificios con nombre: huella + margen de 6 m (se camina al lado, no adentro). Nombre oficial
//     "código nombre" (p. ej. "310 Economía").
//   - porterías (círculo 14 m), estación TransMilenio (45 m), Anillo Vial (franja de 9 m)
//   - Ciudad Universitaria (polígono del campus) y, fuera de todo, "Bogotá".
// Los edificios excluidos por Camilo ya vienen fuera de world.json (→ excluded): aquí no se nombran.
import { BOUNDS } from './config.js';

const CELL = 16;
const m = (v) => v / 10;
const LANDMARK_CODES = new Set(['102', '103', '104', '310', '317', '401', '413', '761']);

function polyArea(a) {
  let s = 0;
  for (let i = 0, n = a.length / 2, j = n - 1; i < n; j = i++) s += a[j * 2] * a[i * 2 + 1] - a[i * 2] * a[j * 2 + 1];
  return Math.abs(s / 2);
}
function inPoly(x, z, a) {
  let c = false;
  for (let i = 0, n = a.length / 2, j = n - 1; i < n; j = i++) {
    const xi = a[i * 2], zi = a[i * 2 + 1], xj = a[j * 2], zj = a[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}
// Distancia² mínima del punto a la polilínea a (cerrada si closed).
function dist2Line(x, z, a, closed) {
  let best = Infinity;
  const n = a.length / 2, last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % n;
    const ax = a[i * 2], az = a[i * 2 + 1], ex = a[j * 2] - ax, ez = a[j * 2 + 1] - az;
    const L2 = ex * ex + ez * ez || 1e-9;
    let t = ((x - ax) * ex + (z - az) * ez) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - ax - ex * t, dz = z - az - ez * t, d2 = dx * dx + dz * dz;
    if (d2 < best) best = d2;
  }
  return best;
}
const flat = (pts) => { const a = new Float32Array(pts.length * 2); pts.forEach(([x, z], i) => { a[i * 2] = m(x); a[i * 2 + 1] = m(z); }); return a; };

export function buildAreas(world) {
  const A = []; // { name, sub, kind, important, shape: 'poly'|'circle'|'line', pts, cx, cz, r, margin, metric, bbox }
  const add = (o) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    if (o.pts) for (let i = 0; i < o.pts.length; i += 2) { x0 = Math.min(x0, o.pts[i]); x1 = Math.max(x1, o.pts[i]); z0 = Math.min(z0, o.pts[i + 1]); z1 = Math.max(z1, o.pts[i + 1]); }
    else { x0 = o.cx - o.r; x1 = o.cx + o.r; z0 = o.cz - o.r; z1 = o.cz + o.r; }
    const g = o.margin || 0;
    o.bbox = [x0 - g, z0 - g, x1 + g, z1 + g];
    if (o.metric == null) o.metric = o.shape === 'circle' ? Math.PI * o.r * o.r : polyArea(o.pts) + (o.margin ? 4 * o.margin * Math.sqrt(polyArea(o.pts)) : 0);
    o.index = A.length;
    A.push(o);
    return o;
  };

  // Plazas (las del reto y las demás).
  const pedestrian = new Map();
  for (const r of world.roads) if (r.hw === 'pedestrian' && r.name && r.pts.length > 3) pedestrian.set(r.name, r.pts);
  const greenByName = new Map();
  for (const g of world.green) if (g.name) greenByName.set(g.name, g);
  const plazaAreas = [];
  for (const p of world.plazas) {
    let name = p.name, sub = null;
    if (p.aka && p.aka.length) { name = p.aka[0]; sub = [p.name, ...p.aka.slice(1).map((s) => s.replace(/^Plaza\s+/, ''))].join(' · '); }
    const poly = pedestrian.get(p.name) || (greenByName.get(p.name) && greenByName.get(p.name).pts);
    const base = { name, sub, plaza: p.name, kind: p.kind || 'plaza', important: true, challenge: !!p.challenge, cx: m(p.c[0]), cz: m(p.c[1]) };
    const a = poly ? add({ ...base, shape: 'poly', pts: flat(poly) }) : add({ ...base, shape: 'circle', r: 22 });
    plazaAreas.push(a);
  }
  const used = new Set(world.plazas.map((p) => p.name));

  // Verdes con nombre (sin los genéricos).
  for (const g of world.green) {
    if (!g.name || used.has(g.name) || /^(parque|\d+)$/i.test(g.name.trim()) || g.pts.length < 3) continue;
    add({ name: g.name, sub: null, kind: g.kind, important: g.kind === 'park' || g.kind === 'stadium', shape: 'poly', pts: flat(g.pts) });
  }

  // Edificios con nombre (huella + margen).
  for (const b of world.buildings) {
    if (!b.name) continue;
    const label = b.code ? `${b.code} ${b.name}` : b.name;
    add({ name: label, sub: null, kind: 'building', code: b.code || null, important: LANDMARK_CODES.has(b.code), shape: 'poly', pts: flat(b.pts), margin: 6, cx: m(b.c[0]), cz: m(b.c[1]) });
  }

  // Porterías, TransMilenio, Anillo Vial, campus.
  for (const g of world.gates) add({ name: g.name, sub: null, kind: 'gate', important: false, shape: 'circle', cx: m(g.c[0]), cz: m(g.c[1]), r: 14 });
  if (world.transmilenio) {
    const t = world.transmilenio;
    add({ name: 'Estación ' + t.name, sub: 'TransMilenio · ' + t.line, kind: 'transit', important: true, shape: 'circle', cx: m(t.c[0]), cz: m(t.c[1]), r: 45 });
  }
  if (world.anillo) {
    const pts = flat(world.anillo.pts);
    add({ name: world.anillo.name, sub: 'Ciudad Universitaria', kind: 'ring', important: true, shape: 'line', closed: !!world.anillo.closed, pts, margin: 9, metric: (world.anillo.length_m || 2300) * 18 });
  }
  const campus = add({ name: 'Ciudad Universitaria', sub: 'UNAL Bogotá', kind: 'campus', important: true, shape: 'poly', pts: flat(world.meta.campusPolygon) });

  // Rejilla uniforme (CSR) de candidatos por celda.
  const nx = Math.ceil((BOUNDS.maxX - BOUNDS.minX) / CELL), nz = Math.ceil((BOUNDS.maxZ - BOUNDS.minZ) / CELL);
  const ci = (x) => Math.max(0, Math.min(nx - 1, Math.floor((x - BOUNDS.minX) / CELL)));
  const cj = (z) => Math.max(0, Math.min(nz - 1, Math.floor((z - BOUNDS.minZ) / CELL)));
  const cnt = new Uint32Array(nx * nz + 1);
  const each = (a, fn) => { for (let j = cj(a.bbox[1]); j <= cj(a.bbox[3]); j++) for (let i = ci(a.bbox[0]); i <= ci(a.bbox[2]); i++) fn(j * nx + i); };
  for (const a of A) if (a !== campus) each(a, (c) => cnt[c + 1]++);
  for (let c = 0; c < nx * nz; c++) cnt[c + 1] += cnt[c];
  const items = new Uint32Array(cnt[nx * nz]), fill = cnt.slice(0, nx * nz);
  for (const a of A) if (a !== campus) each(a, (c) => { items[fill[c]++] = a.index; });

  function contains(a, x, z) {
    if (x < a.bbox[0] || x > a.bbox[2] || z < a.bbox[1] || z > a.bbox[3]) return false;
    if (a.shape === 'circle') { const dx = x - a.cx, dz = z - a.cz; return dx * dx + dz * dz <= a.r * a.r; }
    if (a.shape === 'line') return dist2Line(x, z, a.pts, a.closed) <= a.margin * a.margin;
    if (inPoly(x, z, a.pts)) return true;
    return a.margin ? dist2Line(x, z, a.pts, true) <= a.margin * a.margin : false;
  }
  const OUTSIDE = { name: 'Bogotá', sub: 'Teusaquillo', kind: 'city', important: false, index: -1 };
  // Área más pequeña que contiene (x, z). Sin asignación.
  function resolve(x, z) {
    let best = null;
    if (x >= BOUNDS.minX && x <= BOUNDS.maxX && z >= BOUNDS.minZ && z <= BOUNDS.maxZ) {
      const c = cj(z) * nx + ci(x);
      for (let q = cnt[c]; q < cnt[c + 1]; q++) {
        const a = A[items[q]];
        if ((!best || a.metric < best.metric) && contains(a, x, z)) best = a;
      }
    }
    if (!best && inPoly(x, z, campus.pts)) best = campus;
    return best || OUTSIDE;
  }
  return { areas: A, plazas: plazaAreas, campus, resolve, contains };
}

// Seguidor del lugar actual: resolve() a 4 Hz máx.; onEnter(area) cuando cambia.
export function createPlaces(world, { onChange = () => {}, onBanner = () => {} } = {}) {
  const P = buildAreas(world);
  let acc = 1, current = null;
  const lastBanner = new Map();
  let clock = 0;
  return {
    ...P,
    get current() { return current; },
    update(dt, x, z) {
      clock += dt; acc += dt;
      if (acc < 0.25) return current;
      acc = 0;
      const a = P.resolve(x, z);
      if (a !== current) {
        const prev = current; current = a;
        onChange(a, prev);
        // Banner al entrar a un lugar importante (no se repite en 25 s; no al pasar de un edificio al campus).
        if (a.important && a.kind !== 'campus' || (a.kind === 'campus' && prev && prev.kind === 'city')) {
          const t = lastBanner.get(a.index);
          if (t == null || clock - t > 25) { lastBanner.set(a.index, clock); onBanner(a); }
        }
      }
      return current;
    },
    reset() { acc = 1; current = null; },
  };
}
