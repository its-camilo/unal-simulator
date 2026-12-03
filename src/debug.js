// Handles de consola en window.unal (desde el día uno). Sin paneles de debug en el juego.
//   unal.go(lat, lon, h?)        teletransporta la cámara (h = altura sobre el suelo, 1.7 por defecto)
//   unal.pos.set(x, y, z) / get()
//   unal.look(yaw, pitch)        radianes; yaw 0 = norte (-z), positivo gira al oeste
//   unal.snap(name, nFrames)     renderiza N frames y descarga un PNG; devuelve { name, dataURL }
//   unal.step(n)                 avanza N frames a mano (pestañas ocultas sin rAF)
//   unal.bench(n = 120)          ms/frame con sync GPU + draw calls + triángulos
//   unal.heightAt(x, z)
//   unal.layers                  { sky, hills, ground, buildings, landmarks, trees, grass } -> .visible
//   unal.time.set(hour) / live() / get()
//   unal.quality.set(name) / get()   'low' | 'medium' | 'high' | 'auto' (unal.qualityCtl.describe() = estado de Auto)
//   unal.title.pause() / spawnView()  detiene el flyover del título / pone la vista inicial (check.mjs)
import * as THREE from 'three';
import { proj, unproj } from './config.js';
import { heightAt } from './terrain.js';
import { clock } from './sky.js';
import { U } from './glsl.js';

export function installDebug(ctx, { renderFrame, applyQuality, setView }) {
  const { renderer, camera } = ctx;
  const gl = renderer.getContext();
  const px = new Uint8Array(4);
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);

  const refresh = () => {
    ctx.world.sky.update(camera, renderer.getPixelRatio());
    if (ctx.shadows) ctx.shadows.invalidate();
    return api.time.get();
  };

  const api = {
    ready: false,
    THREE, ctx, renderer, camera, U,
    get scene() { return ctx.scene; },
    get world() { return ctx.world; },
    get layers() { return ctx.world.layers; },
    get stats() { return ctx.world.stats; },
    proj, unproj, heightAt,

    go(lat, lon, h = 1.7) {
      const [x, z] = proj(lat, lon);
      camera.position.set(x, heightAt(x, z) + h, z);
      return [x, z];
    },
    pos: {
      set(x, y, z) { camera.position.set(x, y, z); return camera.position.toArray(); },
      get() { return camera.position.toArray().map((v) => +v.toFixed(2)); },
    },
    look(yaw, pitch = ctx.pitch) { setView(yaw, pitch); return [ctx.yaw, ctx.pitch]; },

    step(n = 1) { for (let i = 0; i < n; i++) renderFrame(1 / 60); sync(); return ctx.frame; },

    snap(name = 'unal', nFrames = 3) {
      for (let i = 0; i < Math.max(1, nFrames); i++) renderFrame(1 / 60);
      const dataURL = renderer.domElement.toDataURL('image/png'); // mismo tarea que el render: buffer válido
      try {
        const a = document.createElement('a');
        a.href = dataURL; a.download = name.endsWith('.png') ? name : name + '.png';
        document.body.appendChild(a); a.click(); a.remove();
      } catch (e) { /* sin descarga (headless): queda el dataURL */ }
      return { name, width: renderer.domElement.width, height: renderer.domElement.height, dataURL };
    },

    async bench(n = 120) {
      renderFrame(1 / 60); sync(); // calentar y vaciar la cola
      const t0 = performance.now();
      for (let i = 0; i < n; i++) renderFrame(1 / 60);
      sync(); // espera a la GPU
      const ms = (performance.now() - t0) / n;
      const info = renderer.info;
      const out = {
        ms: +ms.toFixed(2), calls: info.render.calls, tris: info.render.triangles,
        points: info.render.points, geometries: info.memory.geometries, textures: info.memory.textures,
        quality: ctx.quality.name, qualityMode: ctx.qualityCtl ? ctx.qualityCtl.mode : null, pixelRatio: +renderer.getPixelRatio().toFixed(2),
        size: [renderer.domElement.width, renderer.domElement.height], glError: gl.getError(),
        shadowRenders: ctx.shadows.state.renders,
      };
      console.log('[unal] bench', JSON.stringify(out));
      return out;
    },

    time: {
      set(hour) { clock.set(hour); return refresh(); },
      live() { clock.live(); return refresh(); },
      get() { const s = ctx.world.sky.state; return { hour: +s.hour.toFixed(3), key: s.name, sunAlt: +s.sunAlt.toFixed(2), sunAz: +s.sunAz.toFixed(2), forced: clock.forced, night: +U.uNight.value.toFixed(2) }; },
    },
    quality: {
      set(name) { return applyQuality(name); },
      get() { return ctx.quality; },
    },
  };
  window.unal = Object.assign(window.unal || {}, api);
  return window.unal;
}
