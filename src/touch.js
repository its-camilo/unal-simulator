// Controles táctiles (celulares, tablets, portátiles híbridos). Pedido explícito de Camilo: el juego
// completo se juega con el dedo.
//   - Mitad izquierda: joystick flotante, nace donde cae el pulgar. La desviación es el ritmo; pasar
//     del borde es correr (con histéresis). Si el pulgar se va lejos, la base lo sigue.
//   - Mitad derecha: arrastrar para mirar. Dos dedos: pellizcar para el zoom de la cámara.
//   - Botones grandes abajo a la derecha: CORRER (alterna; volando, sostenido = bajar), SALTAR
//     (volando, sostenido = subir), BICI, VOLAR, CÁMARA (1ª/3ª) y MAPA.
//   - Pointer Events con captura. Nada corre por frame: los eventos escriben transformaciones CSS y el
//     estado de input.js. Respeta safe-area insets (hud.css).
// Técnica adaptada de la guía (stick flotante + mirar + pellizco + botones); código propio.
const ICON = {
  run: '<path d="M13.5 4.5a1.6 1.6 0 1 0 0 .1M9 20l2.5-5 3 2.5V21M7 11l3-3h4l2 3.5 3 1M11.5 8l-1.5 6"/>',
  jump: '<path d="M12 19V6M6 11.5 12 5.5l6 6"/>',
  bike: '<circle cx="6" cy="15.5" r="3.5"/><circle cx="18" cy="15.5" r="3.5"/><path d="M6 15.5 9.5 8h5l3.5 7.5M9.5 8l3 7.5H6M8 5.5h3M14.5 8 13 15.5"/>',
  fly: '<path d="M3 13c3-1 6-1 9 2 3-3 6-3 9-2M12 15V8M9.5 10.5 12 8l2.5 2.5"/>',
  camera: '<path d="M4 8h3l1.5-2h7L17 8h3v10H4z"/><circle cx="12" cy="13" r="3.2"/>',
  map: '<path d="M4 6.5 9 4.5l6 2 5-2v13l-5 2-6-2-5 2z M9 4.5v13M15 6.5v13"/>',
};
const NAME = { run: 'Correr', jump: 'Saltar', bike: 'Bici', fly: 'Volar', camera: 'Cámara', map: 'Mapa' };

const coarse = () => !!(window.matchMedia && matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);

// api: { canvas, input (input.js), blocked(), uiOpen(), mode() -> 'walk'|'bike'|'fly', fire(action) }
export function createTouch(api) {
  const { canvas, input } = api, root = document.documentElement;
  const hud = document.createElement('div'); hud.className = 'touch-hud off';
  hud.innerHTML = `<div class="touch-stick"><i></i></div><div class="touch-btns">${Object.keys(ICON).map((k) =>
    `<button class="touch-btn" type="button" data-k="${k}" aria-label="${NAME[k]}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg><em>${NAME[k]}</em></button>`).join('')}</div>`;
  document.body.append(hud);
  const stickEl = hud.querySelector('.touch-stick'), knob = stickEl.firstChild;
  const btn = {}; for (const b of hud.querySelectorAll('.touch-btn')) btn[b.dataset.k] = b;

  let on = false;
  const sync = () => {
    hud.classList.toggle('off', !on || api.blocked() || api.uiOpen());
    const mode = api.mode();
    btn.run.classList.toggle('latched', mode !== 'fly' && !!input.held.sprintLatch);
    btn.run.querySelector('em').textContent = mode === 'fly' ? 'Bajar' : 'Correr';
    btn.jump.querySelector('em').textContent = mode === 'fly' ? 'Subir' : 'Saltar';
    btn.bike.classList.toggle('latched', mode === 'bike');
    btn.fly.classList.toggle('latched', mode === 'fly');
  };
  const setOn = (v) => { if (v === on) return; on = v; root.classList.toggle('touch', v); if (!v) dropAll(); sync(); };

  // ---- stick, mirar, pellizcar
  // Radio del stick (px). Ajustes → tamaño del joystick lo escala (setStickScale, 0.75..1.4).
  const R0 = 54;
  let R = R0;
  const sizeStick = () => {
    stickEl.style.width = stickEl.style.height = `${2 * R}px`;
    const k = Math.round(R * 0.89);
    Object.assign(knob.style, { width: `${k}px`, height: `${k}px`, left: `${R - k / 2}px`, top: `${R - k / 2}px` });
  };
  const P = new Map();
  const stick = { id: -1, ox: 0, oy: 0, t: 0, far: false, sprint: false };
  let pinch = 0;
  const lookGain = () => 2.6 * Math.min(1, Math.max(0.6, 430 / Math.min(innerWidth, innerHeight)));
  const placeStick = (kx, ky) => {
    stickEl.style.transform = `translate3d(${stick.ox - R}px, ${stick.oy - R}px, 0)`;
    knob.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;
  };
  const sprint = (v) => { if (v !== stick.sprint) { stick.sprint = v; input.setHeld('stickSprint', v); stickEl.classList.toggle('run', v); } };
  const endStick = () => { if (stick.id < 0) return; stick.id = -1; sprint(false); input.setStick(0, 0); input.brake(); stickEl.classList.remove('on'); };
  const dropAll = () => { endStick(); P.clear(); pinch = 0; for (const k in held) release(k); input.setStick(0, 0); };
  const dist2 = () => { const it = P.values(); const a = it.next().value, b = it.next().value; return Math.hypot(a.x - b.x, a.y - b.y); };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || api.blocked() || api.uiOpen()) return;
    setOn(true);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
    // Segundo dedo en el lado del stick justo después del primero: es un pellizco.
    if (stick.id >= 0 && !stick.far && P.size === 0 && e.clientX < innerWidth / 2 && e.timeStamp - stick.t < 300) {
      P.set(stick.id, { x: stick.ox, y: stick.oy }); endStick();
    }
    if (stick.id < 0 && P.size === 0 && e.clientX < innerWidth / 2) {
      stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.t = e.timeStamp; stick.far = false;
      placeStick(0, 0); stickEl.classList.add('on'); return;
    }
    P.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch = P.size === 2 ? dist2() : 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === stick.id) {
      let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy, d = Math.hypot(dx, dy);
      if (d > R * 1.6) { const k = 1 - R * 1.6 / d; stick.ox += dx * k; stick.oy += dy * k; dx -= dx * k; dy -= dy * k; d = R * 1.6; }
      if (d > R * 0.3) stick.far = true;
      const mg = Math.min(1, d / R), dead = 0.14, g = mg <= dead ? 0 : (mg - dead) / (1 - dead), u = d > 1e-3 ? g / d : 0;
      sprint(stick.sprint ? d > R * 0.92 : d > R * 1.08);
      input.setStick(dx * u, -dy * u);
      const c = d > R ? R / d : 1; placeStick(dx * c, dy * c);
      return;
    }
    const p = P.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (P.size >= 2) { const d = dist2(); if (pinch > 0 && d > 0) input.zoomBy(pinch / d); pinch = d; return; }
    const g = lookGain(); input.lookBy(dx * g, dy * g);
  });
  const up = (e) => { if (e.pointerId === stick.id) endStick(); else if (P.delete(e.pointerId)) pinch = 0; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
  canvas.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  hud.addEventListener('touchstart', (e) => { if (e.cancelable && e.target.closest('.touch-btn')) e.preventDefault(); }, { passive: false });
  for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  hud.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---- botones
  const held = {};
  const release = (k) => {
    if (!held[k]) return; held[k] = false; btn[k].classList.remove('on');
    if (k === 'jump') input.setHeld('jumpBtn', false);
    if (k === 'run') input.setHeld('runBtn', false);
  };
  hud.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.touch-btn'); if (!b || api.blocked()) return;
    const k = b.dataset.k;
    try { b.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
    held[k] = true; b.classList.add('on');
    if (k === 'jump') { input.setHeld('jumpBtn', true); input.jump(); }
    else if (k === 'run') {
      input.setHeld('runBtn', true);
      if (api.mode() !== 'fly') input.setHeld('sprintLatch', !input.held.sprintLatch);
    } else api.fire(k === 'fly' ? 'fly' : k);
    sync();
  });
  const btnUp = (e) => { const b = e.target.closest && e.target.closest('.touch-btn'); if (b) release(b.dataset.k); };
  hud.addEventListener('pointerup', btnUp); hud.addEventListener('pointercancel', btnUp); hud.addEventListener('lostpointercapture', btnUp);

  // Modo táctil: desde el inicio en un dispositivo táctil; en un híbrido, al primer toque real.
  // Un mouse que toma el pointer lock devuelve la pantalla al teclado.
  addEventListener('touchstart', () => { if (!api.blocked()) setOn(true); }, { passive: true, capture: true });
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) setOn(false); });
  addEventListener('blur', dropAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) dropAll(); });
  if (coarse()) setOn(true); else sync();

  return {
    hud, sync,
    get on() { return on; }, set on(v) { setOn(!!v); },
    get busy() { return stick.id >= 0 || P.size > 0; },
    setStickScale(k) { R = R0 * Math.max(0.75, Math.min(1.4, +k || 1)); sizeStick(); },
  };
}
