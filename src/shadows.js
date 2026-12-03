// Mapa de sombras del sol: una cámara ortográfica sobre la zona que mira la cámara, movida en pasos de
// un texel (sin titileo), desvanecida hacia el borde (en SHADOW_FRAG). Se reutiliza mientras nada se mueva.
// Proyectan sombra los objetos con userData.castShadow (capa 1).
import * as THREE from 'three';
import { U } from './glsl.js';

export const CASTER_LAYER = 1;

export function markCasters(root) {
  root.traverse((o) => { if (o.userData && o.userData.castShadow) o.layers.enable(CASTER_LAYER); });
}

// maxSize: tope duro del lado del mapa (2048 en teléfono, quality.js); ninguna llamada lo supera.
export function createShadows(renderer, scene, { size = 2048, halfExtent = 170, every = 1, maxSize = 4096 } = {}) {
  size = Math.min(size, maxSize);
  const depthMat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depthMat.colorWrite = false;
  const cam = new THREE.OrthographicCamera(-halfExtent, halfExtent, halfExtent, -halfExtent, 1, 1400);
  cam.layers.set(CASTER_LAYER);
  const D = 700; // distancia de la cámara de sombra al centro, a lo largo del sol
  let rt = null;
  const state = { size, maxSize, halfExtent, every, enabled: true, frame: 0, renders: 0 };

  function alloc(n) {
    n = Math.min(n, maxSize);
    if (rt) { rt.depthTexture.dispose(); rt.dispose(); }
    rt = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: true, stencilBuffer: false });
    rt.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType);
    rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;
    state.size = n;
    U.uShadowMap.value = rt.depthTexture;
    U.uShadowTexel.value = 1 / n;
    U.uShadowTexelW.value = (2 * state.halfExtent) / n;
    lastKey = '';
  }

  const center = new THREE.Vector3(), fwd = new THREE.Vector3(), tmp = new THREE.Vector3();
  const right = new THREE.Vector3(), up = new THREE.Vector3();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  let lastKey = '';
  let dirty = true;

  // camera: cámara principal. Devuelve true si se re-renderizó el mapa.
  function update(camera) {
    if (!state.enabled) { U.uShadowOn.value = 0; return false; }
    U.uShadowOn.value = 1;
    state.frame++;
    const sun = U.uSunDir.value;
    // Centro: delante de la cámara, sobre el suelo.
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();
    center.copy(camera.position).addScaledVector(fwd, state.halfExtent * 0.45);
    center.y = 0;
    // Orientación fija por dirección del sol.
    const upRef = Math.abs(sun.z) < 0.9 ? tmp.set(0, 0, -1) : tmp.set(1, 0, 0);
    cam.up.copy(upRef);
    cam.position.copy(center).addScaledVector(sun, D);
    cam.lookAt(center);
    cam.updateMatrixWorld(true);
    // Paso de un texel en el plano de la luz.
    right.setFromMatrixColumn(cam.matrixWorld, 0);
    up.setFromMatrixColumn(cam.matrixWorld, 1);
    const texel = (2 * state.halfExtent) / state.size;
    const cx = center.dot(right), cy = center.dot(up);
    const sx = Math.round(cx / texel) * texel - cx, sy = Math.round(cy / texel) * texel - cy;
    cam.position.addScaledVector(right, sx).addScaledVector(up, sy);
    cam.updateMatrixWorld(true);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();

    const key = [Math.round(cam.position.x / texel), Math.round(cam.position.y / texel), Math.round(cam.position.z / texel),
      sun.x.toFixed(4), sun.y.toFixed(4), sun.z.toFixed(4)].join(',');
    if (!rt) alloc(state.size);
    const due = state.frame % state.every === 0;
    if (!dirty && (key === lastKey || !due)) return false;
    lastKey = key; dirty = false;

    U.uShadowMat.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const prevTarget = renderer.getRenderTarget();
    const prevOverride = scene.overrideMaterial;
    const prevAuto = renderer.autoClear;
    const prevBg = scene.background;
    scene.overrideMaterial = depthMat;
    scene.background = null;
    renderer.autoClear = true;
    renderer.setRenderTarget(rt);
    renderer.clear(true, true, false);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAuto;
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    state.renders++;
    return true;
  }

  return {
    camera: cam, state, update,
    invalidate() { dirty = true; },
    setSize(n) { n = Math.min(n, maxSize); if (n !== state.size || !rt) alloc(n); dirty = true; },
    setEvery(n) { state.every = Math.max(1, n | 0); },
    setEnabled(v) { state.enabled = !!v; dirty = true; },
    get target() { return rt; },
  };
}
