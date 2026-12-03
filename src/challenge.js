// Reto cronometrado "5 PLAZAS": visitar las 5 plazas del reto (Plaza Santander / Che, Esfera, Lenin,
// Ingeniería, CyT; world.json → plazas con challenge: true) en el orden que quieras, contra el reloj.
// Un solo jugador: el único rival es tu mejor tiempo (localStorage).
//   - H (o el botón RETO del HUD) abre el panel: lista con lo visitado, mejor tiempo, EMPEZAR/REINICIAR.
//   - Una plaza cuenta al pisar su área (polígono OSM de la plaza, places.js). Si empiezas dentro de
//     una, esa ya cuenta.
//   - Mientras corre: cronómetro bajo el reloj y puntos blancos en el minimapa y el mapa para las que faltan.
const KEY = 'unal.reto5.best';

export function fmtTime(s) {
  const mm = Math.floor(s / 60), ss = s - mm * 60;
  return `${String(mm).padStart(2, '0')}:${ss.toFixed(1).padStart(4, '0')}`;
}

export function createChallenge(placesApi, { onBanner = () => {}, onOpenChange = () => {} } = {}) {
  const list = placesApi.plazas.filter((a) => a.challenge);
  const st = { running: false, t: 0, done: new Set(), best: null, finished: null };
  try { const b = parseFloat(localStorage.getItem(KEY)); if (b > 0) st.best = b; } catch (e) { /* nada */ }
  const dots = []; // plazas pendientes {x, z} (se reusa)
  let dotsKey = 0;

  // ---- panel
  const panel = document.createElement('div'); panel.className = 'reto-panel'; panel.hidden = true;
  panel.innerHTML = `<div class="reto-card glass">
      <div class="label t2">Reto</div>
      <h2 class="t1">5 Plazas</h2>
      <p class="t2">Visita las cinco plazas en el orden que quieras. El cronómetro empieza al darle a Empezar.</p>
      <ol class="reto-list"></ol>
      <div class="reto-best t3"></div>
      <div class="reto-btns"><button class="btn solid" data-a="start">Empezar</button><button class="btn" data-a="close">Cerrar</button></div>
    </div>`;
  document.body.append(panel);
  const ol = panel.querySelector('.reto-list'), bestEl = panel.querySelector('.reto-best'), startBtn = panel.querySelector('[data-a=start]');
  // Cronómetro (bajo el reloj).
  const chip = document.createElement('div'); chip.className = 'reto-chip'; chip.hidden = true;
  chip.innerHTML = '<b></b><span></span>';
  document.body.append(chip);
  const chipT = chip.querySelector('b'), chipN = chip.querySelector('span');

  function render() {
    ol.innerHTML = list.map((a) => `<li class="${st.done.has(a.index) ? 'ok' : ''}"><i></i><span class="t1">${a.plaza === a.name ? a.name : a.name + ' · ' + a.plaza.replace(/^Plaza\s+/, '')}</span></li>`).join('');
    bestEl.textContent = st.finished != null ? `Tiempo: ${fmtTime(st.finished)} · Mejor: ${fmtTime(st.best)}`
      : st.best ? `Mejor tiempo: ${fmtTime(st.best)}` : 'Sin tiempo registrado todavía';
    startBtn.textContent = st.running ? 'Reiniciar' : 'Empezar';
  }
  function refreshDots() {
    dots.length = 0;
    if (st.running) for (const a of list) if (!st.done.has(a.index)) dots.push({ x: a.cx, z: a.cz });
    dotsKey++;
  }
  let lastChip = '';
  function updateChip() {
    chip.hidden = !st.running;
    if (!st.running) return;
    const s = fmtTime(st.t);
    if (s !== lastChip) { chipT.textContent = s; lastChip = s; }
    chipN.textContent = `${st.done.size} / ${list.length} plazas`;
  }

  function start(px, pz) {
    st.running = true; st.t = 0; st.done.clear(); st.finished = null; lastChip = '';
    check(px, pz);
    refreshDots(); render(); updateChip();
  }
  function check(px, pz) {
    for (const a of list) {
      if (st.done.has(a.index) || !placesApi.contains(a, px, pz)) continue;
      st.done.add(a.index); refreshDots();
      if (st.done.size === list.length) {
        st.running = false; st.finished = st.t;
        const rec = !st.best || st.t < st.best;
        if (rec) { st.best = st.t; try { localStorage.setItem(KEY, String(st.t)); } catch (e) { /* nada */ } }
        onBanner({ name: 'Reto completo', sub: `${fmtTime(st.t)}${rec ? ' · ¡nuevo récord!' : ` · mejor ${fmtTime(st.best)}`}` });
      } else onBanner({ name: a.name, sub: `${st.done.size} / ${list.length} plazas` });
      render();
    }
  }
  let acc = 0;
  function update(dt, px, pz) {
    if (!st.running) return;
    st.t += dt; acc += dt;
    if (acc >= 0.1) { acc = 0; check(px, pz); updateChip(); }
  }

  let getPos = () => [0, 0];
  startBtn.addEventListener('click', () => { const [x, z] = getPos(); start(x, z); close(); });
  panel.querySelector('[data-a=close]').addEventListener('click', () => close());
  panel.addEventListener('pointerdown', (e) => { if (e.target === panel) close(); });
  function open() { render(); panel.hidden = false; onOpenChange(true); }
  function close() { if (panel.hidden) return; panel.hidden = true; onOpenChange(false); }

  render();
  return {
    state: st, list, update, start, open, close,
    toggle() { if (panel.hidden) open(); else close(); },
    get isOpen() { return !panel.hidden; },
    get dots() { return st.running ? dots : null; },
    get dotsKey() { return dotsKey; },
    setPositionSource(fn) { getPos = fn; },
    stop() { st.running = false; refreshDots(); updateChip(); render(); },
  };
}
