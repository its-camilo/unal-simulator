// Landmarks del juego: todos vienen de Blender (GLB, ver loader.js y data/models.json).
// Los viejos módulos procedurales Three.js (Fase 3) se archivaron en la Fase 4 en
// runs/archive-landmarks-js/ (ya no se importaban: la lista estaba vacía; el de 413 fallaba).
import { loadLandmarkGLBs } from './loader.js';

// Fase 3-GLB: la carga del manifiesto arranca al importar este módulo (en paralelo con world.json).
// world.js la espera antes de levantar los edificios, para que replacedKeys() ya incluya los GLB.
// El tope de 10 s por GLB corre desde startGLBClock() (cuando world.js empieza a esperar).
export const GLB_MANIFEST_URL = './data/models.json';
let startClock;
const clock = new Promise((r) => { startClock = r; });
export function startGLBClock() { startClock(); }
export const LANDMARK_GLBS = loadLandmarkGLBs(GLB_MANIFEST_URL, { startClock: clock });
