// Rig de cámara: tercera persona al hombro (~4.5 m), o primera persona (V).
//   - Mirar: mouse (pointer lock) o arrastre táctil; el pitch se limita.
//   - FOV vertical 55° (75° en vertical/portrait), se abre un poco al correr.
//   - Se acerca cuando un muro (huellas del colisionador) o el terreno tapan al jugador: entra rápido,
//     sale despacio. En bici la cámara va más lejos; volando, un poco más.
//   - Zoom: rueda del mouse o pellizco (factor 0.45..2.2 sobre la distancia base).
// Sin asignaciones por frame.
import * as THREE from 'three';
import { CAMERA } from './config.js';
import { heightAt } from './terrain.js';

const DIST = { walk: 4.5, bike: 6.5, fly: 7.5 };
const SHOULDER = 0.45, PIVOT_Y = 1.55, EYE_Y = 1.64;
const SENS = 0.0023;

export function createCameraRig(camera, { collider, yaw = 0, pitch = -0.12 } = {}) {
  // sens: multiplicador de sensibilidad (Ajustes, 0.3..2.5); invertY: invierte el eje vertical (mouse y táctil).
  const st = { yaw, pitch, first: false, dist: DIST.walk, zoom: 1, fov: CAMERA.fovDeg, free: false, sens: 1, invertY: false };
  const pivot = new THREE.Vector3(), dir = new THREE.Vector3(), want = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function baseFov() { return innerHeight > innerWidth ? 75 : CAMERA.fovDeg; }

  // look: { dx, dy, zoom } de input.js (counts de mouse). player: createPlayer().
  function update(dt, look, player) {
    const k = SENS * st.sens;
    st.yaw -= look.dx * k;
    st.pitch = Math.max(-1.35, Math.min(1.2, st.pitch - (st.invertY ? -look.dy : look.dy) * k));
    st.zoom = Math.max(0.45, Math.min(2.2, look.zoom));
    look.zoom = st.zoom;
    if (st.free) return; // depuración: unal.pos.set / unal.look controlan la cámara a mano
    const s = player.state;

    // FOV: base (portrait abre) + un poco al correr/ir rápido.
    const fast = s.sprinting ? (s.mode === 'fly' ? 10 : 7) : 0;
    const target = baseFov() + fast;
    st.fov += (target - st.fov) * Math.min(1, dt * 4);
    if (Math.abs(camera.fov - st.fov) > 0.01) { camera.fov = st.fov; camera.updateProjectionMatrix(); }

    euler.set(st.pitch, st.yaw, 0);
    camera.quaternion.setFromEuler(euler);
    // dir = adelante de la cámara.
    dir.set(0, 0, -1).applyQuaternion(camera.quaternion);

    if (st.first) {
      const eye = s.mode === 'bike' ? EYE_Y + 0.12 : EYE_Y;
      camera.position.set(s.pos.x, s.pos.y + eye, s.pos.z).addScaledVector(dir, 0.12);
      player.setVisible(false);
      return;
    }
    player.setVisible(true);

    // Pivote al hombro: sobre la cabeza y algo a la derecha de la cámara.
    const sy = Math.sin(st.yaw), cy = Math.cos(st.yaw);
    pivot.set(s.pos.x + cy * SHOULDER, s.pos.y + PIVOT_Y + (s.mode === 'bike' ? 0.15 : 0), s.pos.z - sy * SHOULDER);
    const base = DIST[s.mode] || DIST.walk;
    const full = base * st.zoom;
    want.copy(pivot).addScaledVector(dir, -full);
    // Muros: fracción libre del segmento pivote -> cámara, con margen.
    let f = collider.segmentFree(pivot.x, pivot.y, pivot.z, want.x, want.y, want.z);
    let d = Math.max(0.6, full * f - 0.35);
    // Terreno: la cámara no baja del suelo.
    want.copy(pivot).addScaledVector(dir, -d);
    const gy = heightAt(want.x, want.z) + 0.35;
    if (want.y < gy) {
      // acercar hasta que quede sobre el suelo (pitch muy bajo mirando hacia arriba)
      const k = Math.max(0.15, (pivot.y - gy) / Math.max(1e-3, pivot.y - want.y));
      d = Math.max(0.6, d * Math.min(1, k));
    }
    // Entrar rápido, salir despacio.
    st.dist += (d - st.dist) * Math.min(1, dt * (d < st.dist ? 18 : 3));
    if (st.dist > d) st.dist = Math.min(st.dist, d + 0.05);
    camera.position.copy(pivot).addScaledVector(dir, -st.dist);
    const g2 = heightAt(camera.position.x, camera.position.z) + 0.25;
    if (camera.position.y < g2) camera.position.y = g2;
  }

  return {
    state: st, update,
    toggleView() { st.first = !st.first; return st.first; },
    setView(y, p) { st.yaw = y; st.pitch = p; },
    snapDistance() { st.dist = (DIST.walk) * st.zoom; },
  };
}
