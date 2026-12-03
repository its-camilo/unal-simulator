// Pantalla de título y carga.
//
// Carga (createLoading): la barra y el texto viven en el markup de index.html (estilos en línea, pintan
// antes que el JS). Aquí solo se mueven: progreso, errores legibles (sin WebGL 2, fetch fallido,
// excepción) y, pasados ~12 s, una línea que avisa que sigue construyendo. Un script clásico en línea
// de index.html cubre lo que pasa antes de que este módulo exista (módulo que no descarga o no parsea).
//
// Título (createTitle): flyover en vivo sobre los landmarks, en el orden de DESIGN.md §1. La cámara rodea
// cada uno ~10 s y vuela al siguiente con un arco suave. Sin landmarks cargados, rodea la Biblioteca
// Central (102), el León de Greiff (104) y la Plaza Central (Plaza Santander, origen del mundo).
// Menú: JUGAR, PERSONALIZAR PERSONAJE, AJUSTES. Esc cierra el panel abierto del título.
import * as THREE from 'three';
import { SPAWN } from './config.js';
import { heightAt } from './terrain.js';

const $ = (id) => document.getElementById(id);

export function createLoading() {
  const ui = { bar: $('load-bar'), status: $('load-status'), error: $('load-error') };
  const SLOW = ' · sigue construyendo; en teléfonos puede tardar un poco más';
  let failed = false, slow = false, slowTimer = 0, label = 'Cargando…';
  const paint = () => { if (ui.status && !failed) ui.status.textContent = label + (slow ? SLOW : ''); };
  return {
    setProgress(f, text) {
      if (failed) return;
      if (ui.bar && Number.isFinite(f)) ui.bar.style.transform = `scaleX(${Math.max(0, Math.min(1, f)).toFixed(3)})`;
      if (text) { label = text; paint(); }
    },
    showError(msg) {
      if (failed) return;
      failed = true;
      clearTimeout(slowTimer);
      console.error('[unal]', msg);
      document.body.classList.add('load-failed');
      if (ui.error) { ui.error.textContent = msg; ui.error.hidden = false; }
      if (ui.status) ui.status.textContent = 'No se pudo cargar';
    },
    startSlowTimer(ms = 12000) { slowTimer = setTimeout(() => { slow = true; paint(); }, ms); },
    done() { clearTimeout(slowTimer); slow = false; },
    get failed() { return failed; },
  };
}

// Mensaje legible para un error de carga.
export function loadErrorText(e) {
  const m = e && e.message ? e.message : String(e);
  if (/HTTP \d+|Failed to fetch|NetworkError|Load failed|network/i.test(m)) return `No se pudieron descargar los datos del campus (${m}). Revisa la conexión y recarga la página.`;
  if (/WebGL|context/i.test(m)) return `El navegador no pudo iniciar los gráficos (${m}). Prueba con otro navegador o activa la aceleración por hardware.`;
  return `Algo falló al construir el campus: ${m}. Recarga la página; si se repite, prueba con calidad Baja (?quality=low).`;
}

// Landmarks de DESIGN.md §1, en orden. Respaldo sin landmarks: Biblioteca, León de Greiff, Plaza Central.
const ORDER = ['102', '104', '310', '317', '401', '413', '761', '103'];
const FALLBACK = [['102'], ['104'], ['plaza', 'Plaza Central (Plaza Santander)', 0, 0]];

export function stopsFrom(world) {
  const data = world.data, byCode = new Map();
  for (const b of data.buildings) if (b.code && !byCode.has(b.code)) byCode.set(b.code, b);
  const box = new THREE.Box3(), c = new THREE.Vector3(), sz = new THREE.Vector3();
  const found = new Map();
  for (const obj of world.landmarks.children) {
    const m = /landmark (\w+)/.exec(obj.name || '');
    if (!m) continue;
    box.setFromObject(obj); if (box.isEmpty()) continue;
    box.getCenter(c); box.getSize(sz);
    const fp = byCode.get(m[1]);
    found.set(m[1], { code: m[1], name: fp ? fp.name : m[1], x: c.x, z: c.z, r: Math.max(sz.x, sz.z) / 2, h: sz.y, y0: box.min.y });
  }
  const stops = ORDER.filter((k) => found.has(k)).map((k) => found.get(k));
  if (stops.length) return stops;
  return FALLBACK.map(([code, name, x, z]) => {
    if (code === 'plaza') return { code: null, name, x, z, r: 40, h: 4, y0: heightAt(x, z) };
    const fp = byCode.get(code);
    if (!fp) return null;
    const fx = fp.c[0] / 10, fz = fp.c[1] / 10;
    return { code, name: fp.name, x: fx, z: fz, r: 35, h: fp.h || 12, y0: heightAt(fx, fz) };
  }).filter(Boolean);
}

// deps: { ctx, game, settings, customize, setView }
export function createTitle({ ctx, game, settings, customize, setView }) {
  const { camera } = ctx;
  const ui = {
    play: $('play'), customize: $('btn-customize'), settings: $('btn-settings'),
    place: $('title-place'), who: $('title-who'),
  };
  const stops = stopsFrom(ctx.world);
  const DWELL = 10, MOVE = 4.5, SPIN = 0.11;
  let t = 0, idx = 0, running = true, shownIdx = -1;
  const pA = new THREE.Vector3(), pB = new THREE.Vector3(), lA = new THREE.Vector3(), lB = new THREE.Vector3();
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), m4 = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);

  // Órbita de una parada en el instante `time` (s): posición y punto de mira.
  function orbit(s, time, outP, outL, phase) {
    const d = Math.min(170, Math.max(48, s.r * 1.9 + 28));
    const hgt = Math.min(75, Math.max(20, s.h * 1.25 + 14));
    const a = phase + time * SPIN;
    outP.set(s.x + Math.sin(a) * d, 0, s.z + Math.cos(a) * d);
    outP.y = Math.max(s.y0, heightAt(outP.x, outP.z)) + hgt;
    outL.set(s.x, s.y0 + s.h * 0.35, s.z);
  }
  const phaseOf = (i) => i * 2.1 + 0.6;

  function update(dt) {
    if (!running || !stops.length || customize.isOpen || game.playing) return;
    t += dt;
    if (t > DWELL + MOVE) { t -= DWELL + MOVE; idx = (idx + 1) % stops.length; }
    const A = stops[idx], B = stops[(idx + 1) % stops.length];
    const tA = t + idx * (DWELL + MOVE); // el ángulo sigue avanzando sin saltos
    orbit(A, tA, pA, lA, phaseOf(idx));
    if (t <= DWELL || stops.length === 1) {
      pos.copy(pA); tgt.copy(lA);
      if (shownIdx !== idx) { shownIdx = idx; showPlace(A.name); }
    } else {
      const k = (t - DWELL) / MOVE, e = k * k * (3 - 2 * k);
      orbit(B, tA, pB, lB, phaseOf(idx + 1) - (DWELL + MOVE) * SPIN); // B empieza donde su órbita arrancará
      pos.lerpVectors(pA, pB, e); tgt.lerpVectors(lA, lB, e);
      pos.y += Math.sin(Math.PI * e) * Math.min(60, pA.distanceTo(pB) * 0.12); // arco sobre el campus
      if (e > 0.5 && shownIdx !== (idx + 1) % stops.length) { shownIdx = (idx + 1) % stops.length; showPlace(B.name); }
    }
    camera.position.copy(pos);
    m4.lookAt(pos, tgt, up);
    camera.quaternion.setFromRotationMatrix(m4);
  }

  function showPlace(name) {
    if (!ui.place) return;
    ui.place.classList.remove('show'); void ui.place.offsetWidth;
    ui.place.textContent = name; ui.place.classList.add('show');
  }
  function showWho(p) {
    if (ui.who) ui.who.textContent = p && p.name ? `Jugando como ${p.name}` : '';
  }

  // ---- menú
  const toTitle = () => { document.body.classList.remove('title-panel'); ui.play && ui.play.focus({ preventScroll: true }); };
  if (ui.play) ui.play.addEventListener('click', () => {
    if (!ctx.ready || game.playing) return;
    running = false; settings.close(); customize.close();
    game.start();
  });
  if (ui.customize) ui.customize.addEventListener('click', () => {
    if (!ctx.ready) return;
    document.body.classList.add('title-panel');
    customize.open();
  });
  if (ui.settings) ui.settings.addEventListener('click', () => {
    if (!ctx.ready) return;
    document.body.classList.add('title-panel');
    settings.open({ label: 'Volver', done: () => { settings.close(); toTitle(); } });
  });
  addEventListener('keydown', (e) => {
    if (game.playing || e.code !== 'Escape' || settings.capturing) return;
    if (customize.isOpen) { customize.close(); return; }
    if (settings.isOpen) { settings.close(); toTitle(); }
  });

  // El rig del juego no toca la cámara mientras el título vuela (game.start() lo devuelve al jugador).
  game.rig.state.free = true;
  showWho(customize.profile);

  return {
    stops, update, showWho,
    onCustomizeClosed(p) { showWho(p); toTitle(); },
    get running() { return running; },
    pause() { running = false; },
    resume() { if (!game.playing) running = true; },
    // Vista inicial de config.js (SPAWN): la que miden check.mjs y unal.bench.
    spawnView() {
      running = false;
      camera.position.set(SPAWN.x, heightAt(SPAWN.x, SPAWN.z) + SPAWN.y, SPAWN.z);
      setView(SPAWN.yaw, SPAWN.pitch);
      if (ctx.shadows) ctx.shadows.invalidate();
      return camera.position.toArray().map((v) => +v.toFixed(2));
    },
  };
}
