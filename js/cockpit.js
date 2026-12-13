/* First-person cockpit: low-poly interiors (one per car type), steering wheel that turns with the car, animated arms/hands,
 * working gauges (speedo, tacho, gear), centre display, wipers, and a right-hand gear-change animation.
 * Interiors: sedan (hatchback + taxi), suv (pickup), sports, police. Car-local space: x right, y up, front = -Z. Driver sits on the left.
 * (Three.js r149 global THREE)
 */
const Cockpit = (() => {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  // these are re-pointed per car (setCar); arms keep references to SH_L / SH_R so they are mutated in place
  const EYE = V(-0.42, 1.17, 0.05), WHEEL_C = V(-0.42, 0.86, -0.42), SH_L = V(-0.64, 0.98, 0.14), SH_R = V(-0.2, 0.98, 0.14), KNOB_BASE = V(-0.07, 0.77, -0.42);
  let WHEEL_TILT = -0.5, WHEEL_R = 0.185, STICK_LEN = 0.14;
  const M4 = new THREE.Matrix4();

  const mat = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: 0.85, metalness: 0.05 }, o));
  const MT = {
    dark: mat(0x15181d), black: mat(0x0b0c0e), plastic: mat(0x3a404a), metal: mat(0xaab2bd, { metalness: 0.6, roughness: 0.35 }),
    skin: mat(0xc99070, { roughness: 0.7 }), sleeve: mat(0x2b3c58), cuff: mat(0xe9edf2), watch: mat(0x22262d, { metalness: 0.5 }),
    trim: mat(0x3b82f6), body: mat(0x3b82f6, { roughness: 0.45, metalness: 0.25 }), mirror: mat(0xb9c4d0, { metalness: 0.8, roughness: 0.2 }),
    wiper: mat(0x0e1013), glow: new THREE.MeshBasicMaterial({ color: 0xfff1c9 }),
  };

  // ---------- per-car configuration ----------
  // Y shifts everything that sits at "dash height" (SUV sits higher, sports car lower).
  const KIND = { car: 'sedan', taxi: 'taxi', pickup: 'suv', sports: 'sports', police: 'police' };
  const CFG = {
    sedan:  { Y: 0,     roofX: 0,    R: 0.185, tilt: -0.5,  stick: 0.14, screen: [0.36, 0.22], cluS: 1,    pillar: 0.06, rake: 0.915, wheel: 'sedan',
              W: 0.97, dash: [-0.45, 0.8, -0.52, 0.875], stackW: 0.36, consW: 0.26, seatX: 0.5, deco: 'alu', roundVents: false,
              pal: { top: 0x2d3139, low: 0x4b525d, seat: 0x5a6474, seat2: 0x3c4350, carpet: 0x2a2c30, ins: 0xa7afba, liner: 0xb8b4ab }, dial: { face: '#0c0e12', ring: '#2b323c', tick: '#e8edf3', num: '#e8edf3', label: '#7e8a99', needle: 0xff5a1f } },
    suv:    { Y: 0.12,  roofX: 0.08, R: 0.19,  tilt: -0.5, stick: 0.17, screen: [0.46, 0.28], cluS: 1.1,  pillar: 0.075, rake: 0.8, wheel: 'suv',
              W: 1.07, dash: [-0.47, 0.82, -0.56, 0.9], stackW: 0.44, consW: 0.36, seatX: 0.58, deco: 'wood', roundVents: false,
              pal: { top: 0x2c2a27, low: 0x5b4836, seat: 0x93704a, seat2: 0x6e5236, carpet: 0x2a2622, ins: 0x4a3322, liner: 0xcdbfa6 }, dial: { face: '#14110d', ring: '#7a5430', tick: '#f3e6cf', num: '#f3e6cf', label: '#b49a73', needle: 0xff9a1f } },
    sports: { Y: -0.12, roofX: 0,    R: 0.17,  tilt: -0.62, stick: 0.105, screen: [0.3, 0.17], cluS: 1.08, pillar: 0.05,  rake: 1.1, wheel: 'sport',
              W: 0.93, dash: [-0.47, 0.78, -0.6, 0.86], stackW: 0.3, consW: 0.24, seatX: 0.46, deco: 'carbon', roundVents: true,
              pal: { top: 0x121317, low: 0x1b1c21, seat: 0x1b1c20, seat2: 0x101114, carpet: 0x0e0e10, ins: 0x2a2d33, liner: 0x17181c }, dial: { face: '#07080a', ring: '#a8101e', tick: '#ffffff', num: '#ffd23f', label: '#9aa0a8', needle: 0xff2b2b } },
    police: { Y: 0,     roofX: 0,    R: 0.185, tilt: -0.5,  stick: 0.14, screen: [0.36, 0.23], cluS: 1,    pillar: 0.06,  rake: 0.915, wheel: 'police',
              W: 0.97, dash: [-0.45, 0.8, -0.52, 0.875], stackW: 0.32, consW: 0.26, seatX: 0.5, deco: 'black', roundVents: false,
              pal: { top: 0x16191f, low: 0x2a2f38, seat: 0x1d2025, seat2: 0x14161a, carpet: 0x1a1c20, ins: 0x6a737f, liner: 0x7e8590 }, dial: { face: '#070b14', ring: '#1d3f86', tick: '#cfe3ff', num: '#cfe3ff', label: '#7b93b8', needle: 0x38b6ff } },
  };
  CFG.taxi = Object.assign({}, CFG.sedan, { wheel: 'sedan', deco: 'gold', pal: { top: 0x2e2d2a, low: 0x6a6352, seat: 0x857d66, seat2: 0x5d574a, carpet: 0x2b2a26, ins: 0xc8b24a, liner: 0xc4bca6 } });

  let root, S, wheelG, rim, stickG, knob, shaftM, needleS, needleT, gearMat, gearCtx, gearTex, dispCtx, dispTex, dispKey = '';
  let dialS, dialT, dialUnit = '', clu, dsp, dspFace, curKind = '', cfg = CFG.sedan, accent = 0x3b82f6, dialTh = CFG.sedan.dial, kindName = 'sedan';
  let light, arms = [], wipers = [], wiperPhase = 0; const blind = {};
  let fx = { bar: [], leds: [], shift: [], meter: null };
  const shiftS = { t: 9, dur: 0.95, from: 2, to: 2 };
  let knobXZ = { x: 0, z: 0 };
  let wheelAng = 0, fare = 3.2, meterKey = '';

  const orient = (obj, from, to, up = V(0, 1, 0)) => { M4.lookAt(to, from, up); obj.quaternion.setFromRotationMatrix(M4); };
  function bar(p1, p2, thick, material, parent = S) {
    const g = new THREE.BoxGeometry(thick, thick, 1); g.translate(0, 0, 0.5);
    const m = new THREE.Mesh(g, material); m.position.copy(p1); orient(m, p1, p2); m.scale.z = p1.distanceTo(p2); parent.add(m); return m;
  }
  const box = (w, h, d, material, x, y, z, parent = S) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); m.position.set(x, y, z); parent.add(m); return m; };
  // tapered box: the top face is scaled in x / z, giving soft, chamfered low-poly shapes (seats, dash pads, armrests)
  function tbox(w, h, d, material, x, y, z, sx = 0.86, sz = 0.9, parent = S) {
    const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * sx); p.setZ(i, p.getZ(i) * sz); }
    const m = new THREE.Mesh(g, material); m.position.set(x, y, z); parent.add(m); return m;
  }
  const cyl = (r1, r2, h, material, x, y, z, parent = S, seg = 8, axis = 'y') => {
    const g = new THREE.CylinderGeometry(r1, r2, h, seg); if (axis === 'z') g.rotateX(Math.PI / 2); if (axis === 'x') g.rotateZ(Math.PI / 2);
    const m = new THREE.Mesh(g, material); m.position.set(x, y, z); parent.add(m); return m;
  };

  // ---------- dial textures ----------
  function dialTexture(kind, unit, th = dialTh) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), R = 120;
    x.fillStyle = th.face; x.beginPath(); x.arc(128, 128, 126, 0, 6.2832); x.fill();
    x.strokeStyle = th.ring; x.lineWidth = 8; x.beginPath(); x.arc(128, 128, 121, 0, 6.2832); x.stroke();
    const spec = kind === 'speed' ? (unit === 'mph' ? { max: 160, minor: 10, major: 20, label: 'MPH' } : { max: 240, minor: 10, major: 20, label: 'KM/H' }) : { max: 8, minor: 0.5, major: 1, label: 'x1000 RPM' };
    const pos = (f, r) => { const a = (-135 + f * 270) * Math.PI / 180; return [128 + Math.sin(a) * r, 128 - Math.cos(a) * r]; };
    for (let v = 0; v <= spec.max + 1e-6; v += spec.minor) {
      const f = v / spec.max, major = Math.abs(v / spec.major - Math.round(v / spec.major)) < 1e-6, red = kind === 'rpm' && v >= 7;
      const [x1, y1] = pos(f, R), [x2, y2] = pos(f, R - (major ? 16 : 8));
      x.strokeStyle = red ? '#ff4d4d' : th.tick; x.lineWidth = major ? 4 : 2; x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke();
      if (major && (kind === 'rpm' || Math.round(v / spec.major) % 2 === 0)) { const [tx, ty] = pos(f, R - 34); x.fillStyle = red ? '#ff6b6b' : th.num; x.font = 'bold 20px system-ui, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(Math.round(v)), tx, ty); }
    }
    x.fillStyle = th.label; x.font = 'bold 15px system-ui, Arial'; x.textAlign = 'center'; x.fillText(spec.label, 128, 188);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }
  function makeDial(kind, x, parent) {
    const g = new THREE.Group(); g.position.set(x, 0, 0.052); parent.add(g);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.075, 24), new THREE.MeshBasicMaterial({ map: dialTexture(kind, 'kmh'), color: 0xdddddd }));
    g.add(face);
    const ng = new THREE.Group(); ng.position.z = 0.003; g.add(ng);
    const nGeo = new THREE.BoxGeometry(0.006, 0.07, 0.003); nGeo.translate(0, 0.024, 0);
    const nm = new THREE.MeshBasicMaterial({ color: 0xff5a1f }); ng.add(new THREE.Mesh(nGeo, nm));
    ng.add(new THREE.Mesh(new THREE.CircleGeometry(0.01, 8), new THREE.MeshBasicMaterial({ color: 0x20242b })));
    return { face, needle: ng, nm };
  }
  function gearCanvas(g) {
    gearCtx.clearRect(0, 0, 64, 64); gearCtx.fillStyle = '#0c0e12'; gearCtx.fillRect(0, 0, 64, 64);
    gearCtx.fillStyle = '#7fdcff'; gearCtx.font = 'bold 44px system-ui, Arial'; gearCtx.textAlign = 'center'; gearCtx.textBaseline = 'middle'; gearCtx.fillText(String(g), 32, 36); gearTex.needsUpdate = true;
  }

  // ---------- hands / arms ----------
  function makeHand(side) {      // fingers point +Z, back of hand +Y, thumb on +X for left hand / -X for right hand
    const h = new THREE.Group();
    box(0.088, 0.03, 0.09, MT.skin, 0, 0, 0.045, h);
    box(0.092, 0.034, 0.03, MT.skin, 0, 0.002, 0.08, h);       // knuckles
    [[-0.032, 0.05], [-0.011, 0.056], [0.011, 0.053], [0.032, 0.044]].forEach(([fx, len]) => {
      const f1 = new THREE.Group(); f1.position.set(fx, 0, 0.09); f1.rotation.x = 0.35; h.add(f1);
      box(0.018, 0.021, len, MT.skin, 0, 0, len / 2, f1);
      const f2 = new THREE.Group(); f2.position.set(0, 0, len); f2.rotation.x = 1.15; f1.add(f2);
      box(0.017, 0.019, 0.034, MT.skin, 0, 0, 0.017, f2);
    });
    const tx = side === 'L' ? 0.05 : -0.05, th = new THREE.Group(); th.position.set(tx, -0.004, 0.03); th.rotation.y = side === 'L' ? -0.45 : 0.45; th.rotation.x = 0.5; h.add(th);
    box(0.021, 0.021, 0.05, MT.skin, 0, 0, 0.025, th);
    return h;
  }
  function makeArm(side) {
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1).translate(0, 0, 0.5), MT.sleeve);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.082, 1).translate(0, 0, 0.5), MT.sleeve);
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.088, 0.035).translate(0, 0, 0.0), MT.cuff);
    const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.05, 1).translate(0, 0, 0.5), MT.skin);
    const hand = makeHand(side); root.add(upper, lower, cuff, wrist, hand);
    if (side === 'L') { const w = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.034, 0.03), MT.watch); w.position.set(0, 0.03, 0.0); wrist.add(w); w.position.z = 0.35; }
    return { side, upper, lower, cuff, wrist, hand, sh: side === 'L' ? SH_L : SH_R, rollBase: side === 'L' ? 0.7 : -0.7 };
  }
  const _e = V(0, 0, 0), _d = V(0, 0, 0), _pole = V(0, 0, 0), _t = V(0, 0, 0);
  const L1 = 0.31, L2 = 0.31;
  function solveArm(a, wrist, aimDir, roll) {
    const sh = a.sh; _d.copy(wrist).sub(sh); let dist = clamp(_d.length(), 0.12, L1 + L2 - 0.004); _d.normalize();
    const along = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - along * along));
    _pole.set(a.side === 'L' ? -0.55 : 0.5, -1, 0.25); _pole.addScaledVector(_d, -_pole.dot(_d)).normalize();
    _e.copy(sh).addScaledVector(_d, along).addScaledVector(_pole, h);
    const wr = _t.copy(sh).addScaledVector(_d, dist);           // wrist actually reached (clamped)
    a.upper.position.copy(sh); orient(a.upper, sh, _e); a.upper.scale.z = sh.distanceTo(_e);
    a.lower.position.copy(_e); orient(a.lower, _e, wr); const ll = _e.distanceTo(wr); a.lower.scale.z = ll * 0.74;
    a.cuff.position.copy(_e).addScaledVector(_d.copy(wr).sub(_e).normalize(), ll * 0.74); a.cuff.quaternion.copy(a.lower.quaternion);
    a.wrist.position.copy(a.cuff.position); a.wrist.quaternion.copy(a.lower.quaternion); a.wrist.scale.z = ll * 0.26 + 0.01;
    a.hand.position.copy(wr); const tgt = _d.copy(wr).add(aimDir); orient(a.hand, wr, tgt);
    a.hand.rotateZ(roll);
  }

  // ---------- gear-change choreography ----------
  const gearXZ = g => g <= 0 ? { x: 0, z: 0 } : { x: [-0.038, 0, 0.038][(g - 1) >> 1], z: g % 2 ? -0.04 : 0.04 };
  function shiftPose(t) {      // returns {w: hand weight (0 wheel .. 1 knob), x, z}
    const u = t / shiftS.dur, A = gearXZ(shiftS.from), B = gearXZ(shiftS.to);
    let w = u < 0.2 ? sstep(u / 0.2) : u < 0.8 ? 1 : 1 - sstep((u - 0.8) / 0.2), x, z;
    if (u < 0.2) { x = A.x; z = A.z; }
    else if (u < 0.35) { const k = sstep((u - 0.2) / 0.15); x = A.x; z = lerp(A.z, 0, k); }
    else if (u < 0.5) { const k = sstep((u - 0.35) / 0.15); x = lerp(A.x, B.x, k); z = 0; }
    else if (u < 0.65) { const k = sstep((u - 0.5) / 0.15); x = B.x; z = lerp(0, B.z, k); }
    else { x = B.x; z = B.z; }
    return { w, x, z };
  }

  // ---------- sculpting helpers (extruded low-poly profiles) ----------
  const shp = pts => new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  // profile drawn in (z, y), stretched along x from x0 to x1
  function extX(pts, x0, x1, material, parent = S) {
    const g = new THREE.ExtrudeGeometry(shp(pts), { depth: x1 - x0, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(x1, 0, 0);
    const m = new THREE.Mesh(g, material); parent.add(m); return m;
  }
  // profile drawn in (x, y), stretched along z from z0 to z1
  function extZ(pts, z0, z1, material, parent = S) {
    const g = new THREE.ExtrudeGeometry(shp(pts), { depth: z1 - z0, bevelEnabled: false }); g.translate(0, 0, z0);
    const m = new THREE.Mesh(g, material); parent.add(m); return m;
  }
  // profile drawn in (x, z) seen from above, stretched along y from y0 to y1
  function extY(pts, y0, y1, material, parent = S) {
    const g = new THREE.ExtrudeGeometry(shp(pts), { depth: y1 - y0, bevelEnabled: false }); g.rotateX(Math.PI / 2); g.translate(0, y1, 0);
    const m = new THREE.Mesh(g, material); parent.add(m); return m;
  }
  const off = (pts, dy) => pts.map(([a, b]) => [a, b + dy]);
  const mirX = pts => pts.map(([x, y]) => [-x, y]).reverse();

  // small canvas textures that keep the low-poly look but add a bit of material feel
  const texCache = {};
  function canvasTex(key, w, h, draw, rep = [1, 1]) {
    if (!texCache[key]) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; texCache[key] = t; }
    const t = texCache[key].clone(); t.needsUpdate = true; t.repeat.set(rep[0], rep[1]); return t;
  }
  const carbonTex = rep => canvasTex('carbon', 32, 32, (x, w) => { x.fillStyle = '#16171b'; x.fillRect(0, 0, w, w); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#2a2c32' : '#1c1d22'; x.fillRect(i * 8, j * 8, 8, 8); x.fillStyle = 'rgba(255,255,255,0.05)'; x.fillRect(i * 8, j * 8, 8, 2); } }, rep);
  const woodTex = rep => canvasTex('wood', 128, 32, (x, w, h) => { x.fillStyle = '#6a4024'; x.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { x.strokeStyle = i % 3 ? 'rgba(40,20,8,0.35)' : 'rgba(150,95,55,0.35)'; x.lineWidth = 1 + (i % 2); x.beginPath(); const y0 = (i * 37) % h; x.moveTo(0, y0); for (let k = 0; k <= 8; k++) x.lineTo(k * 16, y0 + Math.sin(k * 0.9 + i) * 2.2); x.stroke(); } }, rep);
  const grilleTex = rep => canvasTex('grille', 32, 32, (x, w) => { x.fillStyle = '#121418'; x.fillRect(0, 0, w, w); x.fillStyle = '#2c3038'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2 === 0) x.fillRect(i * 4 + 1, j * 4 + 1, 2, 2); }, rep);
  const fabricTex = (key, base, rep) => canvasTex('fab' + key, 64, 64, (x, w) => { x.fillStyle = base; x.fillRect(0, 0, w, w); for (let i = 0; i < 700; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)'; x.fillRect(Math.random() * w | 0, Math.random() * w | 0, 2, 1); } }, rep);

  // ---------- interior pieces ----------
  function vent(x, y, z, w, h, P, parent = S, round = false) {
    if (round) {     // turbine vent (sports car)
      cyl(h * 0.62, h * 0.62, 0.03, MT.metal, x, y, z, parent, 12, 'z');
      cyl(h * 0.5, h * 0.5, 0.034, MT.black, x, y, z + 0.004, parent, 12, 'z');
      for (let i = 0; i < 5; i++) { const b = box(h * 0.9, 0.006, 0.01, MT.plastic, x, y, z + 0.02, parent); b.rotation.z = i * Math.PI / 5; }
      cyl(h * 0.12, h * 0.12, 0.04, MT.metal, x, y, z + 0.01, parent, 8, 'z'); return;
    }
    box(w + 0.024, h + 0.024, 0.026, P.frame || MT.dark, x, y, z, parent);
    box(w, h, 0.03, MT.black, x, y, z + 0.002, parent);
    const n = Math.max(3, Math.round(h / 0.012));
    for (let i = 0; i < n; i++) box(w - 0.008, 0.004, 0.014, MT.plastic, x, y - h / 2 + (i + 0.5) * h / n, z + 0.016, parent).rotation.x = -0.3;
    box(0.008, h - 0.006, 0.012, P.deco, x, y, z + 0.024, parent);                         // little tab to aim the vent
  }
  function knobAt(x, y, z, r, material, parent = S) {
    const k = cyl(r * 1.15, r * 1.15, 0.01, MT.black, x, y, z, parent, 10, 'z');            // collar
    cyl(r, r * 0.92, 0.026, material, x, y, z + 0.012, parent, 10, 'z');
    box(0.004, r * 0.9, 0.004, MT.glow, x, y + r * 0.45, z + 0.026, parent); return k;
  }
  function buttonRow(x, y, z, n, w, h, gap, litIdx = -1, parent = S) {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
    for (let i = 0; i < n; i++) { const bx = (i - (n - 1) / 2) * (w + gap); box(w, h, 0.012, MT.black, bx, 0, 0, g); box(w * 0.45, 0.003, 0.004, i === litIdx ? MT.trim : MT.glow, bx, h * 0.25, 0.007, g); }
    return g;
  }
  function speaker(x, y, z, r, s, parent = S) {      // door speaker grille facing ±x
    cyl(r + 0.012, r + 0.012, 0.012, MT.dark, x, y, z, parent, 12, 'x');
    const g = cyl(r, r, 0.014, new THREE.MeshStandardMaterial({ map: grilleTex([3, 3]), roughness: 0.9, flatShading: true }), x - s * 0.002, y, z, parent, 12, 'x');
    cyl(r * 0.25, r * 0.25, 0.016, MT.metal, x - s * 0.004, y, z, parent, 8, 'x'); return g;
  }

  function seatMesh(x, P, kind) {            // passenger seat (the driver's one is behind the camera)
    const Y = cfg.Y, sp = kind === 'sports', big = kind === 'suv', pol = kind === 'police';
    const g = new THREE.Group(); g.position.set(x, 0, 0); S.add(g);
    const wS = big ? 0.52 : sp ? 0.46 : 0.48;
    box(wS * 0.8, 0.1, 0.5, MT.black, 0, 0.42 + Y, 0.2, g);                                                   // frame / rails
    tbox(wS, 0.1, 0.56, P.seat2, 0, 0.53 + Y, 0.2, 0.94, 0.94, g);                                           // cushion shell
    tbox(wS * 0.56, 0.04, 0.48, P.seat, 0, 0.595 + Y, 0.21, 0.92, 0.94, g);                                   // centre insert
    for (let i = 0; i < 3; i++) box(wS * 0.5, 0.005, 0.008, P.seat2, 0, 0.617 + Y, 0.06 + i * 0.12, g);       // insert grooves
    [-1, 1].forEach(s => { const b = tbox(sp ? 0.11 : 0.08, sp ? 0.16 : 0.1, 0.54, P.seat2, s * (wS / 2 - (sp ? 0.045 : 0.035)), 0.6 + Y, 0.2, 0.62, 0.92, g); b.rotation.z = -s * 0.12; });
    const back = new THREE.Group(); back.position.set(0, 0.58 + Y, 0.47); back.rotation.x = sp ? 0.24 : 0.16; g.add(back);
    const bh = big ? 0.7 : sp ? 0.78 : 0.62;
    tbox(wS, bh, 0.12, P.seat2, 0, bh / 2, 0.02, 0.9, 0.88, back);                                          // back shell
    tbox(wS * 0.56, bh * 0.82, 0.05, P.seat, 0, bh * 0.44, -0.055, 0.92, 0.9, back);                         // back insert
    for (let i = 0; i < 4; i++) box(wS * 0.5, 0.006, 0.006, P.seat2, 0, 0.1 + i * bh * 0.18, -0.082, back);
    [-1, 1].forEach(s => { const b = tbox(sp ? 0.12 : 0.085, bh * (sp ? 0.72 : 0.8), 0.15, P.seat2, s * (wS / 2 - 0.04), bh * 0.42, -0.04, 0.7, 0.85, back); b.rotation.y = s * 0.25; });
    [-1, 1].forEach(s => box(0.008, bh * 0.78, 0.004, MT.trim, s * wS * 0.28, bh * 0.44, -0.083, back));      // contrast stitching
    if (sp) {                                                                                                // bucket: integrated head-rest with harness slots
      tbox(wS * 0.62, 0.2, 0.1, P.seat2, 0, bh + 0.06, 0.0, 0.8, 0.85, back);
      [-1, 1].forEach(s => box(0.05, 0.014, 0.03, MT.black, s * 0.08, bh - 0.08, -0.06, back));
      box(0.22, 0.03, 0.006, MT.trim, 0, bh + 0.08, -0.052, back);
    } else {
      [-1, 1].forEach(s => cyl(0.007, 0.007, 0.08, MT.metal, s * 0.07, bh + 0.03, 0.0, back, 6));            // head-rest posts
      tbox(big ? 0.3 : 0.26, big ? 0.17 : 0.15, 0.1, P.seat2, 0, bh + 0.13, 0.01, 0.82, 0.8, back);
      tbox(big ? 0.22 : 0.18, 0.1, 0.02, P.seat, 0, bh + 0.13, -0.045, 0.9, 0.9, back);
    }
    if (pol) {                                                                                               // ticket book + radio on the seat
      tbox(0.17, 0.02, 0.24, mat(0x23426e), -0.02, 0.63 + Y, 0.05, 0.98, 0.98, g); box(0.15, 0.022, 0.2, mat(0xf2efe6), -0.02, 0.632 + Y, 0.06, g);
      const pr = tbox(0.05, 0.13, 0.03, MT.black, 0.12, 0.66 + Y, 0.1, 0.9, 0.9, g); pr.rotation.x = -1.3; cyl(0.006, 0.006, 0.06, MT.black, 0.12, 0.64 + Y, 0.02, g, 6, 'z');
    }
    return g;
  }

  // ---------- build the static interior for one car type ----------
  function buildStatic(kind) {
    const c = cfg, Y = c.Y, P = {}, p = c.pal, W = c.W;
    Object.keys(p).forEach(k => { P[k] = mat(p[k]); });
    // fabric-textured seats, carpet and textured / coloured trim per car
    P.seat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: fabricTex(kind + 's', '#' + new THREE.Color(p.seat).getHexString(), [3, 3]), roughness: kind === 'suv' ? 0.55 : 0.95, flatShading: true });
    P.carpet = new THREE.MeshStandardMaterial({ color: 0xffffff, map: fabricTex(kind + 'c', '#' + new THREE.Color(p.carpet).getHexString(), [8, 8]), roughness: 1, flatShading: true });
    P.liner.side = THREE.DoubleSide; P.liner.emissive = new THREE.Color(0x262626);
    const dt = c.deco;
    P.deco = dt === 'wood' ? new THREE.MeshStandardMaterial({ map: woodTex([4, 1]), roughness: 0.35, metalness: 0.05, flatShading: true })
      : dt === 'carbon' ? new THREE.MeshStandardMaterial({ map: carbonTex([30, 4]), roughness: 0.3, metalness: 0.3, flatShading: true })
      : dt === 'alu' ? mat(0xb5bcc6, { metalness: 0.7, roughness: 0.32 })
      : dt === 'gold' ? mat(0xc9a74a, { metalness: 0.55, roughness: 0.4 })
      : mat(0x23262c, { roughness: 0.5 });
    P.chrome = mat(0xd5dbe3, { metalness: 0.85, roughness: 0.2 });
    P.frame = mat(c.pal.frame || 0x1c1f25);
    const roofY = 1.55 + Y + c.roofX, hoodY = 0.9 + Y;
    box(2 * W + 0.1, 0.05, 2.6, P.carpet, 0, 0.22, -0.1);                                   // floor

    // ----- dash: sculpted upper pad + two-tone lower face (profiles in z/y) -----
    const DP = c.dash;             // [faceZ, faceTop, noseZ, topY]
    const fz = DP[0], ft = DP[1] + Y, nz = DP[2], ty = DP[3] + Y;
    extX([[fz, ft], [fz - 0.02, ft + 0.04], [nz, ty - 0.012], [nz - 0.1, ty], [-1.02, ty + 0.008], [-1.07, ty - 0.03], [-1.07, ft]], -W, W, P.top);
    extX([[fz - 0.05, 0.4 + Y], [fz + 0.005, 0.6 + Y], [fz + 0.005, ft + 0.002], [-1.07, ft + 0.002], [-1.07, 0.4 + Y]], -W, W, P.low);
    // full-width decor band across the face (wood / aluminium / carbon / black) with a thin chrome or colour line
    const bandY = ft - 0.06;
    extX([[fz + 0.018, bandY - 0.028], [fz + 0.022, bandY + 0.03], [fz - 0.004, bandY + 0.036], [fz - 0.004, bandY - 0.034]], -W + 0.02, W - 0.02, P.deco);
    box(2 * W - 0.06, 0.005, 0.006, kind === 'sports' ? MT.trim : P.chrome, 0, bandY - 0.034, fz + 0.019);
    box(2 * W - 0.06, 0.003, 0.003, MT.trim, 0, ft + 0.006, fz + 0.004);                    // stitched seam along the pad edge
    [-1, 1].forEach(s => { tbox(0.36, 0.02, 0.09, MT.black, s * 0.7, ty + 0.012, -0.96, 0.9, 0.8); for (let i = 0; i < 6; i++) box(0.3, 0.004, 0.006, MT.plastic, s * 0.7, ty + 0.024, -0.99 + i * 0.013); });   // defrost vents
    box(0.05, 0.012, 0.02, MT.black, 0.0, ty + 0.012, -0.8);                                 // sun-load sensor
    // side vents on the dash corners + glove box
    vent(-W + 0.16, bandY + 0.004, fz + 0.03, 0.16, 0.06, P, S, c.roundVents); vent(W - 0.16, bandY + 0.004, fz + 0.03, 0.16, 0.06, P, S, c.roundVents);
    const gb = new THREE.Group(); gb.position.set(0.52, 0.6 + Y, fz + 0.01); S.add(gb);
    box(0.6, 0.006, 0.006, MT.black, 0, 0.09, 0, gb); box(0.6, 0.006, 0.006, MT.black, 0, -0.07, 0, gb); [-1, 1].forEach(s => box(0.006, 0.16, 0.006, MT.black, s * 0.3, 0.01, 0, gb));
    box(0.12, 0.022, 0.016, P.chrome, 0, 0.065, 0.006, gb);                                  // glove box latch
    if (kind !== 'police') tbox(0.18, 0.016, 0.006, P.deco, 0, 0.0, 0.004, 0.96, 0.96, gb).rotation.x = Math.PI / 2;   // small badge plate

    // ----- instrument binnacle: a hood over the cluster, so it no longer looks like a box on the dash -----
    const cs = c.cluS, cy = clu.position.y, cz = clu.position.z, cx = clu.position.x;
    const hood = new THREE.Group(); hood.position.set(cx, cy, cz); hood.scale.setScalar(cs); S.add(hood);
    const HP = [[0.068, 0.135], [0.06, 0.116], [0.0, 0.122], [-0.085, 0.095], [-0.12, -0.17], [-0.24, -0.17], [-0.17, 0.122], [-0.06, 0.152]];
    extX(HP, -0.29, 0.29, P.top, hood);
    [-1, 1].forEach(s => extX([[0.068, 0.135], [0.05, -0.17], [-0.24, -0.17], [-0.17, 0.122], [-0.06, 0.152]], s > 0 ? 0.255 : -0.29, s > 0 ? 0.29 : -0.255, P.top, hood));
    box(0.56, 0.003, 0.003, MT.trim, 0, 0.121, 0.063, hood);                                  // stitch line on the hood lip
    // bezel rings around the two dials
    const bezelG = new THREE.Group(); bezelG.position.copy(clu.position); bezelG.rotation.x = clu.rotation.x; bezelG.scale.setScalar(cs); S.add(bezelG);
    [-0.15, 0.15].forEach(dx => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.079, 0.006, 4, 24), kind === 'sports' ? MT.trim : P.chrome); r.position.set(dx, 0, 0.054); bezelG.add(r); });
    // warning lights row between the dials
    [0x2fd35a, 0xff9d00, 0x4aa8ff, 0xff3d3d].forEach((col, i) => box(0.014, 0.008, 0.003, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(0.35) }), -0.033 + i * 0.022, 0.07, 0.054, bezelG));
    // knee bolster + steering column shroud
    extX([[fz + 0.005, 0.44 + Y], [fz + 0.05, 0.5 + Y], [fz + 0.05, 0.6 + Y], [fz + 0.005, 0.64 + Y]], -0.7, -0.15, P.low);
    const shroud = tbox(0.12, 0.1, 0.22, P.low, WHEEL_C.x, WHEEL_C.y - 0.1, WHEEL_C.z - 0.14, 0.85, 0.9); shroud.rotation.x = WHEEL_TILT * 0.6;
    [-1, 1].forEach(s => { const st = box(0.11, 0.014, 0.014, MT.dark, WHEEL_C.x + s * 0.1, WHEEL_C.y - 0.07, WHEEL_C.z - 0.06, S); st.rotation.z = s * 0.1; });   // indicator / wiper stalks
    // pedals (seen when looking down)
    [[-0.56, 0.06, 0.05], [-0.42, 0.08, 0.06], [-0.28, 0.1, 0.06]].forEach(([px, pw, ph]) => { const pd = box(pw, ph, 0.014, kind === 'sports' ? MT.metal : MT.black, px, 0.33 + Y * 0.5, -0.72); pd.rotation.x = -0.6; });

    // ----- centre stack -----
    const SW = c.stackW, stx = 0.1;
    extX([[fz + 0.03, 0.5 + Y], [fz + 0.04, ft - 0.02], [fz - 0.04, ft + 0.03], [fz - 0.2, ft + 0.03], [fz - 0.2, 0.5 + Y]], stx - SW / 2, stx + SW / 2, P.frame);
    box(SW - 0.03, 0.006, 0.006, P.deco, stx, ft + 0.012, fz + 0.022);
    if (kind !== 'police') {
      vent(stx - 0.075, bandY + 0.005, fz + 0.055, 0.12, 0.055, P, S, c.roundVents); vent(stx + 0.075, bandY + 0.005, fz + 0.055, 0.12, 0.055, P, S, c.roundVents);
      const hz = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 3).rotateX(Math.PI / 2), mat(0xd0281c, { roughness: 0.4 })); hz.position.set(stx, bandY + 0.005, fz + 0.06); S.add(hz);   // hazard button
      // climate panel: three knobs + a row of buttons + small display
      const cp = new THREE.Group(); cp.position.set(stx, 0.68 + Y, fz + 0.046); cp.rotation.x = 0.12; S.add(cp);
      box(SW - 0.04, 0.13, 0.008, MT.black, 0, 0, 0, cp);
      [-1, 0, 1].forEach(i => knobAt(i * SW * 0.3, -0.015, 0.004, i ? 0.024 : 0.02, P.deco === MT.black ? MT.metal : (dt === 'wood' ? P.chrome : P.deco), cp));
      buttonRow(0, 0.045, 0.006, 6, 0.034, 0.018, 0.008, 2, cp);
      box(0.06, 0.022, 0.004, new THREE.MeshBasicMaterial({ color: kind === 'sports' ? 0xff4040 : 0x5fd0ff }), 0, -0.05, 0.008, cp);
      box(0.1, 0.012, 0.01, MT.black, 0, 0.52 + Y + 0.02, fz + 0.04);                          // usb / 12 V slot area
      cyl(0.008, 0.008, 0.012, MT.metal, -0.03, 0.54 + Y, fz + 0.045, S, 8, 'z'); box(0.016, 0.008, 0.012, MT.black, 0.03, 0.54 + Y, fz + 0.045);
    }

    // ----- doors: moulded door cards with armrest, pull handle, speaker, pocket, switches -----
    [-1, 1].forEach(s => {
      const pr = s < 0 ? (pts => pts) : mirX;
      const door = pr([[-W - 0.06, 0.3 + Y], [-W + 0.012, 0.3 + Y], [-W + 0.04, 0.46 + Y], [-W, 0.48 + Y], [-W, 0.87 + Y], [-W + 0.035, 0.905 + Y], [-W + 0.01, 0.95 + Y], [-W - 0.06, 0.95 + Y]]);
      extZ(door, -0.98, 0.75, P.low);
      extZ(pr([[-W - 0.01, 0.905 + Y], [-W + 0.036, 0.905 + Y], [-W + 0.012, 0.952 + Y], [-W - 0.01, 0.952 + Y]]), -0.98, 0.75, P.top);   // upper door roll
      extZ(pr([[-W - 0.005, 0.76 + Y], [-W + 0.01, 0.76 + Y], [-W + 0.012, 0.86 + Y], [-W - 0.005, 0.86 + Y]]), -0.62, 0.55, P.seat);    // fabric insert
      box(0.006, 0.006, 1.17, P.deco, s * (W - 0.012), 0.87 + Y, -0.035);                                                               // decor strip
      extZ(pr([[-W, 0.66 + Y], [-W + 0.09, 0.67 + Y], [-W + 0.105, 0.71 + Y], [-W + 0.085, 0.74 + Y], [-W, 0.74 + Y]]), -0.3, 0.5, P.top);   // armrest
      extZ(pr([[-W + 0.02, 0.62 + Y], [-W + 0.08, 0.62 + Y], [-W + 0.08, 0.66 + Y], [-W + 0.02, 0.66 + Y]]), -0.36, -0.28, P.top);           // armrest front support
      const hx = s * (W - 0.06);
      box(0.03, 0.02, 0.2, MT.black, hx, 0.715 + Y, -0.36);                                                                             // pull-handle cup
      bar(V(hx, 0.74 + Y, -0.45), V(hx, 0.74 + Y, -0.27), 0.02, P.top);
      box(0.012, 0.03, 0.09, P.chrome, s * (W - 0.004), 0.83 + Y, -0.45);                                                              // interior door handle
      box(0.008, 0.042, 0.11, MT.black, s * (W - 0.0), 0.83 + Y, -0.45);
      speaker(s * (W - 0.002), 0.56 + Y, -0.62, 0.07, s);
      speaker(s * (W - 0.002), 0.88 + Y, -0.9, 0.028, s);                                                                              // tweeter in the sail panel
      box(0.03, 0.006, 1.0, MT.black, s * (W - 0.04), 0.46 + Y, -0.15);                                                                 // pocket lip
      bar(V(s * (W + 0.02), 0.95 + Y, -0.98), V(s * (W + 0.02), 0.95 + Y, 0.7), 0.05, MT.dark);                                         // window belt rail
      bar(V(s * (W + 0.03), 0.9 + Y, -1.04), V(s * (W - 0.08 - c.roofX), roofY - 0.02, -0.22), c.pillar, P.top);                       // A pillar (trimmed)
      bar(V(s * (W + 0.03), 0.95 + Y, -1.02), V(s * (W + 0.03), 1.08 + Y, -0.82), 0.04, MT.dark);                                       // sail panel edge
      bar(V(s * (W + 0.02), 0.95 + Y, 0.52), V(s * (W - 0.06), roofY - 0.02, 0.62), 0.1, P.liner);                                      // B pillar
      box(0.1, 0.1, 0.2, MT.body, s * (W + 0.1), 0.99 + Y, -0.8);                                                                       // side mirror
      const mp = box(0.015, 0.085, 0.15, MT.mirror, s * (W + 0.05), 0.99 + Y, -0.76); mp.rotation.y = -s * 0.5;
      bar(V(s * W, 0.95 + Y, -0.84), V(s * (W + 0.08), 0.97 + Y, -0.8), 0.025, MT.dark);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.03), new THREE.MeshBasicMaterial({ color: 0x3a2600 })); lamp.position.set(s * (W + 0.03), 1.035 + Y, -0.71); S.add(lamp); blind[s < 0 ? 'L' : 'R'] = lamp;
    });
    // window + mirror switches on the driver's armrest
    const sw = new THREE.Group(); sw.position.set(-W + 0.055, 0.745 + Y, -0.2); sw.rotation.z = -0.15; S.add(sw);
    box(0.06, 0.012, 0.15, P.deco, 0, 0, 0, sw); [0, 1, 2, 3].forEach(i => box(0.022, 0.014, 0.026, MT.black, (i % 2) * 0.026 - 0.013, 0.006, -0.04 + (i >> 1) * 0.036, sw)); box(0.03, 0.016, 0.03, MT.black, 0, 0.006, 0.05, sw);

    // ----- roof -----
    bar(V(-W, roofY, -0.22), V(W, roofY, -0.22), 0.07, P.top);                                // windscreen header
    box(2 * W - 0.05, 0.03, 1.0, P.liner, 0, roofY, 0.3);                                       // headliner
    tbox(0.24, 0.03, 0.12, P.liner, 0, roofY - 0.025, 0.0, 0.9, 0.9); box(0.16, 0.012, 0.06, MT.glow, 0, roofY - 0.04, 0.0);   // dome lamp
    [-1, 1].forEach(s => { const v = tbox(0.42, 0.025, 0.24, P.liner, s * 0.42, roofY - 0.05, -0.1, 0.94, 0.92); v.rotation.x = -0.12; box(0.12, 0.004, 0.07, MT.mirror, s * 0.42, roofY - 0.068, -0.08).rotation.x = -0.12; });   // sun visors with vanity mirror
    const rm = new THREE.Group(); rm.position.set(-0.1, roofY - 0.1, -0.3); S.add(rm);              // rear-view mirror
    tbox(0.3, 0.085, 0.035, MT.dark, 0, 0, 0, 0.94, 0.9, rm); box(0.27, 0.065, 0.006, MT.mirror, 0, 0, 0.018, rm);
    bar(V(-0.1, roofY - 0.01, -0.3), V(-0.1, roofY - 0.06, -0.3), 0.02, MT.dark); tbox(0.08, 0.04, 0.05, MT.dark, -0.1, roofY - 0.02, -0.3, 0.9, 0.9);
    if (kind !== 'sports') { const gh = new THREE.Group(); gh.position.set(W - 0.06, roofY - 0.06, 0.15); S.add(gh); box(0.025, 0.02, 0.26, P.liner, -0.02, -0.02, 0, gh); [-1, 1].forEach(z => box(0.025, 0.04, 0.025, P.liner, 0, 0, z * 0.12, gh)); }   // passenger grab handle

    // ----- seats, hood, wipers -----
    seatMesh(c.seatX, P, kind);
    const hoodM = box(2 * W - 0.4, 0.05, 1.5, MT.body, 0, hoodY, -1.8); hoodM.rotation.x = -0.07;
    [-1, 1].forEach(sd => { box(0.17, 0.08, 1.45, MT.body, sd * (W - 0.1), hoodY + 0.055, -1.8).rotation.x = -0.07; });
    const wsg = new THREE.Group(); wsg.position.set(0, 0.93 + Y, -1.02); wsg.rotation.x = c.rake; S.add(wsg); wipers = [];
    [-0.42, 0.34].forEach(px => { const pv = new THREE.Group(); pv.position.set(px, 0.06, 0.004); wsg.add(pv); pv.add(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.016, 0.01).translate(0.36, 0, 0), MT.wiper)); wipers.push(pv); });

    // ----- centre console (profile in x/y, runs back between the seats) -----
    const top = 0.79 + Y, CW = c.consW, cxm = -0.04;
    extZ([[cxm - CW / 2, 0.22], [cxm + CW / 2, 0.22], [cxm + CW / 2 - 0.01, top - 0.04], [cxm + CW / 2 - 0.04, top], [cxm - CW / 2 + 0.04, top], [cxm - CW / 2 + 0.01, top - 0.04]], fz - 0.18, 0.7, P.low);
    [-1, 1].forEach(sd => box(0.003, 0.003, 1.0, MT.trim, cxm + sd * (CW / 2 - 0.022), top + 0.001, 0.15));       // stitched edges
    box(CW - 0.1, 0.006, 0.6, P.deco, cxm, top + 0.003, -0.15).scale.y = 1;                                    // decor panel around the shifter
    box(0.14, 0.012, 0.14, MT.black, KNOB_BASE.x, top + 0.006, KNOB_BASE.z);                                    // shifter surround

    if (kind === 'sedan' || kind === 'taxi') {
      tbox(CW - 0.02, 0.07, 0.36, P.top, cxm, top + 0.035, 0.38, 0.92, 0.9);                                   // armrest lid
      [-0.06, 0.06].forEach(x => { cyl(0.035, 0.035, 0.012, MT.black, cxm + x, top + 0.006, -0.02, S, 10); });   // cup holders
      const hb = new THREE.Group(); hb.position.set(cxm, top + 0.01, 0.12); hb.rotation.x = 0.25; S.add(hb);   // handbrake lever
      box(0.04, 0.03, 0.26, MT.dark, 0, 0.015, 0, hb); box(0.044, 0.04, 0.1, P.top, 0, 0.02, -0.08, hb); box(0.012, 0.012, 0.02, P.chrome, 0, 0.02, -0.14, hb);
    }
    if (kind === 'taxi') {                                                                    // fare meter + dash cam + licence card
      const mt = new THREE.Group(); mt.position.set(0.5, ty + 0.06, -0.85); mt.rotation.x = -0.35; S.add(mt);
      tbox(0.22, 0.09, 0.1, MT.dark, 0, 0, 0, 0.9, 0.9, mt); box(0.16, 0.02, 0.06, MT.black, 0, -0.05, 0, mt);
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48; const ctx = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.06), new THREE.MeshBasicMaterial({ map: tex })); face.position.set(0, 0.0, 0.052); mt.add(face);
      buttonRow(0, -0.035, 0.05, 3, 0.03, 0.012, 0.01, 0, mt);
      fx.meter = { ctx, tex }; meterKey = '';
      box(0.05, 0.035, 0.06, MT.black, 0.05, roofY - 0.17, -0.27); cyl(0.012, 0.012, 0.01, MT.glow, 0.05, roofY - 0.17, -0.3, S, 6, 'z');   // dash cam
      box(0.08, 0.1, 0.004, mat(0xf5c518), 0.12, roofY - 0.17, -0.285);                        // licence card hanging from the mirror
      cyl(0.0, 0.016, 0.04, mat(0x33c46a), -0.16, roofY - 0.17, -0.285, S, 6);                  // air freshener tree
      const ph = new THREE.Group(); ph.position.set(0.32, bandY + 0.0, fz + 0.06); ph.rotation.x = -0.15; S.add(ph); box(0.03, 0.03, 0.05, MT.black, 0, 0.0, -0.03, ph);   // phone cradle on the vent with a sat-nav app
      box(0.14, 0.08, 0.012, MT.black, 0, 0.05, 0, ph); box(0.125, 0.07, 0.004, new THREE.MeshBasicMaterial({ color: 0x2c6e49 }), 0, 0.05, 0.008, ph); box(0.09, 0.005, 0.005, new THREE.MeshBasicMaterial({ color: 0xffd34d }), 0.0, 0.05, 0.011, ph);
    }
    if (kind === 'suv') {
      // roomy cabin: wide padded dash, wood, big armrest box, rotary drive-mode dial, grab handles, overhead console
      [-1, 1].forEach(s => {                                                                     // grab handles following the A pillars
        const A0 = V(s * (W + 0.03), 0.9 + Y, -1.04), A1 = V(s * (W - 0.08 - c.roofX), roofY - 0.02, -0.22), at = t => A0.clone().lerp(A1, t), inw = V(-s * 0.06, -0.02, 0.03);
        const p1 = at(0.42), p2 = at(0.68); bar(p1, p2.clone(), 0.001, MT.black).visible = false;
        bar(p1.clone().add(inw), p2.clone().add(inw), 0.03, P.top); bar(p1, p1.clone().add(inw), 0.03, P.top); bar(p2, p2.clone().add(inw), 0.03, P.top);
      });
      tbox(0.42, 0.075, 0.3, P.liner, 0, roofY - 0.05, -0.12, 0.85, 0.85);                      // overhead console
      box(0.22, 0.03, 0.09, MT.black, 0, roofY - 0.092, -0.12); [-1, 1].forEach(s => box(0.06, 0.008, 0.05, MT.glow, s * 0.14, roofY - 0.09, -0.12));
      tbox(CW - 0.02, 0.14, 0.52, P.seat, cxm, top + 0.07, 0.36, 0.9, 0.9);                    // big leather armrest box
      box(CW - 0.08, 0.006, 0.46, MT.trim, cxm, top + 0.145, 0.36);
      [-0.07, 0.07].forEach(x => { cyl(0.04, 0.04, 0.014, MT.black, cxm + x, top + 0.008, -0.0, S, 10); cyl(0.042, 0.042, 0.004, P.chrome, cxm + x, top + 0.016, 0.0, S, 10); });
      const dm = new THREE.Group(); dm.position.set(cxm + 0.06, top + 0.01, 0.14); S.add(dm);   // terrain / drive-mode dial
      cyl(0.045, 0.05, 0.03, MT.dark, 0, 0.015, 0, dm, 12); cyl(0.035, 0.038, 0.02, P.chrome, 0, 0.04, 0, dm, 12); box(0.004, 0.004, 0.03, MT.glow, 0, 0.051, -0.01, dm);
      for (let i = 0; i < 5; i++) { const a = -1 + i * 0.5; box(0.012, 0.004, 0.008, i === 2 ? MT.trim : MT.glow, Math.sin(a) * 0.065, 0.004, -Math.cos(a) * 0.065, dm); }
      buttonRow(cxm - 0.06, top + 0.008, 0.16, 2, 0.03, 0.01, 0.01, 0).rotation.x = -Math.PI / 2;
      const tc = new THREE.Group(); tc.position.set(cxm - 0.06, top, 0.02); S.add(tc);        // 4x4 low-range lever
      cyl(0.009, 0.011, 0.09, MT.metal, 0, 0.045, 0, tc, 6); tbox(0.03, 0.035, 0.03, MT.dark, 0, 0.1, 0, 0.9, 0.9, tc);
      bar(V(0.3, bandY + 0.09, fz + 0.045), V(0.8, bandY + 0.09, fz + 0.045), 0.035, P.top);   // grab bar on the passenger dash
      [0.3, 0.8].forEach(x => box(0.04, 0.05, 0.06, P.top, x, bandY + 0.08, fz + 0.02));
    }
    if (kind === 'sports') {
      // carbon, alcantara, red stitching, start button, launch-control switches, shift lights, bonnet bulge with vents
      const ss = new THREE.Group(); ss.position.set(stx - 0.03, 0.6 + Y, fz + 0.05); S.add(ss);
      cyl(0.032, 0.032, 0.012, P.chrome, 0, 0, 0, ss, 12, 'z'); cyl(0.025, 0.025, 0.018, mat(0xd01a1a, { roughness: 0.4 }), 0, 0, 0.006, ss, 12, 'z'); box(0.03, 0.006, 0.004, MT.glow, 0, 0.003, 0.016, ss);   // START button
      for (let i = 0; i < 3; i++) { const t = new THREE.Group(); t.position.set(stx + 0.06 + i * 0.035, 0.6 + Y, fz + 0.05); S.add(t); box(0.024, 0.04, 0.01, MT.black, 0, 0, 0, t); const sw2 = box(0.006, 0.03, 0.006, P.chrome, 0, 0.006, 0.012, t); sw2.rotation.x = 0.6; box(0.022, 0.012, 0.012, mat(0xd01a1a), 0, 0.03, 0.012, t); }   // toggle switches with red covers
      tbox(0.5, 0.045, 1.0, MT.body, 0, hoodY + 0.045, -1.75, 0.8, 0.9).rotation.x = -0.07;
      [-1, 1].forEach(s => { const v = box(0.16, 0.012, 0.36, MT.black, s * 0.14, hoodY + 0.09, -1.55); v.rotation.x = -0.07; for (let i = 0; i < 4; i++) box(0.16, 0.014, 0.012, MT.plastic, s * 0.14, hoodY + 0.097 - i * 0.003, -1.67 + i * 0.09).rotation.x = -0.07; });
      tbox(CW + 0.02, 0.12, 0.9, P.seat, cxm, top - 0.01, 0.1, 0.8, 0.9);                        // raised alcantara tunnel
      [-1, 1].forEach(s => box(0.003, 0.003, 0.86, MT.trim, cxm + s * (CW / 2 - 0.05), top + 0.05, 0.1));
      const hb = new THREE.Group(); hb.position.set(cxm, top + 0.05, 0.28); hb.rotation.x = 0.35; S.add(hb);     // drift-style handbrake
      box(0.03, 0.03, 0.24, MT.metal, 0, 0, 0, hb); box(0.04, 0.045, 0.09, MT.black, 0, 0.0, -0.08, hb);
      // shift lights on top of the binnacle
      fx.shift = []; const sl = new THREE.Group(); sl.position.set(cx, cy + 0.135 * cs, cz + 0.02); sl.rotation.x = -0.9; S.add(sl);
      box(0.3, 0.018, 0.02, MT.black, 0, 0, 0, sl);
      for (let i = 0; i < 9; i++) { const m = new THREE.MeshBasicMaterial({ color: 0x1a1a1a }); m.userData = { i, col: i < 4 ? 0x2bff6a : i < 7 ? 0xffd21f : 0xff2a2a }; fx.shift.push(m); const l = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.008, 0.01), m); l.position.set(-0.12 + i * 0.03, 0.006, 0.006); sl.add(l); }
      // half roll cage / harness bar behind the seats
      bar(V(-W + 0.08, 0.5 + Y, 0.72), V(W - 0.08, 0.5 + Y, 0.72), 0.04, MT.trim); [-1, 1].forEach(s => bar(V(s * (W - 0.08), 0.5 + Y, 0.72), V(s * (W - 0.1), roofY - 0.05, 0.68), 0.04, MT.trim));
      // metal pedals already, plus a passenger foot rest
      const fr = box(0.26, 0.012, 0.14, MT.metal, 0.5, 0.3 + Y * 0.5, -0.7); fr.rotation.x = -0.5;
    }
    if (kind === 'police') {
      // equipment console with siren controller & radio heads, MDT laptop (set in setCar), radar, lightbar,
      // radio mic, spotlight handle, vertical shotgun lock, prisoner partition
      const sc = new THREE.Group(); sc.position.set(stx, 0.82 + Y, fz + 0.05); sc.rotation.x = 0.1; S.add(sc);
      box(SW - 0.02, 0.07, 0.03, MT.black, 0, 0.06, 0.0, sc);                                                 // siren controller
      for (let i = 0; i < 8; i++) { box(0.022, 0.03, 0.012, mat(0x2a2f38), -0.12 + i * 0.034, 0.06, 0.016, sc); const m = new THREE.MeshBasicMaterial({ color: 0x331111 }); fx.leds.push(m); const l = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.006, 0.004), m); l.position.set(-0.12 + i * 0.034, 0.083, 0.024); sc.add(l); }
      const rot = cyl(0.026, 0.026, 0.02, MT.dark, 0.0, -0.02, 0.016, sc, 10, 'z'); box(0.004, 0.02, 0.004, MT.glow, 0, -0.005, 0.028, sc);
      box(SW - 0.02, 0.05, 0.03, MT.black, 0, -0.07, 0.0, sc); box(0.09, 0.022, 0.004, new THREE.MeshBasicMaterial({ color: 0x18ff8a }), -0.06, -0.07, 0.017, sc);   // radio head 1
      for (let i = 0; i < 4; i++) knobAt(0.03 + i * 0.03, -0.07, 0.016, 0.011, MT.plastic, sc);
      box(SW - 0.02, 0.05, 0.03, MT.black, 0, -0.14, 0.0, sc); box(0.09, 0.022, 0.004, new THREE.MeshBasicMaterial({ color: 0xffa21f }), -0.06, -0.14, 0.017, sc);   // radio head 2
      buttonRow(0.06, -0.14, 0.016, 3, 0.022, 0.016, 0.008, 1, sc);
      // radar unit on the dash top with live readouts (canvas)
      const rd = new THREE.Group(); rd.position.set(0.0, ty + 0.05, -0.75); rd.rotation.x = -0.45; S.add(rd);
      tbox(0.24, 0.075, 0.08, MT.black, 0, 0, 0, 0.94, 0.9, rd); box(0.06, 0.06, 0.08, MT.dark, 0, -0.01, -0.07, rd);
      const rc = document.createElement('canvas'); rc.width = 128; rc.height = 40; const rctx = rc.getContext('2d'), rtex = new THREE.CanvasTexture(rc);
      const rf = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.055), new THREE.MeshBasicMaterial({ map: rtex })); rf.position.z = 0.041; rd.add(rf); fx.radar = { ctx: rctx, tex: rtex, key: '', tgt: 80 };
      // lightbar LEDs along the base of the windscreen
      const lb = new THREE.Group(); lb.position.set(0, ty + 0.018, -0.97); S.add(lb); fx.bar = [];
      for (let i = 0; i < 10; i++) { const red = i < 5, m = new THREE.MeshBasicMaterial({ color: red ? 0x400000 : 0x000840 }); m.userData = { red }; fx.bar.push(m); const l = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.018, 0.03), m); l.position.set(-0.4 + i * 0.09, 0, 0); lb.add(l); }
      box(0.85, 0.03, 0.05, MT.black, 0, -0.01, 0.0, lb);
      // radio mic on a dash hook + coiled cord
      box(0.06, 0.03, 0.03, MT.black, 0.3, ty - 0.03, fz - 0.07); const mic = tbox(0.045, 0.1, 0.03, MT.dark, 0.3, ty - 0.05, fz - 0.08, 0.8, 0.8); mic.rotation.x = 0.2; box(0.03, 0.02, 0.004, MT.metal, 0.3, ty - 0.03, fz - 0.064);
      for (let i = 0; i < 8; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.004, 4, 8), MT.black); ring.position.set(0.3 - i * 0.012, ty - 0.11 - i * 0.025, fz - 0.06 + i * 0.008); ring.rotation.y = 1.2; S.add(ring); }
      // spotlight handle on the A pillar
      cyl(0.02, 0.02, 0.1, MT.dark, -W + 0.09, 1.1 + Y, -0.6, S, 6); tbox(0.05, 0.03, 0.06, MT.metal, -W + 0.09, 1.16 + Y, -0.6, 0.9, 0.9);
      // vertical shotgun lock in front of the passenger side of the console
      const gun = new THREE.Group(); gun.position.set(0.3, 0.34 + Y, fz + 0.1); gun.rotation.x = 0.12; S.add(gun);
      box(0.1, 0.04, 0.1, MT.dark, 0, 0, 0, gun);                                                // floor bracket
      const poly = mat(0x15161a, { roughness: 0.7 }), steel = mat(0x30343b, { metalness: 0.7, roughness: 0.35 });
      tbox(0.035, 0.24, 0.07, poly, 0, 0.14, 0.0, 0.9, 0.7, gun);                               // stock (butt down)
      box(0.03, 0.06, 0.04, poly, 0, 0.29, 0.01, gun);                                           // grip
      box(0.034, 0.16, 0.05, steel, 0, 0.4, 0.0, gun);                                            // receiver
      cyl(0.011, 0.011, 0.5, steel, 0, 0.72, -0.008, gun, 6);                                     // barrel
      cyl(0.013, 0.013, 0.34, steel, 0, 0.64, 0.018, gun, 6);                                     // magazine tube
      tbox(0.04, 0.12, 0.045, poly, 0, 0.58, 0.016, 0.9, 0.9, gun);                              // pump fore-end
      box(0.012, 0.03, 0.02, steel, 0, 0.36, 0.035, gun);                                         // trigger guard
      const lock = new THREE.Group(); lock.position.set(0, 0.56, 0.0); gun.add(lock);             // electronic lock around the pump
      box(0.08, 0.05, 0.08, MT.black, 0, 0, 0, lock); box(0.016, 0.01, 0.004, new THREE.MeshBasicMaterial({ color: 0xff2a2a }), 0, 0.012, 0.042, lock);
      bar(V(0, 0.56, -0.03), V(0, 0.6, -0.13), 0.022, MT.dark, gun);   // lock arm bolted to the dash
      // prisoner partition behind the seats (steel frame + polycarbonate window)
      const part = mat(0x2a2e35, { metalness: 0.5, roughness: 0.5 });
      box(2 * W - 0.05, 0.42, 0.02, part, 0, 0.5 + Y, 0.78);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.01), new THREE.MeshStandardMaterial({ color: 0x9fb6c8, transparent: true, opacity: 0.18, roughness: 0.1 })); glass.position.set(0, 1.0 + Y, 0.78); S.add(glass);
      for (let i = 0; i < 7; i++) box(0.012, 0.5, 0.012, part, -0.6 + i * 0.2, 1.0 + Y, 0.775);
      [0.74, 1.26].forEach(y => box(2 * W - 0.05, 0.03, 0.03, part, 0, y + Y, 0.775));
      tbox(0.24, 0.1, 0.06, MT.black, 0.0, roofY - 0.08, 0.1, 0.9, 0.9); buttonRow(0, roofY - 0.08, 0.135, 4, 0.03, 0.02, 0.01, 0).rotation.x = Math.PI;   // overhead switch box
    }
  }

  // wheel rim (rotating group): rebuilt per car
  function buildWheel(style) {
    while (rim.children.length) { const o = rim.children.pop(); o.traverse(m => m.geometry && m.geometry.dispose()); }
    const R = WHEEL_R, sport = style === 'sport', L = mat(sport ? 0x1a1b1f : 0x23272e, { roughness: sport ? 1 : 0.75 }), add = (w, h, d, m, x, y, z) => box(w, h, d, m, x, y, z, rim);
    const spoke = mat(style === 'police' ? 0x1d2026 : 0x343943, { roughness: 0.6 }), chrome = mat(0xc9d0d8, { metalness: 0.85, roughness: 0.25 });
    const arc = (r, tube, from, len, m) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, Math.max(4, Math.round(len * 5)), len), m); t.rotation.z = from; rim.add(t); return t; };
    if (sport) {
      const gap = 1.15; arc(R, 0.026, -Math.PI / 2 + gap / 2, Math.PI * 2 - gap, L);
      add(2 * R * Math.sin(gap / 2), 0.046, 0.036, L, 0, -R * Math.cos(gap / 2), 0);                           // flat bottom
      arc(R + 0.0005, 0.0262, Math.PI / 2 - 0.08, 0.16, MT.trim);                                              // red 12 o'clock stripe
      [-1, 1].forEach(s => { arc(R + 0.0005, 0.03, s > 0 ? -0.35 : Math.PI - 0.35, 0.7, mat(0x101114, { roughness: 1 })); });   // thicker thumb grips
      [-1, 1].forEach(s => { const sp = tbox(0.1, 0.034, 0.02, MT.carbon || spoke, s * R * 0.55, -0.005, 0, 0.9, 0.9, rim); sp.rotation.x = Math.PI / 2; add(0.016, 0.016, 0.006, MT.trim, s * R * 0.62, 0.0, 0.016); add(0.014, 0.014, 0.006, MT.glow, s * R * 0.45, 0.0, 0.016); });
      add(0.03, 0.12, 0.018, spoke, 0, -0.085, 0);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.032, 8).rotateX(Math.PI / 2), MT.dark); hub.position.z = 0.01; rim.add(hub);
      add(0.036, 0.022, 0.008, MT.trim, 0.0, 0.0, 0.028);                                                    // badge
      // little LED shift lights on the wheel's top edge (driven together with the binnacle ones)
      const wl = new THREE.Group(); wl.position.set(0, R - 0.012, 0.03); rim.add(wl); fx.wheelLeds = [];
      for (let i = 0; i < 5; i++) { const m = new THREE.MeshBasicMaterial({ color: 0x1a1a1a }); m.userData = { i: i * 2, col: i < 2 ? 0x2bff6a : i < 4 ? 0xffd21f : 0xff2a2a }; fx.wheelLeds.push(m); const l = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.004), m); l.position.x = -0.03 + i * 0.015; wl.add(l); }
      return;
    }
    const big = style === 'suv', tube = big ? 0.026 : 0.021;
    if (big) { arc(R, tube, Math.PI * 0.25, Math.PI * 0.5, new THREE.MeshStandardMaterial({ map: woodTex([2, 1]), roughness: 0.35, flatShading: true })); arc(R, tube, Math.PI * 0.75, Math.PI * 1.5, L); }
    else arc(R, tube, 0, Math.PI * 2, L);
    // airbag pad
    const pad = tbox(big ? 0.15 : 0.13, big ? 0.11 : 0.095, 0.05, spoke, 0, -0.005, 0.012, 0.86, 0.8, rim); pad.rotation.x = Math.PI / 2; pad.position.z = 0.016;
    // spokes with button clusters
    [-1, 1].forEach(s => {
      const sp = tbox(R * 0.62, big ? 0.05 : 0.04, 0.018, spoke, s * R * 0.62, -0.01, 0, 0.9, 0.9, rim); sp.rotation.x = Math.PI / 2;
      const bp = add(0.045, 0.03, 0.006, MT.black, s * R * 0.58, -0.005, 0.012);
      for (let i = 0; i < 3; i++) add(0.008, 0.008, 0.004, MT.glow, s * R * 0.58 + (i - 1) * 0.013, -0.005, 0.016);
      if (big) add(0.012, 0.03, 0.008, chrome, s * R * 0.32, -0.01, 0.016);
    });
    if (big || style === 'police') [-1, 1].forEach(s => { const sp = add(0.035, 0.12, 0.016, spoke, s * 0.05, -0.1, 0); sp.rotation.z = s * 0.4; });
    else add(0.04, 0.12, 0.016, spoke, 0, -0.1, 0);
    if (style === 'police') add(0.04, 0.04, 0.01, mat(0xd9b24a, { metalness: 0.7, roughness: 0.35 }), 0, 0, 0.044);   // badge on the horn pad
    else { add(0.04, 0.02, 0.006, chrome, 0, 0.005, 0.042); }
    add(0.022, 0.05, 0.012, MT.trim, 0, R, 0.0);                                                           // 12 o'clock marker
  }
  function buildPaddles() {
    while (wheelG.userData.pad && wheelG.userData.pad.length) wheelG.remove(wheelG.userData.pad.pop());
    wheelG.userData.pad = [];
    if (cfg.wheel !== 'sport') return;
    [-1, 1].forEach(s => { const p = tbox(0.016, 0.11, 0.03, MT.metal, s * 0.11, 0.02, -0.075, 0.8, 0.8, wheelG); p.rotation.z = s * 0.1; wheelG.userData.pad.push(p); });
  }

  function clearGroup(g) { while (g.children.length) { const o = g.children.pop(); o.traverse(m => { if (m.geometry) m.geometry.dispose(); }); } }

  function setCar(id) {
    const kind = KIND[id] || 'sedan'; if (kind === curKind) return; curKind = kind; kindName = kind;
    cfg = CFG[kind]; const Y = cfg.Y;
    EYE.set(-0.42, 1.17 + Y, 0.05); WHEEL_C.set(-0.42, 0.86 + Y - (kind === 'suv' ? 0.035 : 0), -0.42 + (kind === 'sports' ? 0.02 : 0)); WHEEL_TILT = cfg.tilt; WHEEL_R = cfg.R; STICK_LEN = cfg.stick;
    SH_L.set(-0.64, 0.98 + Y, 0.14); SH_R.set(-0.2, 0.98 + Y, 0.14); KNOB_BASE.set(kind === 'sports' ? -0.07 : -0.07, 0.775 + Y + (kind === 'suv' ? 0.0 : 0), -0.42);
    wheelG.position.copy(WHEEL_C); wheelG.rotation.x = WHEEL_TILT; wheelG.updateMatrix();
    clu.position.set(WHEEL_C.x, 0.985 + Y, -0.665); clu.scale.setScalar(cfg.cluS); clu.updateMatrix();
    // dial theme
    dialTh = cfg.dial; [dialS, dialT].forEach((d, i) => { d.nm.color.setHex(cfg.dial.needle); const t = dialTexture(i ? 'rpm' : 'speed', dialUnit || 'kmh', dialTh); d.face.material.map.dispose(); d.face.material.map = t; d.face.material.needsUpdate = true; });
    // centre screen (laptop for police)
    const [sw, sh] = cfg.screen; clearGroup(dsp);
    dsp.rotation.set(0, 0, 0);
    if (kind === 'police') { dsp.position.set(0.56, 1.03 + Y, -0.7); dsp.rotation.set(-0.28, -0.45, 0, 'YXZ'); } else { dsp.position.set(0.1, 0.99 + Y + (kind === 'suv' ? 0.02 : 0), -0.8); dsp.rotation.x = kind === 'sports' ? -0.22 : -0.3; }
    box(sw, sh, 0.05, MT.dark, 0, 0, 0, dsp);
    dspFace = new THREE.Mesh(new THREE.PlaneGeometry(sw - 0.04, sh - 0.06), new THREE.MeshBasicMaterial({ map: dispTex })); dspFace.position.z = 0.027; dsp.add(dspFace); dispKey = '';
    fx = { bar: [], leds: [], shift: [], meter: null };
    // static interior
    clearGroup(S); buildStatic(kind);
    if (kind === 'police') {   // laptop keyboard base on its mount arm
      const lap = new THREE.Group(); lap.position.set(0.58, 0.93 + Y, -0.56); lap.rotation.y = -0.45; S.add(lap);
      tbox(0.38, 0.03, 0.26, MT.dark, 0, 0, 0, 0.95, 0.95, lap); for (let r = 0; r < 4; r++) box(0.32, 0.006, 0.03, MT.plastic, 0, 0.02, -0.07 + r * 0.045, lap);
      box(0.05, 0.22, 0.05, MT.dark, 0, -0.12, 0.02, lap); box(0.14, 0.02, 0.14, MT.dark, 0, -0.23, 0.04, lap);
    }
    // wheel + shifter styling
    buildWheel(cfg.wheel); buildPaddles(); stickG.position.copy(KNOB_BASE);
    clearGroup(stickG); const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, STICK_LEN, 6).translate(0, STICK_LEN / 2, 0), MT.metal); stickG.add(shaft);
    if (kind === 'sports') { knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), MT.metal); box(0.012, 0.01, 0.05, MT.trim, 0, 0.0, 0.0, knob); }
    else if (kind === 'suv') knob = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.075, 8), MT.dark);
    else knob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 0), MT.dark);
    knob.position.y = STICK_LEN + 0.02; stickG.add(knob);
    const boot = kind === 'sports' ? tbox(0.11, 0.035, 0.11, MT.black, 0, 0.0, 0, 0.75, 0.75, stickG) : box(0.1, 0.02, 0.1, MT.dark, 0, 0.005, 0, stickG);
    boot.position.y = 0.01; applyAccent(); dispKey = '';
  }
  function applyAccent() { MT.body.color.setHex(accent); MT.trim.color.setHex(kindName === 'taxi' ? 0xf5c518 : kindName === 'police' ? 0x2f6bff : kindName === 'sports' ? 0xe01e2d : accent); }

  // ---------- build ----------
  function init(scene) {
    root = new THREE.Group(); root.visible = false; scene.add(root);
    light = new THREE.PointLight(0xffe2b4, 0, 3.2, 1.6); scene.add(light);
    S = new THREE.Group(); root.add(S);
    // instrument cluster (dials are fixed here; bezel and theme change per car)
    clu = new THREE.Group(); clu.position.set(-0.42, 0.985, -0.665); clu.rotation.x = -0.26; root.add(clu); clu.matrixAutoUpdate = true;
    box(0.5, 0.2, 0.1, MT.dark, 0, 0, 0, clu);
    dialS = makeDial('speed', -0.15, clu); dialT = makeDial('rpm', 0.15, clu); needleS = dialS.needle; needleT = dialT.needle;
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; gearCtx = gc.getContext('2d'); gearTex = new THREE.CanvasTexture(gc); gearMat = new THREE.MeshBasicMaterial({ map: gearTex });
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.06), gearMat); gp.position.set(0, 0, 0.052); clu.add(gp); gearCanvas(2);
    // centre display
    const dc = document.createElement('canvas'); dc.width = 256; dc.height = 128; dispCtx = dc.getContext('2d'); dispTex = new THREE.CanvasTexture(dc);
    dsp = new THREE.Group(); root.add(dsp);
    // steering wheel + column
    wheelG = new THREE.Group(); root.add(wheelG); rim = new THREE.Group(); wheelG.add(rim);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.35, 8).rotateX(Math.PI / 2), MT.dark); col.position.z = -0.18; wheelG.add(col);
    // gear stick
    stickG = new THREE.Group(); root.add(stickG);
    arms = [makeArm('L'), makeArm('R')];
    dialUnit = 'kmh'; setCar('car');
    return root;
  }

  function setUnit(u) {
    if (u === dialUnit) return; dialUnit = u;
    const t = dialTexture('speed', u, dialTh); dialS.face.material.map.dispose(); dialS.face.material.map = t; dialS.face.material.needsUpdate = true;
  }
  function setAccent(hex) { accent = hex; applyAccent(); }
  function shift(from, to) { shiftS.from = from; shiftS.to = to; shiftS.t = 0; gearCanvas(to); }
  function seek(t) { shiftS.t = t; }
  function setGear(g) { gearCanvas(g); shiftS.from = shiftS.to = g; shiftS.t = 9; }

  function drawDisplay(hours, label, kmh) {
    const hh = Math.floor(hours), mm = Math.floor((hours - hh) * 60), key = hh + ':' + mm + label + kindName;
    if (key === dispKey) return; dispKey = key; const x = dispCtx, pol = kindName === 'police', spt = kindName === 'sports';
    x.fillStyle = pol ? '#06101c' : spt ? '#0a0a0c' : '#0b1622'; x.fillRect(0, 0, 256, 128);
    if (pol) { x.fillStyle = '#1d3f86'; x.fillRect(0, 0, 256, 26); x.fillStyle = '#e8f4ff'; x.font = 'bold 18px system-ui, Arial'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText('MDT  UNIT 12  ON PATROL', 8, 14); }
    x.fillStyle = spt ? '#ffd23f' : '#e8f4ff'; x.font = 'bold ' + (pol ? 44 : 52) + 'px system-ui, Arial'; x.textAlign = 'left'; x.textBaseline = 'middle';
    x.fillText(String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'), 14, pol ? 62 : 42);
    x.fillStyle = spt ? '#ff5a5a' : '#7fdcff'; x.font = 'bold 24px system-ui, Arial'; x.fillText(label.toUpperCase(), 14, pol ? 104 : 96); dispTex.needsUpdate = true;
  }
  function drawMeter(f) {
    if (!fx.meter) return; const key = f.toFixed(1); if (key === meterKey) return; meterKey = key; const x = fx.meter.ctx;
    x.fillStyle = '#120a02'; x.fillRect(0, 0, 128, 48); x.fillStyle = '#ff9d1f'; x.font = 'bold 12px system-ui, Arial'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText('FARE', 6, 9);
    x.font = 'bold 30px system-ui, Arial'; x.textAlign = 'right'; x.fillText(key, 120, 31); fx.meter.tex.needsUpdate = true;
  }

  // ---------- per-frame ----------
  const _w = V(0, 0, 0), _p = V(0, 0, 0), _k = V(0, 0, 0), _aim = V(0, 0, 0), _back = V(0, 0, 0);
  const C_RED = new THREE.Color(0xff3030), C_BLUE = new THREE.Color(0x3060ff), C_WARM = new THREE.Color(0xffe2b4);
  function update(dt, time, c) {
    // c: { target (Object3D to follow), steer (-1..1), speed (m/s), rpm, gear, night, hours, label, rain, unit, maxKmh }
    root.position.copy(c.target.position); root.quaternion.copy(c.target.quaternion);
    light.position.copy(root.localToWorld(V(-0.1, 1.25 + cfg.Y, -0.25)));
    if (kindName === 'police') { const ph = Math.floor(time * 4) % 2; light.color.copy(ph ? C_RED : C_BLUE); light.intensity = 0.28 + c.night * 0.7; } else { light.color.copy(C_WARM); light.intensity = c.night * 0.9; }
    setUnit(c.unit);
    // wheel
    const want = clamp(c.steer, -1, 1) * 1.45;
    wheelAng += (want - wheelAng) * Math.min(1, dt * 9); rim.rotation.z = -wheelAng;
    // gauges
    const u = c.unit === 'mph' ? 2.237 : 3.6, smax = c.unit === 'mph' ? 160 : 240;
    needleS.rotation.z = (135 - clamp(c.speed * u / smax, 0, 1.02) * 270) * Math.PI / 180;
    needleT.rotation.z = (135 - clamp(c.rpm / 8000, 0, 1.02) * 270) * Math.PI / 180;
    drawDisplay(c.hours, c.label, c.speed * 3.6);
    if (fx.meter) { fare += c.speed * dt * 0.0016; drawMeter(fare); }
    if (fx.bar.length) { const ph = Math.floor(time * 5) % 2, sub = Math.floor(time * 10) % 2; fx.bar.forEach((m, i) => { const on = m.userData.red ? ph === 0 : ph === 1; m.color.setHex(on ? (m.userData.red ? (sub || i % 2 ? 0xff2020 : 0x801010) : (sub || i % 2 ? 0x3a6bff : 0x1a2a80)) : (m.userData.red ? 0x400000 : 0x000840)); }); }
    if (fx.shift.length || fx.wheelLeds) {
      const n = Math.round(clamp((c.rpm - 4300) / 2600, 0, 1) * 9), over = c.rpm > 6950, on = Math.floor(time * 14) % 2 === 0;
      fx.shift.concat(fx.wheelLeds || []).forEach(m => m.color.setHex(over ? (on ? 0xff2a2a : 0x1a1a1a) : m.userData.i < n ? m.userData.col : 0x1a1a1a));
    }
    if (fx.radar) {
      const r = fx.radar, k = c.unit === 'mph' ? 2.237 : 3.6; r.tgt += (Math.sin(time * 0.31) * 9 + c.speed * 1.08 - r.tgt) * Math.min(1, dt * 0.8);
      const pv = Math.round(c.speed * k), tv = Math.round(r.tgt * k), key = pv + '|' + tv;
      if (key !== r.key) {
        r.key = key; const x = r.ctx; x.fillStyle = '#050505'; x.fillRect(0, 0, 128, 40); x.font = 'bold 9px system-ui, Arial'; x.textBaseline = 'middle'; x.textAlign = 'left';
        x.fillStyle = '#ff6b5a'; x.fillText('TARGET', 4, 8); x.fillStyle = '#5aff9b'; x.fillText('PATROL', 70, 8);
        x.font = 'bold 26px system-ui, Arial'; x.textAlign = 'right'; x.fillStyle = '#ff3b2a'; x.fillText(String(tv), 60, 26); x.fillStyle = '#2bff7a'; x.fillText(String(pv), 124, 26); r.tex.needsUpdate = true;
      }
    }
    if (fx.leds.length) fx.leds.forEach((m, i) => m.color.setHex(Math.floor(time * 3 + i * 0.7) % 3 === 0 ? 0xff3030 : (i % 2 ? 0x33ff66 : 0x331111)));
    blind.L.material.color.setHex(c.blindL ? 0xffa800 : 0x3a2600); blind.R.material.color.setHex(c.blindR ? 0xffa800 : 0x3a2600);
    // gear stick follows the shifting hand
    shiftS.t += dt; const sp = shiftS.t < shiftS.dur ? shiftPose(shiftS.t) : { w: 0, x: gearXZ(shiftS.to).x, z: gearXZ(shiftS.to).z };
    knobXZ.x = sp.x; knobXZ.z = sp.z + Math.sin(time * 40) * 0.0008 * clamp(c.speed / 60, 0, 1);
    stickG.rotation.z = -knobXZ.x / STICK_LEN * 1.0; stickG.rotation.x = knobXZ.z / STICK_LEN * 1.0;
    _k.set(KNOB_BASE.x + knobXZ.x, KNOB_BASE.y + STICK_LEN + 0.025, KNOB_BASE.z + knobXZ.z);
    // wipers: sweep while it rains, otherwise finish the current sweep and park
    const TAU = Math.PI * 2, wsp = dt * (c.rain > 0.7 ? 4.4 : 2.8);
    if (c.rain > 0.25) wiperPhase += wsp; else wiperPhase = Math.min(Math.ceil(wiperPhase / TAU - 1e-6) * TAU, wiperPhase + wsp);
    const sw = (1 - Math.cos(wiperPhase)) * 0.5;
    wipers.forEach(w => { w.rotation.z = 0.03 + sw * 1.25; });
    // arms
    arms.forEach(a => {
      const left = a.side === 'L';
      // rim-local polar angle: rim turns clockwise (negative z) when steering right; hands slide only part of the way
      const ang = (left ? Math.PI - 0.12 : 0.12) - wheelAng * 0.62;
      _p.set(Math.cos(ang) * WHEEL_R, Math.sin(ang) * WHEEL_R, 0.004).applyMatrix4(wheelG.matrix);
      let w = 0; if (!left) w = sp.w;
      _back.copy(a.sh).sub(_p).normalize();
      if (!left && w > 0) {
        _p.lerp(_k, w);
        _back.copy(a.sh).sub(_p).normalize();
      }
      _w.copy(_p).addScaledVector(_back, 0.085);
      _aim.copy(_back).multiplyScalar(-1); _aim.y -= left ? 0.05 : 0.05 + w * 0.5;
      const roll = left ? 0.75 - wheelAng * 0.25 : -0.75 - wheelAng * 0.25;
      solveArm(a, _w, _aim, left ? roll : lerp(roll, -0.1, w));
    });
  }

  // camera rig: eye position & forward point, both in world space
  const _eye = V(0, 0, 0), _fw = V(0, 0, 0);
  function eyeRig(sway, look) {
    root.updateMatrixWorld();
    _eye.set(EYE.x + sway, EYE.y, EYE.z); root.localToWorld(_eye);
    _fw.set(EYE.x + sway + look * 2.4, EYE.y - 0.55, -9); root.localToWorld(_fw);
    return { eye: _eye, target: _fw, up: V(0, 1, 0).applyQuaternion(root.quaternion) };
  }

  const debug = () => ({ kind: curKind, wheelAng, shift: { ...shiftS }, arms: arms.map(a => ({ s: a.side, hand: a.hand.position.toArray().map(v => +v.toFixed(3)), vis: a.hand.visible, upper: a.upper.scale.z })), knob: knobXZ });
  return { init, update, shift, seek, debug, setGear, setAccent, setCar, setUnit, eyeRig, get group() { return root; }, set visible(v) { if (root.visible !== v) root.visible = v; }, get visible() { return root.visible; } };
})();
