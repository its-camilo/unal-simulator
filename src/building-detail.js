// Modo de edificios (Ajustes > Edificios): 'solid' = un color plano por edificio (por defecto);
// 'detailed' = materiales por rol de los GLB y fachada procedural completa (ventanas, molduras, vidrio).
// Se guarda como `buildingDetail` dentro de localStorage['unal.settings'] (settings.js).
//
// Un único uniform compartido: lo leen el ShaderMaterial de los GLB (landmarks/loader.js) y el de la
// fachada procedural (buildings.js). Cambiarlo aplica en vivo a TODOS los edificios a la vez, sin
// reconstruir geometría.
export const BUILDING_MODES = ['solid', 'detailed'];
export const DEFAULT_BUILDING_DETAIL = 'solid';

// 0 = color sólido, 1 = con detalle.
export const DETAIL_UNIFORMS = { uBldDetail: { value: 0 } };

export function setBuildingDetail(mode) {
  DETAIL_UNIFORMS.uBldDetail.value = mode === 'detailed' ? 1 : 0;
}
