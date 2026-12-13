'use strict';
// Zombie Gate Rush — an original gate-runner shooter. Pure canvas, no dependencies.

const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const $ = (id) => document.getElementById(id);

// ---------- Screen / projection ----------
let W = 0, H = 0, DPR = 1, VW = 0, F = 0, HOR = 0, CAMH = 0;
const CAM_BACK = 4;      // base camera distance behind the player
const ROAD = 3.2;        // half width of the bridge deck
const VIEW = 85;         // draw distance
let camZ = 0, camX = 0, camBack = CAM_BACK, camH = 0;
let skyline = [];

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  VW = Math.min(W, H * 0.62);
  F = 0.6 * VW;
  HOR = H * 0.2;
  CAMH = (H * 0.8 - HOR) * CAM_BACK / F;
  skyline = [];
  let x = -20;
  while (x < W + 20) {
    const w = 18 + Math.random() * 40;
    skyline.push({ x, w, h: 10 + Math.random() * HOR * 0.4 });
    x += w + Math.random() * 6;
  }
}
window.addEventListener('resize', resize);

function P(x, z, y) {
  const rel = z - camZ;
  if (rel < 0.35) return null;
  const s = F / rel;
  return { x: W / 2 + (x - camX) * s, y: HOR + (camH - (y || 0)) * s, s, rel };
}

// ---------- Data ----------
// gate: points added to a gate per counted hit (a gate counts at most 10 hits per second)
const WEAPONS = [
  { name: 'Pistol',  dmg: 1,   rate: 6,   color: '#ffd54a', spd: 42, gate: 1, desc: 'Senjata awal' },
  { name: 'SMG',     dmg: 1,   rate: 10,  color: '#ffe680', spd: 48, gate: 1, desc: 'Tembakan cepat' },
  { name: 'Shotgun', dmg: 1.5, rate: 3.2, color: '#ffcf70', spd: 40, gate: 1, pellets: 5, spread: 2.4, desc: 'Menyebar ke dua lajur' },
  { name: 'Rifle',   dmg: 3,   rate: 5,   color: '#fff3b8', spd: 62, gate: 2, pierce: 3, desc: 'Tembus 3 zombie' },
  { name: 'Minigun', dmg: 1.6, rate: 16,  color: '#ffb347', spd: 52, gate: 2, desc: 'Raja gerbang' },
  { name: 'Roket',   dmg: 18,  rate: 2,   color: '#ff6a3d', spd: 30, gate: 8, splash: 1.8, desc: 'Ledakan besar' },
];
const BOSSES = [
  { name: 'MUTAN RAKSASA', skin: '#5b4a6e', dark: '#3e3150', glow: '#ff8a2a', eye: '#ffde4a' },
  { name: 'RAJA RACUN',    skin: '#4f7a3a', dark: '#2f4d22', glow: '#b6ff3a', eye: '#eaff6a', spawner: true },
  { name: 'TITAN BAJA',    skin: '#7a4a40', dark: '#3a2a28', glow: '#ff3a3a', eye: '#ff6a4a', armored: true },
];
// Bonus ladder: 42 steps. Total soldier cost of the whole ladder is ~2T, so huge armies keep climbing.
const LADDER = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 35, 40, 50, 60, 70, 80, 90, 100,
  120, 140, 160, 180, 200, 250, 300, 350, 400, 500, 600, 700, 800, 900, 1000, 1250, 1500, 1750, 2000, 2500, 3000];
const LADDER_TOTAL = 2e12;
const PRAISE = ['MANTAP!', 'GILA!', 'LUAR BIASA!', 'KEREN!', 'SADIS!'];
const SPEED = 6.5;
const ZCOLS = ['#6b4f3a', '#3f5a6b', '#6b3a3a', '#4a5a3a', '#5a4a6b', '#7a6a4a'];

const DEFAULT_SAVE = { level: 1, coins: 0, squadUp: 0, dmgUp: 0, gateUp: 0, weaponUp: 0, best: 0, stars: {}, muted: false };
function loadSave() {
  try {
    const s = Object.assign({}, DEFAULT_SAVE, JSON.parse(localStorage.getItem('zgr_save') || '{}'));
    if (!s.stars || typeof s.stars !== 'object') s.stars = {};
    return s;
  } catch (e) { return Object.assign({}, DEFAULT_SAVE, { stars: {} }); }
}
let save = loadSave();
function store() { try { localStorage.setItem('zgr_save', JSON.stringify(save)); } catch (e) {} }
const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);

// ---------- Audio ----------
let AC = null, lastShot = 0, lastGate = 0;
function initAudio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (AC && AC.state === 'suspended') AC.resume();
}
function beep(freq, dur, type, vol, slide) {
  if (!AC || save.muted) return;
  const t = AC.currentTime;
  const o = AC.createOscillator(), gn = AC.createGain();
  o.type = type || 'square';
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  gn.gain.setValueAtTime(vol || 0.05, t);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(gn); gn.connect(AC.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  shot() { const n = performance.now(); if (n - lastShot < 70) return; lastShot = n; beep(900 + Math.random() * 200, 0.05, 'square', 0.015, 300); },
  // pitch climbs with the gate's value, like a combo
  gateUp(v) { const n = performance.now(); if (n - lastGate < 45) return; lastGate = n; const f = 380 + Math.min(Math.max(v, -20), 80) * 14; beep(Math.max(f, 120), 0.07, 'triangle', 0.035, Math.max(f, 120) * 1.4); },
  mulUp(v) { [0, 1, 2].forEach((i) => setTimeout(() => beep(600 + v * 60 + i * 200, 0.1, 'triangle', 0.07), i * 60)); },
  good() { beep(520, 0.12, 'triangle', 0.08, 1040); setTimeout(() => beep(780, 0.15, 'triangle', 0.08, 1300), 90); },
  huge() { [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => beep(f, 0.18, 'square', 0.05), i * 70)); },
  bad() { beep(300, 0.25, 'sawtooth', 0.06, 90); },
  hurt() { beep(160, 0.12, 'sawtooth', 0.05, 70); },
  glass() { beep(1800, 0.15, 'triangle', 0.06, 2600); beep(1200, 0.2, 'sine', 0.05, 400); },
  boom() { beep(120, 0.35, 'sawtooth', 0.09, 40); },
  coin() { beep(1300 + Math.random() * 300, 0.06, 'square', 0.025, 1900); },
  step(i) { const f = 400 * 2 ** (Math.min(i, 42) / 16); beep(f, 0.1, 'triangle', 0.07, f * 1.25); },
  win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.2, 'triangle', 0.08), i * 120)); },
  lose() { [400, 300, 200].forEach((f, i) => setTimeout(() => beep(f, 0.3, 'sawtooth', 0.06), i * 180)); },
};

// ---------- Helpers ----------
let g = null;
const R = (a, b) => a + Math.random() * (b - a);
const RI = (a, b) => Math.floor(R(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function fmt(n) {
  n = Math.round(n);
  if (!isFinite(n)) return '∞';
  if (n >= 1e36) { const e = Math.floor(Math.log10(n)); return (n / 10 ** e).toFixed(1) + 'e' + e; }
  const units = [[1e33, 'Dc'], [1e30, 'No'], [1e27, 'Oc'], [1e24, 'Sp'], [1e21, 'Sx'], [1e18, 'Qi'],
    [1e15, 'Q'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e4, 'K']];
  for (const [v, s] of units) {
    if (n >= v) {
      const x = n / (v === 1e4 ? 1e3 : v);
      return (x >= 100 ? x.toFixed(0) : x.toFixed(1)) + s;
    }
  }
  return String(n);
}
const wpn = () => WEAPONS[g.weapon];
const sup = (n) => String(n).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]).join('');
const powName = (e) => (e === 2 ? 'KUADRAT' : e === 3 ? 'KUBIK' : 'PANGKAT ' + e);
const powNeed = (o) => 15 * o.exp; // points needed to raise x² -> x³ -> x⁴ ...
const mulNeed = (o) => 8 + o.val * 5; // points needed to raise x2 -> x3 -> x4 ...
const formRadius = () => 0.21 * Math.sqrt(Math.min(Math.max(g.squad, 1), 60)) + 0.22;

// ---------- Game state ----------
function newGame(state, level) {
  const lv = level || save.level;
  g = {
    lv, state: state || 'play', t: 0, z: 0, x: 0, tx: 0, timer: 0,
    squad: 5 + save.squadUp, disp: 5 + save.squadUp, badgePop: 0, peak: 0, recordShown: false,
    weapon: Math.min(save.weaponUp, 3), wlv: 1, fireT: 0,
    bullets: [], objs: [], parts: [], texts: [], banners: [], coinFx: [],
    coinsEarned: 0, kills: 0, shake: 0, flash: 0, slow: 0, combo: 0, comboT: 0,
    endZ: 190 + lv * 18, boss: null, form: [], ladder: null, ladderMult: 1, stars: 0,
  };
  camBack = CAM_BACK; camH = CAMH;
  generate(g);
  buildFormation();
}

function generate(g) {
  const lv = g.lv;
  let z = 16, pid = 0, section = 0, usedSq = false, sqrtCount = 0, miniBoss = false;
  const zombieHp = 1 + lv * 0.6;
  const addZombie = (x, zz, big) => g.objs.push({
    type: 'zomb', x: clamp(x, -ROAD + 0.3, ROAD - 0.3), z: zz,
    hp: big ? 60 + lv * 45 : zombieHp, maxhp: big ? 60 + lv * 45 : zombieHp,
    spd: big ? 0.8 : R(0.7, 1.5), ph: Math.random() * 6, col: big ? '#4a2f2f' : ZCOLS[RI(0, ZCOLS.length - 1)],
    hit: 0, size: big ? 2.1 : 1, big: !!big,
  });
  const pickTier = () => {
    const w = [4, 3 + lv * 0.2, 2.5 + lv * 0.3, 2 + lv * 0.3, 1 + lv * 0.25];
    let r = Math.random() * w.reduce((a, b) => a + b);
    for (let t = 0; t < w.length; t++) { if ((r -= w[t]) <= 0) return t + 1; }
    return 1;
  };
  g.pickTier = pickTier;
  const good = () => ({ kind: 'add', val: RI(3, 5 + lv) + save.gateUp });
  const bad = () => ({ kind: 'add', val: -RI(1, 3 + lv) });

  while (z < g.endZ - 14) {
    const r = section === 0 ? 0 : Math.random();
    if (!miniBoss && z > g.endZ * 0.5) {
      // mini-boss: a giant zombie guarding a weapon drop
      miniBoss = true;
      addZombie(R(-1, 1), z + 4, true);
      for (let i = 0; i < 4 + lv; i++) addZombie(R(-2.8, 2.8), z + R(0, 6));
      z += R(18, 22);
    } else if (r < 0.4) {
      pid++;
      let L, Rt;
      const kind = section === 0 ? 0.9 : Math.random();
      if (!usedSq && section >= 1 && section <= 4 && Math.random() < 0.45) {
        usedSq = true; L = { kind: 'sq', exp: 2 }; Rt = Math.random() < 0.5 ? { kind: 'mul', val: 2 } : good();
      } else if (kind < 0.13) {
        L = { kind: 'mys' }; Rt = good();
      } else if (kind < 0.26 && sqrtCount < (lv >= 2 ? 2 : 1)) {
        // √ trap vs a heavy negative: small squads prefer √, big squads prefer the minus. Shoot √ to destroy it.
        sqrtCount++;
        const hp = 30 + lv * 25;
        L = { kind: 'sqrt', hp, maxhp: hp }; Rt = { kind: 'add', val: -RI(6, 10 + lv * 2) };
      } else if (kind < 0.42) {
        L = { kind: 'mul', val: 2 }; Rt = bad();
      } else if (kind < 0.56) {
        L = { kind: 'add', val: -RI(1, 3) }; Rt = { kind: 'add', val: -RI(5, 9 + lv) };
      } else { L = good(); Rt = bad(); }
      if (Math.random() < 0.5) [L, Rt] = [Rt, L];
      g.objs.push(Object.assign({ type: 'gate', z, x0: -ROAD, x1: 0, pair: pid, pulse: 0, cd: 0, prog: 0 }, L));
      g.objs.push(Object.assign({ type: 'gate', z, x0: 0, x1: ROAD, pair: pid, pulse: 0, cd: 0, prog: 0 }, Rt));
      z += R(15, 21);
    } else if (r < 0.7) {
      const n = RI(5 + Math.round(lv * 1.2), 8 + lv * 2);
      if (Math.random() < 0.35) {
        // treasure chest behind a dense horde in one lane
        const side = Math.random() < 0.5 ? -1 : 1;
        for (let i = 0; i < n + 4; i++) addZombie(side * 1.6 + R(-1.2, 1.2), z + R(0, 5));
        g.objs.push({ type: 'chest', x: side * 1.6, z: z + 8, ph: 0 });
        z += R(18, 22);
      } else {
        const side = Math.random();
        const cx = side < 0.33 ? -1.6 : side < 0.66 ? 1.6 : 0;
        const wd = cx === 0 ? 2.8 : 1.4;
        for (let i = 0; i < n; i++) addZombie(cx + R(-wd, wd), z + R(0, 6));
        z += R(15, 20);
      }
    } else {
      // 1-2 weapon bubbles, each with its own random weapon and lane
      const cnt = Math.random() < 0.55 ? 1 : 2;
      const firstSide = Math.random() < 0.5 ? -1 : 1;
      const tiers = [pickTier()];
      if (cnt === 2) { let t2 = pickTier(), k = 0; while (t2 === tiers[0] && k++ < 6) t2 = pickTier(); tiers.push(t2); }
      tiers.forEach((tier, i) => {
        const side = i === 0 ? firstSide : -firstSide;
        const hp = Math.round(8 * tier * (1 + lv * 0.3));
        g.objs.push({ type: 'bub', x: side * 1.6, z: z + i * R(0, 5), hp, maxhp: hp, tier, hit: 0 });
      });
      const n = RI(4 + lv, 7 + Math.round(lv * 1.5));
      for (let i = 0; i < n; i++) addZombie(R(-2.8, 2.8), z + R(-4, 6));
      z += R(16, 21);
    }
    section++;
  }
  const bt = Math.floor((lv - 1) / 5) % BOSSES.length;
  const kind = BOSSES[bt];
  const bhp = Math.round(1400 * (1 + 0.45 * (lv - 1)) * (kind.armored ? 0.85 : 1));
  g.boss = { x: 0, z: g.endZ + 22, hp: bhp, maxhp: bhp, hit: 0, ph: 0, dead: false, kind, spawnT: 2.5 };
}

function buildFormation() {
  const n = Math.min(Math.max(g.squad, 0), 60);
  const old = g.form;
  g.form = [];
  for (let i = 0; i < n; i++) {
    const r = 0.21 * Math.sqrt(i), a = i * 2.39996;
    g.form.push({ x: r * Math.cos(a), z: r * Math.sin(a) * 0.75, ph: old[i] ? old[i].ph : Math.random() * 6 });
  }
}

function setSquad(v) {
  if (!isFinite(v)) v = 1e300;
  const before = g.squad;
  g.squad = Math.max(0, Math.round(v));
  if (g.squad > before) g.badgePop = 0.35;
  if (g.squad > g.peak) {
    g.peak = g.squad;
    if (!g.recordShown && save.best >= 20 && g.squad > save.best && g.state !== 'menu') {
      g.recordShown = true; banner('REKOR BARU!', '#ffd54a', 1.1); sfx.huge();
    }
  }
  buildFormation();
  if (g.squad <= 0 && (g.state === 'play' || g.state === 'boss')) lose();
}
const addSquad = (d) => setSquad(g.squad + d);

function text(x, z, y, txt, col, size) { g.texts.push({ x, z, y, txt, col, size: size || 0.6, life: 1 }); }
function banner(txt, col, size) {
  g.banners.push({ txt, col: col || '#fff', size: size || 1, life: 1.1, age: 0 });
  if (g.banners.length > 2) g.banners.shift();
}
function burst(x, z, y, col, n, spread) {
  for (let i = 0; i < n; i++) {
    g.parts.push({
      x, z, y, vx: R(-1, 1) * spread, vz: R(-1, 1) * spread, vy: R(1, 4),
      life: R(0.4, 0.9), col, size: R(0.05, 0.12),
    });
  }
}
// coins that fly from a world point to the coin counter in the HUD
function coinShower(x, z, y, n, value) {
  const p = P(x, z, y) || { x: W / 2, y: H / 2 };
  const r = $('hudCoins').getBoundingClientRect();
  const tx = r.width ? r.left + r.width / 2 : W - 40, ty = r.height ? r.top + r.height / 2 : 30;
  const per = value / n;
  for (let i = 0; i < n; i++) {
    g.coinFx.push({ x: p.x + R(-30, 30), y: p.y + R(-30, 30), sx: p.x, sy: p.y, tx, ty, t: -i * 0.035, vx: R(-120, 120), vy: R(-260, -80), val: per });
  }
}

// ---------- Update ----------
function update(dt, realDt) {
  g.t += dt;
  updateFx(realDt);
  if (g.state === 'menu') { g.form.forEach((f) => (f.ph += dt * 2)); return; }
  const playing = g.state === 'play' || g.state === 'boss';
  const prevZ = g.z;
  if (g.state === 'play') {
    g.z += SPEED * dt;
    if (g.z >= g.endZ) {
      g.z = g.endZ; g.state = 'boss';
      banner('BOS: ' + g.boss.kind.name, '#ff5a4a', 0.9); sfx.bad();
    }
  }
  // camera eases back as the army grows
  const targetBack = CAM_BACK + clamp(Math.log10(Math.max(g.squad, 1)) - 1.3, 0, 2.2);
  const nb = camBack + (targetBack - camBack) * Math.min(1, dt * 1.5);
  camBack = nb;
  camH = CAMH * camBack / CAM_BACK;

  const fr = formRadius();
  g.tx = clamp(g.tx, -ROAD + fr, ROAD - fr);
  g.x += (g.tx - g.x) * Math.min(1, dt * 14);
  const running = g.state === 'play' || g.state === 'ladder';
  g.form.forEach((f) => (f.ph += dt * (running ? 12 : 3)));

  // displayed squad counts up/down smoothly
  const diff = g.squad - g.disp;
  g.disp = Math.abs(diff) < 1 ? g.squad : g.disp + diff * Math.min(1, dt * 7);
  g.badgePop = Math.max(0, g.badgePop - dt);
  g.comboT -= dt;

  if (playing && g.squad > 0) fire(dt);
  updateBullets(dt);
  updateObjects(dt, prevZ, playing, fr);
  updateBoss(dt);
  if (g.state === 'won') { g.timer -= dt; if (g.timer <= 0) startLadder(); }
  if (g.state === 'ladder') updateLadder(dt);
  if (g.state === 'ladderEnd') { g.timer -= dt; if (g.timer <= 0) win(); }

  for (const p of g.parts) {
    p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vy -= 12 * dt;
    if (p.y < 0) { p.y = 0; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
    p.life -= dt;
  }
  g.parts = g.parts.filter((p) => p.life > 0);
  if (g.parts.length > 600) g.parts.splice(0, g.parts.length - 600);
  for (const t of g.texts) { t.y += dt * 1.6; t.life -= dt * 0.9; }
  g.texts = g.texts.filter((t) => t.life > 0);
  g.shake = Math.max(0, g.shake - dt * 30);
  g.flash = Math.max(0, g.flash - dt);
  updateHud();
}

// effects that run in real time (unaffected by hit-stop)
function updateFx(dt) {
  for (const b of g.banners) { b.age += dt; b.life -= dt; }
  g.banners = g.banners.filter((b) => b.life > 0);
  for (const c of g.coinFx) {
    c.t += dt;
    if (c.t < 0) continue;
    if (c.t < 0.35) { c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 600 * dt; c.sx = c.x; c.sy = c.y; }
    else {
      const k = Math.min(1, (c.t - 0.35) / 0.45), e = k * k;
      c.x = c.sx + (c.tx - c.sx) * e; c.y = c.sy + (c.ty - c.sy) * e;
      if (k >= 1 && !c.done) { c.done = true; g.coinShown = (g.coinShown || 0) + c.val; sfx.coin(); hudPop(); }
    }
  }
  g.coinFx = g.coinFx.filter((c) => !c.done);
}

function fire(dt) {
  const w = wpn();
  g.fireT -= dt;
  while (g.fireT <= 0) {
    g.fireT += 1 / w.rate;
    const streams = Math.min(1 + Math.floor(g.squad / 5), 6);
    const lvMul = 1 + 0.4 * (g.wlv - 1);
    const dmg = w.dmg * lvMul * (1 + 0.015 * Math.min(g.squad, 100) + 0.6 * Math.log2(Math.max(g.squad, 100) / 100)) * (1 + 0.1 * save.dmgUp);
    const gatePts = w.gate * (1 + 0.5 * (g.wlv - 1));
    for (let i = 0; i < streams && g.bullets.length < 420; i++) {
      const f = g.form[Math.floor(Math.random() * g.form.length)] || { x: 0, z: 0 };
      const n = w.pellets || 1;
      for (let k = 0; k < n; k++) {
        g.bullets.push({
          x: g.x + f.x + 0.1, z: g.z + f.z + 0.3, vx: w.pellets ? R(-1, 1) * w.spread : 0,
          spd: w.spd * (w.pellets ? R(0.85, 1.1) : 1), dmg, gate: gatePts, splash: w.splash || 0,
          pierce: w.pierce || 0, col: w.color, rocket: !!w.splash, life: w.pellets ? 0.7 : 2,
        });
      }
    }
    sfx.shot();
  }
}

function updateBullets(dt) {
  const boss = g.boss;
  for (const b of g.bullets) {
    const pz = b.z;
    b.z += b.spd * dt; b.x += b.vx * dt; b.life -= dt;
    if (b.z > g.z + 42 || b.life <= 0 || Math.abs(b.x) > ROAD + 0.3) { b.dead = true; continue; }
    for (const o of g.objs) {
      if (o.dead || o.z < pz - 0.4 || o.z > b.z + 0.4) continue;
      if (o.type === 'gate') {
        if (pz <= o.z && b.z >= o.z && b.x >= o.x0 && b.x <= o.x1) { hitGate(o, b); b.dead = true; }
      } else if (o.type === 'zomb') {
        if (o !== b.last && Math.abs(b.x - o.x) < 0.36 * o.size) {
          hitZombie(o, b.dmg); b.last = o;
          if (b.pierce > 0) b.pierce--; else b.dead = true;
        }
      } else if (o.type === 'bub') {
        if (Math.abs(b.x - o.x) < 0.72) { hitBubble(o, b.dmg); b.dead = true; }
      }
      if (b.dead) break;
    }
    if (!b.dead && !boss.dead && b.z >= boss.z - 0.6 && Math.abs(b.x - boss.x) < 1.7) {
      boss.hp -= b.dmg; boss.hit = 0.08; b.dead = true;
      burst(b.x, boss.z - 0.8, R(1, 3.5), '#c86bff', 2, 1.2);
      if (boss.hp <= 0) killBoss();
    }
    if (b.dead && b.splash) {
      sfx.boom(); burst(b.x, b.z, 0.6, '#ffa040', 14, 2.5); g.shake = Math.max(g.shake, 4);
      for (const o of g.objs) {
        if (!o.dead && o.type === 'zomb' && Math.hypot(o.x - b.x, o.z - b.z) < b.splash) hitZombie(o, b.dmg * 0.6);
      }
    }
  }
  g.bullets = g.bullets.filter((b) => !b.dead);
}

function hitGate(o, b) {
  const cx = (o.x0 + o.x1) / 2;
  if (o.kind === 'sqrt') {
    o.hp -= b.dmg; o.pulse = 0.06;
    if (o.hp <= 0) {
      o.dead = true;
      burst(cx, o.z, 1, '#b48cff', 30, 2.5); burst(cx, o.z, 1, '#222', 15, 2);
      sfx.glass(); sfx.good(); g.shake = 6;
      const add = Math.max(5, Math.round(g.squad * 0.1));
      addSquad(add); g.coinsEarned += 10; coinShower(cx, o.z, 1, 6, 10);
      banner('√ HANCUR!', '#b48cff', 1); text(g.x, g.z + 2, 2.2, '+' + fmt(add), '#5dff8a', 0.9);
    }
    return;
  }
  if (o.kind !== 'add' && o.kind !== 'mul' && o.kind !== 'sq') { if (Math.random() < 0.2) burst(b.x, o.z, 1, '#fff', 1, 0.6); return; }
  if (o.cd > 0) return;
  o.cd = 0.1;
  const pts = Math.max(1, Math.round(b.gate));
  if (o.kind === 'add') {
    o.val += pts; o.pulse = pts >= 4 ? 0.3 : 0.12;
    sfx.gateUp(o.val);
    if (pts >= 4) { text(cx, o.z, 2, '+' + pts, '#ffffff', 0.7); burst(b.x, o.z, 1, '#9fd0ff', 8, 1.5); }
  } else if (o.kind === 'sq') {
    o.prog += pts; o.pulse = Math.max(o.pulse, 0.06);
    while (o.prog >= powNeed(o)) {
      o.prog -= powNeed(o); o.exp++; o.pulse = 0.4;
      sfx.mulUp(o.exp + 2); text(cx, o.z, 2.2, 'x' + sup(o.exp) + '!', '#ff7ae0', 0.8);
      burst(cx, o.z, 1, '#ff7ae0', 18, 2.2);
    }
  } else {
    o.prog += pts; o.pulse = Math.max(o.pulse, 0.06);
    while (o.prog >= mulNeed(o)) {
      o.prog -= mulNeed(o); o.val++; o.pulse = 0.35;
      sfx.mulUp(o.val); text(cx, o.z, 2.2, 'x' + o.val + '!', '#ffd54a', 0.8);
      burst(cx, o.z, 1, '#ffd54a', 14, 2);
    }
  }
}

function rollMystery() {
  // always a multiplication of at least x2, up to the 10th power
  const pw = (e) => ({ name: powName(e) + '! x' + sup(e), f: (s) => Math.max(s * 2, s ** e), good: true });
  const outs = [
    { w: 24, name: 'x2!', f: (s) => s * 2, good: true },
    { w: 20, name: 'x3!', f: (s) => s * 3, good: true },
    { w: 14, name: 'x5!', f: (s) => s * 5, good: true },
    { w: 9, name: 'x10!', f: (s) => s * 10, good: true },
    { w: 12, ...pw(2) }, { w: 8, ...pw(3) }, { w: 5, ...pw(4) },
    { w: 3, ...pw(5) }, { w: 2, ...pw(7) }, { w: 1, ...pw(10) },
  ];
  let r = Math.random() * outs.reduce((a, o) => a + o.w, 0);
  for (const o of outs) { if ((r -= o.w) <= 0) return o; }
  return outs[0];
}

function applyGate(o) {
  g.objs.forEach((q) => { if (q.type === 'gate' && q.pair === o.pair) q.dead = true; });
  const before = g.squad;
  let after = before;
  if (o.kind === 'add') after = before + o.val;
  else if (o.kind === 'mul') after = before * o.val;
  else if (o.kind === 'sq') {
    after = Math.max(before * 2, before ** o.exp);
    banner(powName(o.exp) + '! ' + fmt(before) + sup(o.exp) + ' = ' + fmt(after), '#ff7ae0', 0.85);
    g.slow = 0.35; sfx.huge(); burst(g.x, g.z + 1, 1.2, '#ff7ae0', 50, 3);
  } else if (o.kind === 'sqrt') {
    after = Math.floor(Math.sqrt(before));
    banner('AKAR... ADUH! √' + fmt(before) + ' = ' + fmt(after), '#b48cff', 0.75);
  } else if (o.kind === 'mys') {
    const out = rollMystery();
    after = out.f(before);
    banner('? → ' + out.name, out.good ? '#5dff8a' : '#ff5a4a', 1);
    if (out.good) { sfx.huge(); g.slow = 0.25; }
  }
  setSquad(after);
  const d = g.squad - before;
  text(g.x, g.z + 1.5, 2.2, (d >= 0 ? '+' : '-') + fmt(Math.abs(d)), d >= 0 ? '#5dff8a' : '#ff5a4a', 0.9);
  if (d >= 0) {
    sfx.good();
    burst(g.x, g.z + 0.5, 1, '#5dff8a', Math.min(40, 8 + Math.floor(Math.log2(d + 1)) * 3), 2);
    if (o.kind !== 'sq' && o.kind !== 'mys' && (d >= 100 || (before > 0 && g.squad / before >= 3))) banner(pick(PRAISE), '#ffd54a', 1.1);
  } else { sfx.bad(); g.shake = 6; g.flash = 0.25; }
}

function updateObjects(dt, prevZ, playing, fr) {
  for (const o of g.objs) {
    if (o.dead) continue;
    if (o.type === 'gate') {
      o.pulse = Math.max(0, o.pulse - dt); o.cd -= dt;
      if (playing && prevZ < o.z && g.z >= o.z && g.x >= o.x0 && g.x < o.x1) applyGate(o);
    } else if (o.type === 'zomb') {
      o.hit = Math.max(0, o.hit - dt);
      o.ph += dt * (o.big ? 3 : 6);
      if (o.z - g.z < 32 && playing) {
        o.z -= o.spd * dt;
        const dx = g.x - o.x;
        o.x += Math.sign(dx) * Math.min(Math.abs(dx), (o.big ? 0.25 : 0.45) * dt);
        if (o.z - g.z < 0.45 * o.size && Math.abs(o.x - g.x) < fr + 0.25 * o.size) {
          o.dead = true; burst(o.x, o.z, 0.6, '#d33', o.big ? 30 : 10, 1.5);
          g.shake = Math.max(g.shake, o.big ? 10 : 3); g.flash = o.big ? 0.35 : 0.15; sfx.hurt();
          const loss = o.big ? 8 + g.lv * 2 : 1;
          if (o.big) text(g.x, g.z + 1.5, 2, '-' + loss, '#ff5a4a', 0.9);
          addSquad(-loss);
        }
      }
      if (o.z < g.z - 3) o.dead = true;
    } else if (o.type === 'bub') {
      o.hit = Math.max(0, o.hit - dt);
      if (playing && prevZ < o.z && g.z >= o.z && Math.abs(g.x - o.x) < 0.7 + fr * 0.6) {
        o.dead = true; sfx.glass(); burst(o.x, o.z, 0.9, '#bfe8ff', 20, 2);
        text(o.x, o.z, 2, '-3', '#ff5a4a', 0.8); g.shake = 5; g.flash = 0.2;
        addSquad(-3);
      }
      if (o.z < g.z - 3) o.dead = true;
    } else if (o.type === 'chest') {
      o.ph += dt;
      if (playing && prevZ < o.z && g.z >= o.z) {
        o.dead = true;
        if (Math.abs(g.x - o.x) < 0.9 + fr * 0.5) {
          const coins = 10 + g.lv * 4, add = RI(5, 10) + g.lv * 2;
          g.coinsEarned += coins; addSquad(add);
          banner('PETI HARTA! +' + add + ' 🪙' + coins, '#ffd54a', 0.85);
          coinShower(o.x, o.z, 0.6, 10, coins); burst(o.x, o.z, 0.8, '#ffd54a', 30, 2.5); sfx.huge();
        }
      }
    }
  }
  if (g.objs.length > 400 || Math.random() < 0.02) g.objs = g.objs.filter((o) => !o.dead);
}

function updateBoss(dt) {
  const boss = g.boss;
  boss.hit = Math.max(0, boss.hit - dt);
  boss.ph += dt * 3;
  if (g.state !== 'boss' || boss.dead) return;
  boss.z -= (0.9 + g.lv * 0.08) * (boss.kind.armored ? 1.35 : 1) * dt;
  if (boss.kind.spawner) {
    boss.spawnT -= dt;
    if (boss.spawnT <= 0) {
      boss.spawnT = 2.5;
      for (const sx of [-1, 1]) {
        g.objs.push({ type: 'zomb', x: sx * R(0.8, 2), z: boss.z - 1, hp: 1 + g.lv * 0.8, maxhp: 1 + g.lv * 0.8, spd: R(1, 1.6), ph: 0, col: '#4f7a3a', hit: 0, size: 1, big: false });
      }
      burst(boss.x, boss.z - 1, 1, '#b6ff3a', 12, 2);
    }
  }
  if (boss.z - g.z < 1.8) { g.shake = 12; burst(g.x, g.z, 0.5, '#d33', 30, 3); addSquad(-g.squad); }
}

function hitZombie(o, d) {
  if (o.dead) return;
  o.hp -= d; o.hit = 0.08;
  if (o.hp > 0) return;
  o.dead = true; g.kills++; g.coinsEarned++;
  burst(o.x, o.z, 0.6, '#7fa35a', o.big ? 30 : 8, 1.5);
  burst(o.x, o.z, 0.6, '#a33', o.big ? 16 : 4, 1.2);
  g.combo = g.comboT > 0 ? g.combo + 1 : 1;
  g.comboT = 0.7;
  if ([8, 15, 25, 40, 60, 100].includes(g.combo)) banner('COMBO x' + g.combo + '!', '#ff9a3a', 0.8 + Math.min(g.combo, 60) / 200);
  if (o.big) {
    g.slow = 0.25; g.shake = 10; sfx.boom();
    banner('MINI-BOS TUMBANG!', '#ffd54a', 0.9);
    g.coinsEarned += 15; coinShower(o.x, o.z, 1.5, 8, 15);
    applyWeapon(g.pickTier());
  }
}

function applyWeapon(tier) {
  const w = WEAPONS[tier];
  if (tier === g.weapon) {
    g.wlv++;
    banner(w.name.toUpperCase() + ' LV' + g.wlv + '!', '#ffd54a', 0.9);
  } else {
    g.weapon = tier;
    banner(w.name.toUpperCase() + '! ' + w.desc, '#ffd54a', 0.8);
  }
  sfx.good();
}

function hitBubble(o, d) {
  o.hp -= d; o.hit = 0.06;
  if (Math.random() < 0.4) burst(o.x, o.z - 0.6, R(0.4, 1.5), '#dff4ff', 1, 1);
  if (o.hp <= 0) {
    o.dead = true; sfx.glass();
    burst(o.x, o.z, 0.9, '#bfe8ff', 24, 2.2);
    applyWeapon(o.tier);
  }
}

function killBoss() {
  const b = g.boss;
  b.dead = true; g.shake = 16; g.slow = 0.45; sfx.boom();
  banner('BOS KALAH!', '#5dff8a', 1.2);
  for (let i = 0; i < 5; i++) setTimeout(() => { if (g) { burst(b.x + R(-1, 1), b.z, R(1, 3), i % 2 ? '#ffa040' : b.kind.glow, 35, 3); sfx.boom(); } }, i * 150);
  const bc = 20 + g.lv * 5;
  g.coinsEarned += bc; coinShower(b.x, b.z, 2.5, 16, bc);
  g.objs.forEach((o) => { if (o.type === 'zomb') { o.dead = true; burst(o.x, o.z, 0.6, '#7fa35a', 4, 1); } });
  g.state = 'won'; g.timer = 1.2;
}

// ---------- End-of-level multiplier ladder ----------
function startLadder() {
  const base = 3 + g.lv * 2;
  const z0 = g.z + 5;
  // cumulative cost grows geometrically from `base` (first step) to LADDER_TOTAL (last step)
  const n = LADDER.length - 1, K = LADDER_TOTAL / base;
  const cum = (i) => (i <= 0 ? 0 : base * K ** ((i - 1) / (n - 1)));
  const steps = LADDER.map((mult, i) => ({ mult, cost: Math.round(cum(i) - cum(i - 1)), z: z0 + i * 3.2, lit: false }));
  g.ladder = { steps, idx: 0 };
  g.ladderMult = 1;
  g.state = 'ladder';
  g.tx = 0;
  banner('TANGGA BONUS!', '#5dff8a', 0.9);
}

function updateLadder(dt) {
  const L = g.ladder;
  g.z += (7 + L.idx * 1.6) * dt; // speeds up as it climbs
  const st = L.steps[L.idx];
  if (!st) { endLadder(true); return; }
  if (g.z >= st.z) {
    if (g.squad >= st.cost && g.squad > 0) {
      g.squad -= st.cost; g.disp = Math.min(g.disp, g.squad + st.cost); buildFormation();
      st.lit = true; g.ladderMult = st.mult; L.idx++;
      sfx.step(L.idx);
      burst(0, st.z + 1, 0.2, `hsl(${L.idx * 32},90%,60%)`, 16, 2.5);
      if (g.squad <= 0) endLadder(false);
    } else endLadder(false);
  }
}
function endLadder(maxed) {
  g.state = 'ladderEnd'; g.timer = 1.6; g.slow = 0.2;
  const m = g.ladderMult;
  g.stars = m >= 8 ? 3 : m >= 3 ? 2 : 1;
  banner((maxed ? 'MAKSIMAL! ' : '') + 'x' + m + ' KOIN!', m >= 8 ? '#ff7ae0' : '#ffd54a', 1.3);
  sfx.huge();
  const bonus = (20 + g.lv * 5) * m;
  g.ladderBonus = bonus;
  g.coinsEarned += bonus;
  coinShower(g.x, g.z + 2, 1, 20, bonus);
}

function win() {
  g.state = 'done';
  save.coins += g.coinsEarned;
  if (g.lv === save.level) save.level++;
  save.stars[g.lv] = Math.max(save.stars[g.lv] || 0, g.stars);
  save.best = Math.max(save.best, g.peak);
  store(); sfx.win();
  showEnd(true);
}
function lose() {
  g.state = 'lost';
  save.coins += g.coinsEarned;
  save.best = Math.max(save.best, g.peak);
  store(); sfx.lose();
  setTimeout(() => showEnd(false), 700);
}

// ---------- Rendering ----------
function ellipse(x, y, rx, ry, col) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 0.1), Math.max(ry, 0.1), 0, 0, Math.PI * 2); ctx.fill();
}
function rect(x, y, w, h, col) { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); }
function fogAlpha(rel) { return clamp((VIEW - rel) / 25, 0, 1); }
function label(txt, x, y, fs, col, stroke) {
  ctx.font = `900 ${fs}px -apple-system, Segoe UI, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(2, fs * 0.14); ctx.strokeStyle = stroke || 'rgba(0,0,0,.6)';
  ctx.strokeText(txt, x, y); ctx.fillStyle = col || '#fff'; ctx.fillText(txt, x, y);
}
function quad(x0, x1, za, zb, y, col) {
  const a = P(x0, za, y), b = P(x1, za, y), c = P(x1, zb, y), d = P(x0, zb, y);
  if (!a || !c) return;
  ctx.fillStyle = col; ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.fill();
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, HOR);
  sky.addColorStop(0, '#9ec3df'); sky.addColorStop(1, '#dfe9ef');
  rect(0, 0, W, HOR + 1, sky);
  ctx.fillStyle = 'rgba(120,135,150,.55)';
  for (const b of skyline) ctx.fillRect(b.x, HOR - b.h, b.w, b.h);
  ctx.fillStyle = 'rgba(160,175,190,.5)';
  for (const b of skyline) ctx.fillRect(b.x + b.w * 0.3, HOR - b.h * 0.55, b.w * 0.6, b.h * 0.55);
  const sea = ctx.createLinearGradient(0, HOR, 0, H);
  sea.addColorStop(0, '#5f8fb0'); sea.addColorStop(0.25, '#1f5f8f'); sea.addColorStop(1, '#0c3b66');
  rect(0, HOR, W, H - HOR, sea);
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1.5;
  const off = (g.z * 0.5) % 6;
  for (let k = 0; k < 14; k++) {
    const z = camZ + 2 + k * 6 - off;
    for (const sx of [-1, 1]) {
      const p = P(sx * (ROAD + 3 + (k % 3) * 2), z, 0.3);
      if (!p) continue;
      ctx.beginPath(); ctx.moveTo(p.x - 0.8 * p.s, p.y); ctx.lineTo(p.x + 0.8 * p.s, p.y); ctx.stroke();
    }
  }
}

function drawRoad() {
  const zn = camZ + 0.5, zf = camZ + VIEW;
  quad(-ROAD - 0.5, ROAD + 0.5, zn, zf, -0.4, '#3a3f46');
  quad(-ROAD - 0.4, ROAD + 0.4, zn, zf, 0, '#8d8f8f');
  quad(-ROAD, ROAD, zn, zf, 0, '#a7a49d');
  for (let k = 0; k < 12; k++) {
    const z = Math.floor(camZ / 8) * 8 + k * 8;
    quad(-ROAD, ROAD, z, z + 3, 0, 'rgba(0,0,0,.035)');
  }
  quad(-0.12, 0.12, zn, zf, 0, '#6e6c68');
  for (let k = 0; k < 24; k++) {
    const z = Math.floor(camZ / 4) * 4 + k * 4;
    quad(-1.65, -1.55, z, z + 1.8, 0, 'rgba(255,255,255,.6)');
    quad(1.55, 1.65, z, z + 1.8, 0, 'rgba(255,255,255,.6)');
  }
  if (g.ladder) drawLadder();
  const pf = P(0, camZ + VIEW * 0.55, 0);
  if (pf) {
    const fg = ctx.createLinearGradient(0, HOR, 0, pf.y);
    fg.addColorStop(0, 'rgba(215,228,236,1)'); fg.addColorStop(1, 'rgba(215,228,236,0)');
    rect(0, HOR, W, pf.y - HOR, fg);
  }
}

function drawLadder() {
  g.ladder.steps.forEach((st, i) => {
    if (st.z + 2.6 < camZ + 0.5) return;
    const hue = i * 32;
    quad(-ROAD, ROAD, st.z, st.z + 2.6, 0.02, st.lit ? `hsla(${hue},95%,60%,.95)` : `hsla(${hue},70%,50%,.6)`);
    quad(-ROAD, ROAD, st.z + 2.6, st.z + 3.2, 0.02, 'rgba(0,0,0,.25)');
    const p = P(0, st.z + 1.3, 0.05);
    if (!p || p.rel > 32) return; // far steps: colour only, no crowded labels
    label('x' + st.mult, p.x, p.y, Math.max(10, 1.0 * p.s), '#fff');
    const q = P(-2.3, st.z + 1.3, 0.05);
    if (q && st.cost) label('-' + fmt(st.cost), q.x, q.y, Math.max(8, 0.4 * q.s), '#ffe0e0');
  });
}

function drawRails() {
  for (const sx of [-1, 1]) {
    const x = sx * (ROAD + 0.25);
    ctx.strokeStyle = '#5a4a3e';
    const start = Math.floor(camZ / 1.2) * 1.2;
    for (let k = 0; k < 70; k++) {
      const z = start + k * 1.2;
      const a = P(x, z, 0), b = P(x, z, 0.75);
      if (!a || a.rel > VIEW) continue;
      ctx.globalAlpha = fogAlpha(a.rel);
      ctx.lineWidth = Math.max(1, 0.07 * a.s);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const [y, col, wd] of [[0.75, '#6b5646', 0.09], [0.4, '#6b5646', 0.05]]) {
      const a = P(x, camZ + 0.5, y), b = P(x, camZ + VIEW, y);
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, wd * a.s * 0.25);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
}

function drawSoldier(x, z, ph, firing) {
  const p = P(x, z, 0); if (!p) return;
  const u = p.s;
  const bob = Math.abs(Math.sin(ph)) * 0.04 * u;
  ellipse(p.x, p.y, 0.22 * u, 0.08 * u, 'rgba(0,0,0,.28)');
  const step = Math.sin(ph) * 0.07 * u;
  rect(p.x - 0.12 * u, p.y - 0.32 * u + step, 0.09 * u, 0.3 * u - step, '#1d3c86');
  rect(p.x + 0.03 * u, p.y - 0.32 * u - step, 0.09 * u, 0.3 * u + step, '#1d3c86');
  rect(p.x - 0.12 * u, p.y - 0.04 * u + step, 0.09 * u, 0.05 * u, '#222');
  rect(p.x + 0.03 * u, p.y - 0.04 * u - step, 0.09 * u, 0.05 * u, '#222');
  const ty = p.y - 0.66 * u - bob;
  rect(p.x - 0.17 * u, ty, 0.34 * u, 0.36 * u, '#2f6fdc');
  rect(p.x - 0.13 * u, ty + 0.03 * u, 0.26 * u, 0.24 * u, '#8f7d3c');
  rect(p.x - 0.1 * u, ty + 0.06 * u, 0.2 * u, 0.05 * u, '#6f6030');
  ellipse(p.x, ty - 0.08 * u, 0.11 * u, 0.11 * u, '#2a2018');
  ellipse(p.x, ty - 0.1 * u, 0.11 * u, 0.07 * u, '#3b4d2a');
  rect(p.x + 0.12 * u, ty + 0.02 * u, 0.08 * u, 0.18 * u, '#2f6fdc');
  ctx.strokeStyle = '#222'; ctx.lineWidth = Math.max(1.5, 0.06 * u);
  ctx.beginPath(); ctx.moveTo(p.x + 0.14 * u, ty + 0.1 * u); ctx.lineTo(p.x + 0.13 * u, ty - 0.32 * u); ctx.stroke();
  if (firing && Math.random() < 0.5) ellipse(p.x + 0.13 * u, ty - 0.36 * u, 0.06 * u, 0.09 * u, 'rgba(255,220,90,.9)');
}

function drawZombie(o) {
  const p = P(o.x, o.z, 0); if (!p) return;
  const u = p.s * o.size;
  ctx.globalAlpha = fogAlpha(p.rel);
  ellipse(p.x, p.y, 0.24 * u, 0.08 * u, 'rgba(0,0,0,.25)');
  const step = Math.sin(o.ph) * 0.06 * u;
  const skin = o.hit > 0 ? '#ffffff' : o.big ? '#6f8f5a' : '#8fae7a';
  rect(p.x - 0.13 * u, p.y - 0.34 * u + step, 0.1 * u, 0.33 * u - step, '#3b3b46');
  rect(p.x + 0.03 * u, p.y - 0.34 * u - step, 0.1 * u, 0.33 * u + step, '#3b3b46');
  const ty = p.y - 0.72 * u + Math.abs(step) * 0.5;
  rect(p.x - 0.18 * u, ty, 0.36 * u, 0.4 * u, o.hit > 0 ? '#fff' : o.col);
  rect(p.x - 0.05 * u, ty + 0.12 * u, 0.12 * u, 0.06 * u, 'rgba(120,20,20,.6)');
  rect(p.x - 0.27 * u, ty + 0.05 * u, 0.09 * u, 0.3 * u + step, skin);
  rect(p.x + 0.18 * u, ty + 0.05 * u, 0.09 * u, 0.3 * u - step, skin);
  ellipse(p.x, ty - 0.1 * u, 0.13 * u, 0.13 * u, skin);
  ellipse(p.x - 0.045 * u, ty - 0.11 * u, 0.025 * u, 0.025 * u, '#ff2a2a');
  ellipse(p.x + 0.045 * u, ty - 0.11 * u, 0.025 * u, 0.025 * u, '#ff2a2a');
  rect(p.x - 0.05 * u, ty - 0.04 * u, 0.1 * u, 0.025 * u, '#3a1010');
  if (o.big) {
    const bw = 0.6 * u, by = ty - 0.35 * u;
    rect(p.x - bw / 2, by, bw, Math.max(3, 0.05 * u), 'rgba(0,0,0,.5)');
    rect(p.x - bw / 2, by, bw * clamp(o.hp / o.maxhp, 0, 1), Math.max(3, 0.05 * u), '#ff4a4a');
    label(fmt(Math.ceil(o.hp)), p.x, by - 0.12 * u, Math.max(9, 0.16 * u), '#fff');
  }
  ctx.globalAlpha = 1;
}

const GATE_COLORS = { mul: [255, 190, 40], sq: [255, 80, 200], sqrt: [70, 30, 110], mys: [0, 0, 0] };
function drawGate(o) {
  const a = P(o.x0 + 0.08, o.z, 0), b = P(o.x1 - 0.08, o.z, 0);
  if (!a || !b) return;
  const s = a.s;
  ctx.globalAlpha = fogAlpha(a.rel);
  const pulse = 1 + o.pulse * 0.6;
  const top = a.y - 1.5 * s * pulse, bot = a.y - 0.3 * s;
  const cx = (a.x + b.x) / 2, cy = (top + bot) / 2;
  const base = GATE_COLORS[o.kind] || (o.val < 0 ? [230, 40, 40] : [40, 130, 255]);
  const [r, gg, bb] = base;
  const postCol = o.kind === 'mys' ? '#555' : `rgb(${r * 0.6},${gg * 0.6},${bb * 0.6})`;
  rect(a.x - 0.06 * s, top, 0.12 * s, a.y - top, postCol);
  rect(b.x - 0.06 * s, top, 0.12 * s, b.y - top, postCol);
  let grd;
  if (o.kind === 'mys') {
    grd = ctx.createLinearGradient(a.x, 0, b.x, 0);
    const sh = (g.t * 120) % 360;
    for (let i = 0; i <= 4; i++) grd.addColorStop(i / 4, `hsla(${(sh + i * 70) % 360},85%,55%,.9)`);
  } else {
    grd = ctx.createLinearGradient(0, top, 0, bot);
    grd.addColorStop(0, `rgba(${r},${gg},${bb},.92)`);
    grd.addColorStop(1, `rgba(${r},${gg},${bb},.6)`);
  }
  ctx.fillStyle = grd;
  ctx.fillRect(a.x, top, b.x - a.x, bot - top);
  if (o.kind === 'sq') { // sparkle
    for (let i = 0; i < 5; i++) {
      const k = (g.t * 1.5 + i * 0.37) % 1;
      ellipse(a.x + (b.x - a.x) * ((i * 0.23 + 0.1) % 1), bot - (bot - top) * k, 0.04 * s, 0.04 * s, 'rgba(255,255,255,.9)');
    }
  }
  ctx.strokeStyle = o.kind === 'sq' ? `hsla(${(g.t * 200) % 360},100%,80%,1)` : 'rgba(255,255,255,.75)';
  ctx.lineWidth = Math.max(1.5, (o.kind === 'sq' ? 0.1 : 0.06) * s);
  ctx.strokeRect(a.x, top, b.x - a.x, bot - top);
  let txt;
  if (o.kind === 'add') txt = (o.val > 0 ? '+' : '') + o.val;
  else if (o.kind === 'mul') txt = 'x' + o.val;
  else if (o.kind === 'sq') txt = 'x' + sup(o.exp);
  else if (o.kind === 'sqrt') txt = '√x';
  else txt = '?';
  label(txt, cx, cy - (o.kind === 'sq' || o.kind === 'sqrt' ? 0.1 * s : 0), Math.max(8, 0.75 * s * pulse), '#fff', 'rgba(0,0,0,.55)');
  const barW = (b.x - a.x) * 0.7, bx = cx - barW / 2, by = bot - 0.17 * s, bh = Math.max(3, 0.09 * s);
  if (o.kind === 'sq') {
    label(powName(o.exp), cx, top - 0.2 * s, Math.max(7, 0.26 * s), '#ffb8ef');
    rect(bx, by, barW, bh, 'rgba(0,0,0,.45)');
    rect(bx, by, barW * clamp(o.prog / powNeed(o), 0, 1), bh, '#fff');
  } else if (o.kind === 'mul') {
    rect(bx, by, barW, bh, 'rgba(0,0,0,.45)');
    rect(bx, by, barW * clamp(o.prog / mulNeed(o), 0, 1), bh, '#fff');
  } else if (o.kind === 'sqrt') {
    rect(bx, by, barW, bh, 'rgba(0,0,0,.6)');
    rect(bx, by, barW * clamp(o.hp / o.maxhp, 0, 1), bh, '#b48cff');
    label(fmt(Math.ceil(o.hp)), cx, by - 0.16 * s, Math.max(6, 0.22 * s), '#e8dcff');
  }
  ctx.globalAlpha = 1;
}

function drawGunIcon(cx, cy, sz, tier) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.35);
  const s = sz;
  const R_ = (x, y, w, h, c) => rect(x * s, y * s, w * s, h * s, c);
  if (tier === 1) { // SMG
    R_(-0.35, -0.08, 0.55, 0.16, '#2d3a2a'); R_(0.2, -0.04, 0.25, 0.07, '#222');
    R_(-0.1, 0.08, 0.1, 0.3, '#222'); R_(-0.3, 0.08, 0.08, 0.18, '#2d3a2a');
  } else if (tier === 2) { // shotgun
    R_(-0.6, -0.07, 0.4, 0.15, '#6b4426'); R_(-0.2, -0.07, 0.8, 0.07, '#333'); R_(-0.2, 0.0, 0.7, 0.06, '#444');
    R_(0.05, 0.06, 0.25, 0.08, '#6b4426');
  } else if (tier === 3) { // rifle
    R_(-0.6, -0.06, 0.9, 0.13, '#5b6b2a'); R_(0.3, -0.03, 0.35, 0.05, '#222');
    R_(-0.2, -0.17, 0.3, 0.1, '#111'); R_(-0.6, 0.04, 0.2, 0.15, '#4a3a22'); R_(0, 0.07, 0.07, 0.2, '#222');
  } else if (tier === 4) { // minigun
    R_(-0.45, -0.14, 0.45, 0.28, '#c9a227');
    for (let i = 0; i < 3; i++) R_(0, -0.11 + i * 0.08, 0.55, 0.05, '#333');
    R_(-0.3, 0.14, 0.1, 0.2, '#222');
  } else { // rocket
    R_(-0.6, -0.11, 1.1, 0.22, '#4f6b2f'); ellipse(0.55 * s, 0, 0.12 * s, 0.1 * s, '#d33');
    R_(-0.15, 0.11, 0.08, 0.2, '#222'); R_(-0.05, -0.22, 0.12, 0.11, '#222');
  }
  ctx.restore();
}

function drawBubble(o) {
  const p = P(o.x, o.z, 0.85), base = P(o.x, o.z, 0);
  if (!p) return;
  const s = p.s, r = 0.78 * s;
  ctx.globalAlpha = fogAlpha(p.rel);
  ellipse(base.x, base.y, 0.6 * s, 0.18 * s, 'rgba(40,60,80,.35)');
  drawGunIcon(p.x, p.y, 1.1 * s, o.tier);
  const grd = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, r * 0.1, p.x, p.y, r);
  grd.addColorStop(0, o.hit > 0 ? 'rgba(255,255,255,.6)' : 'rgba(235,248,255,.35)');
  grd.addColorStop(0.8, 'rgba(140,200,255,.38)');
  grd.addColorStop(1, 'rgba(110,180,255,.7)');
  ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = Math.max(1, 0.04 * s); ctx.stroke();
  ellipse(p.x - r * 0.35, p.y - r * 0.45, r * 0.22, r * 0.12, 'rgba(255,255,255,.7)');
  const dmg = 1 - o.hp / o.maxhp;
  if (dmg > 0.3) {
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = Math.max(1, 0.03 * s);
    ctx.beginPath();
    const n = Math.floor(dmg * 6);
    for (let i = 0; i < n; i++) {
      const a = i * 1.7 + o.tier;
      ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(a) * r * 0.9, p.y + Math.sin(a) * r * 0.9);
    }
    ctx.stroke();
  }
  const same = g.state !== 'menu' && o.tier === g.weapon;
  label(same ? 'LV UP' : WEAPONS[o.tier].name, p.x, p.y - r - 0.18 * s, Math.max(7, 0.3 * s), same ? '#5dff8a' : '#ffd54a');
  label(fmt(Math.ceil(o.hp)), p.x, p.y + r + 0.22 * s, Math.max(8, 0.42 * s), '#fff');
  ctx.globalAlpha = 1;
}

function drawChest(o) {
  const p = P(o.x, o.z, 0); if (!p) return;
  const u = p.s;
  ctx.globalAlpha = fogAlpha(p.rel);
  const glow = 0.5 + 0.5 * Math.sin(o.ph * 5);
  ellipse(p.x, p.y, 0.6 * u, 0.15 * u, `rgba(255,215,74,${0.25 + glow * 0.3})`);
  rect(p.x - 0.45 * u, p.y - 0.5 * u, 0.9 * u, 0.5 * u, '#8a5a24');
  rect(p.x - 0.45 * u, p.y - 0.75 * u, 0.9 * u, 0.25 * u, '#a86d2c');
  rect(p.x - 0.45 * u, p.y - 0.52 * u, 0.9 * u, 0.06 * u, '#ffd54a');
  rect(p.x - 0.07 * u, p.y - 0.6 * u, 0.14 * u, 0.18 * u, '#ffd54a');
  label('PETI', p.x, p.y - 1.0 * u, Math.max(8, 0.3 * u), '#ffd54a');
  ctx.globalAlpha = 1;
}

function drawBoss(b) {
  if (b.dead) return;
  const p = P(b.x, b.z, 0); if (!p) return;
  const u = p.s, k = b.kind;
  ctx.globalAlpha = fogAlpha(p.rel);
  const hit = b.hit > 0 && Math.floor(g.t * 14) % 3 === 0; // flicker instead of a solid white flash
  const skin = hit ? '#f4e8ff' : k.skin, dark = hit ? '#e0d0f0' : k.dark, glow = k.glow;
  const sway = Math.sin(b.ph) * 0.12 * u, step = Math.sin(b.ph) * 0.15 * u;
  ellipse(p.x, p.y, 1.6 * u, 0.4 * u, 'rgba(0,0,0,.35)');
  rect(p.x - 0.95 * u, p.y - 1.4 * u + step, 0.6 * u, 1.4 * u - step, dark);
  rect(p.x + 0.35 * u, p.y - 1.4 * u - step, 0.6 * u, 1.4 * u + step, dark);
  ellipse(p.x - 0.65 * u, p.y + step * 0.1, 0.42 * u, 0.16 * u, '#2a2236');
  ellipse(p.x + 0.65 * u, p.y - step * 0.1, 0.42 * u, 0.16 * u, '#2a2236');
  ellipse(p.x + sway * 0.3, p.y - 2.4 * u, 1.35 * u, 1.25 * u, skin);
  ellipse(p.x + sway * 0.3, p.y - 2.1 * u, 0.85 * u, 0.75 * u, dark);
  if (k.armored) { // steel plates
    rect(p.x - 0.9 * u + sway * 0.3, p.y - 3.1 * u, 0.75 * u, 0.7 * u, hit ? '#fff' : '#8a8f96');
    rect(p.x + 0.15 * u + sway * 0.3, p.y - 3.1 * u, 0.75 * u, 0.7 * u, hit ? '#fff' : '#8a8f96');
    rect(p.x - 0.5 * u + sway * 0.3, p.y - 2.2 * u, 1.0 * u, 0.5 * u, hit ? '#fff' : '#6f747a');
  }
  if (k.spawner) { // toxic bubbles
    for (let i = 0; i < 4; i++) {
      const t = (g.t * 0.8 + i * 0.25) % 1;
      ellipse(p.x + (i - 1.5) * 0.5 * u, p.y - 3 * u - t * 1.5 * u, 0.12 * u * (1 - t), 0.12 * u * (1 - t), 'rgba(182,255,58,.7)');
    }
  }
  ctx.strokeStyle = glow; ctx.lineWidth = Math.max(1.5, 0.07 * u);
  ctx.shadowColor = glow; ctx.shadowBlur = 0.3 * u;
  ctx.beginPath();
  ctx.moveTo(p.x - 0.5 * u, p.y - 3.0 * u); ctx.lineTo(p.x - 0.2 * u, p.y - 2.5 * u); ctx.lineTo(p.x - 0.45 * u, p.y - 2.0 * u);
  ctx.moveTo(p.x + 0.6 * u, p.y - 2.9 * u); ctx.lineTo(p.x + 0.3 * u, p.y - 2.3 * u); ctx.lineTo(p.x + 0.55 * u, p.y - 1.8 * u);
  ctx.stroke(); ctx.shadowBlur = 0;
  ellipse(p.x - 1.5 * u - sway, p.y - 2.0 * u, 0.42 * u, 1.0 * u, skin);
  ellipse(p.x + 1.5 * u - sway, p.y - 2.0 * u, 0.42 * u, 1.0 * u, skin);
  for (const sx of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      ctx.fillStyle = '#eee'; ctx.beginPath();
      const cx = p.x + sx * 1.5 * u - sway + i * 0.15 * u, cy = p.y - 1.05 * u;
      ctx.moveTo(cx - 0.06 * u, cy); ctx.lineTo(cx + 0.06 * u, cy); ctx.lineTo(cx, cy + 0.25 * u); ctx.fill();
    }
  }
  const hx = p.x + sway * 0.5, hy = p.y - 3.75 * u;
  ctx.fillStyle = '#d9cbb0';
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(hx + sx * 0.35 * u, hy - 0.25 * u); ctx.lineTo(hx + sx * 0.75 * u, hy - 0.95 * u); ctx.lineTo(hx + sx * 0.15 * u, hy - 0.35 * u); ctx.fill();
  }
  ellipse(hx, hy, 0.6 * u, 0.5 * u, skin);
  ctx.shadowColor = k.eye; ctx.shadowBlur = 0.4 * u;
  ellipse(hx - 0.22 * u, hy - 0.08 * u, 0.1 * u, 0.06 * u, k.eye);
  ellipse(hx + 0.22 * u, hy - 0.08 * u, 0.1 * u, 0.06 * u, k.eye);
  ctx.shadowBlur = 0;
  rect(hx - 0.3 * u, hy + 0.15 * u, 0.6 * u, 0.16 * u, '#2a0e0e');
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 5; i++) {
    const tx = hx - 0.26 * u + i * 0.13 * u;
    ctx.beginPath(); ctx.moveTo(tx, hy + 0.15 * u); ctx.lineTo(tx + 0.08 * u, hy + 0.15 * u); ctx.lineTo(tx + 0.04 * u, hy + 0.26 * u); ctx.fill();
  }
  label(fmt(Math.max(0, Math.ceil(b.hp))), hx, hy - 1.3 * u, Math.max(14, 0.9 * u), '#fff', '#000');
  ctx.globalAlpha = 1;
}

function drawBullet(b) {
  const a = P(b.x, b.z, 0.7), c = P(b.x - b.vx * 0.02, b.z - (b.rocket ? 0.5 : 0.9), 0.7);
  if (!a || !c) return;
  ctx.strokeStyle = b.col; ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.5, (b.rocket ? 0.16 : 0.06) * a.s);
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
  ctx.lineCap = 'butt';
}

function drawSquadBadge() {
  if (g.squad <= 0 && g.disp < 1) return;
  const p = P(g.x, g.z + formRadius() * 0.75, 1.5); if (!p) return;
  const txt = fmt(g.disp);
  const pop = 1 + g.badgePop * 1.2;
  const fs = Math.max(12, 0.45 * p.s * (camBack / CAM_BACK)) * pop;
  ctx.font = `900 ${fs}px -apple-system, Segoe UI, sans-serif`;
  const w = ctx.measureText(txt).width + fs;
  ctx.fillStyle = g.badgePop > 0 ? 'rgba(40,170,90,.95)' : 'rgba(30,100,230,.92)';
  const x = p.x - w / 2, y = p.y - fs * 0.75, h = fs * 1.5, r = h / 2;
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, p.x, p.y + 1);
}

function drawBanners() {
  let y = hudBottom + 44;
  for (const b of g.banners) {
    const pop = b.age < 0.15 ? 0.5 + (b.age / 0.15) * 0.7 : b.age < 0.3 ? 1.2 - ((b.age - 0.15) / 0.15) * 0.2 : 1;
    const fs = Math.min(W / 17, 24) * Math.min(b.size, 1.1) * pop;
    ctx.globalAlpha = clamp(b.life * 2, 0, 1);
    ctx.save(); ctx.translate(W / 2, y); ctx.rotate(Math.sin(b.age * 8) * 0.02);
    ctx.font = `900 ${fs}px -apple-system, Segoe UI, sans-serif`;
    // shrink long banners to fit the screen
    const tw = ctx.measureText(b.txt).width, sc = Math.min(1, (W - 30) / tw);
    ctx.scale(sc, sc);
    label(b.txt, 0, 0, fs, b.col, 'rgba(0,0,0,.8)');
    ctx.restore();
    y += fs * 1.25;
  }
  ctx.globalAlpha = 1;
}

function drawCoins() {
  for (const c of g.coinFx) {
    if (c.t < 0) continue;
    ellipse(c.x, c.y, 7, 7, '#ffd54a');
    ellipse(c.x, c.y, 4.5, 4.5, '#f2b51f');
  }
}

function render() {
  camZ = g.z - camBack; camX = g.x * 0.35;
  ctx.save();
  if (g.shake > 0) ctx.translate(R(-1, 1) * g.shake, R(-1, 1) * g.shake);
  drawBackground();
  drawRoad();
  drawRails();

  const list = [];
  for (const o of g.objs) {
    if (o.dead) continue;
    const rel = o.z - camZ;
    if (rel < 0.4 || rel > VIEW) continue;
    list.push({ z: o.z, o });
  }
  if (!g.boss.dead && g.boss.z - camZ < VIEW) list.push({ z: g.boss.z, o: g.boss, boss: true });
  const firing = g.state === 'play' || g.state === 'boss';
  for (const f of g.form) list.push({ z: g.z + f.z, sol: f });
  for (const b of g.bullets) list.push({ z: b.z, bul: b });
  list.sort((a, b) => b.z - a.z);
  for (const it of list) {
    if (it.boss) drawBoss(it.o);
    else if (it.sol) drawSoldier(g.x + it.sol.x, g.z + it.sol.z, it.sol.ph, firing);
    else if (it.bul) drawBullet(it.bul);
    else if (it.o.type === 'gate') drawGate(it.o);
    else if (it.o.type === 'zomb') drawZombie(it.o);
    else if (it.o.type === 'bub') drawBubble(it.o);
    else if (it.o.type === 'chest') drawChest(it.o);
  }
  for (const p of g.parts) {
    const q = P(p.x, p.z, p.y); if (!q) continue;
    ctx.globalAlpha = clamp(p.life * 2, 0, 1);
    const sz = Math.max(1.5, p.size * q.s);
    rect(q.x - sz / 2, q.y - sz / 2, sz, sz, p.col);
  }
  ctx.globalAlpha = 1;
  if (g.state !== 'menu') drawSquadBadge();
  for (const t of g.texts) {
    const q = P(t.x, t.z, t.y); if (!q) continue;
    ctx.globalAlpha = clamp(t.life * 1.5, 0, 1);
    label(t.txt, q.x, q.y, clamp(t.size * 0.55 * q.s * (camBack / CAM_BACK), 11, 26), t.col, 'rgba(0,0,0,.7)');
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (g.flash > 0) rect(0, 0, W, H, `rgba(255,0,0,${g.flash * 0.6})`);

  if (g.state !== 'menu') {
    const top = hudBottom + 8;
    const bw = Math.min(W - 40, 320), bx = (W - bw) / 2;
    if (g.state === 'ladder' || g.state === 'ladderEnd') {
      label('BONUS x' + g.ladderMult, W / 2, top + 10, 16, '#ffd54a');
    } else {
      rect(bx, top, bw, 8, 'rgba(0,0,0,.4)');
      if (g.state === 'boss' || g.state === 'won') rect(bx, top, bw * clamp(g.boss.hp / g.boss.maxhp, 0, 1), 8, '#c040ff');
      else rect(bx, top, bw * clamp(g.z / g.endZ, 0, 1), 8, '#ffd54a');
    }
  }
  drawBanners();
  drawCoins();
}

// ---------- HUD / UI ----------
let hudCache = '', hudBottom = 48;
function measureHud() { const r = $('hud').getBoundingClientRect(); if (r.bottom > 0) hudBottom = r.bottom; }
window.addEventListener('resize', () => setTimeout(measureHud, 50));
function hudPop() {
  const el = $('hudCoins');
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}
function updateHud() {
  // coins in flight are only added to the counter when they land
  const inFlight = g.coinFx.reduce((a, c) => a + c.val, 0);
  const shown = Math.round(save.coins + g.coinsEarned - inFlight);
  const s = `${g.lv}|${g.weapon}|${g.wlv}|${shown}`;
  if (s === hudCache) return;
  hudCache = s;
  $('hudLevel').textContent = 'Level ' + g.lv;
  $('hudWeapon').textContent = '🔫 ' + wpn().name + (g.wlv > 1 ? ' Lv' + g.wlv : '');
  $('hudCoins').textContent = '🪙 ' + fmt(shown);
}

const SHOP = {
  upSquad: { key: 'squadUp', cost: () => Math.round(15 * 1.3 ** save.squadUp), label: () => '+1 Pasukan awal', max: Infinity },
  upDmg: { key: 'dmgUp', cost: () => Math.round(20 * 1.3 ** save.dmgUp), label: () => '+10% Damage', max: Infinity },
  upGate: { key: 'gateUp', cost: () => Math.round(30 * 1.35 ** save.gateUp), label: () => 'Gerbang biru +1', max: Infinity },
  upWeapon: { key: 'weaponUp', cost: () => 100 * (save.weaponUp + 1), label: () => save.weaponUp >= 3 ? 'Senjata awal: ' + WEAPONS[3].name : 'Senjata awal: ' + WEAPONS[save.weaponUp + 1].name, max: 3 },
};
function refreshMenu() {
  $('menuInfo').innerHTML = `Level ${save.level} · 🪙 ${fmt(save.coins)} · ⭐ ${totalStars()}` +
    (save.best ? `<br>Rekor pasukan: <b>${fmt(save.best)}</b>` : '');
  for (const [id, it] of Object.entries(SHOP)) {
    const maxed = save[it.key] >= it.max;
    $(id).textContent = maxed ? it.label() + ' (MAX)' : `${it.label()} (🪙${fmt(it.cost())})`;
    $(id).disabled = maxed || save.coins < it.cost();
  }
  $('muteBtn').textContent = save.muted ? '🔇 Suara: OFF' : '🔊 Suara: ON';
}
function showMenu() {
  newGame('menu');
  $('menu').classList.remove('hidden');
  $('end').classList.add('hidden');
  $('hud').classList.add('hidden');
  refreshMenu();
}
function startGame(level) {
  initAudio();
  newGame('play', level);
  hudCache = '';
  $('menu').classList.add('hidden');
  $('end').classList.add('hidden');
  $('hud').classList.remove('hidden');
  measureHud();
}
let lastPlayed = 1;
function showEnd(won) {
  lastPlayed = g.lv;
  $('endTitle').textContent = won ? 'LEVEL SELESAI!' : 'PASUKAN HABIS!';
  $('endTitle').style.color = won ? '#5dff8a' : '#ff5a4a';
  $('endStars').textContent = won ? '⭐'.repeat(g.stars) + '☆'.repeat(3 - g.stars) : '';
  $('endStats').innerHTML = won
    ? `Zombie dibasmi: ${g.kills}<br>Pasukan terbanyak: ${fmt(g.peak)}<br>Bonus tangga x${g.ladderMult}: 🪙 ${fmt(g.ladderBonus)}<br>Total koin level ini: 🪙 ${fmt(g.coinsEarned)}`
    : `Zombie dibasmi: ${g.kills}<br>Koin didapat: 🪙 ${fmt(g.coinsEarned)}<br>Tip: tembak gerbang merah dan √ sebelum lewat!`;
  $('nextBtn').textContent = won ? `Lanjut ke Level ${save.level}` : 'Coba Lagi';
  $('nextBtn').onclick = () => startGame(won ? save.level : lastPlayed);
  $('replayBtn').classList.toggle('hidden', !(won && g.stars < 3));
  $('end').classList.remove('hidden');
  $('hud').classList.add('hidden');
}

$('playBtn').onclick = () => startGame(save.level);
$('replayBtn').onclick = () => startGame(lastPlayed);
$('menuBtn').onclick = showMenu;
for (const [id, it] of Object.entries(SHOP)) {
  $(id).onclick = () => {
    if (save[it.key] >= it.max || save.coins < it.cost()) return;
    save.coins -= it.cost(); save[it.key]++; store(); initAudio(); sfx.good(); refreshMenu();
  };
}
$('muteBtn').onclick = () => { save.muted = !save.muted; store(); refreshMenu(); };

// ---------- Input ----------
let drag = null;
cv.addEventListener('pointerdown', (e) => {
  initAudio();
  drag = { sx: e.clientX, x0: g ? g.tx : 0 };
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
});
cv.addEventListener('pointermove', (e) => {
  if (!drag || !g) return;
  const unitPx = F / camBack;
  g.tx = drag.x0 + ((e.clientX - drag.sx) / unitPx) * 1.3;
});
const endDrag = () => { drag = null; };
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
const keys = {};
window.addEventListener('keydown', (e) => { keys[e.key] = true; });
window.addEventListener('keyup', (e) => { keys[e.key] = false; });

// ---------- Loop ----------
let last = performance.now();
function frame(now) {
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.05) dt = 0.05;
  if (g) {
    if (keys.ArrowLeft || keys.a) g.tx -= 6 * dt;
    if (keys.ArrowRight || keys.d) g.tx += 6 * dt;
    let gdt = dt;
    if (g.slow > 0) { g.slow -= dt; gdt = dt * 0.12; } // hit-stop
    update(gdt, dt);
    render();
  }
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); });

resize();
showMenu();
requestAnimationFrame(frame);
