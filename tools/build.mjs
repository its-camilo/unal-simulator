#!/usr/bin/env node
// Build de distribución del Simulador UNAL Bogotá → dist/ (sitio estático para Vercel).
//
//   node tools/build.mjs
//
// 1. Bundlea y minifica src/main.js (con three y los vendor) y src/hud.css con esbuild; nombres con hash de
//    contenido en dist/assets/ (main-XXXX.js, main-XXXX.css).
// 2. Reescribe index.html: sin importmap, con los nombres hasheados.
// 3. Copia el paquete de datos con LAS MISMAS rutas relativas que en desarrollo:
//      data/world.json, data/models.json, data/models/*.glb (los 8 GLB se cargan en runtime),
//      vendor/GLTFLoader.js, vendor/BufferGeometryUtils.js, vendor/three-LICENSE.
// 4. Escribe dist/vercel.json con headers de caché: assets/ hasheados = 1 año immutable; datos y vendor sin
//    hash = revalidar (ETag); index.html = no-cache.
// 5. FALLA (exit 1) si labs/, tools/, runs/, stanford-ref/, src/ sin bundlear, scripts .py/.mjs, .md, .env,
//    mapas de fuente o librerías de paneles de depuración se cuelan en dist/, o si falta un archivo requerido.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIST = path.join(ROOT, 'dist');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const problems = [];
const fail = (msg) => { problems.push(msg); };
const kb = (n) => (n / 1024).toFixed(1) + ' KB';

// ---------------------------------------------------------------- 0. precondiciones
// Nada de import() por URL en runtime: el bundle no incluiría esos módulos (Fase 4: los landmarks
// procedurales se archivaron y main.js ya no tiene el bucle de import dinámico).
for (const f of ['src/main.js', 'src/landmarks/list.js']) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (/LANDMARK_MODULES|\bimport\s*\(/.test(src)) {
    console.error(`build: ${f} importa módulos por URL en runtime; no llegarían a dist/: impórtalos estáticamente.`);
    process.exit(1);
  }
}
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models.json'), 'utf8'));

// dist/ es salida generada por este script: se reconstruye entera.
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });

// ---------------------------------------------------------------- 1. bundle
const result = await esbuild.build({
  absWorkingDir: ROOT,
  entryPoints: ['src/main.js', 'src/hud.css'],
  entryNames: '[name]-[hash]',
  outdir: 'dist/assets',
  bundle: true, minify: true, format: 'esm', target: ['es2020', 'safari15'],
  alias: { three: './vendor/three.module.js' },
  legalComments: 'eof', // licencia MIT de three.js dentro del bundle
  metafile: true, logLevel: 'warning',
});
const outputs = Object.keys(result.metafile.outputs);
const jsOut = outputs.find((o) => /assets\/main-\w+\.js$/.test(o));
const cssOut = outputs.find((o) => /assets\/hud-\w+\.css$/.test(o));
if (!jsOut || !cssOut) { console.error('build: esbuild no produjo main-*.js y hud-*.css', outputs); process.exit(1); }

// Entradas del bundle: nada de labs/, tools/, runs/ ni stanford-ref/.
const FORBIDDEN_INPUT = /^(labs|tools|runs|stanford-ref|node_modules)\//;
for (const inp of Object.keys(result.metafile.inputs)) if (FORBIDDEN_INPUT.test(inp)) fail(`el bundle incluye ${inp}`);

// ---------------------------------------------------------------- 2. index.html
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const swap = (re, to, what) => { if (!re.test(html)) fail(`index.html: no encontré ${what}`); html = html.replace(re, to); };
const jsName = path.basename(jsOut), cssName = path.basename(cssOut);
swap(/<link rel="stylesheet" href="\.\/src\/hud\.css">/, `<link rel="stylesheet" href="./assets/${cssName}">`, 'el <link> de src/hud.css');
swap(/<script type="importmap">[\s\S]*?<\/script>\s*/, '', 'el importmap');
swap(/<script type="module" src="\.\/src\/main\.js"/, `<link rel="modulepreload" href="./assets/${jsName}">\n<script type="module" src="./assets/${jsName}"`, 'el <script> de src/main.js');
fs.writeFileSync(path.join(DIST, 'index.html'), html);

// ---------------------------------------------------------------- 3. paquete de datos
const copy = (from) => {
  const src = path.join(ROOT, from), dst = path.join(DIST, from);
  if (!fs.existsSync(src)) { fail(`falta ${from} en el repo`); return; }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
};
copy('data/world.json');
copy('data/models.json');
const glbs = fs.readdirSync(path.join(ROOT, 'data/models')).filter((f) => f.endsWith('.glb'));
for (const f of glbs) copy('data/models/' + f);
copy('vendor/GLTFLoader.js');
copy('vendor/BufferGeometryUtils.js');
copy('vendor/three-LICENSE');

// ---------------------------------------------------------------- 4. headers de caché (Vercel)
const vercel = {
  $schema: 'https://openapi.vercel.sh/vercel.json',
  cleanUrls: false, trailingSlash: false,
  headers: [
    { source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    { source: '/data/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' }] },
    { source: '/vendor/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' }] },
    { source: '/', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    { source: '/index.html', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    { source: '/(.*)', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    ] },
  ],
};
fs.writeFileSync(path.join(DIST, 'vercel.json'), JSON.stringify(vercel, null, 2) + '\n');

// ---------------------------------------------------------------- 5. verificaciones
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else files.push(path.relative(DIST, p).split(path.sep).join('/'));
  }
})(DIST);

// Lo que nunca debe llegar a dist/ (herramientas de desarrollo y páginas de ajuste).
const FORBIDDEN_FILE = [
  [/^(labs|tools|runs|stanford-ref|node_modules|src)\//, 'carpeta de desarrollo'],
  [/\.(py|mjs|cjs|ts|md|map|sh|blend)$/i, 'script, nota o mapa de fuente'],
  [/(^|\/)\.env/, 'archivo .env'],
  [/(^|\/)(package(-lock)?\.json|\.gitignore)$/, 'metadatos del repo'],
  [/\.html$/, 'página HTML extra (solo index.html)'],
];
for (const f of files) {
  for (const [re, why] of FORBIDDEN_FILE) {
    if (re.test(f) && !(f === 'index.html' && why.startsWith('página'))) fail(`dist/${f}: ${why}`);
  }
}
// Contenido: ninguna referencia a labs/ ni librerías de paneles de ajuste.
const FORBIDDEN_TEXT = [/["'`]\.{0,2}\/?labs\//, /lil-gui/, /dat\.gui/, /tweakpane/i, /stats\.module/];
for (const f of files.filter((x) => /\.(js|css|html)$/.test(x))) {
  const t = fs.readFileSync(path.join(DIST, f), 'utf8');
  for (const re of FORBIDDEN_TEXT) if (re.test(t)) fail(`dist/${f} contiene ${re}`);
}
// Requeridos: index, bundle, datos, los GLB del manifiesto y los vendor.
const REQUIRED = ['index.html', 'vercel.json', 'assets/' + jsName, 'assets/' + cssName, 'data/world.json', 'data/models.json',
  'vendor/GLTFLoader.js', 'vendor/BufferGeometryUtils.js', ...manifest.map((m) => m.file)];
for (const r of REQUIRED) if (!files.includes(r)) fail(`falta dist/${r}`);
if (glbs.length !== manifest.length) fail(`data/models/ tiene ${glbs.length} GLB y models.json lista ${manifest.length}`);

// ---------------------------------------------------------------- informe
let total = 0, totalGz = 0;
const rows = files.sort().map((f) => {
  const buf = fs.readFileSync(path.join(DIST, f));
  const gz = /\.(js|css|html|json)$/.test(f) ? zlib.gzipSync(buf, { level: 9 }).length : buf.length;
  total += buf.length; totalGz += gz;
  return `  ${f.padEnd(44)} ${kb(buf.length).padStart(11)}  gzip ${kb(gz).padStart(10)}`;
});
console.log('build: dist/');
console.log(rows.join('\n'));
console.log(`build: ${files.length} archivos, ${kb(total)} (${kb(totalGz)} con gzip en texto). Bundle: ${result.metafile.inputs ? Object.keys(result.metafile.inputs).length : '?'} módulos.`);
if (problems.length) {
  console.error(`build: FALLA (${problems.length}):`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('build: OK. Sin labs/ ni herramientas de desarrollo en dist/. Desplegar: vercel deploy dist --prod (ver README).');
