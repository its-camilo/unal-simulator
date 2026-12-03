// HUD del juego. Un solo estilo de panel (.glass), un solo color de texto (jerarquía por opacidad).
//   - Arriba a la izquierda: minimapa (minimap.js) con el nombre del lugar encima.
//   - Arriba al centro: reloj con la fecha y hora REAL de Bogotá (America/Bogota, UTC-5), en vivo, y el
//     clima ("Despejado" fijo por ahora: sin API de clima).
//   - Arriba a la derecha: botón de ajustes (Esc) y botón del reto (H).
//   - Abajo al centro: aviso contextual ("E BICI", "E BAJARSE", "F ATERRIZAR"…).
//   - Centro: punto de mira. Abajo a la derecha: crédito OSM (ya en index.html, #credit).
//   - Banner de título al entrar a un lugar importante (places.js) y en el reto.
//   - Ajustes: el panel único de settings.js (Fase 2c); el HUD solo lo abre con su botón.
import { bogotaNow } from './sky.js';

const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const WEATHER = 'Despejado';

// Texto del reloj para un instante (hora de pared de Bogotá). Puro: se prueba en node.
export function clockText(now = bogotaNow()) {
  const wd = new Date(Date.UTC(now.y, now.m - 1, now.d)).getUTCDay();
  const time = `${String(now.hh).padStart(2, '0')}:${String(now.mm).padStart(2, '0')}`;
  return { time, date: `${DAYS[wd]} ${now.d} ${MONTHS[now.m - 1]}`, weather: WEATHER };
}

export function createHud({ minimap, onSettings, onChallenge, settings }) {
  const el = document.createElement('div'); el.className = 'hud';
  el.innerHTML = `
    <div class="hud-clock"><b></b><span></span></div>
    <div class="hud-tr">
      <button class="hud-btn glass" type="button" data-a="reto" aria-label="Reto 5 plazas (H)">5</button>
      <button class="hud-btn glass" type="button" data-a="settings" aria-label="Ajustes (Esc)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8"/></svg></button>
    </div>
    <div class="hud-hint glass" hidden></div>
    <div class="hud-reticle"></div>
    <div class="hud-banner"><div class="hud-banner-in"><b></b><span></span></div></div>`;
  document.body.append(el);
  el.prepend(minimap.el);
  const clockB = el.querySelector('.hud-clock b'), clockS = el.querySelector('.hud-clock span');
  const hint = el.querySelector('.hud-hint'), banner = el.querySelector('.hud-banner');
  const banB = banner.querySelector('b'), banS = banner.querySelector('span');
  el.querySelector('[data-a=settings]').addEventListener('click', () => onSettings());
  el.querySelector('[data-a=reto]').addEventListener('click', () => onChallenge());

  let lastClock = '';
  function tickClock() {
    const c = clockText();
    const key = c.time + c.date;
    if (key === lastClock) return;
    lastClock = key;
    clockB.textContent = c.time;
    clockS.textContent = `${c.date} · ${c.weather}`;
  }
  tickClock();
  setInterval(tickClock, 1000);

  let lastHint = null;
  function setHint(text) {
    if (text === lastHint) return;
    lastHint = text;
    hint.hidden = !text;
    if (text) hint.innerHTML = text; // texto propio (teclas en <kbd>), nunca datos externos
  }

  let banTimer = 0;
  function showBanner(name, sub) {
    banB.textContent = name; banS.textContent = sub || '';
    banner.classList.remove('show'); void banner.offsetWidth; banner.classList.add('show');
    clearTimeout(banTimer); banTimer = setTimeout(() => banner.classList.remove('show'), 4200);
  }

  return {
    el, setHint, showBanner, tickClock,
    settings,
  };
}
