// Minimapa circular (arriba a la izquierda) y el mapa base que comparte con map.js.
//   - El mapa base se pinta UNA vez en un canvas desde los mismos datos y paleta del mundo: el suelo
//     pintado de ground.js (mismo canvas, mismos colores) + las huellas con el color de muro de
//     styles.js (blanco por defecto; color real solo si hay foto).
//   - Cada frame solo se hace blit del recorte rotado (arriba = hacia donde mira la cámara), la flecha
//     del jugador, la brújula N y, con el reto activo, los puntos de las plazas pendientes.
//     Si nada cambió (posición, rumbo, plazas) no se redibuja.
//   - Encima del círculo: el nombre del lugar actual (places.js), p. ej. "PLAZA CENTRAL / Plaza Santander · Che".
import { BOUNDS, BOUNDS_W, BOUNDS_H } from './config.js';
import { styleFor } from './styles.js';

const m = (v) => v / 10;

// Mapa base: canvas de ppm px por metro sobre BOUNDS.
export function paintBaseMap(world, { ppm = 1 } = {}) {
  const W = Math.round(BOUNDS_W * ppm), H = Math.round(BOUNDS_H * ppm);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const g = world.ground && world.ground.canvas;
  if (g) { x.imageSmoothingEnabled = true; x.drawImage(g, 0, 0, W, H); } else { x.fillStyle = '#8f9a7c'; x.fillRect(0, 0, W, H); }
  const data = world.data;
  const P = (px, pz) => [(m(px) - BOUNDS.minX) * ppm, (m(pz) - BOUNDS.minZ) * ppm];
  x.lineJoin = 'round';
  for (const b of data.buildings) {
    if (!b.pts || b.pts.length < 3) continue;
    const { style } = styleFor(b, world.inCampus(m(b.c[0]), m(b.c[1])));
    x.beginPath();
    for (const ring of [b.pts, ...(b.holes || [])]) {
      ring.forEach(([px, pz], i) => { const [u, v] = P(px, pz); if (i) x.lineTo(u, v); else x.moveTo(u, v); });
      x.closePath();
    }
    x.fillStyle = b.type === 'roof' ? style.roof : style.wall;
    x.fill('evenodd');
    x.strokeStyle = 'rgba(40, 44, 50, 0.55)'; x.lineWidth = Math.max(1, ppm * 0.8); x.stroke();
  }
  // Borde del campus, muy suave.
  x.beginPath();
  data.meta.campusPolygon.forEach(([px, pz], i) => { const [u, v] = P(px, pz); if (i) x.lineTo(u, v); else x.moveTo(u, v); });
  x.closePath(); x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = Math.max(1, ppm * 2); x.setLineDash([6 * ppm, 5 * ppm]); x.stroke(); x.setLineDash([]);
  return { canvas: c, ppm, W, H };
}

export function createMinimap(base, { phone = false } = {}) {
  const root = document.createElement('div'); root.className = 'minimap';
  root.innerHTML = '<div class="mm-label"><b></b><span></span></div><div class="mm-disc glass"><canvas></canvas></div>';
  const nameEl = root.querySelector('.mm-label b'), subEl = root.querySelector('.mm-label span');
  const cv = root.querySelector('canvas'), cx = cv.getContext('2d');
  const RANGE = 110; // metros del centro al borde
  let size = 0, dpr = 1;
  let last = { x: NaN, z: NaN, yaw: NaN, h: NaN, dots: -1 };

  function resize() {
    const css = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mm')) || (phone ? 124 : 160);
    dpr = Math.min(2, devicePixelRatio || 1);
    size = css;
    cv.width = Math.round(css * dpr); cv.height = Math.round(css * dpr);
    cv.style.width = cv.style.height = css + 'px';
    last.x = NaN;
  }
  addEventListener('resize', resize);

  function setPlace(a) {
    nameEl.textContent = a ? a.name : '';
    subEl.textContent = a && a.sub ? a.sub : '';
  }

  // px, pz: jugador; yaw: cámara; heading: avatar; dots: [{x, z}] plazas pendientes (o null).
  function draw(px, pz, yaw, heading, dots, dotsKey) {
    if (!size) resize();
    if (Math.abs(px - last.x) < 0.05 && Math.abs(pz - last.z) < 0.05 && Math.abs(yaw - last.yaw) < 0.002 && Math.abs(heading - last.h) < 0.01 && dotsKey === last.dots) return;
    last.x = px; last.z = pz; last.yaw = yaw; last.h = heading; last.dots = dotsKey;
    const S = size * dpr, r = S / 2, k = r / RANGE;
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.clearRect(0, 0, S, S);
    cx.save();
    cx.beginPath(); cx.arc(r, r, r, 0, Math.PI * 2); cx.clip();
    cx.fillStyle = '#6d7568'; cx.fillRect(0, 0, S, S);
    // Mundo -> pantalla: centro, rotación (arriba = adelante de la cámara), escala, jugador al centro.
    cx.translate(r, r); cx.rotate(yaw); cx.scale(k, k); cx.translate(-px, -pz);
    const R = RANGE * 1.5, ppm = base.ppm;
    const sx0 = Math.max(0, Math.floor((px - R - BOUNDS.minX) * ppm)), sz0 = Math.max(0, Math.floor((pz - R - BOUNDS.minZ) * ppm));
    const sx1 = Math.min(base.W, Math.ceil((px + R - BOUNDS.minX) * ppm)), sz1 = Math.min(base.H, Math.ceil((pz + R - BOUNDS.minZ) * ppm));
    if (sx1 > sx0 && sz1 > sz0) {
      cx.drawImage(base.canvas, sx0, sz0, sx1 - sx0, sz1 - sz0,
        BOUNDS.minX + sx0 / ppm, BOUNDS.minZ + sz0 / ppm, (sx1 - sx0) / ppm, (sz1 - sz0) / ppm);
    }
    if (dots) {
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        cx.beginPath(); cx.arc(d.x, d.z, 5.5 / k * dpr, 0, Math.PI * 2);
        cx.fillStyle = 'rgba(255,255,255,0.95)'; cx.fill();
        cx.lineWidth = 2 / k * dpr; cx.strokeStyle = 'rgba(12,18,26,0.7)'; cx.stroke();
      }
    }
    cx.restore();
    // Flecha del jugador (rumbo del avatar relativo a la cámara).
    cx.save();
    cx.translate(r, r); cx.rotate(yaw - heading);
    const a = 9 * dpr;
    cx.beginPath(); cx.moveTo(0, -a); cx.lineTo(a * 0.72, a * 0.75); cx.lineTo(0, a * 0.35); cx.lineTo(-a * 0.72, a * 0.75); cx.closePath();
    cx.fillStyle = '#ffffff'; cx.fill(); cx.lineWidth = 1.5 * dpr; cx.strokeStyle = 'rgba(12,18,26,0.8)'; cx.stroke();
    cx.restore();
    // Brújula: N en el borde, girando con el mapa.
    const nx = r + Math.sin(yaw) * (r - 11 * dpr), ny = r - Math.cos(yaw) * (r - 11 * dpr);
    cx.beginPath(); cx.arc(nx, ny, 8.5 * dpr, 0, Math.PI * 2); cx.fillStyle = 'rgba(12,18,26,0.55)'; cx.fill();
    cx.fillStyle = '#fff'; cx.font = `600 ${10 * dpr}px system-ui, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillText('N', nx, ny + 0.5 * dpr);
  }

  return { el: root, draw, setPlace, resize };
}
