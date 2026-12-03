// Arranque: renderer (WebGL2, antialias, ACESFilmic), cámara de la vista inicial, bucle, redimensionado,
// pérdida de contexto, calidad (quality.js), carga del mundo, título (title.js), personaje (customize.js)
// y handles de depuración (window.unal).
import * as THREE from 'three';
import { U } from './glsl.js';
import { CAMERA, SPAWN, isPhone } from './config.js';
import { heightAt } from './terrain.js';
import { buildWorld } from './world.js';
import { createShadows } from './shadows.js';
import { installDebug } from './debug.js';
import { createGame } from './game.js';
import { createQuality, PHONE_MAX_SHADOW } from './quality.js';
import { createLoading, createTitle, loadErrorText } from './title.js';
import { createCustomize } from './customize.js';

window.__unalBooted = true; // el script en línea de index.html deja de vigilar el arranque

const $ = (id) => document.getElementById(id);
const ui = { lost: $('context-lost') };
const loading = createLoading();
const setProgress = loading.setProgress, showError = loading.showError;

const ctx = {
  renderer: null, scene: null, camera: null, world: null, shadows: null,
  quality: null, qualityCtl: null, phone: isPhone(), frame: 0, onUpdate: [], ready: false,
  yaw: SPAWN.yaw, pitch: SPAWN.pitch,
};

function webgl2Available() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; }
}

// quality.js llama aquí cada vez que cambia el preset o la escala de render (Auto).
function onQuality(q, { pixelRatio, presetChanged }) {
  ctx.quality = q;
  if (!ctx.renderer) return;
  if (Math.abs(ctx.renderer.getPixelRatio() - pixelRatio) > 1e-3) {
    ctx.renderer.setPixelRatio(pixelRatio);
    ctx.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
  if (!presetChanged) return;
  if (ctx.shadows) { ctx.shadows.setSize(q.shadowSize); ctx.shadows.setEvery(q.shadowEvery); }
  if (ctx.world) ctx.world.setDetail(q.detail);
}

// 'low' | 'medium' | 'high' | 'auto' (se guarda). Consola: unal.quality.set(name).
export function applyQuality(name) { return ctx.qualityCtl.setMode(name); }

export function setView(yaw, pitch) {
  ctx.yaw = yaw; ctx.pitch = Math.max(-1.5, Math.min(1.5, pitch));
  ctx.camera.quaternion.setFromEuler(new THREE.Euler(ctx.pitch, ctx.yaw, 0, 'YXZ'));
}

const clockT = new THREE.Clock();
// Un frame: actualizar mundo, sombras y dibujar. dt en segundos.
export function renderFrame(dt = 1 / 60) {
  const { renderer, scene, camera, world } = ctx;
  ctx.frame++;
  U.uTime.value += dt;
  renderer.info.reset();
  for (const f of ctx.onUpdate) f(dt, ctx);
  camera.updateMatrixWorld();
  world.update(camera, renderer.getPixelRatio());
  ctx.shadows.update(camera);
  renderer.render(scene, camera);
}

function loop() {
  if (!ctx.running) return;
  requestAnimationFrame(loop);
  const raw = clockT.getDelta();
  ctx.qualityCtl.sample(raw * 1000); // Auto: intervalo real entre frames
  renderFrame(Math.min(0.1, raw));
}

function onResize() {
  if (!ctx.renderer) return;
  const w = window.innerWidth, h = window.innerHeight;
  ctx.camera.aspect = w / h;
  // En vertical se abre el FOV para que la vista a lo ancho siga siendo útil.
  ctx.camera.fov = h > w ? 75 : CAMERA.fovDeg;
  ctx.camera.updateProjectionMatrix();
  ctx.renderer.setPixelRatio(ctx.qualityCtl.pixelRatio());
  ctx.renderer.setSize(w, h, false);
}

async function start() {
  if (!webgl2Available()) {
    showError('Este navegador no tiene WebGL 2, que el simulador necesita. Prueba con Chrome, Edge, Firefox o Safari recientes, o activa la aceleración por hardware.');
    return;
  }
  loading.startSlowTimer(12000);

  // Calidad: ?quality=low|medium|high|auto fuerza un modo sin guardarlo (check.mjs usa high).
  const forced = new URLSearchParams(location.search).get('quality');
  ctx.qualityCtl = createQuality({ phone: ctx.phone, forced, onApply: onQuality });
  ctx.quality = ctx.qualityCtl.preset;

  const canvas = $('scene');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { showError('El navegador no pudo crear el contexto WebGL 2 (' + (e && e.message ? e.message : e) + '). Activa la aceleración por hardware o prueba con otro navegador.'); return; }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.info.autoReset = false;
  renderer.setPixelRatio(ctx.qualityCtl.pixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  ctx.renderer = renderer;

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    ctx.running = false;
    if (ui.lost) ui.lost.hidden = false;
  });
  if (ui.lost) ui.lost.addEventListener('click', () => {
    try { localStorage.setItem('unal.quality', 'low'); } catch (e) { /* nada */ }
    location.reload();
  });

  const camera = new THREE.PerspectiveCamera(CAMERA.fovDeg, window.innerWidth / window.innerHeight, CAMERA.near, CAMERA.far);
  camera.position.set(SPAWN.x, heightAt(SPAWN.x, SPAWN.z) + SPAWN.y, SPAWN.z);
  ctx.camera = camera;
  setView(SPAWN.yaw, SPAWN.pitch);

  // Landmarks: los GLB de data/models.json (landmarks/list.js los carga; world.js los espera).

  const world = await buildWorld({
    renderer, onProgress: setProgress,
    quality: { detail: ctx.quality.detail, groundSize: ctx.phone ? 1024 : 2048 },
  });
  ctx.world = world;
  ctx.scene = world.scene;
  // En teléfono el tope duro es 2048 (quality.js ya lo recorta; maxSize lo garantiza en shadows.js).
  ctx.shadows = createShadows(renderer, world.scene, {
    size: ctx.quality.shadowSize, every: ctx.quality.shadowEvery,
    maxSize: ctx.phone ? PHONE_MAX_SHADOW : 4096,
  });

  installDebug(ctx, { renderFrame, applyQuality, setView });
  // Fase 2b: jugador, cámara, controles, mapa, HUD y reto (cuelga su update de ctx.onUpdate).
  ctx.game = createGame(ctx, { quality: ctx.qualityCtl });
  // Fase 2c: título con flyover y editor de personaje. Corren después del update del juego.
  let title = null;
  const customize = createCustomize({
    camera, player: ctx.game.player, canvas,
    onClose: (p) => title && title.onCustomizeClosed(p),
    onChange: (p) => title && title.showWho(p),
  });
  title = createTitle({ ctx, game: ctx.game, settings: ctx.game.settings, customize, setView });
  ctx.title = title; ctx.customize = customize;
  ctx.onUpdate.push((dt) => { title.update(dt); customize.update(dt); });
  window.unal.title = title; window.unal.customize = customize;
  window.unal.qualityCtl = ctx.qualityCtl;
  window.addEventListener('resize', onResize);
  onResize();

  // Primer frame: completa la barra.
  renderFrame(1 / 60);
  const err = renderer.getContext().getError();
  if (err) console.warn('[unal] gl error tras el primer frame', err);
  setProgress(1, 'Listo');
  loading.done();
  document.body.classList.add('loaded');
  ctx.ready = true;
  window.unal.ready = true;
  ctx.running = true;
  clockT.getDelta();
  requestAnimationFrame(loop);
  // Pestañas ocultas no corren rAF: unal.step(n) avanza a mano.
}

// JUGAR / PERSONALIZAR / AJUSTES los conecta title.js cuando el mundo está listo.
window.addEventListener('error', (e) => { if (!ctx.ready) showError(loadErrorText(e.error || e.message || e)); });
window.addEventListener('unhandledrejection', (e) => { if (!ctx.ready) showError(loadErrorText(e.reason)); });

start().catch((e) => showError(loadErrorText(e)));

export { ctx };
