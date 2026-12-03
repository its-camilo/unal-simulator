// Integración de la Fase 2b: une jugador, bici, vuelo, cámara, entrada (teclado/mouse/táctil), lugares,
// minimapa, mapa, HUD y reto, y se cuelga del bucle de main.js (ctx.onUpdate). main.js solo llama a
// createGame(ctx, …) una vez construido el mundo y game.start() al pulsar JUGAR.
import { SPAWN, isPhone } from './config.js';
import { createCollider, createPlayer } from './player.js';
import { createBike } from './bike.js';
import { createFly } from './fly.js';
import { createCameraRig } from './camera.js';
import { createInput } from './input.js';
import { createTouch } from './touch.js';
import { createPlaces } from './places.js';
import { paintBaseMap, createMinimap } from './minimap.js';
import { createMap } from './map.js';
import { createHud } from './hud.js';
import { createChallenge } from './challenge.js';
import { markCasters } from './shadows.js';
import { createSettings } from './settings.js';

// opts.quality: el controlador de quality.js (ctx.qualityCtl).
export function createGame(ctx, { quality } = {}) {
  const { camera, renderer } = ctx;
  const world = ctx.world, data = world.data;
  const canvas = renderer.domElement;
  const phone = ctx.phone || isPhone();
  let playing = false;

  // ---- mundo jugable
  const collider = createCollider(data);
  const player = createPlayer({ collider, x: SPAWN.x, z: SPAWN.z, heading: SPAWN.yaw });
  player.teleport(SPAWN.x, SPAWN.z);
  const bike = createBike(player.material);
  player.attachBike(bike);
  world.scene.add(player.object);
  markCasters(player.object);
  const fly = createFly();
  const rig = createCameraRig(camera, { collider, yaw: SPAWN.yaw, pitch: -0.14 });

  // ---- UI
  const base = paintBaseMap(world, { ppm: phone ? 0.7 : 1 });
  const minimap = createMinimap(base, { phone });
  let map = null, challenge = null, hud = null, touch = null;
  const uiOpen = () => !!(map && map.isOpen) || !!(challenge && challenge.isOpen) || !!(hud && hud.settings.isOpen);
  const input = createInput(canvas, { blocked: () => !playing, uiOpen });
  let suppressLockPanel = false;
  const releaseLock = () => { if (input.locked) { suppressLockPanel = true; input.exitLock(); } };
  const resume = () => { if (!touch.on && playing && !uiOpen()) input.requestLock(); };

  const places = createPlaces(data, {
    onChange: (a) => minimap.setPlace(a),
    onBanner: (a) => hud && hud.showBanner(a.name, a.sub),
  });
  challenge = createChallenge(places, {
    onBanner: (b) => hud.showBanner(b.name, b.sub),
    onOpenChange: (open) => { if (open) { releaseLock(); input.release(); } else resume(); touch.sync(); },
  });
  challenge.setPositionSource(() => [player.state.pos.x, player.state.pos.z]);
  map = createMap(base, {
    resolve: places.resolve,
    inCampus: (x, z) => collider.insideCampus(x, z),
    getPlayer: () => ({ x: player.state.pos.x, z: player.state.pos.z, heading: player.state.heading }),
    getDots: () => challenge.dots,
    onTeleport: (x, z) => teleport(x, z),
    onClose: () => { resume(); touch.sync(); },
  });
  // Panel único de ajustes (settings.js); se aplica cuando ya existen rig, input y touch.
  const settings = createSettings({ quality, rig: () => rig, input: () => input, touch: () => touch });
  hud = createHud({
    minimap,
    onSettings: () => toggleSettings(),
    onChallenge: () => toggleChallenge(),
    settings,
  });
  hud.settings.onResume(() => { hud.settings.close(); resume(); touch.sync(); });
  touch = createTouch({
    canvas, input,
    blocked: () => !playing, uiOpen,
    mode: () => player.state.mode,
    fire: (a) => input.fire(a),
  });
  settings.applyAll();
  const hintEl = hud.el.querySelector('.hud-hint');
  hintEl.addEventListener('click', () => input.fire('interact'));

  // ---- acciones
  function toggleBike() {
    const s = player.state;
    if (s.mode === 'bike') { s.mode = 'walk'; bike.show(false); }
    else if (s.mode === 'walk' && s.onGround) { s.mode = 'bike'; bike.show(true); input.setHeld('sprintLatch', false); }
    touch.sync();
  }
  function toggleMap() {
    if (challenge.isOpen) challenge.close();
    if (hud.settings.isOpen) hud.settings.close();
    if (map.isOpen) { map.close(); return; }
    releaseLock(); input.release(); map.open(); touch.sync();
  }
  function toggleChallenge() {
    if (map.isOpen) map.close();
    if (hud.settings.isOpen) hud.settings.close();
    challenge.toggle();
  }
  function toggleSettings() {
    if (!playing) return;
    if (map.isOpen) { map.close(); return; }
    if (challenge.isOpen) { challenge.close(); return; }
    if (hud.settings.isOpen) { if (performance.now() - settingsAt < 250) return; hud.settings.close(); resume(); }
    else { releaseLock(); input.release(); openSettings(); }
    touch.sync();
  }
  // Esc con el puntero capturado: el navegador suelta el lock y quizá también entrega el keydown; el
  // segundo evento en < 250 ms no debe cerrar lo que el primero abrió.
  let settingsAt = 0;
  function openSettings() { settingsAt = performance.now(); hud.settings.open(); }
  // Acción contextual (clic izquierdo con el puntero capturado, o tocar el aviso).
  let interactAction = null;
  input.on('interact', () => { if (interactAction) interactAction(); });
  input.on('bike', toggleBike);
  input.on('gesture', () => player.gesture());
  input.on('fly', () => { fly.toggle(player, bike); touch.sync(); });
  input.on('camera', () => rig.toggleView());
  input.on('map', toggleMap);
  input.on('challenge', toggleChallenge);
  input.on('settings', toggleSettings);
  document.addEventListener('pointerlockchange', () => {
    if (input.locked) { suppressLockPanel = false; return; }
    if (suppressLockPanel) { suppressLockPanel = false; return; }
    // Esc del navegador soltó el puntero: se abren los ajustes (como pausa).
    if (playing && !uiOpen()) { input.release(); openSettings(); touch.sync(); }
  });

  function teleport(x, z) {
    const s = player.state;
    if (s.mode === 'fly') s.mode = 'walk';
    player.teleport(x, z);
    places.reset();
    rig.snapDistance();
    if (ctx.shadows) ctx.shadows.invalidate();
  }

  // ---- bucle
  const ctl = { sprint: false, jump: false, up: false, down: false };
  const ZERO = { x: 0, y: 0 };
  // Teclas según el mapa actual (Ajustes → teclas); keyLabel solo devuelve texto propio.
  const K = (a) => `<kbd>${input.label(a)}</kbd>`;
  const kbd = (a) => (touch.on ? '' : K(a) + ' ');
  function hints() {
    const s = player.state;
    interactAction = null;
    if (s.mode === 'fly') return touch.on ? 'Volando · Subir / Bajar' : `${K('fly')} aterrizar · ${K('jump')} subir · ${K('run')} bajar`;
    const here = places.current;
    if (s.mode === 'bike') return kbd('bike') + 'bajarse';
    if (here && here.challenge && !challenge.state.running) {
      interactAction = () => toggleChallenge();
      return touch.on ? 'Toca aquí · Reto 5 plazas' : `<kbd>Clic</kbd> reto 5 plazas · ${K('bike')} bici`;
    }
    if (s.onGround) return touch.on ? null : `${K('bike')} bici`;
    return null;
  }
  function update(dt) {
    const active = playing && !uiOpen();
    const move = active ? input.readMove() : ZERO;
    if (!active) input.readMove();
    if (input.takeBrake()) player.stop();
    fly.controls(player.state.mode, input.held, ctl);
    ctl.jump = active && input.takeJump();
    if (!active) { ctl.sprint = ctl.up = ctl.down = false; }
    player.update(dt, move, rig.state.yaw, ctl);
    rig.update(dt, input.look, player);
    input.takeLook();
    const p = player.state.pos;
    places.update(dt, p.x, p.z);
    challenge.update(dt, p.x, p.z);
    if (playing) {
      minimap.draw(p.x, p.z, rig.state.yaw, player.state.heading, challenge.dots, challenge.dotsKey);
      hud.setHint(hints());
    }
  }
  ctx.onUpdate.push((dt) => update(dt));
  minimap.setPlace(places.resolve(player.state.pos.x, player.state.pos.z));

  // ---- depuración (window.unal): go() mueve al jugador; pos.set/look sueltan la cámara (free).
  const U = window.unal || {};
  const origPos = U.pos && U.pos.set, origLook = U.look;
  if (U.pos) U.pos.set = (x, y, z) => { rig.state.free = true; return origPos(x, y, z); };
  if (origLook) U.look = (y, p) => { rig.state.free = true; return origLook(y, p); };
  U.go = (lat, lon) => { const [x, z] = U.proj(lat, lon); rig.state.free = false; teleport(x, z); return [x, z]; };
  const api = {
    player, bike, rig, input, touch, places, map, challenge, hud, settings, collider, minimap, base,
    get playing() { return playing; },
    start() {
      if (playing) return;
      playing = true;
      document.body.classList.add('playing');
      rig.state.free = false;
      resume();
      touch.sync();
      places.reset();
    },
    teleport,
    // Avanza la simulación sin dibujar (pruebas headless: SwiftShader dibuja ~1 frame/s).
    tick(seconds = 1, dt = 1 / 30) { for (let t = 0; t < seconds; t += dt) update(dt); return api.where(); },
    where() {
      const s = player.state, a = places.current;
      return { x: +s.pos.x.toFixed(2), y: +s.pos.y.toFixed(2), z: +s.pos.z.toFixed(2), heading: +s.heading.toFixed(3), mode: s.mode,
        onGround: s.onGround, speed: +s.speed.toFixed(2), place: a && a.name, sub: a && a.sub, camYaw: +rig.state.yaw.toFixed(3),
        cam: camera.position.toArray().map((v) => +v.toFixed(2)), fov: +camera.fov.toFixed(1), first: rig.state.first };
    },
    free(v = true) { rig.state.free = !!v; },
  };
  U.game = api;
  window.unal = U;
  return api;
}
