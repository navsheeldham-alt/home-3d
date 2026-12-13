// Runs the real app code in jsdom + headless WebGL, clicks through it, and saves 3D view pictures.
// Usage: xvfb-run -a node tools/test.mjs OUTDIR
import { createRequire } from 'module';
const require = createRequire('/tmp/sh/node/');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');
const { createCanvas } = require('@napi-rs/canvas');
const { PNG } = require('pngjs');
const root = path.dirname(new URL(import.meta.url).pathname) + '/..';
const out = process.argv[2] || '/tmp/sh/test'; fs.mkdirSync(out, { recursive: true });
const W = 1000, H = 700;
const html = fs.readFileSync(root + '/src/app.html', 'utf8').replace('<!--SCRIPTS-->', '');
const dom = new JSDOM(html, { url: 'https://example.test/', pretendToBeVisual: true });
const { window } = dom; const g = globalThis;
const errors = [];
for (const k of ['window', 'document', 'HTMLElement', 'HTMLCanvasElement', 'Node', 'CSS', 'getComputedStyle', 'KeyboardEvent', 'MouseEvent', 'Event']) { try { g[k] = window[k]; } catch { } }
Object.defineProperty(g, 'localStorage', { value: window.localStorage, configurable: true });
g.CSS = { escape: (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, (c) => '\\' + c) }; window.CSS = g.CSS;
window.matchMedia = g.matchMedia = () => ({ matches: false, addEventListener() {} });
let fakeNow = 1000; g.performance.now = () => fakeNow; window.performance.now = () => fakeNow;
const rafs = []; g.requestAnimationFrame = window.requestAnimationFrame = (f) => rafs.push(f);
const ros = []; g.ResizeObserver = window.ResizeObserver = class { constructor(f) { this.f = f; ros.push(this); } observe() {} };
window.HTMLElement.prototype.getBoundingClientRect = function () { return { width: W, height: H, left: 0, top: 0, right: W, bottom: H }; };
window.HTMLElement.prototype.scrollIntoView = function () {};
window.HTMLElement.prototype.setPointerCapture = function () {}; window.HTMLElement.prototype.releasePointerCapture = function () {};
// fetch: pretend the network is blocked (like the artifact preview)
g.fetch = window.fetch = async () => { throw new TypeError('Failed to fetch'); };
const gl = require('gl')(W, H, { preserveDrawingBuffer: true, antialias: true });
const origTex = gl.texImage2D.bind(gl);
gl.texImage2D = function (...a) {
  const src = a[a.length - 1];
  if (a.length === 6 && src && src._nc) { const c = src._nc; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return origTex(a[0], a[1], a[2], c.width, c.height, 0, a[3], a[4], new Uint8Array(d.buffer, d.byteOffset, d.byteLength)); }
  return origTex(...a);
};
let glCanvas = null;
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === 'webgl' || type === 'experimental-webgl') { glCanvas = this; Object.defineProperty(this, 'width', { get: () => W, set() {}, configurable: true }); Object.defineProperty(this, 'height', { get: () => H, set() {}, configurable: true }); return gl; }
  if (type === '2d') { if (!this._nc) this._nc = createCanvas(this.width || 300, this.height || 150); const ctx = this._nc.getContext('2d'); if (!ctx._wrapped) { const di = ctx.drawImage.bind(ctx); ctx.drawImage = (img, ...r) => di(img && img._nc ? img._nc : img, ...r); const gid = ctx.getImageData.bind(ctx); ctx._wrapped = true; } return ctx; }
  return null;
};
function shot(name) {
  const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const png = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) png.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  // composite over stage colour
  for (let i = 0; i < png.data.length; i += 4) { const a = png.data[i + 3] / 255; if (a < 1) { png.data[i] = png.data[i] + 0xef * (1 - a); png.data[i + 1] = png.data[i + 1] + 0xe9 * (1 - a); png.data[i + 2] = png.data[i + 2] + 0xdf * (1 - a); png.data[i + 3] = 255; } }
  fs.writeFileSync(`${out}/${name}.png`, PNG.sync.write(png));
}
window.HTMLCanvasElement.prototype.toDataURL = function () { shot('_thumb_' + (this._tn = (this._tn || 0) + 1)); return 'data:image/png;base64,AAAA'; };
process.on('unhandledRejection', (e) => errors.push('rejection: ' + (e?.stack || e)));
window.addEventListener('error', (e) => errors.push('window error: ' + e.message));
// bundle with node paths
const T = '/tmp/sh/node/node_modules/three';
const dev = fs.readFileSync(root + '/src/devices.js', 'utf8').replace(/export (const|function) /g, '$1 ');
let app = fs.readFileSync(root + '/src/app.js', 'utf8').replace("from 'three'", `from '${T}/build/three.module.js'`).replace(/from 'three\/addons\//g, `from '${T}/examples/jsm/`);
// three's OrbitControls etc. reference globals
fs.writeFileSync('/tmp/sh/bundle.mjs', dev + '\n' + app + '\nexport const __t = 1;');
const step = (sec, fps = 30) => { for (let i = 0; i < sec * fps; i++) { fakeNow += 1000 / fps; const fs_ = rafs.splice(0); fs_.forEach((f) => { try { f(fakeNow); } catch (e) { errors.push('frame: ' + e.stack); } }); } };
const $ = (s) => window.document.querySelector(s);
const click = (el) => { if (!el) throw new Error('missing element'); el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); };
const log = (...a) => console.log(...a);
try { await import('/tmp/sh/bundle.mjs'); } catch (e) { errors.push('load: ' + e.stack); }
ros.forEach((r) => r.f());
step(2); if (errors.length) { console.log('EARLY ERRORS', errors.join('\n')); process.exit(1); }
log('header:', $('#count').textContent, '|', $('#mode').textContent);
log('cards:', [...window.document.querySelectorAll('#rail .card')].map((c) => c.querySelector('b').textContent + '=' + c.querySelector('em').textContent).join(' ; '));
log('selected:', $('#dname').textContent, '|', $('#dstatus').textContent, '| steps:', $('#steps').textContent);
shot('01_washer_wash');
step(28); log('after 28s:', $('#dstatus').textContent, '| steps:', $('#steps').textContent); shot('02_washer_rinse');
step(14); log('after +14s:', $('#dstatus').textContent); shot('03_washer_spin');
// pause / resume
click($('[data-start]')); step(1); log('paused:', $('#dstatus').textContent, $('[data-start] span').textContent);
click($('[data-start]')); step(1); log('resumed:', $('#dstatus').textContent);
// cycle change blocked while running
click($('[data-cycle="washdry"]')); step(0.2); log('toast:', $('#toast').textContent, $('#toast').hidden);
click($('[data-stop]')); step(0.5); log('stopped:', $('#dstatus').textContent);
click($('[data-cycle="washdry"]')); click($('[data-start]')); step(57); log('wash+dry @57s:', $('#dstatus').textContent, '|', $('#steps').textContent); shot('04_washer_dry');
step(40); log('end:', $('#dstatus').textContent, '|', $('#steps').textContent); shot('05_washer_done');
// power off washer from big button
click($('#power')); step(0.5); log('washer power:', $('#plabel').textContent, $('#dstatus').textContent);
// AC
click($('[data-sel="ac"]')); step(3); log('AC:', $('#dname').textContent, '|', $('#dstatus').textContent); shot('06_ac');
click($('[data-temp="-1"]')); click($('[data-mode="dry"]')); step(0.5); log('AC after:', $('#dstatus').textContent);
click($('[data-mode="cool"]'));
// toggle the fan from its card switch without selecting
click($('[data-power="fan"]')); step(0.3); log('fan card:', $('[data-sel="fan"] em').textContent, 'selected still', $('#dname').textContent);
click($('[data-sel="fan"]')); click($('[data-speed="5"]')); step(3); shot('07_fan');
click($('[data-sel="lamp"]')); step(2); shot('08_lamp');
const lv = $('#level'); lv.value = '40'; lv.dispatchEvent(new window.Event('input', { bubbles: true })); step(0.3); log('lamp:', $('#dstatus').textContent);
click($('[data-sel="tv"]')); click($('#power')); step(2); click($('[data-channel="2"]')); step(1); log('tv:', $('#dstatus').textContent); shot('09_tv');
click($('[data-sel="geyser"]')); click($('#power')); step(20); log('geyser:', $('#dstatus').textContent); shot('10_geyser');
click($('[data-target="5"]')); step(0.2); log('geyser target:', $('#ctl output').textContent);
// all off
click($('#alloff')); step(0.5); log('all off:', $('#count').textContent, $('#alloff').disabled);
// settings: connect with blocked network
click($('#gear')); $('#tok').value = 'abc'; $('#tokform').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 50)); step(0.2);
log('connect msg:', $('#stmsg').textContent, '| disconnect hidden:', $('#disconnect').hidden);
click($('#disconnect')); log('after disconnect:', $('#stmsg').textContent, 'token stored:', window.localStorage.getItem('home3d.st'));
click($('#close')); log('sheet hidden:', $('#sheet').hidden);

// ---- live SmartThings flow against a mock API ----
const sent = [];
const devs = { items: [
  { deviceId: 'w1', label: 'Samsung Washer', components: [{ id: 'main', capabilities: [{ id: 'switch' }, { id: 'washerOperatingState' }, { id: 'remoteControlStatus' }] }] },
  { deviceId: 'a1', label: 'Bedroom AC', components: [{ id: 'main', capabilities: [{ id: 'switch' }, { id: 'airConditionerMode' }, { id: 'thermostatCoolingSetpoint' }, { id: 'temperatureMeasurement' }] }] },
  { deviceId: 's1', label: 'Hall sensor', components: [{ id: 'main', capabilities: [{ id: 'motionSensor' }] }] },
] };
const done = new Date(Date.now() + 25 * 60000).toISOString();
const status = {
  w1: { components: { main: { switch: { switch: { value: 'on' } }, washerOperatingState: { machineState: { value: 'run' }, washerJobState: { value: 'rinse' }, completionTime: { value: done } } } } },
  a1: { components: { main: { switch: { switch: { value: 'off' } }, airConditionerMode: { airConditionerMode: { value: 'cool' } }, thermostatCoolingSetpoint: { coolingSetpoint: { value: 23 } }, temperatureMeasurement: { temperature: { value: 30 } } } } },
};
g.fetch = window.fetch = async (url, o = {}) => {
  const u = String(url);
  const json = (b) => ({ ok: true, status: 200, json: async () => b });
  if (o.method === 'POST') { sent.push(JSON.parse(o.body).commands[0]); return json({}); }
  if (u.endsWith('/devices')) return json(devs);
  const m = u.match(/devices\/(\w+)\/status/); if (m) return json(status[m[1]]);
  return { ok: false, status: 404, json: async () => ({}) };
};
click($('#gear')); $('#tok').value = 'good-token'; $('#tokform').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 100)); step(0.5);
log('live msg:', $('#stmsg').textContent, '| mode:', $('#mode').textContent);
log('live cards:', [...window.document.querySelectorAll('#rail .card')].slice(0, 3).map((c) => c.querySelector('b').textContent + '=' + c.querySelector('em').textContent).join(' ; '));
click($('#close'));
log('selected live:', $('#dname').textContent, '|', $('#droom').textContent, '|', $('#dstatus').textContent);
step(2); shot('11_live_washer');
click($('[data-start]')); await new Promise((r) => setTimeout(r, 20));
click($('[data-sel="st:a1"]')); click($('#power')); click($('[data-temp="1"]')); click($('[data-mode="fan"]'));
await new Promise((r) => setTimeout(r, 50));
log('commands sent:', JSON.stringify(sent));
log('AC live status:', $('#dstatus').textContent);

log('saved:', (window.localStorage.getItem('home3d.v1') || '').slice(0, 120));
log('ERRORS:', errors.length ? errors.join('\n') : 'none');
process.exit(0);
