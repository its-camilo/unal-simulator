// Vuelo: F alterna. Volando no hay gravedad; Space sube, Shift o Ctrl bajan (en el celular: SALTAR
// sostenido sube, CORRER sostenido baja). Al apagarlo, el jugador cae con gravedad normal.
// La física vertical vive en player.js (modo 'fly'); aquí solo el estado y la traducción de controles.
export function createFly() {
  return {
    // player: createPlayer(); bike: createBike(). Devuelve el modo nuevo.
    toggle(player, bike) {
      const s = player.state;
      if (s.mode === 'fly') { s.mode = 'walk'; return s.mode; }
      if (s.mode === 'bike') bike.show(false);
      s.mode = 'fly'; s.vel.y = Math.max(s.vel.y, 3); s.onGround = false;
      return s.mode;
    },
    // Controles del frame según el modo: en vuelo Shift deja de ser correr y pasa a bajar.
    controls(mode, held, out) {
      if (mode === 'fly') {
        out.up = held.jump; out.down = held.shift || held.ctrl || held.runBtn;
        out.sprint = held.stickSprint || held.sprintLatch;
        out.jump = false;
      } else {
        out.up = out.down = false;
        out.sprint = held.shift || held.stickSprint || held.sprintLatch;
      }
      return out;
    },
  };
}
