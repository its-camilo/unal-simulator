// Paisaje exterior (rev1b): estación TransMilenio "Universidad Nacional" FUERA del muro del campus.
// Solo es visual: no tiene colisión y el jugador no puede llegar (muro en player.js).
import * as THREE from 'three';
import { part, merge, createToonMaterial } from './player.js';
import { heightAt } from './terrain.js';

export function createExterior(world) {
  const group = new THREE.Group();
  group.name = 'exterior';
  const t = world.transmilenio;
  if (!t) return { group };
  const cx = t.c[0] / 10, cz = t.c[1] / 10;
  // Estación de bus: andén largo, cubierta a 4,6 m sobre postes, franja roja. Eje X (aprox., sin medir el corredor).
  const parts = [
    part(new THREE.BoxGeometry(40, 0.35, 7), '#9aa0a6', { y: 0.175 }),
    part(new THREE.BoxGeometry(42, 0.25, 9), '#cfd3d6', { y: 4.6 }),
    part(new THREE.BoxGeometry(42, 0.5, 0.3), '#c8102e', { y: 4.2, z: 4.5 }),
  ];
  for (const x of [-18, -6, 6, 18]) for (const z of [-3, 3]) {
    parts.push(part(new THREE.BoxGeometry(0.3, 4.4, 0.3), '#5b6268', { x, y: 2.2, z }));
  }
  const mesh = new THREE.Mesh(merge(parts), createToonMaterial());
  mesh.name = 'transmilenio';
  mesh.position.set(cx, heightAt(cx, cz), cz);
  group.add(mesh);
  return { group };
}
