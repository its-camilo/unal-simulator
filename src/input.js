// Teclado y mouse. Estado sostenido (held), ejes de movimiento, mirar (mouse con pointer lock, o
// arrastrar si no hay lock), rueda = zoom, y acciones de un toque despachadas a manejadores.
//   WASD / flechas  moverse        Shift  correr (volando: bajar)   Space  saltar (volando: subir)
//   E  bici   Q  gesto   F  volar   V  cámara 1ª/3ª   M  mapa   H  reto   Esc  ajustes
//   Clic izquierdo: con el puntero capturado, interactuar; si no, capturar el puntero.
// touch.js escribe en el mismo estado (setStick, setHeld, look, zoom, fire) para que el juego lea UNA
// sola fuente. Nada se asigna por frame.
// Teclas reasignables (Ajustes → teclas): una tecla principal por acción. Fijas: flechas (moverse),
// Shift derecho (correr), Ctrl (bajar volando) y Esc (ajustes). settings.js guarda el mapa en localStorage.
export const DEFAULT_KEYS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', run: 'ShiftLeft', jump: 'Space',
  bike: 'KeyE', gesture: 'KeyQ', fly: 'KeyF', camera: 'KeyV', map: 'KeyM', challenge: 'KeyH',
};
export const KEY_NAMES = {
  forward: 'Adelante', back: 'Atrás', left: 'Izquierda', right: 'Derecha', run: 'Correr', jump: 'Saltar',
  bike: 'Bici', gesture: 'Saludar', fly: 'Volar', camera: 'Cámara 1ª/3ª', map: 'Mapa', challenge: 'Reto',
};
const MOVE_DIR = { forward: [0, 1], back: [0, -1], left: [-1, 0], right: [1, 0] };
const FIXED_MOVE = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const RESERVED = new Set(['Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftRight', 'ControlLeft', 'ControlRight', 'MetaLeft', 'MetaRight', 'Tab']);
export const isBindable = (code) => typeof code === 'string' && /^(Key[A-Z]|Digit\d|Numpad\d|Space|ShiftLeft|AltLeft|AltRight|Backquote|Minus|Equal|BracketLeft|BracketRight|Semicolon|Quote|Comma|Period|Slash|Backslash|Enter|CapsLock)$/.test(code) && !RESERVED.has(code);

// Texto corto de una tecla para <kbd>: 'KeyE' -> 'E', 'Space' -> 'Espacio', 'ShiftLeft' -> 'Shift'.
export function keyLabel(code) {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return { Space: 'Espacio', ShiftLeft: 'Shift', AltLeft: 'Alt', AltRight: 'Alt Gr', Enter: 'Enter', CapsLock: 'Bloq Mayús',
    Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',',
    Period: '.', Slash: '/', Backslash: '\\' }[code] || code;
}

// Normaliza un mapa guardado: acciones conocidas, teclas válidas, sin duplicados (gana el default).
export function sanitizeKeys(map) {
  const out = { ...DEFAULT_KEYS };
  if (!map || typeof map !== 'object') return out;
  const used = new Set();
  for (const a of Object.keys(DEFAULT_KEYS)) {
    const c = map[a];
    if (isBindable(c) && !used.has(c)) out[a] = c;
    used.add(out[a]);
  }
  const vals = Object.values(out);
  return new Set(vals).size === vals.length ? out : { ...DEFAULT_KEYS };
}

export function createInput(canvas, { blocked = () => false, uiOpen = () => false } = {}) {
  const down = new Set();
  const handlers = {};
  const held = { shift: false, ctrl: false, jump: false, runBtn: false, stickSprint: false, sprintLatch: false };
  const stick = { x: 0, y: 0 };
  const move = { x: 0, y: 0 };
  const look = { dx: 0, dy: 0, zoom: 1 };
  let jumpEdge = false, brakeEdge = false, drag = null;
  // Tablas derivadas del mapa de teclas (setKeys las reconstruye; leerlas no asigna nada).
  let keys = { ...DEFAULT_KEYS }, KEY_ACTION = {}, MOVE_KEYS = {}, RUN_KEYS = new Set(), JUMP_KEYS = new Set();
  function setKeys(map) {
    keys = sanitizeKeys(map);
    KEY_ACTION = { Escape: 'settings' };
    for (const a of ['bike', 'gesture', 'fly', 'camera', 'map', 'challenge']) KEY_ACTION[keys[a]] = a;
    MOVE_KEYS = { ...FIXED_MOVE };
    for (const a in MOVE_DIR) MOVE_KEYS[keys[a]] = MOVE_DIR[a];
    RUN_KEYS = new Set([keys.run, 'ShiftRight']);
    JUMP_KEYS = new Set([keys.jump]);
    down.clear(); sync();
    return keys;
  }

  const fire = (a) => { if (handlers[a]) for (const f of handlers[a]) f(); };
  const typing = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');

  addEventListener('keydown', (e) => {
    if (typing(e)) return;
    const a = KEY_ACTION[e.code];
    if (a === 'settings') { e.preventDefault(); if (!e.repeat) fire('settings'); return; }
    if (blocked()) return;
    if (a === 'map' || a === 'challenge') { if (!e.repeat) fire(a); e.preventDefault(); return; }
    if (uiOpen()) return;
    if (MOVE_KEYS[e.code] || JUMP_KEYS.has(e.code) || e.code === 'Space') e.preventDefault();
    if (JUMP_KEYS.has(e.code) && !e.repeat) jumpEdge = true;
    down.add(e.code);
    if (a && !e.repeat) fire(a);
    sync();
  });
  addEventListener('keyup', (e) => { down.delete(e.code); sync(); });
  const clear = () => { down.clear(); drag = null; sync(); };
  addEventListener('blur', clear);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });

  function sync() {
    let run = false, jump = false;
    for (const k of RUN_KEYS) if (down.has(k)) run = true;
    for (const k of JUMP_KEYS) if (down.has(k)) jump = true;
    held.shift = run;
    held.ctrl = down.has('ControlLeft') || down.has('ControlRight');
    held.jumpKey = jump;
  }
  setKeys(DEFAULT_KEYS);

  // ---- mouse
  const locked = () => document.pointerLockElement === canvas;
  let skipMove = false;
  document.addEventListener('pointerlockchange', () => { skipMove = locked(); });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || blocked() || uiOpen()) return;
    if (e.button !== 0 && e.button !== 2) return;
    if (locked()) { if (e.button === 0) fire('interact'); return; }
    // Sin lock: arrastrar también mira (y si el navegador acepta, se captura el puntero).
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (locked()) {
      // Chrome a veces entrega un salto grande en el primer movimiento tras capturar el puntero: se ignora.
      if (skipMove) { skipMove = false; return; }
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      look.dx += e.movementX; look.dy += e.movementY; return;
    }
    if (drag && e.pointerId === drag.id) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
      look.dx += dx * 1.4; look.dy += dy * 1.4;
    }
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const tap = drag.moved < 5; drag = null;
    if (tap && !blocked() && !uiOpen()) requestLock();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    if (blocked() || uiOpen()) return;
    e.preventDefault();
    look.zoom *= Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.0012)));
  }, { passive: false });

  function requestLock() {
    if (locked() || !canvas.requestPointerLock) return;
    try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* sin lock: queda arrastrar */ }
  }

  return {
    held, look, stick,
    setKeys,
    get keys() { return keys; },
    // <kbd> de una acción ('bike' -> 'E'); 'settings' es siempre Esc.
    label(action) { return action === 'settings' ? 'Esc' : keyLabel(keys[action]); },
    on(action, fn) { (handlers[action] || (handlers[action] = [])).push(fn); },
    fire,
    requestLock,
    exitLock() { if (locked()) document.exitPointerLock(); },
    get locked() { return locked(); },
    // Lee y vacía: eje de movimiento (teclado + stick) y salto de flanco.
    readMove() {
      let x = 0, y = 0;
      for (const k of down) { const m = MOVE_KEYS[k]; if (m) { x += m[0]; y += m[1]; } }
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      move.x = Math.max(-1, Math.min(1, x + stick.x)); move.y = Math.max(-1, Math.min(1, y + stick.y));
      held.jump = !!held.jumpKey || !!held.jumpBtn;
      return move;
    },
    takeJump() { const j = jumpEdge; jumpEdge = false; return j; },
    // Freno de flanco: al soltar el joystick táctil, el jugador deja de avanzar en ese mismo frame.
    takeBrake() { const b = brakeEdge; brakeEdge = false; return b; },
    takeLook() { look.dx = 0; look.dy = 0; },
    // Desde touch.js:
    setStick(x, y) { stick.x = x; stick.y = y; },
    setHeld(k, v) { held[k] = v; },
    jump() { jumpEdge = true; },
    brake() { brakeEdge = true; },
    lookBy(dx, dy) { look.dx += dx; look.dy += dy; },
    zoomBy(k) { look.zoom *= k; },
    release() { clear(); stick.x = stick.y = 0; held.runBtn = held.jumpBtn = held.stickSprint = false; },
  };
}
