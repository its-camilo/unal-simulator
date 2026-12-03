// Bicicleta: el segundo verbo. E monta/desmonta (aparece bajo el jugador, sin estacionamiento).
// Más rápida que correr, gira con radio (player.js), cámara más lejos (camera.js).
// Modelo low-poly propio: dos ruedas, cuadro, manubrio, sillín. Ruedas y bielas giran por distancia.
import * as THREE from 'three';
import { part, merge } from './player.js';

const COL = { frame: '#2f6f3a', tire: '#1c1c1e', rim: '#b9bcbf', seat: '#26262a', bar: '#3a3d42' };
const R = 0.34; // radio de rueda (m)

export function createBike(mat) {
  const group = new THREE.Group(); group.name = 'bike'; group.visible = false;
  const wheelGeo = merge([
    part(new THREE.TorusGeometry(R, 0.035, 5, 16), COL.tire, { ry: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 6), COL.rim, { rz: Math.PI / 2 }),
    part(new THREE.BoxGeometry(0.012, R * 1.9, 0.012), COL.rim),
    part(new THREE.BoxGeometry(0.012, 0.012, R * 1.9), COL.rim),
  ]);
  const wheel = (z) => { const m = new THREE.Mesh(wheelGeo, mat); m.position.set(0, R, z); group.add(m); return m; };
  // La bici mira a -z (adelante), como el avatar.
  const front = wheel(-0.52), rear = wheel(0.52);
  const bar = (len, x, y, z, rx, hex = COL.frame, t = 0.035) => part(new THREE.BoxGeometry(t, len, t), hex, { x, y, z, rx });
  const frame = new THREE.Mesh(merge([
    bar(0.62, 0, 0.62, 0.1, -0.35),          // tubo del sillín
    bar(0.66, 0, 0.78, -0.2, Math.PI / 2 - 0.1), // tubo superior
    bar(0.72, 0, 0.55, -0.2, 0.95),           // tubo diagonal
    bar(0.56, 0, 0.36, 0.3, Math.PI / 2),     // vainas
    bar(0.5, 0, 0.62, -0.5, 0.25),            // horquilla
    bar(0.42, 0, 0.98, -0.56, Math.PI / 2, COL.bar),
    part(new THREE.BoxGeometry(0.5, 0.03, 0.03), COL.bar, { y: 0.98, z: -0.6 }), // manubrio
    part(new THREE.BoxGeometry(0.14, 0.05, 0.26), COL.seat, { y: 0.93, z: 0.18 }), // sillín
  ]), mat);
  group.add(frame);
  const crank = new THREE.Mesh(merge([
    part(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 10), COL.rim, { rz: Math.PI / 2 }),
    part(new THREE.BoxGeometry(0.02, 0.32, 0.03), COL.bar),
  ]), mat);
  crank.position.set(0, 0.36, 0.02); group.add(crank);
  group.traverse((o) => { if (o.isMesh) { o.userData.castShadow = true; o.frustumCulled = false; } });

  return {
    group,
    get visible() { return group.visible; },
    show(v) { group.visible = v; },
    // s: estado del jugador. La bici cuelga del root (rumbo); se inclina con el cuerpo.
    update(s, dt) {
      if (!group.visible) return;
      const a = s.wheel / R;
      front.rotation.x = rear.rotation.x = -a;
      crank.rotation.x = -s.wheel / 0.9;
      group.rotation.z = s.lean * 0.8;
    },
  };
}
