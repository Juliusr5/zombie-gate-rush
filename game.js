'use strict';
// Zombie Gate Rush — an original gate-runner shooter. Pure canvas, no dependencies.

const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const $ = (id) => document.getElementById(id);

// ---------- Screen / projection ----------
let W = 0, H = 0, DPR = 1, VW = 0, F = 0, HOR = 0, CAMH = 0;
const CAM_BACK = 4;      // camera distance behind the player
const ROAD = 3.2;        // half width of the bridge deck
const VIEW = 85;         // draw distance
let camZ = 0, camX = 0;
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
  return { x: W / 2 + (x - camX) * s, y: HOR + (CAMH - (y || 0)) * s, s, rel };
}

// ---------- Data ----------
const WEAPONS = [
  { name: 'Pistol',  dmg: 1,   rate: 6,   color: '#ffd54a', spd: 42 },
  { name: 'SMG',     dmg: 1,   rate: 9,   color: '#ffe680', spd: 48 },
  { name: 'Rifle',   dmg: 2.6, rate: 6,   color: '#fff3b8', spd: 60 },
  { name: 'Minigun', dmg: 2,   rate: 15,  color: '#ffb347', spd: 52 },
  { name: 'Roket',   dmg: 16,  rate: 2.2, color: '#ff6a3d', spd: 30, splash: 1.7 },
];
const SPEED = 6.5;
const ZCOLS = ['#6b4f3a', '#3f5a6b', '#6b3a3a', '#4a5a3a', '#5a4a6b', '#7a6a4a'];

const DEFAULT_SAVE = { level: 1, coins: 0, squadUp: 0, dmgUp: 0, muted: false };
function loadSave() {
  try { return Object.assign({}, DEFAULT_SAVE, JSON.parse(localStorage.getItem('zgr_save') || '{}')); }
  catch (e) { return Object.assign({}, DEFAULT_SAVE); }
}
let save = loadSave();
function store() { try { localStorage.setItem('zgr_save', JSON.stringify(save)); } catch (e) {} }

// ---------- Audio ----------
let AC = null, lastShot = 0;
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
  gateUp() { beep(500, 0.06, 'triangle', 0.03, 700); },
  good() { beep(520, 0.12, 'triangle', 0.08, 1040); setTimeout(() => beep(780, 0.15, 'triangle', 0.08, 1300), 90); },
  bad() { beep(300, 0.25, 'sawtooth', 0.06, 90); },
  hurt() { beep(160, 0.12, 'sawtooth', 0.05, 70); },
  glass() { beep(1800, 0.15, 'triangle', 0.06, 2600); beep(1200, 0.2, 'sine', 0.05, 400); },
  boom() { beep(120, 0.35, 'sawtooth', 0.09, 40); },
  win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.2, 'triangle', 0.08), i * 120)); },
  lose() { [400, 300, 200].forEach((f, i) => setTimeout(() => beep(f, 0.3, 'sawtooth', 0.06), i * 180)); },
};

// ---------- Game state ----------
let g = null;
const R = (a, b) => a + Math.random() * (b - a);
const RI = (a, b) => Math.floor(R(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K' : String(n);

function newGame(state) {
  const lv = save.level;
  g = {
    lv, state: state || 'play', t: 0, z: 0, x: 0, tx: 0,
    squad: 5 + save.squadUp, weapon: 0, fireT: 0,
    bullets: [], objs: [], parts: [], texts: [],
    coinsEarned: 0, kills: 0, shake: 0, flash: 0,
    endZ: 190 + lv * 18, boss: null, form: [],
  };
  generate(g);
  buildFormation();
}

function generate(g) {
  const lv = g.lv;
  let z = 16, pid = 0, section = 0;
  const zombieHp = 1 + lv * 0.8;
  const addZombie = (x, zz) => g.objs.push({
    type: 'zomb', x: clamp(x, -ROAD + 0.3, ROAD - 0.3), z: zz, hp: zombieHp, maxhp: zombieHp,
    spd: R(0.7, 1.5), ph: Math.random() * 6, col: ZCOLS[RI(0, ZCOLS.length - 1)], hit: 0,
  });
  while (z < g.endZ - 14) {
    const r = section === 0 ? 0 : Math.random();
    if (r < 0.38) {
      pid++;
      let L, Rt;
      const kind = section === 0 ? 1 : Math.random();
      if (kind < 0.22) { L = { val: 2, mul: true }; Rt = { val: -RI(2, 4 + lv), mul: false }; }
      else if (kind < 0.42 && section > 0) { L = { val: -RI(1, 3), mul: false }; Rt = { val: -RI(5, 9 + lv), mul: false }; }
      else { L = { val: RI(3, 5 + lv), mul: false }; Rt = { val: -RI(1, 3 + lv), mul: false }; }
      if (Math.random() < 0.5) [L, Rt] = [Rt, L];
      g.objs.push(Object.assign({ type: 'gate', z, x0: -ROAD, x1: 0, pair: pid, pulse: 0 }, L));
      g.objs.push(Object.assign({ type: 'gate', z, x0: 0, x1: ROAD, pair: pid, pulse: 0 }, Rt));
      z += R(15, 21);
    } else if (r < 0.68) {
      const n = RI(5 + lv * 2, 9 + lv * 3);
      const side = Math.random();
      const cx = side < 0.33 ? -1.6 : side < 0.66 ? 1.6 : 0;
      const wd = cx === 0 ? 2.8 : 1.4;
      for (let i = 0; i < n; i++) addZombie(cx + R(-wd, wd), z + R(0, 6));
      z += R(15, 20);
    } else {
      // 1-2 weapon bubbles, each with its own random tier and lane
      const pickTier = () => {
        const w = [4, 3 + lv * 0.3, 2 + lv * 0.3, 1 + lv * 0.25];
        let r = Math.random() * w.reduce((a, b) => a + b);
        for (let t = 0; t < 4; t++) { if ((r -= w[t]) <= 0) return t + 1; }
        return 1;
      };
      const cnt = Math.random() < 0.55 ? 1 : 2;
      const firstSide = Math.random() < 0.5 ? -1 : 1;
      const tiers = [pickTier()];
      if (cnt === 2) { let t2 = pickTier(), k = 0; while (t2 === tiers[0] && k++ < 5) t2 = pickTier(); tiers.push(t2); }
      tiers.forEach((tier, i) => {
        const side = i === 0 ? firstSide : -firstSide;
        const hp = Math.round(10 * tier * (1 + lv * 0.3));
        g.objs.push({ type: 'bub', x: side * 1.6, z: z + i * R(0, 5), hp, maxhp: hp, tier, hit: 0 });
      });
      const n = RI(4 + lv * 2, 8 + lv * 2);
      for (let i = 0; i < n; i++) addZombie(R(-2.8, 2.8), z + R(-4, 6));
      z += R(16, 21);
    }
    section++;
  }
  const bhp = Math.round(1400 * (1 + 0.6 * (lv - 1)));
  g.boss = { x: 0, z: g.endZ + 22, hp: bhp, maxhp: bhp, hit: 0, ph: 0, dead: false };
}

function buildFormation() {
  const n = Math.min(Math.max(g.squad, 0), 45);
  const old = g.form;
  g.form = [];
  for (let i = 0; i < n; i++) {
    const r = 0.21 * Math.sqrt(i), a = i * 2.39996;
    g.form.push({ x: r * Math.cos(a), z: r * Math.sin(a) * 0.75, ph: old[i] ? old[i].ph : Math.random() * 6 });
  }
}
const mulNeed = (o) => 6 + o.val * 4; // hits needed to raise x2 -> x3 -> x4 ...
const formRadius = () => 0.21 * Math.sqrt(Math.min(Math.max(g.squad, 1), 45)) + 0.22;

function addSquad(delta) {
  g.squad = Math.max(0, Math.round(g.squad + delta));
  buildFormation();
  if (g.squad <= 0 && (g.state === 'play' || g.state === 'boss')) lose();
}

function text(x, z, y, txt, col, size) { g.texts.push({ x, z, y, txt, col, size: size || 0.6, life: 1 }); }
function burst(x, z, y, col, n, spread) {
  for (let i = 0; i < n; i++) {
    g.parts.push({
      x, z, y, vx: R(-1, 1) * spread, vz: R(-1, 1) * spread, vy: R(1, 4),
      life: R(0.4, 0.9), col, size: R(0.05, 0.12),
    });
  }
}

// ---------- Update ----------
function update(dt) {
  g.t += dt;
  if (g.state === 'menu') { g.form.forEach((f) => (f.ph += dt * 2)); return; }
  const playing = g.state === 'play' || g.state === 'boss';
  const prevZ = g.z;
  if (g.state === 'play') {
    g.z += SPEED * dt;
    if (g.z >= g.endZ) { g.z = g.endZ; g.state = 'boss'; text(g.x, g.z + 6, 2.5, 'BOS DATANG!', '#ff5a4a', 0.9); sfx.bad(); }
  }
  const fr = formRadius();
  g.tx = clamp(g.tx, -ROAD + fr, ROAD - fr);
  g.x += (g.tx - g.x) * Math.min(1, dt * 14);
  g.form.forEach((f) => (f.ph += dt * (g.state === 'play' ? 12 : 3)));

  // Fire
  if (playing && g.squad > 0) {
    const w = WEAPONS[g.weapon];
    g.fireT -= dt;
    while (g.fireT <= 0) {
      g.fireT += 1 / w.rate;
      const streams = Math.min(1 + Math.floor(g.squad / 5), 6);
      const dmg = w.dmg * (1 + 0.015 * Math.min(g.squad, 100) + 0.6 * Math.log2(Math.max(g.squad, 100) / 100)) * (1 + 0.1 * save.dmgUp);
      for (let i = 0; i < streams && g.bullets.length < 260; i++) {
        const f = g.form[Math.floor(Math.random() * g.form.length)] || { x: 0, z: 0 };
        g.bullets.push({ x: g.x + f.x + 0.1, z: g.z + f.z + 0.3, spd: w.spd, dmg, splash: w.splash || 0, col: w.color, rocket: !!w.splash });
      }
      sfx.shot();
    }
  }

  // Bullets
  const boss = g.boss;
  for (const b of g.bullets) {
    const pz = b.z;
    b.z += b.spd * dt;
    if (b.z > g.z + 42) { b.dead = true; continue; }
    for (const o of g.objs) {
      if (o.dead || o.z < pz - 0.4 || o.z > b.z + 0.4) continue;
      if (o.type === 'gate') {
        if (pz <= o.z && b.z >= o.z && b.x >= o.x0 && b.x <= o.x1) {
          if (o.cd <= 0) {
            o.cd = 0.11;
            if (!o.mul) { o.val += 1; o.pulse = 0.12; if (Math.random() < 0.3) sfx.gateUp(); }
            else {
              o.prog = (o.prog || 0) + 1;
              if (o.prog >= mulNeed(o)) { o.prog = 0; o.val += 1; o.pulse = 0.3; sfx.good(); }
            }
          }
          b.dead = true;
        }
      } else if (o.type === 'zomb') {
        if (Math.abs(b.x - o.x) < 0.36) { hitZombie(o, b.dmg); b.dead = true; }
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

  // Objects
  for (const o of g.objs) {
    if (o.dead) continue;
    if (o.type === 'gate') {
      o.pulse = Math.max(0, o.pulse - dt); o.cd = (o.cd || 0) - dt;
      if (playing && prevZ < o.z && g.z >= o.z && g.x >= o.x0 && g.x < o.x1) {
        g.objs.forEach((q) => { if (q.type === 'gate' && q.pair === o.pair) q.dead = true; });
        const before = g.squad;
        if (o.mul) addSquad(g.squad * (o.val - 1)); else addSquad(o.val);
        const d = g.squad - before;
        text(g.x, g.z + 1.5, 2.2, (d >= 0 ? '+' : '-') + fmt(Math.abs(d)), d >= 0 ? '#5dff8a' : '#ff5a4a', 0.9);
        if (d >= 0) sfx.good(); else { sfx.bad(); g.shake = 6; g.flash = 0.25; }
      }
    } else if (o.type === 'zomb') {
      o.hit = Math.max(0, o.hit - dt);
      o.ph += dt * 6;
      if (o.z - g.z < 32 && playing) {
        o.z -= o.spd * dt;
        const dx = g.x - o.x;
        o.x += Math.sign(dx) * Math.min(Math.abs(dx), 0.45 * dt);
        if (o.z - g.z < 0.45 && Math.abs(o.x - g.x) < fr + 0.25) {
          o.dead = true; burst(o.x, o.z, 0.6, '#d33', 10, 1.5);
          g.shake = Math.max(g.shake, 3); g.flash = 0.15; sfx.hurt();
          addSquad(-1);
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
    }
  }
  if (g.objs.length > 400 || Math.random() < 0.02) g.objs = g.objs.filter((o) => !o.dead);

  // Boss
  boss.hit = Math.max(0, boss.hit - dt);
  boss.ph += dt * 3;
  if (g.state === 'boss' && !boss.dead) {
    boss.z -= (0.9 + g.lv * 0.08) * dt;
    if (boss.z - g.z < 1.8) {
      g.shake = 12; burst(g.x, g.z, 0.5, '#d33', 30, 3); addSquad(-g.squad);
    }
  }

  // Particles & texts
  for (const p of g.parts) {
    p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vy -= 12 * dt;
    if (p.y < 0) { p.y = 0; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
    p.life -= dt;
  }
  g.parts = g.parts.filter((p) => p.life > 0);
  if (g.parts.length > 500) g.parts.splice(0, g.parts.length - 500);
  for (const t of g.texts) { t.y += dt * 1.6; t.life -= dt * 0.9; }
  g.texts = g.texts.filter((t) => t.life > 0);
  g.shake = Math.max(0, g.shake - dt * 30);
  g.flash = Math.max(0, g.flash - dt);
  updateHud();
}

function hitZombie(o, d) {
  if (o.dead) return;
  o.hp -= d; o.hit = 0.08;
  if (o.hp <= 0) {
    o.dead = true; g.kills++; g.coinsEarned++;
    burst(o.x, o.z, 0.6, '#7fa35a', 8, 1.5);
    burst(o.x, o.z, 0.6, '#a33', 4, 1.2);
  }
}

function hitBubble(o, d) {
  o.hp -= d; o.hit = 0.06;
  if (Math.random() < 0.4) burst(o.x, o.z - 0.6, R(0.4, 1.5), '#dff4ff', 1, 1);
  if (o.hp <= 0) {
    o.dead = true; sfx.glass();
    burst(o.x, o.z, 0.9, '#bfe8ff', 24, 2.2);
    if (o.tier > g.weapon) {
      g.weapon = o.tier;
      text(g.x, g.z + 3, 2.4, WEAPONS[o.tier].name.toUpperCase() + '!', '#ffd54a', 0.9);
      sfx.good();
    } else {
      addSquad(2);
      text(o.x, o.z, 2, '+2', '#5dff8a', 0.8);
    }
  }
}

function killBoss() {
  const b = g.boss;
  b.dead = true; g.shake = 14; sfx.boom();
  for (let i = 0; i < 4; i++) setTimeout(() => { if (g) { burst(b.x + R(-1, 1), b.z, R(1, 3), i % 2 ? '#ffa040' : '#c86bff', 30, 3); sfx.boom(); } }, i * 160);
  setTimeout(win, 1100);
  g.state = 'won';
}

function win() {
  const bonus = 20 + g.lv * 5 + Math.round(Math.sqrt(g.squad) * 4);
  g.coinsEarned += bonus;
  save.coins += g.coinsEarned;
  save.level++;
  store(); sfx.win();
  showEnd(true, bonus);
}
function lose() {
  g.state = 'lost';
  save.coins += g.coinsEarned;
  store(); sfx.lose();
  setTimeout(() => showEnd(false), 700);
}

// ---------- Rendering ----------
function ellipse(x, y, rx, ry, col) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 0.1), Math.max(ry, 0.1), 0, 0, Math.PI * 2); ctx.fill();
}
function rect(x, y, w, h, col) { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); }
function fogAlpha(rel) { return clamp((VIEW - rel) / 25, 0, 1); }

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
  const quad = (x0, x1, za, zb, y, col) => {
    const a = P(x0, za, y), b = P(x1, za, y), c = P(x1, zb, y), d = P(x0, zb, y);
    if (!a || !c) return;
    ctx.fillStyle = col; ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.fill();
  };
  // bridge underside + deck
  quad(-ROAD - 0.5, ROAD + 0.5, zn, zf, -0.4, '#3a3f46');
  quad(-ROAD - 0.4, ROAD + 0.4, zn, zf, 0, '#8d8f8f');
  quad(-ROAD, ROAD, zn, zf, 0, '#a7a49d');
  // tire wear / texture bands
  const off = g.z % 8;
  for (let k = 0; k < 12; k++) {
    const z = Math.floor(camZ / 8) * 8 + k * 8;
    quad(-ROAD, ROAD, z, z + 3, 0, 'rgba(0,0,0,.035)');
  }
  // center median
  quad(-0.12, 0.12, zn, zf, 0, '#6e6c68');
  // lane dashes
  for (let k = 0; k < 24; k++) {
    const z = Math.floor(camZ / 4) * 4 + k * 4;
    quad(-1.65, -1.55, z, z + 1.8, 0, 'rgba(255,255,255,.6)');
    quad(1.55, 1.65, z, z + 1.8, 0, 'rgba(255,255,255,.6)');
  }
  // fog over far deck
  const pf = P(0, camZ + VIEW * 0.55, 0);
  if (pf) {
    const fg = ctx.createLinearGradient(0, HOR, 0, pf.y);
    fg.addColorStop(0, 'rgba(215,228,236,1)'); fg.addColorStop(1, 'rgba(215,228,236,0)');
    rect(0, HOR, W, pf.y - HOR, fg);
  }
  void off;
}

function drawRails() {
  // railings drawn after the deck, before objects (they are at the edges)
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
  // arms + gun pointing forward (up the screen)
  rect(p.x + 0.12 * u, ty + 0.02 * u, 0.08 * u, 0.18 * u, '#2f6fdc');
  ctx.strokeStyle = '#222'; ctx.lineWidth = Math.max(1.5, 0.06 * u);
  ctx.beginPath(); ctx.moveTo(p.x + 0.14 * u, ty + 0.1 * u); ctx.lineTo(p.x + 0.13 * u, ty - 0.32 * u); ctx.stroke();
  if (firing && Math.random() < 0.5) ellipse(p.x + 0.13 * u, ty - 0.36 * u, 0.06 * u, 0.09 * u, 'rgba(255,220,90,.9)');
}

function drawZombie(o) {
  const p = P(o.x, o.z, 0); if (!p) return;
  const u = p.s;
  ctx.globalAlpha = fogAlpha(p.rel);
  ellipse(p.x, p.y, 0.24 * u, 0.08 * u, 'rgba(0,0,0,.25)');
  const step = Math.sin(o.ph) * 0.06 * u;
  const skin = o.hit > 0 ? '#ffffff' : '#8fae7a';
  rect(p.x - 0.13 * u, p.y - 0.34 * u + step, 0.1 * u, 0.33 * u - step, '#3b3b46');
  rect(p.x + 0.03 * u, p.y - 0.34 * u - step, 0.1 * u, 0.33 * u + step, '#3b3b46');
  const ty = p.y - 0.72 * u + Math.abs(step) * 0.5;
  rect(p.x - 0.18 * u, ty, 0.36 * u, 0.4 * u, o.hit > 0 ? '#fff' : o.col);
  rect(p.x - 0.05 * u, ty + 0.12 * u, 0.12 * u, 0.06 * u, 'rgba(120,20,20,.6)');
  // arms reaching forward (toward camera)
  rect(p.x - 0.27 * u, ty + 0.05 * u, 0.09 * u, 0.3 * u + step, skin);
  rect(p.x + 0.18 * u, ty + 0.05 * u, 0.09 * u, 0.3 * u - step, skin);
  ellipse(p.x, ty - 0.1 * u, 0.13 * u, 0.13 * u, skin);
  ellipse(p.x - 0.045 * u, ty - 0.11 * u, 0.025 * u, 0.025 * u, '#ff2a2a');
  ellipse(p.x + 0.045 * u, ty - 0.11 * u, 0.025 * u, 0.025 * u, '#ff2a2a');
  rect(p.x - 0.05 * u, ty - 0.04 * u, 0.1 * u, 0.025 * u, '#3a1010');
  ctx.globalAlpha = 1;
}

function drawGate(o) {
  const a = P(o.x0 + 0.08, o.z, 0), b = P(o.x1 - 0.08, o.z, 0);
  if (!a || !b) return;
  const s = a.s;
  ctx.globalAlpha = fogAlpha(a.rel);
  const pulse = 1 + o.pulse * 0.6;
  const top = a.y - 1.5 * s * pulse, bot = a.y - 0.3 * s;
  const base = o.mul ? [255, 190, 40] : o.val < 0 ? [230, 40, 40] : [40, 130, 255];
  const [r, gg, bb] = base;
  // posts
  rect(a.x - 0.06 * s, top, 0.12 * s, a.y - top, `rgb(${r * 0.6},${gg * 0.6},${bb * 0.6})`);
  rect(b.x - 0.06 * s, top, 0.12 * s, b.y - top, `rgb(${r * 0.6},${gg * 0.6},${bb * 0.6})`);
  const grd = ctx.createLinearGradient(0, top, 0, bot);
  grd.addColorStop(0, `rgba(${r},${gg},${bb},.9)`);
  grd.addColorStop(1, `rgba(${r},${gg},${bb},.55)`);
  ctx.fillStyle = grd;
  ctx.fillRect(a.x, top, b.x - a.x, bot - top);
  ctx.strokeStyle = `rgba(255,255,255,.75)`; ctx.lineWidth = Math.max(1.5, 0.06 * s);
  ctx.strokeRect(a.x, top, b.x - a.x, bot - top);
  const label = o.mul ? 'x' + o.val : (o.val > 0 ? '+' : '') + o.val;
  const fs = Math.max(8, 0.75 * s * pulse);
  ctx.font = `900 ${fs}px -apple-system, Segoe UI, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(2, fs * 0.12); ctx.strokeStyle = 'rgba(0,0,0,.55)';
  ctx.strokeText(label, (a.x + b.x) / 2, (top + bot) / 2);
  ctx.fillStyle = '#fff'; ctx.fillText(label, (a.x + b.x) / 2, (top + bot) / 2);
  if (o.mul) { // progress toward the next multiplier
    const bw = (b.x - a.x) * 0.7, bx = (a.x + b.x) / 2 - bw / 2, by = bot - 0.17 * s, bh = Math.max(3, 0.09 * s);
    rect(bx, by, bw, bh, 'rgba(0,0,0,.45)');
    rect(bx, by, bw * clamp((o.prog || 0) / mulNeed(o), 0, 1), bh, '#fff');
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
  } else if (tier === 2) { // rifle
    R_(-0.6, -0.06, 0.9, 0.13, '#5b6b2a'); R_(0.3, -0.03, 0.35, 0.05, '#222');
    R_(-0.2, -0.17, 0.3, 0.1, '#111'); R_(-0.6, 0.04, 0.2, 0.15, '#4a3a22'); R_(0, 0.07, 0.07, 0.2, '#222');
  } else if (tier === 3) { // minigun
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
  // cracks as it takes damage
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
  const fs = Math.max(8, 0.42 * s);
  ctx.font = `900 ${fs}px -apple-system, Segoe UI, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(2, fs * 0.15); ctx.strokeStyle = 'rgba(0,0,0,.6)';
  const t = Math.ceil(o.hp);
  ctx.strokeText(t, p.x, p.y + r + fs * 0.5); ctx.fillStyle = '#fff'; ctx.fillText(t, p.x, p.y + r + fs * 0.5);
  ctx.globalAlpha = 1;
}

function drawBoss(b) {
  if (b.dead) return;
  const p = P(b.x, b.z, 0); if (!p) return;
  const u = p.s;
  ctx.globalAlpha = fogAlpha(p.rel);
  const hit = b.hit > 0;
  const skin = hit ? '#f4e8ff' : '#5b4a6e', dark = hit ? '#e0d0f0' : '#3e3150', glow = '#ff8a2a';
  const sway = Math.sin(b.ph) * 0.12 * u, step = Math.sin(b.ph) * 0.15 * u;
  ellipse(p.x, p.y, 1.6 * u, 0.4 * u, 'rgba(0,0,0,.35)');
  // legs
  rect(p.x - 0.95 * u, p.y - 1.4 * u + step, 0.6 * u, 1.4 * u - step, dark);
  rect(p.x + 0.35 * u, p.y - 1.4 * u - step, 0.6 * u, 1.4 * u + step, dark);
  ellipse(p.x - 0.65 * u, p.y + step * 0.1, 0.42 * u, 0.16 * u, '#2a2236');
  ellipse(p.x + 0.65 * u, p.y - step * 0.1, 0.42 * u, 0.16 * u, '#2a2236');
  // torso
  ellipse(p.x + sway * 0.3, p.y - 2.4 * u, 1.35 * u, 1.25 * u, skin);
  ellipse(p.x + sway * 0.3, p.y - 2.1 * u, 0.85 * u, 0.75 * u, dark);
  // glowing cracks
  ctx.strokeStyle = glow; ctx.lineWidth = Math.max(1.5, 0.07 * u);
  ctx.shadowColor = glow; ctx.shadowBlur = 0.3 * u;
  ctx.beginPath();
  ctx.moveTo(p.x - 0.5 * u, p.y - 3.0 * u); ctx.lineTo(p.x - 0.2 * u, p.y - 2.5 * u); ctx.lineTo(p.x - 0.45 * u, p.y - 2.0 * u);
  ctx.moveTo(p.x + 0.6 * u, p.y - 2.9 * u); ctx.lineTo(p.x + 0.3 * u, p.y - 2.3 * u); ctx.lineTo(p.x + 0.55 * u, p.y - 1.8 * u);
  ctx.stroke(); ctx.shadowBlur = 0;
  // arms
  ellipse(p.x - 1.5 * u - sway, p.y - 2.0 * u, 0.42 * u, 1.0 * u, skin);
  ellipse(p.x + 1.5 * u - sway, p.y - 2.0 * u, 0.42 * u, 1.0 * u, skin);
  for (const sx of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      ctx.fillStyle = '#eee'; ctx.beginPath();
      const cx = p.x + sx * 1.5 * u - sway + i * 0.15 * u, cy = p.y - 1.05 * u;
      ctx.moveTo(cx - 0.06 * u, cy); ctx.lineTo(cx + 0.06 * u, cy); ctx.lineTo(cx, cy + 0.25 * u); ctx.fill();
    }
  }
  // head
  const hx = p.x + sway * 0.5, hy = p.y - 3.75 * u;
  ctx.fillStyle = '#d9cbb0';
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(hx + sx * 0.35 * u, hy - 0.25 * u); ctx.lineTo(hx + sx * 0.75 * u, hy - 0.95 * u); ctx.lineTo(hx + sx * 0.15 * u, hy - 0.35 * u); ctx.fill();
  }
  ellipse(hx, hy, 0.6 * u, 0.5 * u, skin);
  ctx.shadowColor = '#ffde4a'; ctx.shadowBlur = 0.4 * u;
  ellipse(hx - 0.22 * u, hy - 0.08 * u, 0.1 * u, 0.06 * u, '#ffde4a');
  ellipse(hx + 0.22 * u, hy - 0.08 * u, 0.1 * u, 0.06 * u, '#ffde4a');
  ctx.shadowBlur = 0;
  rect(hx - 0.3 * u, hy + 0.15 * u, 0.6 * u, 0.16 * u, '#2a0e0e');
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 5; i++) {
    const tx = hx - 0.26 * u + i * 0.13 * u;
    ctx.beginPath(); ctx.moveTo(tx, hy + 0.15 * u); ctx.lineTo(tx + 0.08 * u, hy + 0.15 * u); ctx.lineTo(tx + 0.04 * u, hy + 0.26 * u); ctx.fill();
  }
  // HP number like a big counter
  const fs = Math.max(14, 0.9 * u);
  ctx.font = `900 ${fs}px -apple-system, Segoe UI, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, fs * 0.14); ctx.strokeStyle = '#000';
  const t = Math.max(0, Math.ceil(b.hp));
  ctx.strokeText(t, hx, hy - 1.3 * u); ctx.fillStyle = '#fff'; ctx.fillText(t, hx, hy - 1.3 * u);
  ctx.globalAlpha = 1;
}

function drawBullet(b) {
  const a = P(b.x, b.z, 0.7), c = P(b.x, b.z - (b.rocket ? 0.5 : 0.9), 0.7);
  if (!a || !c) return;
  ctx.strokeStyle = b.col; ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.5, (b.rocket ? 0.16 : 0.06) * a.s);
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
  ctx.lineCap = 'butt';
}

function drawSquadBadge() {
  if (g.squad <= 0) return;
  const p = P(g.x, g.z + formRadius() * 0.75, 1.5); if (!p) return;
  const txt = fmt(g.squad);
  const fs = Math.max(12, 0.45 * p.s);
  ctx.font = `900 ${fs}px -apple-system, Segoe UI, sans-serif`;
  const w = ctx.measureText(txt).width + fs;
  ctx.fillStyle = 'rgba(30,100,230,.92)';
  const x = p.x - w / 2, y = p.y - fs * 0.75, h = fs * 1.5, r = h / 2;
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, p.x, p.y + 1);
}

function render() {
  camZ = g.z - CAM_BACK; camX = g.x * 0.35;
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
    const fs = Math.max(14, t.size * q.s);
    ctx.globalAlpha = clamp(t.life * 1.5, 0, 1);
    ctx.font = `900 ${fs}px -apple-system, Segoe UI, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(3, fs * 0.14); ctx.strokeStyle = 'rgba(0,0,0,.7)';
    ctx.strokeText(t.txt, q.x, q.y); ctx.fillStyle = t.col; ctx.fillText(t.txt, q.x, q.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (g.flash > 0) rect(0, 0, W, H, `rgba(255,0,0,${g.flash * 0.6})`);

  // progress / boss bar
  if (g.state !== 'menu') {
    const top = hudBottom + 8;
    const bw = Math.min(W - 40, 320), bx = (W - bw) / 2;
    rect(bx, top, bw, 8, 'rgba(0,0,0,.4)');
    if (g.state === 'boss' || g.state === 'won') {
      rect(bx, top, bw * clamp(g.boss.hp / g.boss.maxhp, 0, 1), 8, '#c040ff');
    } else {
      rect(bx, top, bw * clamp(g.z / g.endZ, 0, 1), 8, '#ffd54a');
    }
  }
}

// ---------- HUD / UI ----------
let hudCache = '', hudBottom = 48;
function measureHud() { const r = $('hud').getBoundingClientRect(); if (r.bottom > 0) hudBottom = r.bottom; }
window.addEventListener('resize', () => setTimeout(measureHud, 50));
function updateHud() {
  const s = `${g.lv}|${g.weapon}|${save.coins + g.coinsEarned}`;
  if (s === hudCache) return;
  hudCache = s;
  $('hudLevel').textContent = 'Level ' + g.lv;
  $('hudWeapon').textContent = '🔫 ' + WEAPONS[g.weapon].name;
  $('hudCoins').textContent = '🪙 ' + (save.coins + g.coinsEarned);
}

const costSquad = () => 15 + save.squadUp * 15;
const costDmg = () => 20 + save.dmgUp * 20;
function refreshMenu() {
  $('menuInfo').textContent = `Level ${save.level} · 🪙 ${save.coins}`;
  $('upSquad').textContent = `+1 Pasukan awal (🪙${costSquad()})`;
  $('upDmg').textContent = `+10% Damage (🪙${costDmg()})`;
  $('upSquad').disabled = save.coins < costSquad();
  $('upDmg').disabled = save.coins < costDmg();
  $('muteBtn').textContent = save.muted ? '🔇 Suara: OFF' : '🔊 Suara: ON';
}
function showMenu() {
  newGame('menu');
  $('menu').classList.remove('hidden');
  $('end').classList.add('hidden');
  $('hud').classList.add('hidden');
  refreshMenu();
}
function startGame() {
  initAudio();
  newGame('play');
  hudCache = '';
  $('menu').classList.add('hidden');
  $('end').classList.add('hidden');
  $('hud').classList.remove('hidden');
  measureHud();
}
function showEnd(won, bonus) {
  $('endTitle').textContent = won ? 'LEVEL SELESAI!' : 'PASUKAN HABIS!';
  $('endTitle').style.color = won ? '#5dff8a' : '#ff5a4a';
  $('endStats').innerHTML = won
    ? `Zombie dibasmi: ${g.kills}<br>Bonus: 🪙 ${bonus}<br>Total koin level ini: 🪙 ${g.coinsEarned}`
    : `Zombie dibasmi: ${g.kills}<br>Koin didapat: 🪙 ${g.coinsEarned}<br>Tip: tembak gerbang merah dulu sebelum lewat!`;
  $('nextBtn').textContent = won ? `Lanjut ke Level ${save.level}` : 'Coba Lagi';
  $('end').classList.remove('hidden');
  $('hud').classList.add('hidden');
}

$('playBtn').onclick = startGame;
$('nextBtn').onclick = startGame;
$('menuBtn').onclick = showMenu;
$('upSquad').onclick = () => { if (save.coins >= costSquad()) { save.coins -= costSquad(); save.squadUp++; store(); initAudio(); sfx.good(); refreshMenu(); } };
$('upDmg').onclick = () => { if (save.coins >= costDmg()) { save.coins -= costDmg(); save.dmgUp++; store(); initAudio(); sfx.good(); refreshMenu(); } };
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
  const unitPx = F / CAM_BACK;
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
    update(dt);
    render();
  }
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); });

resize();
showMenu();
requestAnimationFrame(frame);
