// Uniforms compartidos y chunk GLSL común (look.md §2 y §4).
// UN solo objeto de uniforms: todos los materiales referencian estos mismos objetos { value },
// así que cambiar la hora del día no toca ningún material.
import * as THREE from 'three';

export const U = {
  uSunDir:     { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() }, // dirección de la luz principal (sol, o luna de noche)
  uSunTint:    { value: new THREE.Color(1, 0.97, 0.92) },   // multiplicador iluminado
  uShadeMul:   { value: new THREE.Color(0.42, 0.5, 0.62) }, // multiplicador de sombra abierta (relleno del cielo)
  uBounce:     { value: new THREE.Color(0.1, 0.07, 0.04) }, // rebote cálido del suelo en muros
  uHorizon:    { value: new THREE.Color(0.7, 0.8, 0.9) },   // horizonte lejos del sol
  uHorizonSun: { value: new THREE.Color(0.9, 0.88, 0.8) },  // horizonte hacia el sol
  uFog:        { value: new THREE.Vector4(0.0002, 0.00007, 1 / 35, 0.9) }, // densidad dist., densidad altura, caída 1/m, tope
  uFogDesat:   { value: 0.18 },
  uCamPos:     { value: new THREE.Vector3() },
  uNight:      { value: 0 },                                 // 0 día .. 1 noche
  uTime:       { value: 0 },                                 // segundos (viento)
  // Cielo
  uSkyTop:     { value: new THREE.Color(0.25, 0.45, 0.8) },
  uSkyMid:     { value: new THREE.Color(0.5, 0.65, 0.85) },
  uSunColor:   { value: new THREE.Color(1, 0.9, 0.7) },
  uSunDisc:    { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() }, // dirección real del sol (disco), puede estar bajo el horizonte
  uMoonDir:    { value: new THREE.Vector3(-0.3, 0.8, -0.5).normalize() },
  // Ventanas de noche
  uWindowGlow: { value: new THREE.Color(1.0, 0.62, 0.3) },
  // Ruido pintado (sin sin() en shaders): retícula de valores 64x64, se lee con texelFetch.
  uNoise:      { value: null },
  // Sombras (shadows.js)
  uShadowMap:  { value: null },
  uShadowMat:  { value: new THREE.Matrix4() },
  uShadowOn:   { value: 0 },
  uShadowTexel:{ value: 1 / 4096 },   // texel en UV (PCF)
  uShadowTexelW:{ value: 0.1 },       // texel en metros (desplazamiento por normal)
};

// Retícula de ruido de valores (64x64, R8) para hashes en shaders: texelFetch(uNoise, ivec2(i & 63, j & 63)).
export function makeNoiseTexture(seed = 1234) {
  const N = 64;
  const data = new Uint8Array(N * N);
  let a = seed >>> 0;
  for (let i = 0; i < data.length; i++) {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    data[i] = ((t ^ (t >>> 14)) >>> 0) & 255;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  U.uNoise.value = tex;
  return tex;
}

// Declaraciones + funciones comunes. Se antepone a cada fragment shader.
export const COMMON = /* glsl */`
uniform vec3  uSunDir;
uniform vec3  uSunTint;
uniform vec3  uShadeMul;
uniform vec3  uBounce;
uniform vec3  uHorizon;
uniform vec3  uHorizonSun;
uniform vec4  uFog;
uniform float uFogDesat;
uniform vec3  uCamPos;
uniform float uNight;
uniform float uTime;
uniform sampler2D uNoise;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// Hash por celda entera, leído de la retícula pintada (0..1).
float cellNoise(ivec2 p) { return texelFetch(uNoise, p & 63, 0).r; }

// Dos tonos: iluminado o en sombra, terminador apretado; la sombra conserva el tono del material.
// shadow: 0 = sombra proyectada, 1 = iluminado.
vec3 twoTone(vec3 albedo, vec3 n, float shadow) {
  float ndl  = dot(n, uSunDir);
  float lit  = smoothstep(-0.04, 0.10, ndl) * shadow;
  float wall = 1.0 - abs(n.y);
  vec3 sunC  = albedo * uSunTint;
  // Cara de espaldas al sol: ve cielo abierto y suelo soleado -> más clara que la sombra proyectada.
  vec3 formC = albedo * mix(uShadeMul, vec3(0.80, 0.80, 0.86), 0.55) + albedo * uBounce * wall;
  vec3 castC = albedo * uShadeMul + albedo * uBounce * wall * 0.5;
  vec3 shade = ndl < 0.0 ? formC : castC;
  // La sombra nunca pasa de ~60 % de la luminancia iluminada mientras domina el sol.
  float capV = 0.6 * luma(sunC) / max(luma(shade), 1e-4);
  shade *= mix(1.0, min(1.0, capV), 1.0 - uNight);
  // Relleno nocturno: luz de la ciudad y de la luna sobre las caras en sombra. Cero de día (uNight = 0).
  shade += albedo * vec3(0.10, 0.11, 0.16) * uNight;
  // Dos caras de una caja difieren un poco al girar respecto al sol.
  sunC *= mix(1.0, mix(0.84, 1.0, clamp(ndl, 0.0, 1.0)), wall);
  return mix(shade, sunC, lit);
}

vec3 horizonColor(vec3 dir) {
  vec2 a = dir.xz; vec2 b = uSunDir.xz;
  float la = length(a), lb = length(b);
  float c = (la > 1e-4 && lb > 1e-4) ? dot(a / la, b / lb) : 0.0;
  float toSun = pow(max(c, 0.0), 4.0);
  return mix(uHorizon, uHorizonSun, toSun);
}

// Niebla de distancia exponencial + niebla de altura analítica, con tope y leve desaturación.
vec3 applyFog(vec3 col, vec3 worldPos) {
  vec3  v = worldPos - uCamPos;
  float d = max(length(v), 1e-3);
  float fd = 1.0 - exp(-uFog.x * d);
  float k  = uFog.z;
  float dy = v.y;
  float e0 = exp(-k * uCamPos.y);
  float hInt = abs(dy) > 0.01 ? (e0 - exp(-k * worldPos.y)) / (k * dy) * d : e0 * d;
  float fh = 1.0 - exp(-uFog.y * max(hInt, 0.0));
  float f  = min(1.0 - (1.0 - fd) * (1.0 - fh), uFog.w);
  vec3 grey = vec3(dot(col, vec3(0.299, 0.587, 0.114)));
  col = mix(col, grey, uFogDesat * f);
  return mix(col, horizonColor(v / d), f);
}
`;

// Muestreo del mapa de sombras (shadows.js). vShadow = uShadowMat * posición de mundo (en el vertex shader).
export const SHADOW_FRAG = /* glsl */`
uniform sampler2D uShadowMap;
uniform float uShadowOn;
uniform float uShadowTexel;
varying vec4 vShadow;
float shadowAt(float bias) {
  if (uShadowOn < 0.5) return 1.0;
  vec3 s = vShadow.xyz / vShadow.w;
  if (s.x <= 0.0 || s.x >= 1.0 || s.y <= 0.0 || s.y >= 1.0 || s.z >= 1.0) return 1.0;
  float z = s.z - bias;
  float t = uShadowTexel;
  // PCF de 4 muestras (bordes nítidos pero sin escalones).
  float sum = 0.0;
  sum += step(z, texture(uShadowMap, s.xy + vec2(-0.5, -0.5) * t).r);
  sum += step(z, texture(uShadowMap, s.xy + vec2( 0.5, -0.5) * t).r);
  sum += step(z, texture(uShadowMap, s.xy + vec2(-0.5,  0.5) * t).r);
  sum += step(z, texture(uShadowMap, s.xy + vec2( 0.5,  0.5) * t).r);
  float sh = sum * 0.25;
  // Se desvanece hacia el borde del mapa para que no haya un corte visible.
  vec2 e = min(s.xy, 1.0 - s.xy);
  float fade = smoothstep(0.0, 0.08, min(e.x, e.y));
  return mix(1.0, sh, fade);
}
`;

export const SHADOW_VERT = /* glsl */`
uniform mat4 uShadowMat;
uniform float uShadowTexelW;
varying vec4 vShadow;
// Desplazamiento por la normal (unos texeles) contra el acné de sombra.
vec4 shadowCoord(vec3 wp, vec3 n) { return uShadowMat * vec4(wp + n * (0.03 + 1.5 * uShadowTexelW), 1.0); }
`;

// Cierre estándar de cada fragment shader: tone mapping (ACES del renderer) y espacio de color de salida.
export const OUTPUT = /* glsl */`
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

// Pasa los uniforms compartidos más los propios a un ShaderMaterial.
export function withShared(own = {}) {
  return Object.assign({}, U, own);
}
