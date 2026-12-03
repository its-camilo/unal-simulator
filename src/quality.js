// Calidad: presets Bajo / Medio / Alto + Auto (performance.md §5). Fuente única de los presets.
//
//   preset   dpr  tope px  shadow map  refresco sombras  post  detalle (hierba, props, rango de árboles)
//   low      1*   1.0 M    1024        cada 3er frame    no    0.45     (* 2 en teléfono)
//   medium   2    2.3 M    2048        cada 2º frame     sí    0.7
//   high     2    3.7 M    4096        cada frame        sí    1.0
//
// Teléfono: topes de píxeles menores y shadow map de 2048 como máximo. El tope se aplica en presetFor(),
// que es el ÚNICO camino para obtener un preset, así que en teléfono nunca se pide un 4096 (ni un frame).
// `post` queda en el preset para la pasada de post-proceso; hoy el juego no tiene ninguna (ver log 2c).
//
// Auto: empieza en Alto (Medio en teléfono). Cada 0.5 s mira el intervalo medio entre frames (EMA de los
// rAF reales) y mueve la escala de render (0.6..1 sobre el dpr del preset) para sostener ~60 fps. Solo
// cambia de preset cuando la escala sola no alcanza (bajar: escala en el mínimo y aún lento 2 s; subir:
// escala en 1 y holgado 8 s). Si una subida obliga a bajar en menos de 12 s, ese techo queda fijo en la
// sesión (evita oscilar y re-asignar el shadow map una y otra vez).
// La elección (low | medium | high | auto) se guarda en localStorage['unal.quality'].
export const STORAGE_KEY = 'unal.quality';
export const ORDER = ['low', 'medium', 'high'];
export const MODES = ['low', 'medium', 'high', 'auto'];
export const LABELS = { low: 'Bajo', medium: 'Medio', high: 'Alto', auto: 'Auto' };

export const PRESETS = {
  low:    { name: 'low',    dpr: 1, maxPixels: 1.0e6, shadowSize: 1024, shadowEvery: 3, post: false, detail: 0.45 },
  medium: { name: 'medium', dpr: 2, maxPixels: 2.3e6, shadowSize: 2048, shadowEvery: 2, post: true,  detail: 0.7 },
  high:   { name: 'high',   dpr: 2, maxPixels: 3.7e6, shadowSize: 4096, shadowEvery: 1, post: true,  detail: 1.0 },
};
export const PHONE = {
  low:    { dpr: 2, maxPixels: 0.9e6, shadowSize: 1024 },
  medium: { maxPixels: 1.5e6, shadowSize: 2048 },
  high:   { maxPixels: 2.0e6, shadowSize: 2048 },
};
export const PHONE_MAX_SHADOW = 2048;

const AUTO = { minScale: 0.6, slowMs: 20, fastMs: 17.6, everyMs: 500, downAfterMs: 2000, upAfterMs: 8000, failWindowMs: 12000 };

export function presetFor(name, phone = false) {
  const key = PRESETS[name] ? name : 'high';
  const q = { ...PRESETS[key], ...(phone ? PHONE[key] : {}) };
  if (phone) q.shadowSize = Math.min(PHONE_MAX_SHADOW, q.shadowSize);
  return q;
}

// dpr efectivo: min(dpr del dispositivo, dpr del preset), recortado al tope de píxeles, por la escala Auto.
export function pixelRatioFor(q, scale = 1, w = innerWidth, h = innerHeight, deviceDpr = devicePixelRatio || 1) {
  let dpr = Math.min(deviceDpr, q.dpr);
  if (w * h * dpr * dpr > q.maxPixels) dpr = Math.sqrt(q.maxPixels / (w * h));
  return Math.max(0.5, dpr * scale);
}

function readSaved() { try { return localStorage.getItem(STORAGE_KEY); } catch (e) { return null; } }
function save(mode) { try { localStorage.setItem(STORAGE_KEY, mode); } catch (e) { /* sin almacenamiento */ } }

// opts: { phone, forced (p. ej. ?quality=high, no se guarda), onApply(preset, { pixelRatio, presetChanged }) }
export function createQuality({ phone = false, forced = null, onApply = () => {} } = {}) {
  const saved = readSaved();
  const mode0 = MODES.includes(forced) ? forced : MODES.includes(saved) ? saved : 'auto';
  const autoStart = phone ? 'medium' : 'high';
  const st = {
    mode: mode0,
    preset: presetFor(mode0 === 'auto' ? autoStart : mode0, phone),
    scale: 1,
    ema: 0, sinceEval: 0, slowFor: 0, calmFor: 0, ceiling: ORDER.length - 1, lastUpAt: -Infinity, clock: 0,
    steps: 0,
  };

  const apply = (presetChanged) => onApply(st.preset, { pixelRatio: pixelRatio(), presetChanged });
  const pixelRatio = () => pixelRatioFor(st.preset, st.scale);

  function setMode(mode, { persist = true } = {}) {
    if (!MODES.includes(mode)) mode = 'high';
    st.mode = mode;
    if (persist) save(mode);
    st.preset = presetFor(mode === 'auto' ? autoStart : mode, phone);
    st.scale = 1; st.ema = 0; st.slowFor = st.calmFor = 0; st.ceiling = ORDER.length - 1;
    apply(true);
    return st.preset;
  }

  function stepPreset(dir) {
    const i = ORDER.indexOf(st.preset.name) + dir;
    if (i < 0 || i > st.ceiling) return false;
    if (dir < 0 && st.clock - st.lastUpAt < AUTO.failWindowMs) st.ceiling = i; // la subida no aguantó
    if (dir > 0) st.lastUpAt = st.clock;
    st.preset = presetFor(ORDER[i], phone);
    st.steps++;
    return true;
  }

  // Llamar una vez por frame del bucle con el intervalo real entre rAF (ms).
  function sample(ms) {
    if (st.mode !== 'auto' || !(ms > 0) || ms > 250) return; // pestaña oculta, hitch de carga: no cuenta
    st.clock += ms;
    st.ema = st.ema ? st.ema * 0.9 + ms * 0.1 : ms;
    st.sinceEval += ms;
    if (st.sinceEval < AUTO.everyMs) return;
    const dt = st.sinceEval; st.sinceEval = 0;
    if (st.ema > AUTO.slowMs) {
      st.calmFor = 0;
      if (st.scale > AUTO.minScale + 1e-3) { st.scale = Math.max(AUTO.minScale, st.scale * 0.88); st.slowFor = 0; apply(false); return; }
      st.slowFor += dt;
      if (st.slowFor >= AUTO.downAfterMs && stepPreset(-1)) { st.scale = 0.85; st.slowFor = 0; st.ema = 0; apply(true); }
    } else if (st.ema < AUTO.fastMs) {
      st.slowFor = 0; st.calmFor += dt;
      if (st.scale < 1 && st.calmFor >= 2000) { st.scale = Math.min(1, st.scale * 1.06); st.calmFor = 1000; apply(false); return; }
      if (st.scale >= 1 && st.calmFor >= AUTO.upAfterMs) {
        st.calmFor = 0;
        if (stepPreset(+1)) { st.scale = 0.85; st.ema = 0; apply(true); }
      }
    } else { st.slowFor = 0; st.calmFor = Math.max(0, st.calmFor - dt); }
  }

  return {
    state: st, phone,
    get mode() { return st.mode; },
    get preset() { return st.preset; },
    get scale() { return st.scale; },
    pixelRatio, setMode, sample,
    apply: () => apply(true),
    describe() { return { mode: st.mode, preset: st.preset.name, scale: +st.scale.toFixed(3), emaMs: +st.ema.toFixed(1), steps: st.steps, ceiling: ORDER[st.ceiling] }; },
  };
}
