// Mapa completo (M): diálogo con el mapa base (minimap.js), norte arriba.
//   - Arrastrar mueve, rueda / pellizco / botones +− acercan.
//   - "Toca para soltar un marcador": un toque (sin arrastre) suelta el marcador y muestra el nombre
//     oficial del lugar (places.js; p. ej. "310 Economía").
//   - TELETRANSPORTAR queda deshabilitado hasta soltar el marcador. CERRAR (o M / Esc) cierra.
//   - Con el reto activo, las plazas pendientes salen como puntos.
// Pointer Events con captura; funciona igual con mouse y con dedos.
import { BOUNDS, BOUNDS_W, BOUNDS_H } from './config.js';

export function createMap(base, { resolve, onTeleport = () => {}, onClose = () => {}, getPlayer, getDots, inCampus = () => true }) {
  const el = document.createElement('div'); el.className = 'map-dialog'; el.hidden = true;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Mapa del campus');
  el.innerHTML = `
    <div class="map-card glass">
      <div class="map-head"><span class="label t2">Mapa · Ciudad Universitaria</span><span class="map-hint t3">Toca para soltar un marcador</span></div>
      <div class="map-view"><canvas></canvas>
        <div class="map-zoom"><button class="btn round glass" data-z="1.4" aria-label="Acercar">+</button><button class="btn round glass" data-z="0.714" aria-label="Alejar">−</button></div>
      </div>
      <div class="map-foot">
        <div class="map-place"><b class="t1"></b><span class="t3"></span></div>
        <div class="map-btns"><button class="btn solid" data-a="tp" disabled>Teletransportar</button><button class="btn" data-a="close">Cerrar</button></div>
      </div>
    </div>`;
  document.body.append(el);
  const view = el.querySelector('.map-view'), cv = el.querySelector('canvas'), cx = cv.getContext('2d');
  const tpBtn = el.querySelector('[data-a=tp]'), placeB = el.querySelector('.map-place b'), placeS = el.querySelector('.map-place span');
  const hint = el.querySelector('.map-hint');
  // Vista: centro (cx, cz) en metros, escala s px CSS por metro.
  const V = { x: 0, z: 0, s: 0.5, min: 0.2, max: 6 };
  let marker = null, W = 0, H = 0, dpr = 1, raf = 0;

  function fit() {
    const r = view.getBoundingClientRect();
    W = Math.max(50, r.width); H = Math.max(50, r.height); dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    V.min = Math.min(W / BOUNDS_W, H / BOUNDS_H) * 0.9;
  }
  const toWorld = (sx, sy) => [V.x + (sx - W / 2) / V.s, V.z + (sy - H / 2) / V.s];

  function draw() {
    raf = 0;
    if (el.hidden) return;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.fillStyle = '#5f675b'; cx.fillRect(0, 0, W, H);
    cx.save();
    cx.translate(W / 2, H / 2); cx.scale(V.s, V.s); cx.translate(-V.x, -V.z);
    cx.imageSmoothingEnabled = V.s * 1 / base.ppm < 2.5;
    cx.drawImage(base.canvas, BOUNDS.minX, BOUNDS.minZ, base.W / base.ppm, base.H / base.ppm);
    const dots = getDots && getDots();
    if (dots) for (const d of dots) {
      cx.beginPath(); cx.arc(d.x, d.z, 7 / V.s, 0, Math.PI * 2); cx.fillStyle = 'rgba(255,255,255,0.95)'; cx.fill();
      cx.lineWidth = 2 / V.s; cx.strokeStyle = 'rgba(12,18,26,0.75)'; cx.stroke();
    }
    cx.restore();
    const p = getPlayer();
    const [px, py] = [(p.x - V.x) * V.s + W / 2, (p.z - V.z) * V.s + H / 2];
    cx.save(); cx.translate(px, py); cx.rotate(-p.heading);
    cx.beginPath(); cx.moveTo(0, -10); cx.lineTo(7, 8); cx.lineTo(0, 4); cx.lineTo(-7, 8); cx.closePath();
    cx.fillStyle = '#fff'; cx.fill(); cx.lineWidth = 1.6; cx.strokeStyle = 'rgba(12,18,26,0.85)'; cx.stroke();
    cx.restore();
    if (marker) {
      const mx = (marker.x - V.x) * V.s + W / 2, my = (marker.z - V.z) * V.s + H / 2;
      cx.save(); cx.translate(mx, my);
      cx.beginPath(); cx.moveTo(0, 0); cx.bezierCurveTo(-9, -12, -9, -26, 0, -26); cx.bezierCurveTo(9, -26, 9, -12, 0, 0);
      cx.fillStyle = '#fff'; cx.fill(); cx.lineWidth = 1.6; cx.strokeStyle = 'rgba(12,18,26,0.85)'; cx.stroke();
      cx.beginPath(); cx.arc(0, -17, 3.2, 0, Math.PI * 2); cx.fillStyle = 'rgba(12,18,26,0.85)'; cx.fill();
      cx.restore();
    }
    // Norte.
    cx.fillStyle = 'rgba(255,255,255,0.85)'; cx.font = '600 12px system-ui, sans-serif'; cx.textAlign = 'center';
    cx.fillText('N ↑', W - 26, 22);
  }
  const redraw = () => { if (!raf) raf = requestAnimationFrame(draw); };
  const clampView = () => {
    V.s = Math.max(V.min, Math.min(V.max, V.s));
    V.x = Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, V.x));
    V.z = Math.max(BOUNDS.minZ, Math.min(BOUNDS.maxZ, V.z));
  };
  const zoomAt = (k, sx = W / 2, sy = H / 2) => {
    const [wx, wz] = toWorld(sx, sy);
    V.s *= k; clampView();
    V.x = wx - (sx - W / 2) / V.s; V.z = wz - (sy - H / 2) / V.s; clampView();
    redraw();
  };

  function setMarker(x, z) {
    marker = { x, z };
    const a = resolve(x, z);
    placeB.textContent = a.name; placeS.textContent = a.sub || '';
    tpBtn.disabled = false; hint.textContent = 'Toca otra vez para mover el marcador';
    redraw();
  }

  // ---- punteros: arrastrar, pellizcar, tocar
  const pts = new Map(); let pinch = 0, moved = 0;
  cv.addEventListener('pointerdown', (e) => {
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) moved = 0;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); moved = 99; }
  });
  cv.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (pts.size >= 2) {
      const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = cv.getBoundingClientRect();
      if (pinch > 0 && d > 0) zoomAt(d / pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      pinch = d; return;
    }
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 6) { V.x -= dx / V.s; V.z -= dy / V.s; clampView(); redraw(); }
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = 0;
    if (pts.size === 0 && moved <= 6 && e.type === 'pointerup') {
      const r = cv.getBoundingClientRect();
      const [x, z] = toWorld(e.clientX - r.left, e.clientY - r.top);
      if (x > BOUNDS.minX && x < BOUNDS.maxX && z > BOUNDS.minZ && z < BOUNDS.maxZ) {
        if (inCampus(x, z)) setMarker(x, z);
        else { hint.textContent = 'Fuera del campus no se puede teletransportar'; }
      }
    }
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  el.querySelectorAll('[data-z]').forEach((b) => b.addEventListener('click', () => zoomAt(+b.dataset.z)));
  tpBtn.addEventListener('click', () => { if (!marker) return; const mk = marker; close(); onTeleport(mk.x, mk.z); });
  el.querySelector('[data-a=close]').addEventListener('click', () => close());
  el.addEventListener('pointerdown', (e) => { if (e.target === el) close(); });
  addEventListener('resize', () => { if (!el.hidden) { fit(); clampView(); redraw(); } });

  function open() {
    el.hidden = false;
    fit();
    const p = getPlayer();
    V.x = p.x; V.z = p.z; V.s = Math.max(V.min, Math.min(V.max, 0.9)); clampView();
    marker = null; tpBtn.disabled = true; placeB.textContent = ''; placeS.textContent = '';
    hint.textContent = 'Toca para soltar un marcador';
    draw();
  }
  function close() { if (el.hidden) return; el.hidden = true; pts.clear(); onClose(); }
  return {
    el, open, close, get isOpen() { return !el.hidden; },
    toggle() { if (el.hidden) open(); else close(); },
    setMarker, // depuración/pruebas
  };
}
