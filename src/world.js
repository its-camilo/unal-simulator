// Ensambla la escena: carga world.json (con progreso), construye cielo, terreno/suelo, edificios,
// landmarks registrados, árboles e hierba. Expone `layers` para perfilar desde la consola.
import * as THREE from 'three';
import { U, COMMON, SHADOW_VERT, SHADOW_FRAG, OUTPUT, makeNoiseTexture } from './glsl.js';
import { WORLD_URL, BOUNDS } from './config.js';
import { setTerrain, heightAt, padFor } from './terrain.js';
import { createSky } from './sky.js';
import { createGround, buildClassGrid } from './ground.js';
import { createBuildings, pointInRing, footprintRings } from './buildings.js';
import { createTrees, createGrass } from './trees.js';
import { LANDMARKS, replacedKeys } from './landmarks/registry.js';
import { LANDMARK_GLBS, startGLBClock } from './landmarks/list.js';
import { markCasters } from './shadows.js';
import { createExterior } from './exterior.js';

const nextFrame = () => new Promise((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

// fetch con progreso por bytes y reintentos. onProgress(0..1).
export async function fetchJSON(url, onProgress = () => {}, retries = 3) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status} al cargar ${url}`);
      const total = Number(res.headers.get('Content-Length')) || 0;
      if (!res.body || !total) { const j = await res.json(); onProgress(1); return j; }
      const reader = res.body.getReader();
      const chunks = []; let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); got += value.length;
        onProgress(Math.min(1, got / total));
      }
      const buf = new Uint8Array(got);
      let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
      return JSON.parse(new TextDecoder().decode(buf));
    } catch (e) {
      lastErr = e;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
    }
  }
  throw lastErr;
}

// opts: { renderer, onProgress(fraction, label), quality: { detail, groundSize } }
export async function buildWorld({ renderer, onProgress = () => {}, quality = {} } = {}) {
  const detail = quality.detail ?? 1;
  const say = (f, label) => onProgress(f, label);

  say(0, 'Descargando mapa del campus');
  const data = await fetchJSON(WORLD_URL, (f) => say(0.7 * f, 'Descargando mapa del campus'));

  // Los límites de config.js deben ser los del paquete de datos.
  const b = data.meta.bounds;
  const dx = Math.abs(b.minX / 10 - BOUNDS.minX) + Math.abs(b.maxX / 10 - BOUNDS.maxX) + Math.abs(b.minZ / 10 - BOUNDS.minZ) + Math.abs(b.maxZ / 10 - BOUNDS.maxZ);
  if (dx > 0.5) console.warn('[unal] BOUNDS de config.js no coinciden con world.json', b);
  setTerrain(data.terrain);
  makeNoiseTexture();

  const scene = new THREE.Scene();
  const campus = data.meta.campusPolygon.map(([x, z]) => [x / 10, z / 10]);
  const inCampus = (x, z) => pointInRing(x, z, campus);

  say(0.72, 'Cielo y Cerros Orientales');
  const sky = createSky();
  scene.add(sky.group);
  scene.add(sky.hills);
  await nextFrame();

  say(0.75, 'Pintando el suelo');
  const classGrid = buildClassGrid(data);
  const ground = createGround(data, renderer, { size: quality.groundSize ?? 2048 });
  scene.add(ground.mesh);
  await nextFrame();

  // Modelos Blender (GLB): cada uno con tope de 10 s (loader.js); los que fallan quedan como extrusión.
  say(0.8, 'Cargando modelos 3D');
  let glb = [];
  try { startGLBClock(); glb = await LANDMARK_GLBS; } catch (e) { console.warn('[unal] carga de GLB falló', e); }

  say(0.82, 'Levantando edificios');
  const replaced = replacedKeys();
  const buildings = createBuildings(data, { replaced, inCampus });
  scene.add(buildings.group);
  await nextFrame();

  const landmarks = new THREE.Group();
  landmarks.name = 'landmarks';
  for (const l of LANDMARKS) {
    const fp = data.buildings.find((q) => (l.osmId && q.id === l.osmId) || (l.code && q.code === l.code));
    try {
      const obj = l.build({ THREE, U, COMMON, SHADOW_VERT, SHADOW_FRAG, OUTPUT, heightAt, padFor, world: data,
        footprint: fp ? { ...fp, rings: footprintRings(fp) } : null });
      if (obj) { obj.name = obj.name || ('landmark ' + (l.code || l.osmId)); landmarks.add(obj); }
    } catch (e) {
      console.error('[unal] landmark falló', l.code || l.osmId, e);
    }
  }
  scene.add(landmarks);
  // Paisaje fuera del muro (estación TransMilenio). Sin colisión ni nombre en el juego.
  const exterior = createExterior(data);
  scene.add(exterior.group);

  say(0.9, 'Plantando árboles');
  const trees = createTrees(data, classGrid, { detail });
  scene.add(trees.group);
  const grass = createGrass(classGrid, ground.uniforms, { detail });
  scene.add(grass.mesh);
  await nextFrame();

  markCasters(scene);
  say(0.96, 'Preparando la primera vista');

  const layers = {
    sky: sky.group, hills: sky.hills, ground: ground.mesh, buildings: buildings.group,
    landmarks, trees: trees.group, grass: grass.mesh,
  };

  // Huellas para colisión 2D (Fase 2b) y mapa: todas las de world.json, en metros.
  const footprints = buildings.info;

  function update(camera, pixelRatio) {
    U.uCamPos.value.copy(camera.position);
    sky.update(camera, pixelRatio);
    trees.relod(camera.position);
    grass.update(camera.position);
  }

  function setDetail(d) { trees.setDetail(d); grass.setDetail(d); }

  return {
    scene, data, layers, sky, ground, buildings, trees, grass, landmarks, classGrid, footprints, inCampus,
    update, setDetail,
    stats: {
      buildings: data.buildings.length,
      extruded: buildings.info.filter((i) => !i.replaced).length,
      replacedByLandmarks: buildings.info.filter((i) => i.replaced).length,
      buildingChunks: buildings.chunkCount,
      buildingTris: buildings.tris,
      trees: trees.count, treeKinds: trees.counts,
      styleWhite: buildings.info.filter((i) => i.styleStatus === 'no-photo-white').length,
      stylePhoto: buildings.info.filter((i) => i.styleStatus === 'photo').length,
      glb,
    },
  };
}
