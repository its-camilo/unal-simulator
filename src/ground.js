// Suelo pintado: canvas 2048 sobre los límites del mundo (pasto, pavimento, vías, canchas, plazas) con
// variación en 3 escalas: manchas grandes (patrones de material pintados), ruido medio (pinceladas sobre
// el canvas) y pincel fino (textura de detalle de 256 px repetida en espacio de mundo). Sin sin() en el
// shader: todo el ruido está pintado.
//
// También construye una rejilla de clases de uso del suelo (CPU, celdas de 2 m) que usan árboles e hierba.
// Esa parte es JS puro (corre en node para pruebas).
import * as THREE from 'three';
import { U, COMMON, SHADOW_FRAG, SHADOW_VERT, OUTPUT } from './glsl.js';
import { BOUNDS, BOUNDS_W, BOUNDS_H, PALETTE, rng } from './config.js';
import { buildTerrainGeometry } from './terrain.js';

// ---------------------------------------------------------------- clases de suelo
// BASE = terreno sin mapear dentro del campus (pasto gastado); URBAN = sin mapear fuera del campus (barrio).
export const CLASS = { BASE: 0, LAWN: 1, PITCH: 2, ROAD: 3, PATH: 4, PLAZA: 5, BUILDING: 6, OUTSIDE: 7, URBAN: 8 };

// Ancho pintado por tipo de vía (m). Estimación por categoría OSM, no medido.
export const ROAD_WIDTH = {
  trunk: 20, trunk_link: 8, primary: 16, secondary: 13, secondary_link: 7, tertiary: 10,
  residential: 7, unclassified: 7, service: 4.5, construction: 6, track: 3,
  pedestrian: 4, footway: 2.2, path: 1.5, cycleway: 2.4, steps: 2.4, corridor: 2, bus_stop: 3,
};
const VEHICLE = new Set(['trunk', 'trunk_link', 'primary', 'secondary', 'secondary_link', 'tertiary',
  'residential', 'unclassified', 'service', 'construction', 'track', 'bus_stop']);

const LAWN_KINDS = new Set(['grass', 'park', 'garden', 'playground']);

const m = (v) => v / 10; // dm -> m

function isClosed(p) { return p.length > 3 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]; }

// Rejilla de clases, celdas de `cell` m. Relleno de polígonos por barrido (par-impar) y vías como
// rectángulos por segmento. Mismo orden de pintado que el canvas.
export function buildClassGrid(world, cell = 2) {
  const nx = Math.ceil(BOUNDS_W / cell), nz = Math.ceil(BOUNDS_H / cell);
  const g = new Uint8Array(nx * nz).fill(CLASS.URBAN);
  const toCell = (x, z) => [(x - BOUNDS.minX) / cell, (z - BOUNDS.minZ) / cell];

  function fillPoly(rings, cls) {
    // rings: [[ [x,z]... ] ...] en metros (anillos; los interiores restan por par-impar)
    let zmin = Infinity, zmax = -Infinity;
    const R = rings.map((r) => r.map(([x, z]) => toCell(x, z)));
    for (const r of R) for (const p of r) { zmin = Math.min(zmin, p[1]); zmax = Math.max(zmax, p[1]); }
    const j0 = Math.max(0, Math.floor(zmin)), j1 = Math.min(nz - 1, Math.ceil(zmax));
    const xs = [];
    for (let j = j0; j <= j1; j++) {
      const y = j + 0.5;
      xs.length = 0;
      for (const r of R) {
        for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
          const [xi, yi] = r[i], [xk, yk] = r[k];
          if ((yi > y) !== (yk > y)) xs.push(xi + (y - yi) / (yk - yi) * (xk - xi));
        }
      }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const a = Math.max(0, Math.ceil(xs[q] - 0.5)), b = Math.min(nx - 1, Math.floor(xs[q + 1] - 0.5));
        for (let i = a; i <= b; i++) g[j * nx + i] = cls;
      }
    }
  }
  function strokeLine(pts, w, cls) {
    const h = w / 2 + cell * 0.35;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      const L = Math.hypot(x1 - x0, z1 - z0);
      if (L < 1e-3) continue;
      const ux = (x1 - x0) / L * h, uz = (z1 - z0) / L * h;
      fillPoly([[[x0 - uz - ux, z0 + ux - uz], [x1 - uz + ux, z1 + ux + uz], [x1 + uz + ux, z1 - ux + uz], [x0 + uz - ux, z0 - ux - uz]]], cls);
    }
  }

  fillPoly([campusRing(world)], CLASS.BASE);
  forEachLayer(world, {
    poly: (rings, cls) => fillPoly(rings, cls),
    line: (pts, w, cls) => strokeLine(pts, w, cls),
  });

  return {
    data: g, nx, nz, cell,
    at(x, z) {
      const i = Math.floor((x - BOUNDS.minX) / cell), j = Math.floor((z - BOUNDS.minZ) / cell);
      if (i < 0 || j < 0 || i >= nx || j >= nz) return CLASS.OUTSIDE;
      return g[j * nx + i];
    },
  };
}

function campusRing(world) { return world.meta.campusPolygon.map(([x, z]) => [m(x), m(z)]); }

// Recorre las capas del suelo en orden de pintado. El canvas y la rejilla usan este mismo recorrido.
function forEachLayer(world, { poly, line, building }) {
  for (const gr of world.green) {
    const cls = gr.kind === 'pitch' || gr.kind === 'stadium' ? CLASS.PITCH : LAWN_KINDS.has(gr.kind) ? CLASS.LAWN : null;
    if (cls == null) continue;
    poly([gr.pts.map(([x, z]) => [m(x), m(z)])], cls, gr);
  }
  // Plazas: áreas peatonales cerradas.
  for (const r of world.roads) {
    if (r.hw === 'pedestrian' && isClosed(r.pts)) {
      poly([r.pts.map(([x, z]) => [m(x), m(z)])], CLASS.PLAZA, r);
    }
  }
  // Senderos peatonales primero, vías vehiculares encima.
  for (const pass of [0, 1]) {
    for (const r of world.roads) {
      const veh = VEHICLE.has(r.hw);
      if ((pass === 1) !== veh) continue;
      if (r.hw === 'pedestrian' && isClosed(r.pts)) continue;
      const w = ROAD_WIDTH[r.hw] ?? 3;
      line(r.pts.map(([x, z]) => [m(x), m(z)]), w, veh ? CLASS.ROAD : CLASS.PATH, r);
    }
  }
  for (const b of world.buildings) {
    const rings = [b.pts.map(([x, z]) => [m(x), m(z)])];
    if (b.holes) for (const h of b.holes) rings.push(h.map(([x, z]) => [m(x), m(z)]));
    if (building) building(rings, b); else poly(rings, CLASS.BUILDING, b);
  }
}

// ---------------------------------------------------------------- pintura en canvas
function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

const hex = (h) => { const c = new THREE.Color(); c.setStyle(h, THREE.SRGBColorSpace); return c; };
function shade(h, k, hueShift = 0) {
  // Variante del color en sRGB (para pintar en canvas): k > 1 aclara, < 1 oscurece.
  const c = new THREE.Color().setStyle(h, THREE.NoColorSpace);
  const hsl = {}; c.getHSL(hsl, THREE.NoColorSpace);
  c.setHSL((hsl.h + hueShift + 1) % 1, hsl.s, Math.min(1, hsl.l * k), THREE.NoColorSpace);
  return '#' + c.getHexString(THREE.NoColorSpace);
}

// Textura de material con manchas grandes + pinceladas medias. size px cubren todo el mundo.
function materialCanvas(size, baseHex, r, { macro = 40, macroAmp = 0.12, dabs = 9000, dabAmp = 0.08, hue = 0.0, dabR = [1, 4] } = {}) {
  const c = makeCanvas(size, size), x = c.getContext('2d');
  x.fillStyle = baseHex; x.fillRect(0, 0, size, size);
  for (let i = 0; i < macro; i++) {
    const cx = r() * size, cy = r() * size, rad = size * (0.03 + r() * 0.09);
    const k = 1 + (r() * 2 - 1) * macroAmp;
    const gr = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
    const col = shade(baseHex, k, (r() * 2 - 1) * hue);
    gr.addColorStop(0, col); gr.addColorStop(1, col + '00');
    x.globalAlpha = 0.7; x.fillStyle = gr; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  // Pinceladas medias con 16 tonos precalculados.
  const tones = Array.from({ length: 16 }, (_, i) => shade(baseHex, 1 + (i / 7.5 - 1) * dabAmp * 2, ((i * 7) % 16 / 7.5 - 1) * hue * 0.5));
  for (let i = 0; i < dabs; i++) {
    x.globalAlpha = 0.35 + r() * 0.3;
    x.fillStyle = tones[(r() * 16) | 0];
    const rad = dabR[0] + r() * (dabR[1] - dabR[0]);
    x.beginPath(); x.ellipse(r() * size, r() * size, rad, rad * (0.5 + r() * 0.5), r() * Math.PI, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 1;
  return c;
}

// Colores del suelo (sRGB). Pasto/pavimento desde la paleta de DESIGN.md; los demás derivados de ella.
export const GROUND_COLORS = {
  base: shade(PALETTE.lawn, 0.86, 0.02),      // terreno sin mapear: pasto gastado, más apagado
  lawn: PALETTE.lawn,
  pitch: shade(PALETTE.lawn, 1.08, -0.02),
  // Suelo pavimentado del campus: ladrillo (DESIGN.md §2). Pasto, asfalto y barrio no cambian.
  plaza: PALETTE.pavingBrick,
  path: shade(PALETTE.pavingBrick, 0.97),
  sidewalk: shade(PALETTE.pavingBrick, 0.93),
  asphalt: shade(PALETTE.grey, 0.62),
  apron: shade(PALETTE.pavingBrick, 0.86),
  urban: shade(PALETTE.paving, 0.86, -0.01),  // barrio fuera del campus: andenes y patios grises
  outside: shade(PALETTE.grey, 0.95),         // ciudad más allá del mapa (suelo lejano)
};

export function paintGround(world, size = 2048) {
  const r = rng(2026);
  const c = makeCanvas(size, size), x = c.getContext('2d');
  const sx = size / BOUNDS_W, sz = size / BOUNDS_H;
  const P = ([px, pz]) => [(px - BOUNDS.minX) * sx, (pz - BOUNDS.minZ) * sz];
  const mpx = (w) => w * (sx + sz) / 2; // metros -> px (promedio)

  const ms = size / 2; // patrones a media resolución, escalados x2
  const pat = (canvas) => {
    const p = x.createPattern(canvas, 'repeat');
    if (p.setTransform && typeof DOMMatrix !== 'undefined') p.setTransform(new DOMMatrix().scale(size / ms, size / ms));
    return p;
  };
  const C = GROUND_COLORS;
  const lawnP = pat(materialCanvas(ms, C.lawn, r, { macro: 70, macroAmp: 0.14, dabs: 14000, dabAmp: 0.07, hue: 0.025 }));
  const baseP = pat(materialCanvas(ms, C.base, r, { macro: 60, macroAmp: 0.12, dabs: 10000, dabAmp: 0.07, hue: 0.03 }));
  const pitchP = pat(materialCanvas(ms, C.pitch, r, { macro: 20, macroAmp: 0.06, dabs: 3000, dabAmp: 0.04 }));
  const plazaP = pat(materialCanvas(ms, C.plaza, r, { macro: 40, macroAmp: 0.06, dabs: 9000, dabAmp: 0.04, dabR: [0.6, 2] }));
  const urbanP = pat(materialCanvas(ms, C.urban, r, { macro: 60, macroAmp: 0.1, dabs: 9000, dabAmp: 0.06, dabR: [0.8, 3] }));
  const asphaltP = pat(materialCanvas(ms, C.asphalt, r, { macro: 40, macroAmp: 0.08, dabs: 9000, dabAmp: 0.05, dabR: [0.5, 2] }));

  x.fillStyle = urbanP; x.fillRect(0, 0, size, size);

  const path = (rings) => {
    x.beginPath();
    for (const ring of rings) {
      ring.forEach((p, i) => { const [a, b] = P(p); if (i) x.lineTo(a, b); else x.moveTo(a, b); });
      x.closePath();
    }
  };
  const polyline = (pts) => {
    x.beginPath();
    pts.forEach((p, i) => { const [a, b] = P(p); if (i) x.lineTo(a, b); else x.moveTo(a, b); });
  };
  x.lineJoin = 'round'; x.lineCap = 'round';
  // Campus: pasto gastado dentro del polígono, con borde suavizado (el polígono es aproximado).
  path([campusRing(world)]);
  x.save(); x.globalAlpha = 0.5; x.strokeStyle = baseP; x.lineWidth = mpx(24); x.stroke(); x.restore();
  x.fillStyle = baseP; x.fill();

  const vehicleRoads = [];
  forEachLayer(world, {
    poly(rings, cls, src) {
      path(rings);
      if (cls === CLASS.LAWN) { x.fillStyle = lawnP; x.fill('evenodd'); }
      else if (cls === CLASS.PITCH) {
        x.fillStyle = pitchP; x.fill('evenodd');
        // Líneas de la cancha sobre el borde del polígono.
        x.strokeStyle = 'rgba(240,240,232,0.75)'; x.lineWidth = Math.max(1, mpx(0.5)); x.stroke();
      } else if (cls === CLASS.PLAZA) {
        x.fillStyle = plazaP; x.fill('evenodd');
        x.strokeStyle = shade(C.plaza, 0.8); x.lineWidth = Math.max(1, mpx(0.8)); x.stroke(); // bordillo
      }
    },
    line(pts, w, cls, src) {
      if (cls === CLASS.ROAD) { vehicleRoads.push([pts, w, src]); return; }
      polyline(pts);
      x.strokeStyle = C.path; x.lineWidth = Math.max(1, mpx(w)); x.stroke();
    },
    building(rings) {
      // Andén de concreto alrededor de la huella (asienta el edificio en el suelo).
      path(rings);
      x.strokeStyle = C.apron; x.lineWidth = mpx(2.4); x.stroke();
      x.fillStyle = C.apron; x.fill('evenodd');
    },
  });
  // Vías vehiculares en dos pasadas: andén (más ancho) y asfalto, para que los cruces queden limpios.
  // (Se pintan antes que los edificios del recorrido, así que se repinta el andén encima al final.)
  for (const [pts, w] of vehicleRoads) {
    polyline(pts); x.strokeStyle = C.sidewalk; x.lineWidth = mpx(w + 3.2); x.stroke();
  }
  for (const [pts, w] of vehicleRoads) {
    polyline(pts); x.strokeStyle = asphaltP; x.lineWidth = mpx(w); x.stroke();
  }
  // Anillo Vial: líneas de borde claras para que el circuito se lea en el suelo.
  if (world.anillo) {
    const pts = world.anillo.pts.map(([a, b]) => [m(a), m(b)]);
    polyline(pts);
    x.strokeStyle = 'rgba(235,232,220,0.55)'; x.lineWidth = mpx(ROAD_WIDTH.unclassified - 0.6); x.stroke();
    polyline(pts);
    x.strokeStyle = asphaltP; x.lineWidth = mpx(ROAD_WIDTH.unclassified - 1.4); x.stroke();
    // Línea central discontinua amarilla.
    x.setLineDash([mpx(3), mpx(5)]);
    polyline(pts);
    x.strokeStyle = 'rgba(222,184,76,0.85)'; x.lineWidth = Math.max(1, mpx(0.3)); x.stroke();
    x.setLineDash([]);
  }
  // Andenes de los edificios encima de las vías que los cruzan en el dibujo.
  for (const b of world.buildings) {
    const rings = [b.pts.map(([px, pz]) => [m(px), m(pz)])];
    path(rings); x.fillStyle = C.apron; x.fill();
  }
  // Ruido medio general (pinceladas suaves claras/oscuras) para romper los rellenos planos.
  for (let i = 0; i < 26000; i++) {
    x.globalAlpha = 0.05 + r() * 0.05;
    x.fillStyle = r() < 0.5 ? '#000' : '#fff';
    const rad = 0.6 + r() * 2.4;
    x.beginPath(); x.arc(r() * size, r() * size, rad, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 1;
  return c;
}

// Pincel fino: 256x256, valores alrededor de 0.5, repetible.
function paintDetail(size = 256) {
  const r = rng(99);
  const c = makeCanvas(size, size), x = c.getContext('2d');
  x.fillStyle = '#808080'; x.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {
    const v = Math.floor(128 + (r() * 2 - 1) * 70);
    x.fillStyle = `rgb(${v},${v},${v})`;
    x.globalAlpha = 0.25 + r() * 0.35;
    const px = r() * size, py = r() * size, rad = 1 + r() * 5;
    // Dibujo envuelto para que la textura sea repetible.
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (px + ox < -rad || px + ox > size + rad || py + oy < -rad || py + oy > size + rad) continue;
      x.beginPath(); x.ellipse(px + ox, py + oy, rad, rad * (0.4 + r() * 0.6), r() * 3.14, 0, Math.PI * 2); x.fill();
    }
  }
  x.globalAlpha = 1;
  return c;
}

// ---------------------------------------------------------------- malla y material
const groundVert = SHADOW_VERT + /* glsl */`
varying vec3 vWorld;
varying vec3 vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz; vN = normal;
  vShadow = shadowCoord(w.xyz, normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const groundFrag = COMMON + SHADOW_FRAG + /* glsl */`
uniform sampler2D uGround;
uniform sampler2D uDetail;
uniform vec4 uBounds;   // minX, minZ, 1/W, 1/H
uniform vec3 uOutside;
varying vec3 vWorld;
varying vec3 vN;
void main() {
  vec2 uv = (vWorld.xz - uBounds.xy) * uBounds.zw;
  vec3 alb;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) {
    alb = uOutside;
  } else {
    alb = texture(uGround, uv).rgb;
  }
  float d1 = texture(uDetail, vWorld.xz * (1.0 / 7.3)).r;
  float d2 = texture(uDetail, vWorld.xz * (1.0 / 1.9) + 0.37).r;
  alb *= 0.84 + 0.32 * (0.62 * d1 + 0.38 * d2);
  float sh = shadowAt(0.0006);
  vec3 col = twoTone(alb, normalize(vN), sh);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  ${OUTPUT}
}`;

export function createGround(world, renderer, { size = 2048 } = {}) {
  const canvas = paintGround(world, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;

  const det = new THREE.CanvasTexture(paintDetail());
  det.wrapS = det.wrapT = THREE.RepeatWrapping;
  det.colorSpace = THREE.NoColorSpace;
  det.anisotropy = tex.anisotropy;

  const groundU = {
    uGround: { value: tex },
    uDetail: { value: det },
    uBounds: { value: new THREE.Vector4(BOUNDS.minX, BOUNDS.minZ, 1 / BOUNDS_W, 1 / BOUNDS_H) },
    uOutside: { value: hex(GROUND_COLORS.outside) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, groundU),
    vertexShader: groundVert, fragmentShader: groundFrag,
  });
  // El anillo de la rejilla gruesa (128 m) baja la resolución lejos, fuera de los límites.
  const mesh = new THREE.Mesh(buildTerrainGeometry(8), mat);
  mesh.name = 'ground';
  mesh.frustumCulled = false;
  return { mesh, texture: tex, detail: det, uniforms: groundU, canvas };
}
