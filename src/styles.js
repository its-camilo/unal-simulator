// Tabla de estilos de fachada por edificio (look.md §8, DESIGN.md §2).
import { BY_CODE_PHOTOS } from './by-code.js';
//
// REGLA DE CAMILO (2026-12-02 10:00 y 10:24): sin foto, el color por defecto es BLANCO.
// Los ARCHETYPES solo aportan ESTRUCTURA (forma de techo, tipo de ventana, pisos, planta baja,
// zócalo/cornisa) — NUNCA color inventado. El color blanco por defecto vive en WHITE y se aplica a
// todos los edificios sin foto (styleStatus 'no-photo-white'). Los colores reales por edificio llegan
// desde las fichas de `runs/refs/*.md` en BY_CODE y se aplican por `code` (styleStatus 'photo').
// El ladrillo rojo solo aparece cuando la foto real del edificio lo confirma (p. ej. 310, 413).
//
// Campos:
//   wall, roof, trim, glass : hex sRGB (muro, techo, molduras/zócalo/alero, vidrio)
//   roofShape   : 'flat' (techo plano con parapeto) | 'flat-open' (sin parapeto) | 'canopy' (cubierta sin muros)
//                 | 'hip' (a cuatro aguas) | 'gable' (a dos aguas); muros hasta el alero, cumbrera encima
//   pitch, rise : pendiente de 'hip'/'gable' en grados (22 por defecto, cumbrera hasta 4,5 m) o flecha fija en m
//   floors, h   : solo desde la foto (by-code.js): pisos y altura al alero/remate; sin ellos manda world.json
//   parapet     : alto del parapeto (m)
//   floorH      : alto de piso (m)
//   bay         : ancho de vano (m) entre ejes de ventanas
//   window      : 'punched' (ventanas sueltas) | 'ribbon' (franja corrida) | 'tall' (vertical, estrecha) | 'curtain' (muro cortina) | 'none'
//   winW, winH  : fracción del vano / del piso ocupada por la ventana
//   ground      : planta baja: 'same' | 'glazed' (vidriada, más alta) | 'solid' (ciega)
//   plinth      : alto del zócalo (m)
//   cornice     : alto de la banda de alero/cornisa bajo el parapeto (m)

// Color por defecto SIN foto: muro blanco roto, techo gris claro, molduras blanco cálido, vidrio
// gris neutro (el vidrio no es "color inventado": es acristalamiento genérico oscuro). Regla de Camilo.
export const WHITE = { wall: '#f2efe9', roof: '#caccc6', trim: '#e4e0d6', glass: '#39414a' };

// Arquetipos: SOLO estructura. Sus campos de color se ignoran (styleFor fuerza WHITE si no hay foto);
// se dejan iguales a WHITE para que, si algo los lee directo, no inventen ladrillo.
export const ARCHETYPES = {
  // Edificios de la sede: techo plano con parapeto, ventanas sueltas, zócalo.
  campus: {
    ...WHITE,
    roofShape: 'flat', parapet: 0.9, floorH: 3.4, bay: 3.2,
    window: 'punched', winW: 0.55, winH: 0.5, ground: 'same', plinth: 0.6, cornice: 0.5,
  },
  // Vivienda del barrio: ventanas pequeñas, techo plano bajo.
  residential: {
    ...WHITE,
    roofShape: 'flat', parapet: 0.6, floorH: 2.8, bay: 3.0,
    window: 'punched', winW: 0.42, winH: 0.45, ground: 'same', plinth: 0.4, cornice: 0.25,
  },
  // Comercio / oficinas: planta baja vidriada, franja corrida.
  commercial: {
    ...WHITE,
    roofShape: 'flat', parapet: 0.8, floorH: 3.2, bay: 3.6,
    window: 'ribbon', winW: 1.0, winH: 0.45, ground: 'glazed', plinth: 0.3, cornice: 0.4,
  },
  // Invernaderos: casi todo vidrio.
  greenhouse: {
    ...WHITE, glass: '#5c6b6a',
    roofShape: 'flat-open', parapet: 0, floorH: 5, bay: 2.0,
    window: 'curtain', winW: 0.9, winH: 0.9, ground: 'same', plinth: 0.4, cornice: 0.15,
  },
  // Graderías / estadio: concreto ciego.
  stadium: {
    ...WHITE,
    roofShape: 'flat-open', parapet: 0, floorH: 3.6, bay: 5.0,
    window: 'none', winW: 0, winH: 0, ground: 'solid', plinth: 0.5, cornice: 0.6,
  },
  // Cubiertas (building=roof): losa sobre el suelo, sin muros.
  canopy: {
    ...WHITE,
    roofShape: 'canopy', parapet: 0, floorH: 4, bay: 4,
    window: 'none', winW: 0, winH: 0, ground: 'solid', plinth: 0, cornice: 0.4,
  },
};

// Estilos por código oficial desde las fichas de fotos reales de `runs/refs/*.md`.
// Solo COLOR y aberturas confirmados por las fotos; la estructura la pone el arquetipo salvo override.
// Estos ocho edificios con ficha dejan de ser blancos y toman su color real (styleStatus 'photo').
// Los 8 landmarks son GLB desde la Fase 3; esta extrusión con su color real queda de respaldo.
const LANDMARK_PHOTOS = {
  // 102 Biblioteca Central: muros BLANCOS, cubierta inclinada gris-azulada (bloques de vidrio).
  '102': { photo: 'runs/refs/biblioteca-central.md', wall: '#f1eee7', roof: '#9aa6ad', glass: '#36424a', ground: 'glazed' },
  // 103 Polideportivo: paneles de concreto blanco/gris claro, cubiertas MUY oscuras, zócalo de ladrillo.
  '103': { photo: 'runs/refs/polideportivo.md', wall: '#dcdcd6', roof: '#34392f', trim: '#9c4a36', glass: '#2b3136', ground: 'glazed' },
  // 104 León de Greiff: caja BLANCA ciega, cubierta terracota (solo aérea), planta baja de vidrio oscuro.
  '104': { photo: 'runs/refs/leon-de-greiff.md', wall: '#f1eee7', roof: '#9c5b43', glass: '#23282d', ground: 'glazed' },
  // 310 Economía: LADRILLO naranja-rojizo (confirmado por foto), antepechos de concreto gris, vidrio casi negro.
  '310': { photo: 'runs/refs/economia-310.md', wall: '#b4653f', roof: '#8d8a84', trim: '#9b978e', glass: '#1b1e22' },
  // 317 Museo de Arte: volúmenes BLANCOS modernistas, techo plano/inclinado gris, ventana alta oscura.
  '317': { photo: 'runs/refs/museo-de-arte.md', wall: '#eeeae1', roof: '#c4c0b4', glass: '#2d343a' },
  // 401 Ingeniería: modernista BLANCO, vidrio azul-grisáceo, celosía, techo plano.
  '401': { photo: 'runs/refs/ingenieria-401.md', wall: '#f0ede6', roof: '#c6c2b6', glass: '#6f8794', ground: 'glazed' },
  // 413 Observatorio: LADRILLO naranja-rojizo de una planta, losa gris, marcos blancos.
  '413': { photo: 'runs/refs/observatorio-413.md', wall: '#b05f3c', roof: '#9a9a95', trim: '#ece9e1', glass: '#2a2f33' },
  // 761 Concha Acústica: muros blancos/gris claro, concreto, bóveda de madera.
  '761': { photo: 'runs/refs/concha-acustica.md', wall: '#e8e5de', roof: '#7a6246', glass: '#2c3236', ground: 'glazed' },
};

// Fase 4: + los 57 códigos con foto de las tandas 3b/3c (src/by-code.js, generado desde
// runs/refs/oficiales/batch-*-styles.json). Hoy todos tienen GLB, así que esto es el respaldo si el GLB
// no carga. Los códigos SIN FOTO no están: siguen en blanco por defecto.
export const BY_CODE = { ...BY_CODE_PHOTOS, ...LANDMARK_PHOTOS };

const TYPE_TO_ARCH = {
  university: 'campus', college: 'campus', school: 'campus', public: 'campus', kindergarten: 'campus',
  church: 'campus', office: 'commercial', commercial: 'commercial', retail: 'commercial',
  house: 'residential', apartments: 'residential', residential: 'residential', detached: 'residential',
  greenhouse: 'greenhouse', stadium: 'stadium', roof: 'canopy', warehouse: 'commercial',
};

// Devuelve { archetype, style, styleStatus } para un edificio de world.json.
// inCampus: el centroide cae dentro del polígono de campus (para los building=yes).
//   'photo'          : color real tomado de la ficha de fotos (BY_CODE).
//   'no-photo-white' : sin foto -> muro BLANCO por defecto (regla de Camilo), estructura del arquetipo.
export function styleFor(b, inCampus) {
  let arch = TYPE_TO_ARCH[b.type];
  if (!arch) arch = (b.code || inCampus) ? 'campus' : 'residential';
  const base = ARCHETYPES[arch];
  const photo = b.code && BY_CODE[b.code];
  if (photo) {
    // Estructura del arquetipo + color/aberturas reales de la foto.
    return { archetype: arch, style: { ...base, ...photo }, styleStatus: 'photo' };
  }
  // Sin foto: estructura del arquetipo, color BLANCO por defecto.
  return { archetype: arch, style: { ...base, ...WHITE, glass: base.glass }, styleStatus: 'no-photo-white' };
}

const WINDOW_KIND = { none: 0, punched: 1, ribbon: 2, tall: 3, curtain: 4 };
const GROUND_KIND = { same: 0, glazed: 1, solid: 2 };
export function windowKind(s) { return WINDOW_KIND[s.window] ?? 1; }
export function groundKind(s) { return GROUND_KIND[s.ground] ?? 0; }
