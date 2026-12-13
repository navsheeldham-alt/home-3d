// 3D models and animations for every device.
// Works in the browser (CanvasTexture) and in node (DataTexture) through `env`.
// Each factory returns { group, frame:{target,dist,polar}, update(state, dt, time) }.

export const PSCALE = { value: 500 };

export function createDeviceKit(THREE, addons, env) {
  const { RoundedBoxGeometry } = addons;
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const lerp = (a, b, k) => a + (b - a) * k;
  const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ---------- materials ----------
  const std = (color, rough = 0.4, metal = 0, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
  const M = {
    white: () => std(0xf4f3f0, 0.32),
    pearl: () => std(0xe9e7e2, 0.45),
    silver: () => std(0xc9ccd0, 0.22, 0.85),
    chrome: () => std(0xe8e8e8, 0.12, 1),
    graphite: () => std(0x2a2d31, 0.35, 0.3),
    black: () => std(0x0d0e10, 0.18, 0.2),
    rubber: () => std(0x3a3d42, 0.8),
  };
  const mesh = (geo, mat, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast; m.receiveShadow = true;
    return m;
  };
  const rbox = (w, h, d, r, mat, seg = 4) => mesh(new RoundedBoxGeometry(w, h, d, seg, r), mat);

  // ---------- canvas displays ----------
  function display(w, h) {
    const canvas = env.canvas(w, h);
    const ctx = canvas.getContext('2d');
    const texture = env.texture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const pot = (n) => (n & (n - 1)) === 0;
    if (!pot(w) || !pot(h)) { texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter; }
    texture.anisotropy = 4;
    let last = '';
    return {
      canvas, ctx, texture,
      draw(key, fn) { if (key === last) return; last = key; fn(ctx, w, h); env.refresh(texture, canvas); },
      force(fn) { fn(ctx, w, h); env.refresh(texture, canvas); last = ''; },
    };
  }
  const FONT = '"Manrope", "Segoe UI", "Helvetica Neue", Arial, sans-serif';

  // ---------- soft particles ----------
  function particles(n, color, opts = {}) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), alpha = new Float32Array(n), size = new Float32Array(n);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uScale: PSCALE, uSoft: { value: opts.soft ?? 0.5 } },
      vertexShader: `attribute float alpha; attribute float size; varying float vA; uniform float uScale;
        void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = size * uScale / max(0.05, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uSoft; varying float vA;
        void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c);
          float a = (1.0 - smoothstep(0.5 - uSoft*0.5, 0.5, d)) * vA; if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a); }`,
      transparent: true, depthWrite: false,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 5;
    const p = {
      points, mat, n, pos, alpha, size,
      vel: new Float32Array(n * 3), life: new Float32Array(n), max: new Float32Array(n).fill(1),
      flush() { geo.attributes.position.needsUpdate = true; geo.attributes.alpha.needsUpdate = true; geo.attributes.size.needsUpdate = true; },
    };
    return p;
  }

  // ---------- shared ground ring ----------
  function plinth(radius = 0.62) {
    const g = new THREE.Group();
    const top = mesh(new THREE.CylinderGeometry(radius, radius * 1.02, 0.04, 96), std(0xffffff, 0.6), false);
    top.position.y = -0.02; top.receiveShadow = true;
    g.add(top);
    return g;
  }

  // =====================================================================
  // WASHING MACHINE (front loader)
  // =====================================================================
  function washer() {
    const root = new THREE.Group();
    root.add(plinth(0.62));
    const group = new THREE.Group(); root.add(group);
    const W = 0.6, H = 0.85, D = 0.58;
    const body = new THREE.Group(); group.add(body);
    const rrect = (w, h, r, path) => {
      path.moveTo(-w + r, -h); path.lineTo(w - r, -h); path.quadraticCurveTo(w, -h, w, -h + r); path.lineTo(w, h - r); path.quadraticCurveTo(w, h, w - r, h);
      path.lineTo(-w + r, h); path.quadraticCurveTo(-w, h, -w, h - r); path.lineTo(-w, -h + r); path.quadraticCurveTo(-w, -h, -w + r, -h); return path;
    };
    { // hollow cabinet (so the drum shows through the door) + back
      const s = rrect(W / 2, H / 2, 0.035, new THREE.Shape());
      s.holes.push(rrect(W / 2 - 0.015, H / 2 - 0.015, 0.02, new THREE.Path()));
      const g = new THREE.ExtrudeGeometry(s, { depth: D - 0.06, bevelEnabled: false, curveSegments: 10 });
      const cab = mesh(g, M.white()); cab.position.set(0, H / 2 + 0.02, -D / 2); body.add(cab);
      const backP = mesh(new THREE.PlaneGeometry(W - 0.02, H - 0.02), std(0xdedcd8, 0.6)); backP.position.set(0, H / 2 + 0.02, -D / 2 + 0.001); backP.rotation.y = Math.PI; body.add(backP);
      const inside = mesh(new THREE.PlaneGeometry(W - 0.03, H - 0.03), std(0x2b2e33, 0.9), false); inside.position.set(0, H / 2 + 0.02, -D / 2 + 0.02); body.add(inside);
    }
    { // front panel with the porthole cut out
      const r = 0.035, w = W / 2, h = H / 2, s = rrect(w, h, r, new THREE.Shape());
      const hole = new THREE.Path(); hole.absarc(0, 0.4 - (H / 2 + 0.02), 0.19, 0, Math.PI * 2, true); s.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3, curveSegments: 48 });
      const front = mesh(g, M.white()); front.position.set(0, H / 2 + 0.02, D / 2 - 0.066); body.add(front);
    }
    // feet
    for (const [x, z] of [[-.25, .24], [.25, .24], [-.25, -.24], [.25, -.24]]) {
      const f = mesh(new THREE.CylinderGeometry(.022, .026, .03, 16), M.rubber());
      f.position.set(x, .015, z); group.add(f);
    }
    // top panel strip
    const panel = rbox(W - 0.03, 0.12, 0.02, 0.008, M.pearl());
    panel.position.set(0, H - 0.05, D / 2 + 0.005);
    group.add(panel);
    const drawer = rbox(0.16, 0.075, 0.02, 0.008, M.white());
    drawer.position.set(-0.19, H - 0.05, D / 2 + 0.012);
    group.add(drawer);
    const handle = mesh(new THREE.BoxGeometry(0.08, 0.008, 0.006), M.graphite());
    handle.position.set(-0.19, H - 0.075, D / 2 + 0.024); group.add(handle);
    // dial
    const dial = mesh(new THREE.CylinderGeometry(0.038, 0.04, 0.03, 48), M.silver());
    dial.rotation.x = Math.PI / 2; dial.position.set(0.22, H - 0.05, D / 2 + 0.025);
    group.add(dial);
    const dialMark = mesh(new THREE.BoxGeometry(0.006, 0.022, 0.004), M.graphite());
    dialMark.position.set(0, 0.016, 0.017);
    const dialPivot = new THREE.Group(); dialPivot.position.copy(dial.position); dialPivot.add(dialMark); group.add(dialPivot);
    // display
    const disp = display(256, 96);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.064), new THREE.MeshBasicMaterial({ map: disp.texture, toneMapped: false }));
    screen.position.set(0.035, H - 0.05, D / 2 + 0.0165);
    group.add(screen);

    // door
    const CY = 0.4, CZ = D / 2;
    const ring = mesh(new THREE.TorusGeometry(0.205, 0.028, 24, 96), M.silver());
    ring.position.set(0, CY, CZ + 0.03); group.add(ring);
    const bezel = mesh(new THREE.TorusGeometry(0.19, 0.012, 16, 96), M.graphite());
    bezel.position.set(0, CY, CZ + 0.045); group.add(bezel);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x35d0a0, transparent: true, opacity: 0, toneMapped: false });
    const glow = new THREE.Mesh(new THREE.TorusGeometry(0.236, 0.004, 8, 120), glowMat);
    glow.position.set(0, CY, CZ + 0.012); group.add(glow);
    const gasket = mesh(new THREE.CylinderGeometry(0.19, 0.175, 0.06, 64, 1, true), std(0x30343a, 0.7));
    gasket.rotation.x = Math.PI / 2; gasket.position.set(0, CY, CZ - 0.005); group.add(gasket);
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.3, 48, 12, 0, Math.PI * 2, 0, 0.68),
      new THREE.MeshStandardMaterial({ color: 0xd6e6f2, roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false }));
    glass.rotation.x = Math.PI / 2; glass.position.set(0, CY, CZ + 0.035 - 0.3 * Math.cos(0.68)); glass.renderOrder = 8;
    group.add(glass);

    // drum (rotates)
    const drum = new THREE.Group(); drum.position.set(0, CY, CZ - 0.2); group.add(drum);
    const perf = display(256, 256);
    perf.force((c, w, h) => {
      c.fillStyle = '#9aa0a8'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#5d636b';
      for (let y = 8; y < h; y += 16) for (let x = 8 + ((y / 16) % 2) * 8; x < w; x += 16) { c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fill(); }
      c.fillStyle = '#b8bec6'; c.fillRect(0, 0, w, 10); c.fillRect(0, 128, w, 10);
    });
    perf.texture.wrapS = perf.texture.wrapT = THREE.RepeatWrapping; perf.texture.repeat.set(4, 1);
    const drumMat = std(0xffffff, 0.35, 0.75, { map: perf.texture, side: THREE.BackSide, emissive: 0xff7a2a, emissiveIntensity: 0 });
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.34, 48, 1, true), drumMat);
    shell.rotation.x = Math.PI / 2; drum.add(shell);
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.18, 48), std(0x7f858d, 0.4, 0.7, { emissive: 0xff7a2a, emissiveIntensity: 0 }));
    back.position.z = -0.17; drum.add(back);
    for (let i = 0; i < 3; i++) { // lifters
      const l = mesh(new THREE.BoxGeometry(0.03, 0.022, 0.3), std(0xa9afb7, 0.3, 0.6), false);
      const a = i * Math.PI * 2 / 3; l.position.set(Math.cos(a) * 0.168, Math.sin(a) * 0.168, 0); l.rotation.z = a + Math.PI / 2; drum.add(l);
    }
    const warm = new THREE.PointLight(0xff8a3c, 0, 0.6, 1.5); warm.position.set(0, CY, CZ - 0.12); group.add(warm);

    // clothes (do not rotate with drum)
    const inner = new THREE.Group(); inner.position.copy(drum.position); group.add(inner);
    const palette = [0xe8505b, 0x3d7bd9, 0xf5c242, 0x2fb386, 0xf2f2f2, 0x8a5cd6, 0xff8f5a, 0x1f2a44];
    const clothes = palette.map((c, i) => {
      const g = new THREE.SphereGeometry(0.05, 16, 12);
      const p = g.attributes.position; // crumple
      for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k); const s = 1 + 0.22 * Math.sin(x * 61 + y * 37 + i * 4.1) * Math.cos(z * 53 - y * 29); p.setXYZ(k, x * s, y * s, z * s); }
      g.computeVertexNormals();
      const m = mesh(g, std(c, 0.85), false);
      m.scale.set(1.45, 0.5, 1.15);
      return { m, u: i / palette.length, z: -0.12 + (i % 4) * 0.075, r: 0.11 + (i % 3) * 0.02, spin: V3(Math.random(), Math.random(), Math.random()), ang: 0 };
    });
    clothes.forEach(c => inner.add(c.m));

    // water (front segment) + bubbles + steam
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x6fc6ff, roughness: 0.1, transparent: true, opacity: 0.55, depthWrite: false });
    const water = new THREE.Mesh(new THREE.BufferGeometry(), waterMat); water.position.set(0, 0, 0.1); water.renderOrder = 6; inner.add(water);
    const waterBack = new THREE.Mesh(new THREE.BufferGeometry(), waterMat); waterBack.position.set(0, 0, -0.12); waterBack.renderOrder = 6; inner.add(waterBack);
    let lastLevel = -1;
    function setWater(level) { // 0..1 of drum height
      if (Math.abs(level - lastLevel) < 0.002) return; lastLevel = level;
      const R = 0.172, h = level * 2 * R;
      if (h < 0.004) { water.visible = waterBack.visible = false; return; }
      water.visible = waterBack.visible = true;
      const yTop = -R + h, a = Math.acos(clamp(yTop / R, -1, 1));
      const s = new THREE.Shape();
      const a0 = -Math.PI / 2 - (Math.PI - a), a1 = -Math.PI / 2 + (Math.PI - a);
      s.moveTo(Math.cos(a0) * R, Math.sin(a0) * R);
      s.absarc(0, 0, R, a0, a1, false);
      s.lineTo(Math.cos(a0) * R, Math.sin(a0) * R);
      const g = new THREE.ShapeGeometry(s, 32);
      water.geometry.dispose(); water.geometry = g; waterBack.geometry = g;
    }
    const bub = particles(90, 0xffffff, { soft: 0.6 });
    inner.add(bub.points);
    const steam = particles(70, 0xffffff, { soft: 1 });
    steam.points.position.set(0, CY, CZ + 0.08); group.add(steam.points);

    let drumAngle = 0, drumSpeed = 0, dir = 1, dirT = 0, level = 0, glowA = 0, heat = 0, wob = 0;
    const R0 = 0.172;

    function update(st, dt, t) {
      const phase = st.on ? (st.phase || 'idle') : 'off';
      const running = st.on && st.running && !st.paused;
      // target drum speed (rad/s) and water level
      let target = 0, wl = 0, foam = 0, wantHeat = 0;
      if (running) {
        if (phase === 'wash') { target = 3.2; wl = 0.34; foam = 1; }
        else if (phase === 'rinse') { target = 3.6; wl = 0.4; foam = 0.25; }
        else if (phase === 'spin') { target = 38; wl = 0; }
        else if (phase === 'dry') { target = 2.6; wl = 0; wantHeat = 1; }
      } else if (st.on && st.paused && (phase === 'wash' || phase === 'rinse')) wl = phase === 'wash' ? 0.34 : 0.4;
      // alternate direction while tumbling
      if (running && phase !== 'spin') { dirT += dt; if (dirT > 4.5) { dirT = 0; dir = -dir; } } else if (phase === 'spin') dir = 1;
      const wantSpeed = target * dir;
      drumSpeed = damp(drumSpeed, (Math.abs(drumSpeed) > 0.4 && Math.sign(drumSpeed) !== Math.sign(wantSpeed) && wantSpeed !== 0) ? 0 : wantSpeed, phase === 'spin' ? 0.9 : 2.5, dt);
      drumAngle += drumSpeed * dt;
      drum.rotation.z = drumAngle;
      level = damp(level, wl, 0.6, dt); setWater(level);
      heat = damp(heat, wantHeat, 0.8, dt);
      drumMat.emissiveIntensity = heat * 0.35; back.material.emissiveIntensity = heat * 0.45; warm.intensity = heat * 0.9;
      waterMat.color.setHex(phase === 'rinse' ? 0x9ad8ff : 0x6fc6ff);
      // vibration in spin
      wob = Math.abs(drumSpeed) > 20 ? Math.min(1, (Math.abs(drumSpeed) - 20) / 18) : 0;
      group.position.x = Math.sin(t * 61) * 0.0018 * wob; group.position.z = Math.cos(t * 47) * 0.0012 * wob;
      // clothes
      const sp = Math.abs(drumSpeed), sgn = Math.sign(drumSpeed) || 1;
      clothes.forEach((c, i) => {
        let x, y;
        if (sp > 12) { // pinned to wall
          const pin = clamp((sp - 12) / 10, 0, 1);
          c.ang = drumAngle + i * (Math.PI * 2 / clothes.length);
          const rr = lerp(c.r, 0.15, pin);
          x = Math.cos(c.ang) * rr; y = Math.sin(c.ang) * rr;
          c.m.rotation.z = c.ang;
        } else if (sp > 0.25) {
          c.u = (c.u + sp * dt * 0.16 * (0.85 + (i % 3) * 0.12)) % 1;
          const bot = -Math.PI / 2, liftEnd = bot + sgn * Math.PI * (0.62 + (i % 2) * 0.12);
          if (c.u < 0.62) {
            const a = lerp(bot + sgn * 0.15, liftEnd, c.u / 0.62);
            x = Math.cos(a) * 0.15; y = Math.sin(a) * 0.15;
          } else {
            const s = (c.u - 0.62) / 0.38;
            const sx = Math.cos(liftEnd) * 0.15, sy = Math.sin(liftEnd) * 0.15;
            const ex = sgn * 0.03 * ((i % 3) - 1), ey = -0.12;
            x = lerp(sx, ex, s); y = sy + (ey - sy) * s * s + Math.sin(s * Math.PI) * 0.02;
          }
          c.m.rotation.x += c.spin.x * dt * 3 * (sp / 3); c.m.rotation.y += c.spin.y * dt * 3 * (sp / 3);
        } else { // resting pile
          x = (-0.09 + (i % 4) * 0.06) * (i < 4 ? 1 : 0.7);
          y = -R0 + 0.045 + (i >= 4 ? 0.04 : 0);
        }
        c.m.position.x = damp(c.m.position.x, x, sp > 12 ? 40 : 14, dt);
        c.m.position.y = damp(c.m.position.y, y, sp > 12 ? 40 : 14, dt);
        c.m.position.z = c.z;
        // keep inside drum
        const rr = Math.hypot(c.m.position.x, c.m.position.y);
        if (rr > 0.155) { c.m.position.x *= 0.155 / rr; c.m.position.y *= 0.155 / rr; }
      });
      // bubbles
      const yTop = -R0 + level * 2 * R0;
      for (let i = 0; i < bub.n; i++) {
        if (bub.life[i] <= 0) {
          if (foam > 0 && level > 0.08 && Math.random() < foam * 0.6) {
            bub.life[i] = bub.max[i] = 0.8 + Math.random() * 1.4;
            const xx = (Math.random() * 2 - 1) * 0.15;
            bub.pos[i * 3] = xx; bub.pos[i * 3 + 1] = -R0 + Math.random() * (yTop + R0) * 0.8; bub.pos[i * 3 + 2] = 0.08 + Math.random() * 0.04;
            bub.vel[i * 3] = (Math.random() - .5) * 0.02 + drumSpeed * 0.006; bub.vel[i * 3 + 1] = 0.05 + Math.random() * 0.06;
            bub.size[i] = 0.006 + Math.random() * 0.012;
          } else { bub.alpha[i] = 0; continue; }
        }
        bub.life[i] -= dt;
        bub.pos[i * 3] += bub.vel[i * 3] * dt; bub.pos[i * 3 + 1] += bub.vel[i * 3 + 1] * dt;
        if (bub.pos[i * 3 + 1] > yTop) { bub.pos[i * 3 + 1] = yTop; bub.vel[i * 3 + 1] = 0; }
        const k = bub.life[i] / bub.max[i];
        bub.alpha[i] = Math.min(1, k * 3) * 0.85 * Math.min(1, level * 6);
      }
      bub.flush();
      // steam during drying (rises in front of the door)
      for (let i = 0; i < steam.n; i++) {
        if (steam.life[i] <= 0) {
          if (heat > 0.3 && Math.random() < 0.08) {
            steam.life[i] = steam.max[i] = 1.6 + Math.random();
            const a = Math.random() * Math.PI * 2, r = Math.random() * 0.12;
            steam.pos[i * 3] = Math.cos(a) * r; steam.pos[i * 3 + 1] = 0.05 + Math.sin(a) * r * 0.5; steam.pos[i * 3 + 2] = 0;
            steam.vel[i * 3] = (Math.random() - .5) * 0.03; steam.vel[i * 3 + 1] = 0.08 + Math.random() * 0.05;
            steam.size[i] = 0.05 + Math.random() * 0.05;
          } else { steam.alpha[i] = 0; continue; }
        }
        steam.life[i] -= dt;
        steam.pos[i * 3] += steam.vel[i * 3] * dt; steam.pos[i * 3 + 1] += steam.vel[i * 3 + 1] * dt; steam.size[i] += dt * 0.03;
        const k = steam.life[i] / steam.max[i];
        steam.alpha[i] = Math.sin(k * Math.PI) * 0.22 * heat;
      }
      steam.flush();
      // done ring glow + dial
      const wantGlow = st.on ? (phase === 'done' ? 1 : running ? 0.45 : 0.18) : 0;
      glowA = damp(glowA, wantGlow, 3, dt);
      glowMat.opacity = glowA * (phase === 'done' ? 0.75 + 0.25 * Math.sin(t * 3) : 1);
      glowMat.color.setHex(phase === 'dry' ? 0xff9a4a : phase === 'done' ? 0x35d0a0 : 0x4aa8ff);
      const dialTarget = { off: 0, idle: 0.4, wash: 1.2, rinse: 2, spin: 2.8, dry: 3.6, done: 4.4 }[phase] ?? 0;
      dialPivot.rotation.z = damp(dialPivot.rotation.z, -dialTarget, 4, dt);
      // display
      const mins = Math.max(0, Math.ceil(st.left ?? 0));
      const key = st.on ? `${phase}|${mins}|${st.paused ? 1 : 0}|${Math.floor(t * 2) % 2}` : 'off';
      disp.draw(key, (c, w, h) => {
        c.fillStyle = '#0b0d10'; c.fillRect(0, 0, w, h);
        if (!st.on) return;
        c.fillStyle = phase === 'done' ? '#47e0b0' : '#7cc8ff';
        c.font = `700 52px ${FONT}`; c.textBaseline = 'middle';
        const shown = phase === 'idle' ? Math.ceil(st.total || 0) : mins;
        const txt = phase === 'done' ? 'End' : `${Math.floor(shown / 60)}:${String(shown % 60).padStart(2, '0')}`;
        c.textAlign = 'left'; c.fillText(txt, 16, h / 2 + 2);
        const stages = ['wash', 'rinse', 'spin', 'dry'];
        stages.forEach((s, i) => {
          const on = s === phase;
          c.fillStyle = on ? (st.paused && Math.floor(t * 2) % 2 ? '#2a3340' : '#7cc8ff') : '#2a3340';
          c.fillRect(w - 70 + (i % 2) * 30, 18 + Math.floor(i / 2) * 32, 22, 22);
        });
      });
    }
    return { group: root, update, frame: { target: V3(0, 0.44, 0), dist: 1.75, polarMin: 1.05, polarMax: 1.5, az: 0.95 } };
  }

  // =====================================================================
  // AIR CONDITIONER (wall split unit)
  // =====================================================================
  function ac() {
    const group = new THREE.Group();
    const wall = rbox(1.5, 1.25, 0.05, 0.02, std(0xe9e4dc, 0.9), 2);
    wall.position.set(0, 0.7, -0.2); group.add(wall);
    group.add(plinth(0.75));
    const unit = new THREE.Group(); unit.position.set(0, 1.0, 0); group.add(unit);
    const body = rbox(1.0, 0.3, 0.24, 0.06, M.white(), 6);
    unit.add(body);
    const face = rbox(0.96, 0.2, 0.02, 0.01, M.pearl());
    face.position.set(0, 0.035, 0.118); unit.add(face);
    const vent = mesh(new THREE.BoxGeometry(0.9, 0.06, 0.16), std(0x1a1d21, 0.9));
    vent.position.set(0, -0.12, 0.04); unit.add(vent);
    for (let i = 0; i < 9; i++) {
      const v = mesh(new THREE.BoxGeometry(0.004, 0.05, 0.1), std(0x2f3338, 0.7), false);
      v.position.set(-0.4 + i * 0.1, -0.12, 0.07); unit.add(v);
    }
    const hinge = new THREE.Group(); hinge.position.set(0, -0.098, 0.12); unit.add(hinge);
    const flap = rbox(0.9, 0.075, 0.01, 0.004, M.white(), 2);
    flap.position.set(0, -0.0375, 0); hinge.add(flap);
    const disp = display(256, 96);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.075), new THREE.MeshBasicMaterial({ map: disp.texture, transparent: true, toneMapped: false }));
    screen.position.set(0.33, 0.035, 0.1295); unit.add(screen);
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.006, 16), new THREE.MeshBasicMaterial({ color: 0x3fd4ff, toneMapped: false }));
    led.position.set(0.455, -0.035, 0.1296); unit.add(led);
    const pipe = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.9, 16), M.white());
    pipe.position.set(0.42, 0.45, -0.15); group.add(pipe);

    const air = particles(520, 0x7fd0ff, { soft: 1 });
    air.points.position.copy(unit.position); group.add(air.points);
    let open = 0, swing = 0, emit = 0;
    const colors = { cool: 0x6cc8ff, dry: 0x7fe3cf, fan: 0xc8d2dc };

    function update(st, dt, t) {
      const on = !!st.on;
      open = damp(open, on ? 1 : 0, 2.2, dt);
      swing = on ? Math.sin(t * 0.9) * 0.12 : 0;
      hinge.rotation.x = -open * (0.95 + swing);
      led.material.color.setHex(on ? colors[st.mode] || colors.cool : 0x3a3d42);
      air.mat.uniforms.uColor.value.setHex(colors[st.mode] || colors.cool);
      const strength = on ? (st.mode === 'fan' ? 0.8 : st.mode === 'dry' ? 0.55 : 1) : 0;
      emit += dt * 230 * strength * open;
      const dirY = -Math.sin(open * (0.95 + swing) - 0.35), dirZ = Math.cos(open * (0.95 + swing) - 0.35);
      for (let i = 0; i < air.n; i++) {
        if (air.life[i] <= 0) {
          if (emit >= 1) {
            emit -= 1;
            air.life[i] = air.max[i] = 1.4 + Math.random() * 0.9;
            air.pos[i * 3] = (Math.random() * 2 - 1) * 0.42; air.pos[i * 3 + 1] = -0.15; air.pos[i * 3 + 2] = 0.13;
            const s = 0.35 + Math.random() * 0.25;
            air.vel[i * 3] = (Math.random() - .5) * 0.08; air.vel[i * 3 + 1] = dirY * s; air.vel[i * 3 + 2] = dirZ * s;
            air.size[i] = 0.07 + Math.random() * 0.07;
          } else { air.alpha[i] = 0; continue; }
        }
        air.life[i] -= dt;
        air.vel[i * 3 + 1] -= dt * (st.mode === 'cool' ? 0.12 : 0.03); // cold air sinks
        air.pos[i * 3] += air.vel[i * 3] * dt; air.pos[i * 3 + 1] += air.vel[i * 3 + 1] * dt; air.pos[i * 3 + 2] += air.vel[i * 3 + 2] * dt;
        air.pos[i * 3] += Math.sin(t * 2 + i) * 0.01 * dt;
        air.size[i] += dt * 0.03;
        const k = air.life[i] / air.max[i];
        air.alpha[i] = Math.min(1, (1 - k) * 5) * k * 0.16;
      }
      air.flush();
      const key = on ? `${st.mode}|${st.temp}` : 'off';
      disp.draw(key, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        if (!on) return;
        c.fillStyle = '#2aa9e6'; c.font = `800 72px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(`${st.temp}°`, w / 2 - 20, h / 2 + 4);
        c.font = `700 22px ${FONT}`; c.fillText({ cool: 'COOL', dry: 'DRY', fan: 'FAN' }[st.mode] || '', w - 44, h / 2 + 2);
      });
    }
    return { group, update, frame: { target: V3(0, 0.82, 0), dist: 2.15, polarMin: 1.1, polarMax: 1.62, az: 0.85 } };
  }

  // =====================================================================
  // CEILING FAN
  // =====================================================================
  function fan() {
    const group = new THREE.Group();
    group.add(plinth(0.62));
    const top = 1.4;
    const ceiling = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.012, 48), M.white(), false);
    ceiling.position.y = top + 0.015; group.add(ceiling);
    const canopy = mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.06, 32), M.white());
    canopy.position.y = top - 0.03; group.add(canopy);
    const rod = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 16), M.white());
    rod.position.y = top - 0.21; group.add(rod);
    const hub = new THREE.Group(); hub.position.y = top - 0.4; group.add(hub);
    const pts = [[0, 0.06], [0.07, 0.06], [0.11, 0.035], [0.12, 0], [0.11, -0.03], [0.06, -0.05], [0, -0.055]].map(([x, y]) => new THREE.Vector2(x, y));
    const motor = mesh(new THREE.LatheGeometry(pts, 48), M.white());
    hub.add(motor);
    const trim = mesh(new THREE.TorusGeometry(0.118, 0.006, 8, 64), M.silver());
    trim.rotation.x = Math.PI / 2; hub.add(trim);
    const rotor = new THREE.Group(); hub.add(rotor);
    const bs = new THREE.Shape();
    bs.moveTo(0.1, -0.03); bs.quadraticCurveTo(0.35, -0.065, 0.62, -0.05); bs.quadraticCurveTo(0.68, 0, 0.62, 0.05); bs.quadraticCurveTo(0.35, 0.07, 0.1, 0.03); bs.lineTo(0.1, -0.03);
    const bgeo = new THREE.ExtrudeGeometry(bs, { depth: 0.008, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 16 });
    bgeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const b = mesh(bgeo, std(0xf6f5f2, 0.35));
      const holder = new THREE.Group(); holder.rotation.y = i * Math.PI * 2 / 3;
      b.rotation.x = 0.12; b.position.y = -0.005; holder.add(b); rotor.add(holder);
      const arm = mesh(new THREE.BoxGeometry(0.1, 0.012, 0.03), M.silver());
      arm.position.set(0.1, 0, 0); holder.add(arm);
    }
    const kit = mesh(new THREE.SphereGeometry(0.07, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, emissive: 0xfff1d6, emissiveIntensity: 0 }));
    kit.position.y = -0.055; hub.add(kit);
    const air = particles(160, 0xb9d9ea, { soft: 1 });
    air.points.position.y = hub.position.y; group.add(air.points);
    let speed = 0, ang = 0;
    function update(st, dt, t) {
      const lvl = st.on ? (st.speed || 3) : 0;
      speed = damp(speed, lvl * 2.6, lvl > speed / 2.6 ? 0.9 : 0.45, dt);
      ang += speed * dt; rotor.rotation.y = ang;
      kit.material.emissiveIntensity = damp(kit.material.emissiveIntensity, st.on ? 0.25 : 0, 3, dt);
      for (let i = 0; i < air.n; i++) {
        if (air.life[i] <= 0) {
          if (speed > 0.5 && Math.random() < speed * 0.012) {
            air.life[i] = air.max[i] = 1.4 + Math.random();
            const a = Math.random() * Math.PI * 2, r = 0.15 + Math.random() * 0.45;
            air.pos[i * 3] = Math.cos(a) * r; air.pos[i * 3 + 1] = -0.06; air.pos[i * 3 + 2] = Math.sin(a) * r;
            air.vel[i * 3] = a; air.vel[i * 3 + 1] = r; air.size[i] = 0.05 + Math.random() * 0.05;
          } else { air.alpha[i] = 0; continue; }
        }
        air.life[i] -= dt;
        air.vel[i * 3] += dt * speed * 0.18; air.vel[i * 3 + 1] += dt * 0.08;
        air.pos[i * 3] = Math.cos(air.vel[i * 3]) * air.vel[i * 3 + 1]; air.pos[i * 3 + 2] = Math.sin(air.vel[i * 3]) * air.vel[i * 3 + 1];
        air.pos[i * 3 + 1] -= dt * (0.2 + speed * 0.06);
        const k = air.life[i] / air.max[i];
        air.alpha[i] = Math.sin(k * Math.PI) * 0.16;
      }
      air.flush();
    }
    return { group, update, frame: { target: V3(0, 0.95, 0), dist: 2.3, polarMin: 1.2, polarMax: 1.75, az: 0.6, orbit360: true } };
  }

  // =====================================================================
  // TABLE LAMP
  // =====================================================================
  function lamp() {
    const group = new THREE.Group();
    group.add(plinth(0.42));
    const basePts = [[0, 0], [0.13, 0], [0.135, 0.01], [0.12, 0.03], [0.05, 0.05], [0.02, 0.06], [0, 0.06]].map(([x, y]) => new THREE.Vector2(x, y));
    const base = mesh(new THREE.LatheGeometry(basePts, 48), std(0x24404a, 0.25, 0.3)); group.add(base);
    const stem = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.42, 16), M.chrome()); stem.position.y = 0.27; group.add(stem);
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.2 });
    const bulb = mesh(new THREE.SphereGeometry(0.045, 32, 16), bulbMat, false); bulb.position.y = 0.52; group.add(bulb);
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0xf3ece0, roughness: 0.95, side: THREE.DoubleSide, emissive: 0xffc27a, emissiveIntensity: 0 });
    const shade = mesh(new THREE.CylinderGeometry(0.16, 0.25, 0.27, 64, 1, true), shadeMat); shade.position.y = 0.56; group.add(shade);
    const rim = mesh(new THREE.TorusGeometry(0.25, 0.004, 8, 96), M.silver()); rim.rotation.x = Math.PI / 2; rim.position.y = 0.425; group.add(rim);
    const light = new THREE.PointLight(0xffc98a, 0, 3, 1.6); light.position.y = 0.5; light.castShadow = false; group.add(light);
    let b = 0;
    function update(st, dt) {
      const want = st.on ? (st.level ?? 80) / 100 : 0;
      b = damp(b, want, 5, dt);
      const col = st.tone === 'cool' ? 0xdfeaff : 0xffc98a;
      light.color.setHex(col); bulbMat.emissive.setHex(st.tone === 'cool' ? 0xeef4ff : 0xffd9a0);
      shadeMat.emissive.setHex(st.tone === 'cool' ? 0xd8e6ff : 0xffbf73);
      bulbMat.emissiveIntensity = b * 4; shadeMat.emissiveIntensity = b * 1.15; light.intensity = b * 7;
    }
    return { group, update, frame: { target: V3(0, 0.36, 0), dist: 1.65, polarMin: 0.9, polarMax: 1.5, az: 0.7, orbit360: true } };
  }

  // =====================================================================
  // TV
  // =====================================================================
  function tv() {
    const group = new THREE.Group();
    group.add(plinth(0.8));
    const cab = rbox(1.3, 0.22, 0.38, 0.02, std(0x8a6a4e, 0.6)); cab.position.y = 0.11; group.add(cab);
    for (const x of [-0.33, 0.33]) { const s = mesh(new THREE.BoxGeometry(0.6, 0.15, 0.005), std(0x6e533c, 0.7), false); s.position.set(x, 0.11, 0.191); group.add(s); }
    const stand = mesh(new THREE.BoxGeometry(0.3, 0.012, 0.16), M.graphite()); stand.position.y = 0.226; group.add(stand);
    const neck = mesh(new THREE.BoxGeometry(0.06, 0.1, 0.02), M.graphite()); neck.position.set(0, 0.28, -0.03); group.add(neck);
    const panel = rbox(1.22, 0.7, 0.035, 0.012, M.black()); panel.position.set(0, 0.66, 0); group.add(panel);
    const scr = display(512, 288);
    const screenMat = new THREE.MeshBasicMaterial({ map: scr.texture, toneMapped: false, color: 0x000000 });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.19, 0.67), screenMat); screen.position.set(0, 0.66, 0.0181); group.add(screen);
    const gloss = new THREE.Mesh(new THREE.PlaneGeometry(1.19, 0.67), new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.08, metalness: 0.5, transparent: true, opacity: 0.35, depthWrite: false }));
    gloss.position.set(0, 0.66, 0.0184); group.add(gloss);
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.004, 12), new THREE.MeshBasicMaterial({ color: 0xff3b3b, toneMapped: false }));
    led.position.set(0.55, 0.318, 0.019); group.add(led);
    const tvLight = new THREE.PointLight(0x88aaff, 0, 2.5, 1.5); tvLight.position.set(0, 0.66, 0.4); group.add(tvLight);
    let on = 0, frame = 0;
    const cloud = [...Array(6)].map((_, i) => ({ x: i * 110, y: 40 + (i % 3) * 22, s: 0.6 + (i % 2) * 0.5 }));
    function drawChannel(c, w, h, ch, t) {
      if (ch === 0) { // sunset hills
        const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ff7a59'); g.addColorStop(0.55, '#ffc46b'); g.addColorStop(1, '#ffe3a3');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        c.fillStyle = '#fff1c9'; c.beginPath(); c.arc(w * 0.66, h * 0.52 + Math.sin(t * 0.2) * 6, 44, 0, 7); c.fill();
        c.fillStyle = 'rgba(255,255,255,.7)';
        cloud.forEach(k => { const x = ((k.x + t * 14 * k.s) % (w + 160)) - 80; c.beginPath(); c.ellipse(x, k.y, 46 * k.s, 12 * k.s, 0, 0, 7); c.fill(); });
        const hill = (col, base, amp, f, sp) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 8) c.lineTo(x, base + Math.sin(x * f + t * sp) * amp + Math.sin(x * f * 2.3) * amp * 0.4); c.lineTo(w, h); c.fill(); };
        hill('#e4685a', h * 0.66, 14, 0.012, 0.05); hill('#b8474f', h * 0.76, 16, 0.009, 0.1); hill('#6d2c45', h * 0.88, 12, 0.014, 0.18);
      } else if (ch === 1) { // ocean
        const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#8fe0ff'); g.addColorStop(0.45, '#dff6ff'); g.addColorStop(0.46, '#2b9fd8'); g.addColorStop(1, '#0b4f8c');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        for (let k = 0; k < 7; k++) {
          c.strokeStyle = `rgba(255,255,255,${0.15 + k * 0.08})`; c.lineWidth = 2 + k * 0.6; c.beginPath();
          const y0 = h * 0.5 + k * 20;
          for (let x = 0; x <= w; x += 6) c.lineTo(x, y0 + Math.sin(x * 0.03 + t * (1 + k * 0.3) + k) * (2 + k));
          c.stroke();
        }
        const bx = (t * 30) % (w + 80) - 40, by = h * 0.47 + Math.sin(t * 1.6) * 3;
        c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(bx, by - 34); c.lineTo(bx + 22, by - 4); c.lineTo(bx, by - 4); c.fill();
        c.fillStyle = '#e8505b'; c.fillRect(bx - 16, by - 4, 40, 8);
      } else { // aurora
        c.fillStyle = '#071a2b'; c.fillRect(0, 0, w, h);
        for (let k = 0; k < 4; k++) {
          const g = c.createLinearGradient(0, h * 0.1, 0, h * 0.75);
          const hue = 150 + k * 28 + Math.sin(t * 0.3 + k) * 20;
          g.addColorStop(0, `hsla(${hue},90%,65%,0)`); g.addColorStop(0.5, `hsla(${hue},90%,62%,.55)`); g.addColorStop(1, `hsla(${hue},90%,62%,0)`);
          c.fillStyle = g; c.beginPath(); c.moveTo(0, h);
          for (let x = 0; x <= w; x += 8) c.lineTo(x, h * 0.35 + Math.sin(x * 0.012 + t * 0.6 + k * 1.7) * 40 + Math.sin(x * 0.03 + t * 0.9) * 10);
          c.lineTo(w, h); c.fill();
        }
        c.fillStyle = 'rgba(255,255,255,.8)';
        for (let i = 0; i < 50; i++) { const x = (i * 97) % w, y = (i * 53) % (h * 0.5); c.fillRect(x, y, 1.6, 1.6); }
        c.fillStyle = '#04101b'; c.beginPath(); c.moveTo(0, h);
        for (let x = 0; x <= w; x += 16) c.lineTo(x, h * 0.86 - Math.abs(Math.sin(x * 0.05)) * 26); c.lineTo(w, h); c.fill();
      }
    }
    function update(st, dt, t) {
      on = damp(on, st.on ? 1 : 0, 4, dt);
      led.material.color.setHex(st.on ? 0x37d67a : 0xff3b3b);
      screenMat.color.setScalar(on);
      tvLight.intensity = on * 0.9;
      tvLight.color.setHex([0xffa46b, 0x6cc6ff, 0x5dffc5][st.channel || 0]);
      frame += dt;
      if (on > 0.02 && frame > 1 / 30) {
        frame = 0;
        scr.force((c, w, h) => {
          drawChannel(c, w, h, st.channel || 0, t);
          if (on < 0.98) { c.fillStyle = `rgba(0,0,0,${1 - on})`; c.fillRect(0, 0, w, h); }
        });
      }
    }
    return { group, update, frame: { target: V3(0, 0.52, 0), dist: 2.25, polarMin: 1.1, polarMax: 1.55, az: 0.85 } };
  }

  // =====================================================================
  // GEYSER (water heater)
  // =====================================================================
  function geyser() {
    const group = new THREE.Group();
    const wall = rbox(1.1, 1.4, 0.05, 0.02, std(0xdfe7e6, 0.9), 2); wall.position.set(0, 0.75, -0.22); group.add(wall);
    // tiles
    const tile = display(256, 256);
    tile.force((c, w, h) => { c.fillStyle = '#e4ecea'; c.fillRect(0, 0, w, h); c.strokeStyle = '#c9d6d3'; c.lineWidth = 4; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, h); c.stroke(); c.beginPath(); c.moveTo(0, i * 64); c.lineTo(w, i * 64); c.stroke(); } });
    tile.texture.wrapS = tile.texture.wrapT = THREE.RepeatWrapping; tile.texture.repeat.set(2, 2.5);
    wall.material.map = tile.texture; wall.material.color.setHex(0xffffff);
    group.add(plinth(0.6));
    const tank = new THREE.Group(); tank.position.set(0, 0.95, 0); group.add(tank);
    const body = mesh(new THREE.CapsuleGeometry(0.2, 0.42, 12, 48), M.white()); tank.add(body);
    const band = mesh(new THREE.CylinderGeometry(0.203, 0.203, 0.05, 48, 1, true), std(0x2b5c6b, 0.4, 0.2)); band.position.y = -0.18; tank.add(band);
    for (const x of [-0.08, 0.08]) {
      const p = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.4, 16), M.chrome()); p.position.set(x, 0.53, 0); group.add(p);
      const v = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 16), x < 0 ? std(0x2f7dd6, 0.4) : std(0xe2553f, 0.4)); v.position.set(x, 0.42, 0); group.add(v);
    }
    const disp = display(256, 256);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.095, 64), new THREE.MeshBasicMaterial({ map: disp.texture, toneMapped: false }));
    const faceHolder = new THREE.Group(); faceHolder.position.set(0, 0.05, 0.2); tank.add(faceHolder);
    const bezel = mesh(new THREE.TorusGeometry(0.1, 0.01, 12, 64), M.silver()); faceHolder.add(bezel);
    face.position.z = 0.004; faceHolder.add(face);
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.012, 16), new THREE.MeshBasicMaterial({ color: 0x444444, toneMapped: false }));
    lamp.position.set(0, -0.13, 0.198); tank.add(lamp);
    const heatLight = new THREE.PointLight(0xff7a3c, 0, 1.2, 1.5); heatLight.position.set(0, 0.95, 0.35); group.add(heatLight);
    const steam = particles(60, 0xffffff, { soft: 1 }); steam.points.position.set(0, 1.25, 0.05); group.add(steam.points);
    let heatGlow = 0;
    function update(st, dt, t) {
      const heating = st.on && st.water < st.target - 0.3;
      heatGlow = damp(heatGlow, heating ? 1 : 0, 2, dt);
      lamp.material.color.setHex(!st.on ? 0x444444 : heating ? (Math.sin(t * 4) > 0 ? 0xff5a36 : 0xc23a20) : 0x2fd28a);
      heatLight.intensity = heatGlow * (0.5 + 0.2 * Math.sin(t * 3));
      for (let i = 0; i < steam.n; i++) {
        if (steam.life[i] <= 0) {
          if (st.on && st.water > 45 && Math.random() < 0.03 * (st.water - 40) / 30) {
            steam.life[i] = steam.max[i] = 1.6 + Math.random();
            steam.pos[i * 3] = (Math.random() - 0.5) * 0.25; steam.pos[i * 3 + 1] = 0; steam.pos[i * 3 + 2] = 0.12 + Math.random() * 0.1;
            steam.vel[i * 3] = (Math.random() - 0.5) * 0.04; steam.vel[i * 3 + 1] = 0.07 + Math.random() * 0.06; steam.size[i] = 0.04 + Math.random() * 0.04;
          } else { steam.alpha[i] = 0; continue; }
        }
        steam.life[i] -= dt; steam.pos[i * 3] += steam.vel[i * 3] * dt; steam.pos[i * 3 + 1] += steam.vel[i * 3 + 1] * dt; steam.size[i] += dt * 0.04;
        const k = steam.life[i] / steam.max[i]; steam.alpha[i] = Math.sin(k * Math.PI) * 0.3;
      }
      steam.flush();
      const temp = Math.round(st.water);
      disp.draw(`${st.on}|${temp}|${st.target}|${heating}`, (c, w, h) => {
        c.fillStyle = '#0c1114'; c.fillRect(0, 0, w, h);
        if (!st.on) return;
        const f = clamp((st.water - 20) / 55, 0, 1), tf = clamp((st.target - 20) / 55, 0, 1);
        c.lineWidth = 16; c.lineCap = 'round';
        c.strokeStyle = '#1f2a30'; c.beginPath(); c.arc(w / 2, h / 2, 104, Math.PI * 0.75, Math.PI * 2.25); c.stroke();
        const g = c.createLinearGradient(0, h, w, 0); g.addColorStop(0, '#36b3ff'); g.addColorStop(0.6, '#ffb03a'); g.addColorStop(1, '#ff4d2e');
        c.strokeStyle = g; c.beginPath(); c.arc(w / 2, h / 2, 104, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * f)); c.stroke();
        const ta = Math.PI * (0.75 + 1.5 * tf); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(w / 2 + Math.cos(ta) * 104, h / 2 + Math.sin(ta) * 104, 7, 0, 7); c.fill();
        c.fillStyle = '#ffffff'; c.font = `700 78px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`${temp}°`, w / 2 + 8, h / 2 - 4);
        c.font = `700 24px ${FONT}`; c.fillStyle = heating ? '#ff8a4a' : '#47e0a0'; c.fillText(heating ? 'HEATING' : 'READY', w / 2, h / 2 + 56);
      });
    }
    return { group, update, frame: { target: V3(0, 0.82, 0), dist: 2.0, polarMin: 1.1, polarMax: 1.6, az: 0.85 } };
  }

  // =====================================================================
  // SMART PLUG (for live devices of unknown kind)
  // =====================================================================
  function plug() {
    const group = new THREE.Group();
    const wall = rbox(0.9, 0.9, 0.05, 0.02, std(0xe9e4dc, 0.9), 2); wall.position.set(0, 0.45, -0.1); group.add(wall);
    group.add(plinth(0.5));
    const body = rbox(0.2, 0.2, 0.12, 0.05, M.white(), 6); body.position.set(0, 0.45, 0); group.add(body);
    const face = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.01, 48), M.pearl()); face.rotation.x = Math.PI / 2; face.position.set(0, 0.45, 0.062); group.add(face);
    for (const x of [-0.025, 0.025]) { const h = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 16), M.black()); h.rotation.x = Math.PI / 2; h.position.set(x, 0.45, 0.066); group.add(h); }
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x35d0a0, transparent: true, opacity: 0, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.004, 8, 64), ringMat); ring.position.set(0, 0.45, 0.064); group.add(ring);
    function update(st, dt, t) { ringMat.opacity = damp(ringMat.opacity, st.on ? 0.8 + 0.2 * Math.sin(t * 2) : 0, 4, dt); }
    return { group, update, frame: { target: V3(0, 0.42, 0), dist: 1.3, polarMin: 1.1, polarMax: 1.55, az: 0.8 } };
  }

  return { washer, ac, fan, lamp, tv, geyser, plug };
}
