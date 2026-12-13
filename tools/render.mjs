// Renders progress pictures of each device with headless WebGL (node + gl + three).
// Usage: xvfb-run -a node tools/render.mjs OUTDIR  (needs /tmp/sh/node modules)
import { createRequire } from 'module';
const require = createRequire('/tmp/sh/node/');
const THREE = await import('/tmp/sh/node/node_modules/three/build/three.module.js');
const { RoundedBoxGeometry } = await import('/tmp/sh/node/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js');
const { RoomEnvironment } = await import('/tmp/sh/node/node_modules/three/examples/jsm/environments/RoomEnvironment.js');
const { createCanvas } = require('@napi-rs/canvas');
const { PNG } = require('pngjs');
const fs = require('fs');
const { createDeviceKit, PSCALE } = await import(new URL('../src/devices.js', import.meta.url));
const out = process.argv[2] || '/tmp/sh/out'; fs.mkdirSync(out, { recursive: true });
const W = 900, H = 900;
const gl = require('gl')(W, H, { preserveDrawingBuffer: true, antialias: true });
const canvas = { width: W, height: H, style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => gl };
const renderer = new THREE.WebGLRenderer({ context: gl, canvas, antialias: true });
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
PSCALE.value = H * 0.9;
const env = {
  canvas: (w, h) => createCanvas(w, h),
  texture: (c) => { const t = new THREE.DataTexture(new Uint8Array(c.width * c.height * 4), c.width, c.height); t.needsUpdate = true; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; },
  refresh: (t, c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const w = c.width * 4; for (let y = 0; y < c.height; y++) t.image.data.set(d.subarray((c.height - 1 - y) * w, (c.height - y) * w), y * w); t.needsUpdate = true; },
};
const kit = createDeviceKit(THREE, { RoundedBoxGeometry }, env);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xefe9df);
try { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; } catch (e) { console.log('no env', e.message); }
scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cbb8, 0.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1.6, 3.2, 2.2); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 2, bottom: -1, near: 0.5, far: 8 }); sun.shadow.radius = 4; sun.shadow.bias = -0.0005;
scene.add(sun);
const cam = new THREE.PerspectiveCamera(32, W / H, 0.05, 30);
function shot(type, state, name, simSeconds = 3, az = 0.35) {
  const d = kit[type](); scene.add(d.group);
  d.group.traverse(o => { if (o.material && o.material.metalness > 0.3) { o.material.metalness = 0.3; o.material.roughness = Math.max(o.material.roughness, 0.3); } });
  const dt = 1 / 30; let t = 0;
  for (let i = 0; i < simSeconds * 30; i++) { t += dt; d.update(state, dt, t); }
  const f = d.frame, pol = (f.polarMin + f.polarMax) / 2;
  cam.position.set(f.target.x + Math.sin(az) * Math.sin(pol) * f.dist, f.target.y + Math.cos(pol) * f.dist, f.target.z + Math.cos(az) * Math.sin(pol) * f.dist);
  cam.lookAt(f.target);
  renderer.render(scene, cam);
  const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const png = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) png.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  fs.writeFileSync(`${out}/${name}.png`, PNG.sync.write(png));
  scene.remove(d.group); console.log('wrote', name);
}
const shots = JSON.parse(process.argv[3] || 'null') || [
  ['washer', { on: true, running: true, phase: 'wash', left: 38 }, 'washer_wash', 6],
  ['washer', { on: true, running: true, phase: 'spin', left: 9 }, 'washer_spin', 8],
  ['washer', { on: true, running: true, phase: 'dry', left: 22 }, 'washer_dry', 6],
  ['ac', { on: true, mode: 'cool', temp: 24 }, 'ac_cool', 4],
  ['fan', { on: true, speed: 4 }, 'fan_on', 4],
  ['lamp', { on: true, level: 85, tone: 'warm' }, 'lamp_on', 2],
  ['tv', { on: true, channel: 0 }, 'tv_on', 2],
  ['geyser', { on: true, water: 48, target: 60 }, 'geyser_heat', 4],
];
for (const [type, st, name, s] of shots) shot(type, st, name, s);
