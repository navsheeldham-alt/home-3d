// Home app: state, demo simulation, SmartThings live link, UI and 3D stage.
// Bundled by build.py together with devices.js into one module script.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
// createDeviceKit and PSCALE come from devices.js (inlined above by build.py)

const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem(k); } catch { } },
};

// ------------------------------------------------------------------ state
const CYCLES = {
  cotton: { name: 'Cotton', stages: [['wash', 30], ['rinse', 15], ['spin', 10]] },
  quick: { name: 'Quick 15', stages: [['wash', 8], ['rinse', 4], ['spin', 3]] },
  washdry: { name: 'Wash + Dry', stages: [['wash', 30], ['rinse', 15], ['spin', 10], ['dry', 40]] },
};
const DEMO_MIN_PER_SEC = 1; // demo: one minute of the cycle passes every second
const STAGE_WORD = { wash: 'Washing', rinse: 'Rinsing', spin: 'Spinning', dry: 'Drying' };
const TYPE_NAME = { ac: 'Air conditioner', washer: 'Washing machine', fan: 'Ceiling fan', lamp: 'Lamp', tv: 'TV', geyser: 'Geyser', plug: 'Smart plug' };

const DEMO = () => [
  { id: 'washer', type: 'washer', name: 'Washing machine', room: 'Utility', on: true, cycle: 'cotton', running: true, paused: false, elapsed: 6 },
  { id: 'ac', type: 'ac', name: 'Air conditioner', room: 'Bedroom', on: true, mode: 'cool', temp: 24, roomT: 29 },
  { id: 'fan', type: 'fan', name: 'Ceiling fan', room: 'Living room', on: false, speed: 3 },
  { id: 'lamp', type: 'lamp', name: 'Table lamp', room: 'Study', on: true, level: 80, tone: 'warm' },
  { id: 'tv', type: 'tv', name: 'TV', room: 'Living room', on: false, channel: 0 },
  { id: 'geyser', type: 'geyser', name: 'Geyser', room: 'Bathroom', on: false, target: 55, water: 27 },
];
const saved = store.get('home3d.v1', null);
let demo = DEMO();
if (saved && Array.isArray(saved.devices)) {
  demo = demo.map((d) => ({ ...d, ...(saved.devices.find((s) => s.id === d.id) || {}), type: d.type, id: d.id }));
  const gap = Math.min(3 * 3600, Math.max(0, (Date.now() - (saved.ts || Date.now())) / 1000));
  if (gap > 0) for (let i = 0; i < gap; i += 1) demo.forEach((d) => simulate(d, 1));
}
let live = []; // devices from SmartThings
let selectedId = store.get('home3d.sel', 'washer');
const all = () => [...live, ...demo];
const byId = (id) => all().find((d) => d.id === id);
if (!byId(selectedId)) selectedId = 'washer';

function washerInfo(d) {
  if (d.live) return { phase: d.phase || 'idle', left: d.left ?? 0, total: d.left ?? 0, stages: d.stages || ['wash', 'rinse', 'spin'] };
  const c = CYCLES[d.cycle] || CYCLES.cotton;
  const total = c.stages.reduce((a, s) => a + s[1], 0);
  const stages = c.stages.map((s) => s[0]);
  if (!d.on) return { phase: 'off', left: 0, total, stages };
  if (d.done) return { phase: 'done', left: 0, total, stages };
  if (!d.running) return { phase: 'idle', left: total, total, stages };
  let t = d.elapsed;
  for (const [ph, len] of c.stages) { if (t < len) return { phase: ph, left: total - d.elapsed, total, stages }; t -= len; }
  return { phase: 'done', left: 0, total, stages };
}

function simulate(d, dt) {
  if (d.live) return;
  if (d.type === 'washer' && d.on && d.running && !d.paused && !d.done) {
    d.elapsed += dt * DEMO_MIN_PER_SEC;
    const info = washerInfo(d);
    if (d.elapsed >= info.total) { d.running = false; d.done = true; d.elapsed = info.total; }
  }
  if (d.type === 'ac') {
    const goal = d.on && d.mode !== 'fan' ? d.temp : d.on ? d.roomT : 31;
    const k = d.on ? 0.03 : 0.006;
    d.roomT += (goal - d.roomT) * Math.min(1, k * dt);
  }
  if (d.type === 'geyser') {
    if (d.on && d.water < d.target) d.water = Math.min(d.target, d.water + 0.45 * dt);
    else d.water = Math.max(26, d.water - 0.02 * dt);
  }
}

function statusOf(d) {
  if (d.error) return { text: d.error, tone: 'warn' };
  if (!d.on) return { text: 'Off', tone: 'off' };
  switch (d.type) {
    case 'washer': {
      const w = washerInfo(d);
      const cyc = d.live ? '' : ` · ${CYCLES[d.cycle]?.name || ''}`;
      if (w.phase === 'done') return { text: 'Done, clothes are ready', tone: 'good' };
      if (w.phase === 'idle') return { text: `Ready to start${cyc}${d.live ? '' : ` · ${w.total} min`}`, tone: 'on' };
      if (d.paused) return { text: `Paused · ${STAGE_WORD[w.phase] || ''}`, tone: 'warn' };
      return { text: `${STAGE_WORD[w.phase] || 'Running'} · ${Math.ceil(w.left)} min left`, tone: 'on' };
    }
    case 'ac': {
      const rt = d.roomT != null ? ` · room ${Math.round(d.roomT)}°` : '';
      if (d.mode === 'fan') return { text: `Fan only${rt}`, tone: 'on' };
      if (d.mode === 'dry') return { text: `Drying the air · ${d.temp}°${rt}`, tone: 'on' };
      return { text: `Cooling to ${d.temp}°${rt}`, tone: 'on' };
    }
    case 'fan': return { text: `Spinning at speed ${d.speed}`, tone: 'on' };
    case 'lamp': return { text: `${d.level}% bright · ${d.tone === 'cool' ? 'cool white' : 'warm light'}`, tone: 'on' };
    case 'tv': return { text: d.live ? 'On' : `Playing ${['Sunset hills', 'Ocean', 'Northern lights'][d.channel || 0]}`, tone: 'on' };
    case 'geyser': return d.water < d.target - 0.3 ? { text: `Heating · ${Math.round(d.water)}° of ${d.target}°`, tone: 'on' } : { text: `Hot water ready · ${d.target}°`, tone: 'good' };
    default: return { text: 'On', tone: 'on' };
  }
}

function shortStatus(d) {
  if (!d.on) return 'Off';
  if (d.type === 'washer') { const w = washerInfo(d); return w.phase === 'done' ? 'Done' : w.phase === 'idle' ? 'Ready' : d.paused ? 'Paused' : `${STAGE_WORD[w.phase] || 'On'} · ${Math.ceil(w.left)}m`; }
  if (d.type === 'ac') return `On · ${d.temp}°`;
  if (d.type === 'fan') return `On · speed ${d.speed}`;
  if (d.type === 'lamp') return `On · ${d.level}%`;
  if (d.type === 'geyser') return d.water < d.target - 0.3 ? `Heating · ${Math.round(d.water)}°` : 'Hot';
  return 'On';
}

function animState(d) {
  if (d.type === 'washer') { const w = washerInfo(d); return { on: d.on, running: d.live ? ['wash', 'rinse', 'spin', 'dry'].includes(w.phase) : d.running, paused: d.paused, phase: w.phase, left: w.left, total: w.total }; }
  if (d.type === 'geyser') return { on: d.on, water: d.water ?? 50, target: d.target ?? 55 };
  return d;
}

let saveT = 0;
function save() {
  store.set('home3d.v1', { ts: Date.now(), devices: demo });
  store.set('home3d.sel', selectedId);
}

// ------------------------------------------------------------------ SmartThings
const ST = 'https://api.smartthings.com/v1';
let token = store.get('home3d.st', '');
let liveMsg = '';
let pollTimer = 0;

async function st(path, opts = {}) {
  const r = await fetch(ST + path, { ...opts, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('auth'), { code: 'auth' });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { code: 'http' });
  return r.status === 204 ? null : r.json();
}

function classify(caps) {
  if (caps.has('airConditionerMode')) return 'ac';
  if (caps.has('washerOperatingState') || caps.has('samsungce.washerOperatingState') || caps.has('dryerOperatingState')) return 'washer';
  if (caps.has('fanSpeed') && !caps.has('switchLevel')) return 'fan';
  if (caps.has('tvChannel') || caps.has('mediaInputSource') || caps.has('audioVolume')) return 'tv';
  if (caps.has('switchLevel') || caps.has('colorTemperature') || caps.has('colorControl')) return 'lamp';
  if (caps.has('switch')) return 'plug';
  return null;
}

const JOB_MAP = { wash: 'wash', weightSensing: 'wash', prewash: 'wash', soaking: 'wash', aIWash: 'wash', rinse: 'rinse', aIRinse: 'rinse', spin: 'spin', aISpin: 'spin', drying: 'dry', wrinklePrevent: 'dry', cooling: 'dry', finish: 'done', finished: 'done' };

function applyStatus(d, s) {
  const m = s?.components?.main || {};
  const v = (cap, attr) => m?.[cap]?.[attr]?.value;
  const sw = v('switch', 'switch');
  if (sw != null) d.on = sw === 'on';
  if (d.type === 'ac') {
    const mode = v('airConditionerMode', 'airConditionerMode');
    d.mode = mode === 'dry' ? 'dry' : (mode === 'wind' || mode === 'fanOnly' || mode === 'fan') ? 'fan' : 'cool';
    d.temp = Math.round(v('thermostatCoolingSetpoint', 'coolingSetpoint') ?? d.temp ?? 24);
    const rt = v('temperatureMeasurement', 'temperature'); if (rt != null) d.roomT = rt;
  }
  if (d.type === 'washer') {
    const op = m.washerOperatingState || m['samsungce.washerOperatingState'] || m.dryerOperatingState || {};
    const machine = op.machineState?.value || op.operatingState?.value;
    const job = op.washerJobState?.value || op.dryerJobState?.value || op.washerJobPhase?.value || op.jobPhase?.value;
    d.running = machine === 'run' || machine === 'running';
    d.paused = machine === 'pause' || machine === 'paused';
    d.phase = JOB_MAP[job] || (d.running ? 'wash' : 'idle');
    const done = op.completionTime?.value;
    d.left = done ? Math.max(0, (new Date(done) - Date.now()) / 60000) : 0;
    if (!d.running && !d.paused && d.phase !== 'done') d.phase = 'idle';
    d.stages = m.dryerOperatingState ? ['dry'] : ['wash', 'rinse', 'spin'];
  }
  if (d.type === 'fan') d.speed = Math.max(1, Math.min(5, v('fanSpeed', 'fanSpeed') ?? d.speed ?? 3));
  if (d.type === 'lamp') { d.level = v('switchLevel', 'level') ?? d.level ?? 100; const ct = v('colorTemperature', 'colorTemperature'); d.tone = ct && ct > 4200 ? 'cool' : 'warm'; }
  d.error = '';
}

async function connectLive() {
  liveMsg = 'Connecting…'; renderSettings();
  try {
    const list = await st('/devices');
    const items = (list.items || []).map((it) => {
      const caps = new Set((it.components || []).flatMap((c) => (c.capabilities || []).map((x) => x.id)));
      const type = classify(caps);
      return type && { id: `st:${it.deviceId}`, stId: it.deviceId, type, caps: [...caps], name: it.label || it.name || TYPE_NAME[type], room: 'SmartThings', live: true, on: false, speed: 3, level: 100, tone: 'warm', temp: 24, mode: 'cool', channel: 0 };
    }).filter(Boolean);
    live = items;
    await refreshLive();
    liveMsg = items.length ? `Connected. ${items.length} device${items.length === 1 ? '' : 's'} found.` : 'Connected, but no devices that this app knows were found.';
    clearInterval(pollTimer); pollTimer = setInterval(refreshLive, 8000);
    if (items[0] && !byId(selectedId)?.live) select(items[0].id);
  } catch (e) {
    live = [];
    liveMsg = e.code === 'auth' ? 'SmartThings refused this token. Check that it is copied whole and allows devices.'
      : "Couldn't reach SmartThings from here. Inside the Claude preview, outside connections are blocked; open the app from its own web address to connect live.";
  }
  renderRail(); renderSettings(); renderHeader(); renderPanel();
}

async function refreshLive() {
  await Promise.all(live.map(async (d) => {
    if (d.pending && Date.now() - d.pending < 4000) return;
    try { applyStatus(d, await st(`/devices/${encodeURIComponent(d.stId)}/status`)); } catch (e) { d.error = e.code === 'auth' ? 'Token refused' : 'Not reachable right now'; }
  }));
  renderRail(); renderHeader(); if (byId(selectedId)?.live && !document.activeElement?.closest?.('#panel')) renderPanel();
}

async function sendLive(d, capability, command, args = []) {
  d.pending = Date.now();
  try {
    await st(`/devices/${encodeURIComponent(d.stId)}/commands`, { method: 'POST', body: JSON.stringify({ commands: [{ component: 'main', capability, command, arguments: args }] }) });
    d.error = '';
  } catch (e) {
    d.error = e.code === 'auth' ? 'Token refused' : 'That command didn’t go through';
    toast(`${d.name}: ${d.error}`);
  }
  setTimeout(() => { d.pending = 0; refreshLive(); }, 1500);
}
const hasCap = (d, c) => !d.live || (d.caps || []).includes(c);

// ------------------------------------------------------------------ actions
function act(d, what, val) {
  if (!d) return;
  if (what === 'power') {
    d.on = val ?? !d.on;
    if (d.live) sendLive(d, 'switch', d.on ? 'on' : 'off');
    else if (d.type === 'washer' && !d.on) { d.running = false; d.paused = false; d.done = false; d.elapsed = 0; }
  }
  if (d.type === 'ac') {
    if (what === 'temp') { d.temp = Math.max(16, Math.min(30, d.temp + val)); if (d.live) sendLive(d, 'thermostatCoolingSetpoint', 'setCoolingSetpoint', [d.temp]); }
    if (what === 'mode') { d.mode = val; if (d.live) sendLive(d, 'airConditionerMode', 'setAirConditionerMode', [val === 'fan' ? 'wind' : val]); }
    if (!d.on && (what === 'temp' || what === 'mode')) act(d, 'power', true);
  }
  if (d.type === 'washer') {
    if (what === 'cycle' && !d.running) { d.cycle = val; d.done = false; d.elapsed = 0; }
    if (what === 'start') {
      if (!d.on) act(d, 'power', true);
      if (d.live) { const run = !d.running || d.paused; d.running = true; d.paused = !run; sendLive(d, d.caps.includes('samsungce.washerOperatingState') && !d.caps.includes('washerOperatingState') ? 'samsungce.washerOperatingState' : 'washerOperatingState', 'setMachineState', [run ? 'run' : 'pause']); }
      else if (d.done || !d.running) { d.done = false; d.elapsed = 0; d.running = true; d.paused = false; }
      else d.paused = !d.paused;
    }
    if (what === 'stop' && !d.live) { d.running = false; d.paused = false; d.done = false; d.elapsed = 0; }
  }
  if (d.type === 'fan' && what === 'speed') { d.speed = val; if (!d.on) act(d, 'power', true); if (d.live) sendLive(d, 'fanSpeed', 'setFanSpeed', [val]); }
  if (d.type === 'lamp') {
    if (what === 'level') { d.level = val; if (!d.on) act(d, 'power', true); if (d.live) { clearTimeout(d._lt); d._lt = setTimeout(() => sendLive(d, 'switchLevel', 'setLevel', [d.level]), 350); } }
    if (what === 'tone') { d.tone = val; if (d.live) sendLive(d, 'colorTemperature', 'setColorTemperature', [val === 'cool' ? 5000 : 2700]); }
  }
  if (d.type === 'tv' && what === 'channel') { d.channel = val; if (!d.on) act(d, 'power', true); }
  if (d.type === 'geyser' && what === 'target') { d.target = Math.max(35, Math.min(75, d.target + val)); if (!d.on) act(d, 'power', true); }
  save(); renderAll();
}

// ------------------------------------------------------------------ UI
const ICON = {
  power: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v8" /><path d="M6.4 6.6a8 8 0 1 0 11.2 0" /></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>',
  minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" /></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" stroke="none"/></svg>',
};
const thumbs = {};

function renderHeader() {
  const devs = all(); const on = devs.filter((d) => d.on).length;
  $('#count').textContent = `${on} of ${devs.length} ${devs.length === 1 ? 'device' : 'devices'} on`;
  $('#mode').textContent = live.length ? 'Live + demo' : 'Demo';
  $('#mode').dataset.live = live.length ? '1' : '';
  $('#alloff').disabled = on === 0;
}

function renderRail() {
  $('#rail').innerHTML = all().map((d) => `
    <div class="card${d.id === selectedId ? ' sel' : ''}${d.on ? ' on' : ''}" role="button" tabindex="0" data-sel="${esc(d.id)}" aria-pressed="${d.id === selectedId}">
      <span class="thumb">${thumbs[d.type] ? `<img src="${thumbs[d.type]}" alt="">` : ''}</span>
      <span class="ct"><b>${esc(d.name)}</b><small>${esc(d.live ? 'Live' : d.room)}</small><em>${esc(shortStatus(d))}</em></span>
      <button class="sw" data-power="${esc(d.id)}" role="switch" aria-checked="${d.on}" aria-label="Turn ${esc(d.name)} ${d.on ? 'off' : 'on'}"><i></i></button>
    </div>`).join('');
}

function seg(name, opts, cur) {
  return `<div class="seg" role="group" aria-label="${esc(name)}">${opts.map(([v, label]) => `<button data-${name}="${esc(v)}" class="${String(v) === String(cur) ? 'act' : ''}" aria-pressed="${String(v) === String(cur)}">${esc(label)}</button>`).join('')}</div>`;
}

function renderPanel() {
  const d = byId(selectedId); if (!d) return;
  const s = statusOf(d);
  $('#dname').textContent = d.name;
  $('#droom').textContent = d.live ? 'SmartThings · live' : `${d.room} · demo`;
  $('#dstatus').textContent = s.text;
  $('#dstatus').dataset.tone = s.tone;
  let html = '';
  if (d.type === 'ac') {
    html += `<div class="row"><span class="lab">Temperature</span><div class="stepper"><button data-temp="-1" aria-label="Cooler">${ICON.minus}</button><output>${d.temp}°</output><button data-temp="1" aria-label="Warmer">${ICON.plus}</button></div></div>`;
    if (hasCap(d, 'airConditionerMode')) html += `<div class="row col"><span class="lab">Mode</span>${seg('mode', [['cool', 'Cool'], ['dry', 'Dry'], ['fan', 'Fan']], d.mode)}</div>`;
  }
  if (d.type === 'washer') {
    const w = washerInfo(d);
    const busy = d.running && !d.done;
    const startLabel = !d.on ? 'Turn on and start' : w.phase === 'done' ? 'Wash again' : !d.running ? 'Start' : d.paused ? 'Resume' : 'Pause';
    if (!d.live) html += `<div class="row col"><span class="lab">Cycle</span>${seg('cycle', Object.entries(CYCLES).map(([k, c]) => [k, c.name]), d.cycle)}${busy ? '<small class="note">Stop the cycle to change it.</small>' : ''}</div>`;
    html += `<div class="row"><button class="big" data-start="1">${d.running && !d.paused && w.phase !== 'done' ? ICON.pause : ICON.play}<span>${startLabel}</span></button>${!d.live && busy ? `<button class="ghost" data-stop="1">${ICON.stop}<span>Stop</span></button>` : ''}</div>`;
    if (d.live) html += '<small class="note">Remote start works when Smart Control is turned on at the machine.</small>';
  }
  if (d.type === 'fan') html += `<div class="row col"><span class="lab">Speed</span>${seg('speed', [1, 2, 3, 4, 5].map((n) => [n, String(n)]), d.on ? d.speed : '')}</div>`;
  if (d.type === 'lamp') {
    if (hasCap(d, 'switchLevel')) html += `<div class="row col"><span class="lab">Brightness <b>${d.level}%</b></span><input type="range" id="level" min="5" max="100" step="5" value="${d.level}" aria-label="Brightness"></div>`;
    if (hasCap(d, 'colorTemperature')) html += `<div class="row col"><span class="lab">Light</span>${seg('tone', [['warm', 'Warm'], ['cool', 'Cool white']], d.tone)}</div>`;
  }
  if (d.type === 'tv' && !d.live) html += `<div class="row col"><span class="lab">Channel</span>${seg('channel', [[0, 'Sunset'], [1, 'Ocean'], [2, 'Aurora']], d.on ? d.channel : '')}</div>`;
  if (d.type === 'geyser') html += `<div class="row"><span class="lab">Water temperature</span><div class="stepper"><button data-target="-5" aria-label="Lower">${ICON.minus}</button><output>${d.target}°</output><button data-target="5" aria-label="Higher">${ICON.plus}</button></div></div>`;
  $('#ctl').innerHTML = html;
  const p = $('#power');
  p.classList.toggle('on', !!d.on);
  p.setAttribute('aria-pressed', String(!!d.on));
  p.setAttribute('aria-label', `Turn ${d.name} ${d.on ? 'off' : 'on'}`);
  $('#plabel').textContent = d.on ? 'On' : 'Off';
  renderSteps();
}

function renderSteps() {
  const d = byId(selectedId); const el = $('#steps');
  if (!d || d.type !== 'washer' || !d.on) { el.hidden = true; return; }
  const w = washerInfo(d);
  el.hidden = false;
  const idx = w.phase === 'done' ? w.stages.length : w.stages.indexOf(w.phase);
  const key = `${w.stages.join()}|${idx}|${w.phase}`;
  if (el.dataset.k === key) return; el.dataset.k = key;
  el.innerHTML = w.stages.map((s, i) => `<li class="${i < idx ? 'done' : i === idx && w.phase !== 'idle' ? 'now' : ''}">${esc({ wash: 'Wash', rinse: 'Rinse', spin: 'Spin', dry: 'Dry' }[s])}</li>`).join('') + `<li class="${w.phase === 'done' ? 'now' : ''}">Done</li>`;
}

function renderSettings() {
  $('#stmsg').textContent = liveMsg;
  $('#stmsg').hidden = !liveMsg;
  $('#disconnect').hidden = !token;
  $('#tokform').hidden = !!token && !!live.length;
}

function renderAll() { renderHeader(); renderRail(); renderPanel(); }

let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500); }

function select(id) {
  if (!byId(id)) return;
  selectedId = id; save();
  renderRail(); renderPanel();
  stage.show(byId(id).type);
  $(`#rail [data-sel="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

// events
document.addEventListener('click', (e) => {
  const t = e.target.closest('button,[data-sel]'); if (!t) return;
  const d = byId(selectedId);
  if (t.dataset.power) { e.stopPropagation(); act(byId(t.dataset.power), 'power'); return; }
  if (t.dataset.sel) { select(t.dataset.sel); return; }
  if (t.id === 'power') return act(d, 'power');
  if (t.id === 'alloff') { all().forEach((x) => { if (x.on) act(x, 'power', false); }); toast('Everything is off'); return; }
  if (t.id === 'gear') { $('#sheet').hidden = false; renderSettings(); $('#tok')?.focus(); return; }
  if (t.id === 'close' || t.id === 'scrim') { $('#sheet').hidden = true; return; }
  if (t.id === 'disconnect') { token = ''; store.del('home3d.st'); live = []; clearInterval(pollTimer); liveMsg = 'Disconnected. The token was removed from this browser.'; if (!byId(selectedId)) selectedId = 'washer'; renderSettings(); renderAll(); stage.show(byId(selectedId).type); return; }
  for (const k of ['temp', 'target']) if (t.dataset[k]) return act(d, k, Number(t.dataset[k]));
  if (t.dataset.mode) return act(d, 'mode', t.dataset.mode);
  if (t.dataset.cycle) { if (d.running && !d.done) { toast('Stop the cycle first to change it'); return; } return act(d, 'cycle', t.dataset.cycle); }
  if (t.dataset.speed) return act(d, 'speed', Number(t.dataset.speed));
  if (t.dataset.tone) return act(d, 'tone', t.dataset.tone);
  if (t.dataset.channel) return act(d, 'channel', Number(t.dataset.channel));
  if (t.dataset.start) return act(d, 'start');
  if (t.dataset.stop) return act(d, 'stop');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#sheet').hidden) { $('#sheet').hidden = true; return; }
  const c = e.target.closest?.('[data-sel]');
  if (c && (e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); select(c.dataset.sel); }
  if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.target.closest?.('#rail')) {
    const list = all(); const i = list.findIndex((x) => x.id === selectedId);
    const n = list[(i + (e.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length];
    select(n.id); $(`#rail [data-sel="${CSS.escape(n.id)}"]`)?.focus();
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'level') { const d = byId(selectedId); d.level = Number(e.target.value); if (!d.on) { act(d, 'level', d.level); return; } if (d.live) { clearTimeout(d._lt); d._lt = setTimeout(() => sendLive(d, 'switchLevel', 'setLevel', [d.level]), 350); } e.target.previousElementSibling.querySelector('b').textContent = `${d.level}%`; $('#dstatus').textContent = statusOf(d).text; save(); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'level') renderAll(); });
$('#tokform').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#tok').value.trim();
  if (!v) { liveMsg = 'Paste your SmartThings token first.'; renderSettings(); return; }
  token = v; store.set('home3d.st', v); $('#tok').value = '';
  connectLive();
});

// ------------------------------------------------------------------ 3D stage
const stage = (() => {
  const host = $('#stage');
  const canvas = $('#gl');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) {
    host.classList.add('nogl');
    return { show() {}, ok: false };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cbb8, 0.45));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(1.6, 3.2, 2.2); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 2.2, bottom: -1, near: 0.5, far: 8 });
  sun.shadow.radius = 5; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.01;
  scene.add(sun); scene.add(sun.target);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.12 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.04; floor.receiveShadow = true; scene.add(floor);

  const env = {
    canvas: (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; },
    texture: (c) => new THREE.CanvasTexture(c),
    refresh: (t) => { t.needsUpdate = true; },
  };
  const kit = createDeviceKit(THREE, { RoundedBoxGeometry }, env);
  const models = {};
  for (const type of Object.keys(TYPE_NAME)) { const m = kit[type](); m.group.visible = false; scene.add(m.group); models[type] = m; }

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
  controls.rotateSpeed = 0.7; controls.zoomSpeed = 0.6;
  let lastUser = -10; controls.addEventListener('start', () => { lastUser = performance.now() / 1000; host.classList.add('touched'); });
  controls.addEventListener('end', () => { lastUser = performance.now() / 1000; });

  let current = null, pop = 1, fit = 1;
  const camTarget = new THREE.Vector3(), camDist = { v: 2 };
  const sph = new THREE.Spherical();

  function frameFor(type) {
    const f = models[type].frame;
    controls.minPolarAngle = f.polarMin; controls.maxPolarAngle = f.polarMax;
    if (f.orbit360) { controls.minAzimuthAngle = -Infinity; controls.maxAzimuthAngle = Infinity; } else { controls.minAzimuthAngle = -f.az; controls.maxAzimuthAngle = f.az; }
    controls.minDistance = f.dist * fit * 0.65; controls.maxDistance = f.dist * fit * 1.7;
  }
  function show(type, instant) {
    if (!models[type]) type = 'plug';
    if (current === type) return;
    if (current) models[current].group.visible = false;
    current = type; const m = models[type]; m.group.visible = true;
    frameFor(type);
    camTarget.copy(m.frame.target).add(new THREE.Vector3(0, m.frame.dist * 0.025, 0)); camDist.v = m.frame.dist * fit * 1.2;
    pop = instant ? 1 : 0;
    if (instant) {
      controls.target.copy(camTarget);
      const pol = (m.frame.polarMin + m.frame.polarMax) / 2;
      camera.position.setFromSphericalCoords(camDist.v, pol, 0.32).add(camTarget);
    }
    sun.target.position.copy(m.frame.target);
  }

  function resize() {
    const r = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    fit = camera.aspect < 1 ? Math.min(1.75, 1 / camera.aspect * 0.92) : 1;
    PSCALE.value = h * renderer.getPixelRatio() * 1.05;
    if (current) { frameFor(current); camDist.v = models[current].frame.dist * fit * 1.2; }
  }
  new ResizeObserver(resize).observe(host);

  function thumbsFor() {
    const size = 220, keep = current;
    renderer.setSize(size, size, false);
    camera.aspect = 1; camera.updateProjectionMatrix();
    const pose = { washer: { on: true, running: true, phase: 'wash', left: 30 }, ac: { on: true, mode: 'cool', temp: 24 }, fan: { on: true, speed: 2 }, lamp: { on: true, level: 80, tone: 'warm' }, tv: { on: true, channel: 0 }, geyser: { on: true, water: 50, target: 55 }, plug: { on: true } };
    for (const type of Object.keys(models)) {
      Object.values(models).forEach((m) => { m.group.visible = false; });
      const m = models[type]; m.group.visible = true;
      for (let i = 0; i < 45; i++) m.update(pose[type], 1 / 30, i / 30);
      const pol = (m.frame.polarMin + m.frame.polarMax) / 2;
      camera.position.setFromSphericalCoords(m.frame.dist * 1.22, pol, 0.45).add(m.frame.target);
      camera.lookAt(m.frame.target);
      sun.target.position.copy(m.frame.target);
      renderer.render(scene, camera);
      try { thumbs[type] = renderer.domElement.toDataURL('image/png'); } catch { }
      m.group.visible = false;
    }
    current = null; resize(); show(keep || 'washer', true);
  }

  const clock = new THREE.Clock();
  let t = 0, simAcc = 0, uiAcc = 0, visible = true;
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; clock.getDelta(); });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function loop() {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, clock.getDelta());
    if (!visible) return;
    t += dt;
    // demo sim + UI refresh
    simAcc += dt;
    if (simAcc >= 0.25) { demo.forEach((d) => simulate(d, simAcc)); simAcc = 0; }
    uiAcc += dt;
    if (uiAcc >= 0.5) {
      uiAcc = 0;
      const d = byId(selectedId);
      if (d) { const s = statusOf(d); $('#dstatus').textContent = s.text; $('#dstatus').dataset.tone = s.tone; renderSteps(); }
      document.querySelectorAll('#rail [data-sel]').forEach((el) => { const x = byId(el.dataset.sel); if (x) { const em = el.querySelector('em'); const v = shortStatus(x); if (em.textContent !== v) em.textContent = v; el.classList.toggle('on', !!x.on); } });
      renderHeader();
      saveT += 0.5; if (saveT >= 5) { saveT = 0; save(); }
    }
    if (!current) return;
    const d = byId(selectedId);
    const m = models[current];
    if (d) m.update(animState(d), dt, t);
    // camera ease + idle sway
    pop = Math.min(1, pop + dt * 2.2);
    const e = 1 - Math.pow(1 - pop, 3);
    m.group.scale.setScalar(0.9 + 0.1 * e);
    controls.target.lerp(camTarget, 1 - Math.exp(-6 * dt));
    sph.setFromVector3(camera.position.clone().sub(controls.target));
    sph.radius += (camDist.v - sph.radius) * (pop < 1 ? 1 - Math.exp(-5 * dt) : 0);
    const idle = t > 0 && performance.now() / 1000 - lastUser > 5;
    if (idle && !reduce.matches) {
      const goal = Math.sin(t * 0.18) * Math.min(0.32, m.frame.az ?? 0.32) + 0.12;
      sph.theta += (goal - sph.theta) * (1 - Math.exp(-0.6 * dt));
      const pol = (m.frame.polarMin + m.frame.polarMax) / 2;
      sph.phi += (pol - sph.phi) * (1 - Math.exp(-0.5 * dt));
      sph.radius += (camDist.v - sph.radius) * (1 - Math.exp(-0.5 * dt));
    }
    camera.position.setFromSpherical(sph).add(controls.target);
    controls.update();
    renderer.render(scene, camera);
  }
  resize();
  thumbsFor();
  loop();
  return { show, ok: true };
})();

renderAll();
renderSettings();
if (stage.ok) stage.show(byId(selectedId).type, true);
document.body.classList.add('ready');
if (token) connectLive();
