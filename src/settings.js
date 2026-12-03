// Panel ÚNICO de ajustes (Esc en el juego, AJUSTES en el título). Todos los controles viven aquí:
//   calidad (Bajo / Medio / Alto / Auto, quality.js), volumen (el juego aún no tiene sonido: el control
//   queda y se guarda, silenciado), sensibilidad de cámara, invertir Y, tamaño del joystick táctil,
//   teclas (reasignar y restablecer) y la hora (siempre la real de Bogotá).
// Nada de paneles de depuración: lo de desarrollo vive en la consola (window.unal, debug.js).
// Se guarda en localStorage['unal.settings'] (la calidad en 'unal.quality', la maneja quality.js).
import { LABELS, MODES } from './quality.js';
import { DEFAULT_KEYS, KEY_NAMES, keyLabel, isBindable, sanitizeKeys } from './input.js';
import { DEFAULT_BUILDING_DETAIL, setBuildingDetail } from './building-detail.js';

export const SETTINGS_KEY = 'unal.settings';
export const DEFAULTS = { volume: 80, sensitivity: 100, invertY: false, stick: 100, buildingDetail: DEFAULT_BUILDING_DETAIL, keys: { ...DEFAULT_KEYS } };

const clamp = (v, a, b, d) => (Number.isFinite(+v) ? Math.max(a, Math.min(b, +v)) : d);

export function loadSettings() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'); } catch (e) { raw = null; }
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    volume: clamp(r.volume, 0, 100, DEFAULTS.volume),
    sensitivity: clamp(r.sensitivity, 30, 250, DEFAULTS.sensitivity),
    invertY: r.invertY === true,
    stick: clamp(r.stick, 75, 140, DEFAULTS.stick),
    buildingDetail: r.buildingDetail === 'detailed' ? 'detailed' : 'solid', // por defecto: color sólido
    keys: sanitizeKeys(r.keys),
  };
}
function saveSettings(v) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } }

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// deps: { quality: createQuality(), rig: () => rig, input: () => input, touch: () => touch }
export function createSettings({ quality, rig, input, touch }) {
  const v = loadSettings();
  const el = document.createElement('div'); el.className = 'settings-panel'; el.hidden = true;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Ajustes');
  el.innerHTML = `<div class="settings-card glass">
      <div class="label t2">Ajustes</div>
      <div class="set-row"><span class="t2">Calidad</span><div class="seg">${MODES.map((m) =>
        `<button class="btn" type="button" data-q="${m}">${LABELS[m]}</button>`).join('')}</div></div>
      <div class="set-note t3" data-k="qnote"></div>
      <label class="set-row"><span class="t2">Volumen <em class="t3">· sin sonido todavía</em></span>
        <span class="set-range"><input type="range" min="0" max="100" step="5" data-k="volume" aria-label="Volumen"><b class="t1" data-v="volume"></b></span></label>
      <label class="set-row"><span class="t2">Sensibilidad de cámara</span>
        <span class="set-range"><input type="range" min="30" max="250" step="5" data-k="sensitivity" aria-label="Sensibilidad de cámara"><b class="t1" data-v="sensitivity"></b></span></label>
      <div class="set-row"><span class="t2">Invertir eje Y</span><div class="seg">
        <button class="btn" type="button" data-inv="0">No</button><button class="btn" type="button" data-inv="1">Sí</button></div></div>
      <label class="set-row"><span class="t2">Joystick táctil <em class="t3">· tamaño</em></span>
        <span class="set-range"><input type="range" min="75" max="140" step="5" data-k="stick" aria-label="Tamaño del joystick táctil"><b class="t1" data-v="stick"></b></span></label>
      <div class="set-row"><span class="t2">Edificios <em class="t3">· color sólido / con detalle</em></span><div class="seg">
        <button class="btn" type="button" data-bd="solid">Color sólido</button><button class="btn" type="button" data-bd="detailed">Con detalle</button></div></div>
      <div class="set-row"><span class="t2">Hora</span><span class="t1">Real de Bogotá (UTC−5)</span></div>
      <div class="set-keys">
        <div class="set-keys-head"><span class="t2">Teclas</span><button class="btn" type="button" data-a="reset-keys">Restablecer teclas</button></div>
        <div class="key-grid">${Object.keys(DEFAULT_KEYS).map((a) =>
          `<button class="key-btn" type="button" data-bind="${a}"><span class="t2">${esc(KEY_NAMES[a])}</span><kbd></kbd></button>`).join('')}</div>
        <div class="t3 key-fixed">Fijas: flechas (moverse) · <kbd>Ctrl</kbd> bajar volando · <kbd>Esc</kbd> ajustes · clic: interactuar</div>
        <div class="touch-only t3">Celular: joystick a la izquierda, arrastra a la derecha para mirar, pellizca para acercar.</div>
      </div>
      <div class="reto-btns"><button class="btn solid" type="button" data-a="done">Continuar</button></div>
    </div>`;
  document.body.append(el);
  const $ = (sel) => el.querySelector(sel);
  const doneBtn = $('[data-a=done]'), qnote = $('[data-k=qnote]');

  // ---- aplicar al juego
  function applyAll() {
    const r = rig(), i = input(), t = touch();
    if (r) { r.state.sens = v.sensitivity / 100; r.state.invertY = v.invertY; }
    if (i) i.setKeys(v.keys);
    if (t && t.setStickScale) t.setStickScale(v.stick / 100);
    setBuildingDetail(v.buildingDetail); // en vivo: GLB y procedurales leen el mismo uniform
  }
  const commit = () => { saveSettings(v); applyAll(); };

  // ---- pintar
  function paintQuality() {
    el.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('solid', b.dataset.q === quality.mode));
    const d = quality.describe();
    qnote.textContent = d.mode === 'auto'
      ? `Auto: ahora ${LABELS[d.preset]}, escala de render ${Math.round(d.scale * 100)} %. Ajusta solo para sostener ~60 fps.`
      : `${LABELS[d.preset]} fijo. Auto ajusta la resolución según el rendimiento real.`;
  }
  function paint() {
    for (const k of ['volume', 'sensitivity', 'stick']) {
      $(`[data-k=${k}]`).value = v[k];
      $(`[data-v=${k}]`).textContent = k === 'volume' ? (v.volume ? `${v.volume}` : 'Silencio') : `${v[k]} %`;
    }
    el.querySelectorAll('[data-inv]').forEach((b) => b.classList.toggle('solid', (b.dataset.inv === '1') === v.invertY));
    el.querySelectorAll('[data-bd]').forEach((b) => b.classList.toggle('solid', b.dataset.bd === v.buildingDetail));
    el.querySelectorAll('[data-bind]').forEach((b) => {
      const k = b.querySelector('kbd');
      k.textContent = capturing === b.dataset.bind ? 'Pulsa una tecla…' : keyLabel(v.keys[b.dataset.bind]);
      b.classList.toggle('on', capturing === b.dataset.bind);
    });
    paintQuality();
  }

  // ---- controles
  el.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { quality.setMode(b.dataset.q); paintQuality(); }));
  for (const k of ['volume', 'sensitivity', 'stick']) {
    $(`[data-k=${k}]`).addEventListener('input', (e) => { v[k] = +e.target.value; paint(); commit(); });
  }
  el.querySelectorAll('[data-inv]').forEach((b) => b.addEventListener('click', () => { v.invertY = b.dataset.inv === '1'; paint(); commit(); }));
  el.querySelectorAll('[data-bd]').forEach((b) => b.addEventListener('click', () => { v.buildingDetail = b.dataset.bd; paint(); commit(); }));
  $('[data-a=reset-keys]').addEventListener('click', () => { capturing = null; v.keys = { ...DEFAULT_KEYS }; paint(); commit(); });

  // Reasignar: clic en la acción y luego la tecla. Esc cancela. Si la tecla ya era de otra acción, se
  // intercambian. El listener va en captura sobre window: input.js no ve la tecla capturada.
  let capturing = null;
  el.querySelectorAll('[data-bind]').forEach((b) => b.addEventListener('click', () => {
    capturing = capturing === b.dataset.bind ? null : b.dataset.bind; paint();
  }));
  addEventListener('keydown', (e) => {
    if (!capturing || el.hidden) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape') { capturing = null; paint(); return; }
    if (!isBindable(e.code)) { $(`[data-bind=${capturing}] kbd`).textContent = 'Esa tecla no se puede usar'; return; }
    const other = Object.keys(v.keys).find((a) => a !== capturing && v.keys[a] === e.code);
    if (other) v.keys[other] = v.keys[capturing];
    v.keys[capturing] = e.code;
    capturing = null; paint(); commit();
  }, true);

  // ---- abrir / cerrar
  let onResume = () => {}, onDone = null, timer = 0;
  doneBtn.addEventListener('click', () => (onDone || onResume)());
  function open({ label = 'Continuar', done = null } = {}) {
    onDone = done; doneBtn.textContent = label; capturing = null;
    paint(); el.hidden = false;
    clearInterval(timer); timer = setInterval(paintQuality, 1000); // Auto cambia en vivo
    doneBtn.focus({ preventScroll: true });
  }
  function close() { el.hidden = true; capturing = null; clearInterval(timer); }

  return {
    el, values: v, applyAll, open, close,
    get isOpen() { return !el.hidden; },
    get capturing() { return !!capturing; },
    onResume(fn) { onResume = fn; },
    // El juego aún no tiene audio: el volumen efectivo es 0. Cuando llegue el sonido, leer volume / 100.
    get volume() { return 0; },
  };
}
