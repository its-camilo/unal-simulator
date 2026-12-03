// Editor de personaje (PERSONALIZAR PERSONAJE en el título). La cámara gira hasta quedar frente al
// jugador y lo encuadra a un lado del panel; arrastrar sobre la escena lo rodea. Opciones: nombre,
// cuerpo (tono de piel, complexión, estatura), pelo (color) y ropa (camiseta, pantalón, zapatos; con el
// verde institucional UNAL y su complementario oscuro). Se guarda en localStorage['unal.player'].
//
// Colores institucionales: paleta oficial UNAL (identidad.unal.edu.co, PALETA_DE_COLOR_INTITUCIONAL-2016):
//   verde institucional Pantone 376 C = RGB 148 180 59 (#94b43b); verde complementario 7743 C = 70 107 63
//   (#466b3f); rojo alterno 187 C = 166 28 49 (#a61c31); grises 425 C (#565a5c) y 421 C (#b1b2b0).
import * as THREE from 'three';
import { LOOK } from './player.js';
import { heightAt } from './terrain.js';

export const PROFILE_KEY = 'unal.player';
export const SWATCHES = {
  skin: [['#f1d3b8', 'Muy claro'], ['#e0b590', 'Claro'], ['#c99a76', 'Medio'], ['#a87550', 'Trigueño'], ['#7f5436', 'Moreno'], ['#563622', 'Oscuro']],
  hair: [['#16110e', 'Negro'], ['#2a1f1a', 'Castaño oscuro'], ['#5a3a24', 'Castaño'], ['#8a4a26', 'Cobrizo'], ['#c9a25c', 'Rubio'], ['#9a9792', 'Canoso'], ['#466b3f', 'Verde'], ['#a61c31', 'Rojo']],
  shirt: [['#94b43b', 'Verde UNAL'], ['#466b3f', 'Verde UNAL oscuro'], ['#a61c31', 'Rojo UNAL'], ['#e9e6dd', 'Blanco'], ['#b1b2b0', 'Gris claro'], ['#565a5c', 'Gris'], ['#2f5d8a', 'Azul'], ['#232326', 'Negro']],
  pants: [['#2f3a4c', 'Jean'], ['#232326', 'Negro'], ['#565a5c', 'Gris'], ['#9b8a64', 'Caqui'], ['#466b3f', 'Verde UNAL oscuro'], ['#e9e6dd', 'Blanco']],
  shoes: [['#1f1f22', 'Negros'], ['#e9e6dd', 'Blancos'], ['#6b4a32', 'Café'], ['#94b43b', 'Verdes'], ['#a61c31', 'Rojos']],
};
const BUILDS = [['slim', 'Delgada'], ['mid', 'Media'], ['broad', 'Robusta']];
const HEIGHTS = [[0.95, 'Baja'], [1, 'Media'], [1.05, 'Alta']];
const HEX = /^#[0-9a-f]{6}$/i;
const NAME_MAX = 18;

export function cleanName(s) {
  return String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

export function loadProfile() {
  let r = null;
  try { r = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); } catch (e) { r = null; }
  const look = { ...LOOK };
  const src = r && typeof r === 'object' && r.look && typeof r.look === 'object' ? r.look : {};
  for (const k of ['skin', 'hair', 'shirt', 'pants', 'shoes']) if (HEX.test(src[k])) look[k] = src[k].toLowerCase();
  if (BUILDS.some(([b]) => b === src.build)) look.build = src.build;
  if (HEIGHTS.some(([h]) => h === src.height)) look.height = src.height;
  return { name: cleanName(r && r.name), look };
}
function saveProfile(p) { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) { /* sin almacenamiento */ } }

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// deps: { camera, player, canvas, onClose(profile), onChange(profile) }
export function createCustomize({ camera, player, canvas, onClose = () => {}, onChange = () => {} }) {
  const profile = loadProfile();
  player.setLook(profile.look);

  const swatchRow = (key, title) => `<div class="cz-row"><span class="t2">${title}</span><div class="cz-sw" data-key="${key}">${SWATCHES[key].map(([hex, n]) =>
    `<button type="button" class="sw" data-hex="${hex}" style="--c:${hex}" aria-label="${esc(n)}" title="${esc(n)}"></button>`).join('')}</div></div>`;
  const segRow = (key, title, opts) => `<div class="cz-row"><span class="t2">${title}</span><div class="seg" data-seg="${key}">${opts.map(([val, n]) =>
    `<button type="button" class="btn" data-val="${val}">${n}</button>`).join('')}</div></div>`;

  const el = document.createElement('div'); el.className = 'custom-panel'; el.hidden = true;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Personalizar personaje');
  el.innerHTML = `<div class="custom-card glass">
      <div class="label t2">Personaje</div>
      <label class="cz-row cz-name"><span class="t2">Nombre</span>
        <input type="text" maxlength="${NAME_MAX}" autocomplete="off" spellcheck="false" placeholder="Tu nombre" aria-label="Nombre"></label>
      <div class="cz-group t3">Cuerpo</div>
      ${swatchRow('skin', 'Piel')}
      ${segRow('build', 'Complexión', BUILDS)}
      ${segRow('height', 'Estatura', HEIGHTS)}
      <div class="cz-group t3">Pelo</div>
      ${swatchRow('hair', 'Color')}
      <div class="cz-group t3">Ropa</div>
      ${swatchRow('shirt', 'Camiseta')}
      ${swatchRow('pants', 'Pantalón')}
      ${swatchRow('shoes', 'Zapatos')}
      <div class="reto-btns"><button class="btn solid" type="button" data-a="done">Listo</button><button class="btn" type="button" data-a="reset">Restablecer</button></div>
      <div class="t3 cz-tip">Arrastra sobre la escena para girar alrededor.</div>
    </div>`;
  document.body.append(el);
  const nameIn = el.querySelector('input');

  function paint() {
    nameIn.value = profile.name;
    el.querySelectorAll('.cz-sw').forEach((row) => row.querySelectorAll('.sw').forEach((b) =>
      b.classList.toggle('on', b.dataset.hex === profile.look[row.dataset.key])));
    el.querySelectorAll('[data-seg]').forEach((row) => row.querySelectorAll('.btn').forEach((b) =>
      b.classList.toggle('solid', String(profile.look[row.dataset.seg]) === b.dataset.val)));
  }
  const changed = () => { player.setLook(profile.look); saveProfile(profile); paint(); onChange(profile); };

  el.querySelectorAll('.cz-sw').forEach((row) => row.addEventListener('click', (e) => {
    const b = e.target.closest('.sw'); if (!b) return;
    profile.look[row.dataset.key] = b.dataset.hex; changed();
  }));
  el.querySelectorAll('[data-seg]').forEach((row) => row.addEventListener('click', (e) => {
    const b = e.target.closest('.btn'); if (!b) return;
    const k = row.dataset.seg;
    profile.look[k] = k === 'height' ? +b.dataset.val : b.dataset.val; changed();
  }));
  nameIn.addEventListener('input', () => { profile.name = cleanName(nameIn.value); saveProfile(profile); onChange(profile); });
  nameIn.addEventListener('change', () => { nameIn.value = profile.name; });
  el.querySelector('[data-a=reset]').addEventListener('click', () => { profile.look = { ...LOOK }; changed(); });
  el.querySelector('[data-a=done]').addEventListener('click', () => close());

  // ---- cámara: gira desde donde esté hasta quedar frente al jugador; arrastrar la rodea.
  const from = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const to = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const look = new THREE.Vector3(), side = new THREE.Vector3(), m4 = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  let t = 0, orbit = 0, drag = null, active = false;
  const DUR = 1.4;

  function pose(out) {
    const s = player.state, h = s.heading + orbit;
    const narrow = innerWidth < 760;
    const dist = narrow ? 4.2 : 3.3;
    // De frente: el avatar mira a (-sin h, -cos h).
    out.pos.set(s.pos.x - Math.sin(h) * dist, 0, s.pos.z - Math.cos(h) * dist);
    out.pos.y = Math.max(heightAt(out.pos.x, out.pos.z) + 0.6, s.pos.y + (narrow ? 1.5 : 1.25));
    // Encuadre: en escritorio el jugador a la izquierda del panel; en teléfono, arriba de la hoja.
    side.set(-Math.cos(h), 0, Math.sin(h)); // derecha de la cámara (mirando al jugador)
    look.set(s.pos.x, s.pos.y + (narrow ? 0.35 : 1.0), s.pos.z);
    if (!narrow) look.addScaledVector(side, 0.85);
    m4.lookAt(out.pos, look, up);
    out.quat.setFromRotationMatrix(m4);
    return out;
  }

  function update(dt) {
    if (!active) return;
    t = Math.min(DUR, t + dt);
    const k = t / DUR, e = k * k * (3 - 2 * k);
    pose(to);
    camera.position.lerpVectors(from.pos, to.pos, e);
    camera.quaternion.slerpQuaternions(from.quat, to.quat, e);
  }

  const onDown = (e) => { if (!active) return; drag = { id: e.pointerId, x: e.clientX }; try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* nada */ } };
  const onMove = (e) => { if (!drag || e.pointerId !== drag.id) return; orbit -= (e.clientX - drag.x) * 0.008; drag.x = e.clientX; t = DUR; };
  const onUp = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  function open() {
    active = true; t = 0; orbit = 0;
    from.pos.copy(camera.position); from.quat.copy(camera.quaternion);
    player.setVisible(true);
    paint(); el.hidden = false;
    document.body.classList.add('customizing');
  }
  function close() {
    if (!active) return;
    active = false; drag = null; el.hidden = true;
    document.body.classList.remove('customizing');
    onClose(profile);
  }

  return { el, profile, open, close, update, get isOpen() { return active; } };
}
