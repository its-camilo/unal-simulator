#!/usr/bin/env node
// Check headless del Simulador UNAL Bogotá (puppeteer-core + el Chromium en caché de Playwright).
//
//   node tools/check.mjs [--shot nombre] [--pos x,z] [--look yaw,pitch] [--hour H]
//                        [--width W --height H] [--dpr N] [--frames N] [--quality low|medium|high|auto]
//                        [--dist] [--title] [--timeout s]
//
// 1. Levanta tools/serve.py (la raíz del repo, o dist/ con --dist) en un puerto libre.
// 2. Abre la página en Chromium headless con WebGL por SwiftShader (--use-angle=swiftshader
//    --enable-unsafe-swiftshader), calidad fija (?quality=high por defecto, para que Auto no la mueva).
// 3. Espera window.unal.ready (o un error en la pantalla de carga), detiene el flyover del título y pone la
//    vista inicial (SPAWN de config.js) o la de --pos/--look; --hour fija la hora del cielo.
// 4. Verifica renderer.getContext().getError() === 0, toma screenshot (runs/check/<nombre>.png), corre
//    unal.bench(N) (60 por defecto) y reporta ms/frame, draw calls y triángulos (runs/check/<nombre>.json).
// Sale con código != 0 si hay errores de consola, de página, peticiones fallidas, getError != 0 o si el
// mundo no llegó a estar listo.
//
// Ojo: con SwiftShader la GPU es la CPU; los ms/frame de aquí NO son los de una GPU real (sirven para
// comparar antes/después en la misma máquina). Draw calls y triángulos sí son los reales.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'runs', 'check');

// ---------------------------------------------------------------- argumentos
function parseArgs(argv) {
  const o = { shot: 'spawn', width: 1280, height: 720, dpr: 1, frames: 60, quality: 'high', dist: false, title: false, timeout: 900 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => { const v = argv[++i]; if (v === undefined) die(`falta el valor de ${a}`); return v; };
    const pair = (v) => { const p = v.split(',').map(Number); if (p.length !== 2 || p.some((n) => !Number.isFinite(n))) die(`${a} espera dos números: x,z`); return p; };
    switch (a) {
      case '--shot': o.shot = next().replace(/[^\w.-]/g, '_').replace(/\.png$/i, ''); break;
      case '--pos': o.pos = pair(next()); break;
      case '--look': o.look = pair(next()); break;
      case '--hour': o.hour = Number(next()); if (!(o.hour >= 0 && o.hour < 24)) die('--hour va de 0 a 24'); break;
      case '--width': o.width = Math.max(320, Number(next()) | 0); break;
      case '--height': o.height = Math.max(240, Number(next()) | 0); break;
      case '--dpr': o.dpr = Math.max(0.5, Math.min(3, Number(next()) || 1)); break;
      case '--frames': o.frames = Math.max(1, Number(next()) | 0); break;
      case '--quality': o.quality = next(); if (!['low', 'medium', 'high', 'auto'].includes(o.quality)) die('--quality: low|medium|high|auto'); break;
      case '--timeout': o.timeout = Math.max(30, Number(next()) | 0); break;
      case '--dist': o.dist = true; break;
      case '--title': o.title = true; break;
      case '-h': case '--help': console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 20).join('\n')); process.exit(0); break;
      default: die(`opción desconocida: ${a}`);
    }
  }
  return o;
}
function die(msg) { console.error('check: ' + msg); process.exit(2); }

// ---------------------------------------------------------------- Chromium en caché
function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = path.join(os.homedir(), '.cache', 'ms-playwright');
  const cands = [
    ['chromium_headless_shell-1254', 'chrome-headless-shell-linux64', 'chrome-headless-shell'],
    ['chromium-1254', 'chrome-linux64', 'chrome'],
  ];
  // Cualquier versión en caché si la 1254 no está.
  let dirs = [];
  try { dirs = fs.readdirSync(base); } catch { /* sin caché */ }
  for (const d of dirs.sort().reverse()) {
    if (d.startsWith('chromium_headless_shell-')) cands.push([d, 'chrome-headless-shell-linux64', 'chrome-headless-shell']);
    else if (d.startsWith('chromium-')) cands.push([d, 'chrome-linux64', 'chrome']);
  }
  for (const c of cands) { const p = path.join(base, ...c); if (fs.existsSync(p)) return p; }
  die(`no encontré Chromium en ${base}; define CHROME=/ruta/al/binario`);
}

// ---------------------------------------------------------------- servidor
function startServer(dist) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, SERVE_QUIET: '1' };
    if (dist) {
      if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) reject(new Error('no hay dist/index.html: corre antes node tools/build.mjs'));
      env.SERVE_ROOT = 'dist';
    }
    const port = 8700 + Math.floor(Math.random() * 200);
    const p = spawn('python3', [path.join(ROOT, 'tools', 'serve.py'), String(port)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let buf = '';
    const t = setTimeout(() => reject(new Error('serve.py no respondió en 10 s')), 10000);
    p.stdout.on('data', (d) => {
      buf += d;
      const m = /^(http:\/\/\S+)/m.exec(buf);
      if (m) { clearTimeout(t); resolve({ proc: p, url: m[1] }); }
    });
    p.on('exit', (code) => { clearTimeout(t); reject(new Error('serve.py terminó con código ' + code)); });
  });
}

// ---------------------------------------------------------------- principal
const opt = parseArgs(process.argv.slice(2));
fs.mkdirSync(OUT, { recursive: true });
const errors = [], warnings = [], infos = [];
let server = null, browser = null;
const cleanup = async () => { try { if (browser) await browser.close(); } catch { /* nada */ } try { if (server) server.proc.kill('SIGKILL'); } catch { /* nada */ } };
process.on('SIGINT', async () => { await cleanup(); process.exit(130); });

const t0 = Date.now();
const secs = () => ((Date.now() - t0) / 1000).toFixed(1) + ' s';
let report = { ok: false };
try {
  server = await startServer(opt.dist);
  const chrome = findChrome();
  const shell = /headless-shell/.test(chrome);
  browser = await puppeteer.launch({
    executablePath: chrome,
    headless: shell ? 'shell' : true,
    protocolTimeout: opt.timeout * 1000,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
      '--disable-dev-shm-usage', '--no-first-run', '--mute-audio', `--window-size=${opt.width},${opt.height}`],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(opt.timeout * 1000);
  await page.setViewport({ width: opt.width, height: opt.height, deviceScaleFactor: opt.dpr });
  page.on('console', (m) => {
    const line = `[console.${m.type()}] ${m.text()}`;
    if (m.type() === 'error') errors.push(line);
    else if (m.type() === 'warn' || m.type() === 'warning') warnings.push(line);
    else infos.push(line);
  });
  page.on('pageerror', (e) => errors.push('[pageerror] ' + (e && e.message ? e.message : e)));
  page.on('requestfailed', (r) => errors.push(`[requestfailed] ${r.url()} ${r.failure() ? r.failure().errorText : ''}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`[http ${r.status()}] ${r.url()}`); });

  const url = `${server.url}?quality=${opt.quality}`;
  console.log(`check: ${opt.dist ? 'dist/' : 'repo'} en ${url} · Chromium ${path.basename(chrome)} · ${opt.width}x${opt.height} dpr ${opt.dpr}`);
  await page.goto(url, { waitUntil: 'domcontentloaded' });

  // Espera: mundo listo o error visible en la pantalla de carga.
  const state = await page.waitForFunction(() => {
    const e = document.getElementById('load-error');
    if (e && !e.hidden) return { error: e.textContent };
    return window.unal && window.unal.ready ? { ready: true } : false;
  }, { polling: 500, timeout: opt.timeout * 1000 }).then((h) => h.jsonValue());
  if (state.error) throw new Error('la pantalla de carga mostró un error: ' + state.error);
  const loadTime = secs();
  console.log(`check: mundo listo en ${loadTime}`);

  // Vista: detener el título y poner la vista pedida.
  const view = await page.evaluate((o) => {
    const u = window.unal;
    const titleStops = u.title ? u.title.stops.map((s) => s.name) : [];
    if (!o.title) {
      document.getElementById('title').style.display = 'none';
      document.getElementById('title-place').style.display = 'none';
      u.title.spawnView();
      if (o.pos) { const [x, z] = o.pos; u.pos.set(x, u.heightAt(x, z) + 1.7, z); }
      if (o.look) u.look(o.look[0], o.look[1]);
    }
    if (o.hour != null) u.time.set(o.hour);
    if (u.ctx.shadows) u.ctx.shadows.invalidate();
    u.step(2);
    const gl = u.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      glError: gl.getError(),
      gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      cam: u.pos.get(), time: u.time.get(), stats: { ...u.stats, glb: (u.stats.glb || []).map((g) => `${g.slug}:${g.status}`) },
      quality: u.qualityCtl.describe(), titleStops,
    };
  }, { pos: opt.pos, look: opt.look, hour: opt.hour ?? null, title: opt.title });
  if (view.glError !== 0) errors.push(`[gl] getError() = ${view.glError} tras la carga`);
  console.log(`check: GPU ${view.gpu} · getError ${view.glError} · cámara ${view.cam.join(', ')} · hora ${view.time.hour} (${view.time.key})`);

  const shotPath = path.join(OUT, opt.shot + '.png');
  await page.screenshot({ path: shotPath });
  console.log(`check: screenshot ${path.relative(ROOT, shotPath)} (${secs()})`);

  console.log(`check: unal.bench(${opt.frames})…`);
  const bench = await page.evaluate((n) => window.unal.bench(n), opt.frames);
  const glAfter = await page.evaluate(() => window.unal.renderer.getContext().getError());
  if (glAfter !== 0) errors.push(`[gl] getError() = ${glAfter} tras el bench`);

  report = {
    ok: errors.length === 0, when: new Date().toISOString(), target: opt.dist ? 'dist' : 'repo', url, options: opt,
    loadTime, gpu: view.gpu, glError: view.glError, glErrorAfterBench: glAfter, camera: view.cam, time: view.time,
    quality: view.quality, bench, stats: view.stats, titleStops: view.titleStops, errors, warnings, infos,
  };
} catch (e) {
  errors.push('[check] ' + (e && e.message ? e.message : e));
  report = { ok: false, errors, warnings, infos, options: opt };
} finally {
  await cleanup();
}

fs.writeFileSync(path.join(OUT, opt.shot + '.json'), JSON.stringify(report, null, 2));
if (report.bench) {
  const b = report.bench;
  console.log(`check: ${b.ms} ms/frame · ${b.calls} draw calls · ${b.tris.toLocaleString('es-CO')} triángulos · ` +
    `calidad ${b.quality} · dpr ${b.pixelRatio} · ${b.size.join('x')} · sombras renderizadas ${b.shadowRenders}`);
}
for (const w of warnings) console.log('  ' + w);
if (errors.length) {
  console.log(`check: FALLA, ${errors.length} error(es):`);
  for (const e of errors) console.log('  ' + e);
} else console.log(`check: OK (${secs()}), sin errores de consola. Informe: ${path.relative(ROOT, path.join(OUT, opt.shot + '.json'))}`);
process.exit(errors.length ? 1 : 0);
