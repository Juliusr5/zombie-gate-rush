'use strict';
// Tuang Warna — an original colour-sorting puzzle. Pour liquids until every bottle holds one colour.

const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const $ = (id) => document.getElementById(id);

const CAP = 4;
// 11 clearly different colours (no black: too hard to see), ordered so the first levels use the most distinct:
// red, blue, yellow, green, orange, purple, cyan, pink, white, brown, grey.
// Colour ids 11..21 are the same colours with diagonal stripes, so big levels stay readable.
const COLORS = ['#e8262a', '#2f4fe0', '#ffe81a', '#2db84a', '#ff8f1a', '#8e2fd6', '#3fd8f2', '#ff5fd8', '#f4f4f4', '#8a5523', '#8c8c96'];
const MAX_COLORS = COLORS.length * 2;
const hex = (c) => COLORS[c % COLORS.length];
const striped = (c) => c >= COLORS.length;
// how many colours a level has: grows to 11 by level 17, 12-15 from level 40, 16-22 from level 60
function colorCount(lv) {
  if (lv >= 60) return Math.min(16 + Math.floor((lv - 60) / 4), MAX_COLORS);
  if (lv >= 40) return Math.min(12 + Math.floor((lv - 40) / 5), 15);
  return Math.min(3 + Math.floor((lv - 1) / 2), COLORS.length);
}

// ---------- Save ----------
const DEF = { level: 1, coins: 0, muted: false };
let save;
try { save = Object.assign({}, DEF, JSON.parse(localStorage.getItem('tw_save') || '{}')); } catch (e) { save = Object.assign({}, DEF); }
const store = () => { try { localStorage.setItem('tw_save', JSON.stringify(save)); } catch (e) {} };

// ---------- Audio ----------
let AC = null;
function initAudio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (AC && AC.state === 'suspended') AC.resume();
}
function beep(f, dur, type, vol, slide, delay) {
  if (!AC || save.muted) return;
  const t = AC.currentTime + (delay || 0);
  const o = AC.createOscillator(), gn = AC.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  gn.gain.setValueAtTime(vol || 0.05, t);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(gn); gn.connect(AC.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  pick() { beep(660, 0.06, 'triangle', 0.05, 880); },
  drop() { beep(500, 0.06, 'triangle', 0.04, 380); },
  nope() { beep(180, 0.15, 'square', 0.03, 120); },
  pour(m) { for (let i = 0; i < 4 + m * 2; i++) beep(320 + Math.random() * 260, 0.07, 'sine', 0.035, 200 + Math.random() * 200, 0.25 + i * 0.05); },
  done() { [880, 1175, 1568].forEach((f, i) => beep(f, 0.16, 'triangle', 0.06, f * 1.05, i * 0.07)); },
  win() { [523, 659, 784, 1046, 1318].forEach((f, i) => beep(f, 0.22, 'triangle', 0.07, f, i * 0.11)); },
};

// ---------- Puzzle logic ----------
const topOf = (b) => b[b.length - 1];
const isDone = (b) => b.length === CAP && b.every((c) => c === b[0]);
function topRun(b) {
  if (!b.length) return 0;
  let k = 1;
  while (k < b.length && b[b.length - 1 - k] === topOf(b)) k++;
  return k;
}
function canPour(bs, i, j) {
  const a = bs[i], b = bs[j];
  if (i === j || !a.length || isDone(a) || b.length >= CAP) return false;
  return !b.length || topOf(b) === topOf(a);
}
function pourCount(bs, i, j) { return Math.min(topRun(bs[i]), CAP - bs[j].length); }
const solved = (bs) => bs.every((b) => !b.length || isDone(b));

// depth-first solver with a node budget, used to make sure every generated level can be solved
// returns 'yes', 'no', or 'unknown' (search budget ran out)
let lastPath = []; // moves of the last successful solve, used by the hint button
function solveState(start, budget) {
  const seen = new Set();
  const path = [];
  let out = false;
  const key = (bs) => bs.map((b) => b.join(',')).sort().join('|');
  function dfs(bs) {
    if (solved(bs)) return true;
    if (--budget < 0) { out = true; return false; }
    const k = key(bs);
    if (seen.has(k)) return false;
    seen.add(k);
    const moves = [];
    for (let i = 0; i < bs.length; i++) {
      for (let j = 0; j < bs.length; j++) {
        if (!canPour(bs, i, j)) continue;
        if (!bs[j].length && topRun(bs[i]) === bs[i].length) continue; // pointless: whole bottle into empty one
        moves.push([i, j, bs[j].length ? 0 : 1]);
      }
    }
    moves.sort((a, b) => a[2] - b[2]); // prefer pouring onto a matching colour
    for (const [i, j] of moves) {
      const n = pourCount(bs, i, j);
      const nb = bs.map((b) => b.slice());
      for (let k2 = 0; k2 < n; k2++) nb[j].push(nb[i].pop());
      path.push([i, j]);
      if (dfs(nb)) return true;
      path.pop();
    }
    return false;
  }
  if (dfs(start.map((b) => b.slice()))) { lastPath = path; return 'yes'; }
  return out ? 'unknown' : 'no';
}
const solvable = (bs) => solveState(bs, 80000) === 'yes';

function generate(level) {
  const colors = colorCount(level);
  for (let attempt = 0; attempt < 40; attempt++) {
    const pool = [];
    for (let c = 0; c < colors; c++) for (let k = 0; k < CAP; k++) pool.push(c);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const bs = [];
    for (let i = 0; i < colors; i++) bs.push(pool.slice(i * CAP, i * CAP + CAP));
    if (bs.some((b) => b.every((c) => c === b[0]))) continue; // no bottle may start finished
    bs.push([], []);
    if (solvable(bs)) return bs;
  }
  const bs = [];
  for (let c = 0; c < colors; c++) bs.push([c, (c + 1) % colors, c, (c + 1) % colors]);
  bs.push([], [], []);
  return bs;
}

// ---------- State ----------
let st = null;
function newLevel(restart) {
  const lv = save.level;
  const bottles = restart && st && st.lv === lv ? st.initial.map((b) => b.slice()) : generate(lv);
  st = {
    lv, bottles, initial: bottles.map((b) => b.slice()),
    hidden: bottles.map(() => 0),
    sel: -1, anims: [], history: [], hint: null, plan: null, adds: 1, won: false, lift: bottles.map(() => 0),
    shake: bottles.map(() => 0), sparkle: [], moves: 0,
  };
  $('win').classList.add('hidden');
  $('stuck').classList.add('hidden');
  $('confirm').classList.add('hidden');
  layout(); updateUi();
}

// ---------- Layout ----------
let W = 0, H = 0, DPR = 1, pos = [], shelves = [];
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (st) layout();
}
window.addEventListener('resize', resize);

function layout() {
  const n = st.bottles.length;
  const topY = $('top').getBoundingClientRect().bottom + 20;
  const botY = $('bottom').getBoundingClientRect().top - 16;
  const maxPerRow = W < 520 ? (n <= 10 ? 5 : n <= 18 ? 6 : 7) : (n <= 16 ? 8 : 10);
  const rows = Math.ceil(n / maxPerRow);
  const perRow = Math.ceil(n / rows);
  const slotW = Math.min((W - 24) / perRow, 110);
  let bw = slotW * 0.6;
  let bh = bw * 3.3;
  const rowH = (botY - topY) / rows;
  if (bh * 1.3 > rowH) { bh = rowH / 1.3; bw = bh / 3.3; }
  pos = []; shelves = [];
  let i = 0;
  for (let r = 0; r < rows; r++) {
    const cnt = r < rows - 1 ? perRow : n - perRow * (rows - 1);
    const y = topY + rowH * (r + 1) - (rowH - bh * 1.15) / 2;
    const x0 = W / 2 - (cnt - 1) * slotW / 2;
    for (let c = 0; c < cnt; c++, i++) pos.push({ x: x0 + c * slotW, y, w: bw, h: bh });
    shelves.push({ x0: x0 - slotW / 2 + 4, x1: x0 + (cnt - 1) * slotW + slotW / 2 - 4, y });
  }
}

// ---------- Actions ----------
const locked = (i) => st.anims.some((a) => a.from === i || a.to === i);
function tap(i) {
  if (st.won) return;
  initAudio();
  if (locked(i)) return;
  if (st.sel < 0) {
    if (!st.bottles[i].length || isDone(st.bottles[i])) { st.shake[i] = 0.3; sfx.nope(); return; }
    st.sel = i; sfx.pick(); return;
  }
  if (st.sel === i) { st.sel = -1; sfx.drop(); return; }
  const from = st.sel;
  if (canPour(st.bottles, from, i)) { pour(from, i); st.sel = -1; return; }
  if (st.bottles[i].length && !isDone(st.bottles[i])) { st.sel = i; sfx.pick(); return; }
  st.shake[i] = 0.3; st.sel = -1; sfx.nope();
}

// ---------- Hint ----------
function hint() {
  if (st.won || st.anims.length) return;
  initAudio();
  // keep following the same solution while the player follows the hints
  if (st.plan && st.plan.length && canPour(st.bottles, st.plan[0][0], st.plan[0][1])) {
    const [from, to] = st.plan[0];
    st.hint = { from, to, t: 3 }; st.sel = -1; sfx.pick(); return;
  }
  const r = solveState(st.bottles, 120000);
  if (r === 'yes' && lastPath.length) {
    st.plan = lastPath.slice();
    const [from, to] = lastPath[0];
    st.hint = { from, to, t: 3 }; st.sel = -1;
    sfx.pick();
  } else if (r === 'no') checkStuck();
  else {
    // search too big: fall back to a safe move onto the same colour
    for (let i = 0; i < st.bottles.length; i++) for (let j = 0; j < st.bottles.length; j++) {
      if (canPour(st.bottles, i, j) && st.bottles[j].length) { st.hint = { from: i, to: j, t: 3 }; sfx.pick(); return; }
    }
    toast('Coba tuang ke botol kosong 🤔');
  }
}

function pour(from, to) {
  st.hint = null;
  if (st.plan && st.plan.length && st.plan[0][0] === from && st.plan[0][1] === to) st.plan.shift();
  else st.plan = null;
  st.history.push({ bottles: st.bottles.map((b) => b.slice()), hidden: st.hidden.slice() });
  const m = pourCount(st.bottles, from, to);
  const color = topOf(st.bottles[from]);
  const srcBefore = st.bottles[from].slice(), dstBefore = st.bottles[to].slice();
  for (let k = 0; k < m; k++) st.bottles[to].push(st.bottles[from].pop());
  st.anims.push({ from, to, m, color, t: 0, dur: 0.85, srcBefore, dstBefore });
  st.moves++;
  sfx.pour(m);
  updateUi();
}

function finishAnim(a) {
  const b = st.bottles[a.from];
  st.hidden[a.from] = Math.min(st.hidden[a.from], Math.max(0, b.length - 1));
  if (isDone(st.bottles[a.to])) {
    sfx.done();
    const p = pos[a.to];
    for (let k = 0; k < 24; k++) st.sparkle.push({ x: p.x, y: p.y - p.h, vx: (Math.random() - 0.5) * 260, vy: -Math.random() * 260, life: 0.8, c: hex(a.color) });
  }
  if (!st.anims.length && solved(st.bottles) && !st.won) win();
  else if (!st.anims.length) checkStuck();
}

function undo() {
  if (!st.history.length || st.anims.length || st.won) return;
  const h = st.history.pop();
  st.bottles = h.bottles; st.hidden = h.hidden; st.sel = -1; st.hint = null; st.plan = null;
  hideStuck(); setTimeout(checkStuck, 50);
  sfx.drop(); updateUi();
}
function addBottle() {
  if (st.adds <= 0 || st.won) return;
  st.adds--; st.bottles.push([]); st.hidden.push(0); st.lift.push(0); st.shake.push(0);
  st.plan = null;
  st.history = []; // layout changed; older snapshots no longer fit
  layout(); sfx.pick(); updateUi();
  hideStuck(); setTimeout(checkStuck, 50);
  toast('Botol kosong ditambah (batal direset)');
}

// ---------- Dead-end detection ----------
function checkStuck() {
  if (st.won || st.anims.length || solved(st.bottles)) return;
  if (solveState(st.bottles, 60000) !== 'no') return; // only when it is certain
  const withBottle = st.adds > 0 && solveState(st.bottles.concat([[]]), 60000) === 'yes';
  $('stuckInfo').innerHTML = 'Dari posisi ini sudah <b>tidak ada jalan keluar</b>.' +
    (withBottle ? '<br>Tambah 1 botol kosong masih bisa menyelamatkan!' : '');
  $('stuckAdd').classList.toggle('hidden', !withBottle);
  $('stuckUndo').classList.toggle('hidden', !st.history.length);
  $('stuck').classList.remove('hidden');
  sfx.nope();
}
function hideStuck() { $('stuck').classList.add('hidden'); }

function win() {
  st.won = true;
  const coins = 10 + st.lv * 2;
  save.coins += coins; save.level++; store();
  sfx.win();
  for (let k = 0; k < 140; k++) {
    st.sparkle.push({ x: Math.random() * W, y: -20 - Math.random() * 200, vx: (Math.random() - 0.5) * 80, vy: 80 + Math.random() * 200, life: 2.5, c: COLORS[k % COLORS.length], confetti: true, r: Math.random() * 6 });
  }
  setTimeout(() => {
    $('winInfo').innerHTML = `Level ${st.lv} selesai dalam ${st.moves} tuangan<br>+🪙 ${coins}`;
    $('nextBtn').textContent = `Lanjut ke Level ${save.level}`;
    $('win').classList.remove('hidden');
    updateUi();
  }, 900);
}

// ---------- UI ----------
let toastT = null;
function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.style.opacity = 1;
  clearTimeout(toastT); toastT = setTimeout(() => (el.style.opacity = 0), 1800);
}
function updateUi() {
  $('lvl').textContent = 'Level ' + st.lv;
  $('coins').textContent = '🪙 ' + save.coins;
  $('undoBtn').disabled = !st.history.length;
  $('addN').textContent = st.adds;
  $('addBtn').disabled = st.adds <= 0;
  $('soundBtn').textContent = save.muted ? '🔇' : '🔊';
}
$('undoBtn').onclick = undo;
$('hintBtn').onclick = hint;
// restart always asks first, so a stray tap does not wipe the board
function askRestart(fromStuck) {
  initAudio();
  if (!fromStuck && !st.moves) { newLevel(true); return; } // nothing to lose yet
  $('confirm').dataset.stuck = fromStuck ? '1' : '';
  if (fromStuck) hideStuck();
  $('confirm').classList.remove('hidden');
}
$('restartBtn').onclick = () => askRestart(false);
$('confirmYes').onclick = () => { $('confirm').classList.add('hidden'); newLevel(true); };
$('confirmNo').onclick = () => { $('confirm').classList.add('hidden'); if ($('confirm').dataset.stuck) $('stuck').classList.remove('hidden'); };
$('addBtn').onclick = addBottle;
$('soundBtn').onclick = () => { save.muted = !save.muted; store(); updateUi(); };
$('nextBtn').onclick = () => newLevel(false);
$('stuckRestart').onclick = () => askRestart(true);
$('stuckUndo').onclick = () => { hideStuck(); undo(); };
$('stuckAdd').onclick = () => { hideStuck(); addBottle(); };
$('stuckClose').onclick = hideStuck;

function hit(x, y) {
  for (let i = 0; i < pos.length; i++) {
    const p = pos[i], lift = st.lift[i] * p.h * 0.18;
    if (x > p.x - p.w / 2 - 10 && x < p.x + p.w / 2 + 10 && y > p.y - p.h - lift - 14 && y < p.y + 12) return i;
  }
  return -1;
}
cv.addEventListener('pointerdown', (e) => { const i = hit(e.clientX, e.clientY); if (i >= 0) tap(i); else if (st.sel >= 0) { st.sel = -1; sfx.drop(); } });
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ---------- Drawing ----------
function bottlePath(w, h) {
  // local coordinates: bottom centre at (0,0), bottle grows upward
  const nh = h * 0.13, nw = w * 0.56, r = w * 0.3, sh = w * 0.22;
  ctx.beginPath();
  ctx.moveTo(-nw / 2, -h);
  ctx.lineTo(nw / 2, -h);
  ctx.lineTo(nw / 2, -h + nh);
  ctx.quadraticCurveTo(w / 2, -h + nh, w / 2, -h + nh + sh);
  ctx.lineTo(w / 2, -r);
  ctx.quadraticCurveTo(w / 2, 0, w / 2 - r, 0);
  ctx.lineTo(-w / 2 + r, 0);
  ctx.quadraticCurveTo(-w / 2, 0, -w / 2, -r);
  ctx.lineTo(-w / 2, -h + nh + sh);
  ctx.quadraticCurveTo(-w / 2, -h + nh, -nw / 2, -h + nh);
  ctx.closePath();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f)), g = Math.min(255, Math.round(((n >> 8) & 255) * f)), b = Math.min(255, Math.round((n & 255) * f));
  return `rgb(${r},${g},${b})`;
}

// layers: [{c, amt, hidden}] bottom to top, amt in layer units
function drawBottle(w, h, layers, opts) {
  const pad = w * 0.08;
  const lh = (h * 0.78) / CAP;
  ctx.save();
  bottlePath(w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fill();
  ctx.save();
  ctx.clip();
  let y = -pad * 0.6;
  for (const L of layers) {
    if (L.amt <= 0.001) continue;
    const hh = lh * L.amt;
    if (L.hidden) {
      ctx.fillStyle = '#3c3658'; ctx.fillRect(-w, y - hh, w * 2, hh + 0.5);
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `900 ${Math.round(lh * 0.55)}px -apple-system, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', 0, y - hh / 2);
    } else {
      const col = hex(L.c);
      const gr = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      gr.addColorStop(0, shade(col, 0.75)); gr.addColorStop(0.35, shade(col, 1.12)); gr.addColorStop(1, shade(col, 0.7));
      ctx.fillStyle = gr; ctx.fillRect(-w, y - hh, w * 2, hh + 0.5);
      if (striped(L.c)) { // diagonal stripes mark the second set of colours
        ctx.save(); ctx.beginPath(); ctx.rect(-w, y - hh, w * 2, hh + 0.5); ctx.clip();
        ctx.strokeStyle = L.c % COLORS.length === 8 ? 'rgba(60,60,80,.55)' : 'rgba(255,255,255,.6)';
        ctx.lineWidth = Math.max(2, w * 0.11);
        ctx.beginPath();
        for (let sx = -w * 1.5; sx < w * 1.5; sx += w * 0.34) { ctx.moveTo(sx, y + 2); ctx.lineTo(sx + lh, y - lh - 2); }
        ctx.stroke(); ctx.restore();
      }
    }
    y -= hh;
  }
  if (layers.length && y < -pad) { // liquid surface
    const last = [...layers].reverse().find((L) => L.amt > 0.001);
    if (last && !last.hidden) {
      ctx.fillStyle = shade(hex(last.c), 1.3);
      ctx.beginPath(); ctx.ellipse(0, y, w * 0.48, Math.max(1.5, w * 0.07), 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  // glass
  ctx.lineWidth = Math.max(1.5, w * 0.05);
  ctx.strokeStyle = opts.sel ? 'rgba(255,240,150,.95)' : 'rgba(255,255,255,.55)';
  bottlePath(w, h); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.22)';
  ctx.fillRect(-w * 0.36, -h * 0.72, w * 0.09, h * 0.55);
  if (opts.done) {
    ctx.fillStyle = '#b07a43'; ctx.fillRect(-w * 0.3, -h - h * 0.05, w * 0.6, h * 0.11);
    ctx.fillStyle = '#d29a5c'; ctx.fillRect(-w * 0.3, -h - h * 0.05, w * 0.6, h * 0.03);
  }
  ctx.restore();
}

function layersOf(b, hidden) { return b.map((c, k) => ({ c, amt: 1, hidden: k < hidden })); }
function partial(before, remove, add, color, hidden) {
  // layers of `before` with `remove` units taken off the top and `add` units of `color` on top
  const L = layersOf(before, hidden);
  let r = remove;
  for (let k = L.length - 1; k >= 0 && r > 0; k--) { const t = Math.min(L[k].amt, r); L[k].amt -= t; r -= t; }
  if (add > 0) L.push({ c: color, amt: add, hidden: false });
  return L;
}

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
function drawShelves() {
  for (const s of shelves) {
    const gr = ctx.createLinearGradient(0, s.y, 0, s.y + 16);
    gr.addColorStop(0, '#c98a4b'); gr.addColorStop(1, '#7a4a22');
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(s.x0 + 4, s.y + 14, s.x1 - s.x0, 8);
    ctx.fillStyle = gr; ctx.fillRect(s.x0, s.y, s.x1 - s.x0, 14);
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(s.x0, s.y, s.x1 - s.x0, 2);
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  // background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#231a4d'); bg.addColorStop(1, '#0f0b24');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,.025)';
  for (let x = 0; x < W; x += 46) ctx.fillRect(x, 0, 2, H);
  if (st) {
    drawShelves();
    for (let i = 0; i < st.lift.length; i++) {
      const target = st.sel === i ? 1 : 0;
      st.lift[i] += (target - st.lift[i]) * Math.min(1, dt * 14);
      st.shake[i] = Math.max(0, st.shake[i] - dt);
    }
    const animOf = (i) => st.anims.find((a) => a.from === i);
    const animTo = (i) => st.anims.find((a) => a.to === i);
    // still bottles first, pouring bottles on top
    for (let i = 0; i < pos.length; i++) {
      if (animOf(i)) continue;
      const p = pos[i], b = st.bottles[i];
      let layers = layersOf(b, st.hidden[i]);
      const at = animTo(i);
      if (at) {
        const pp = clamp01((at.t / at.dur - 0.3) / 0.45);
        layers = partial(at.dstBefore, 0, at.m * pp, at.color, 0);
      }
      const sx = Math.sin(st.shake[i] * 50) * st.shake[i] * 18;
      ctx.save(); ctx.translate(p.x + sx, p.y - st.lift[i] * p.h * 0.18);
      drawBottle(p.w, p.h, layers, { sel: st.sel === i, done: !at && isDone(b) });
      ctx.restore();
    }
    if (st.hint) { // pulsing rings + arrows: 1 = take from here, 2 = pour here
      st.hint.t -= dt;
      const k = 0.5 + 0.5 * Math.sin(now / 120);
      [[st.hint.from, '#ffe14a', '1'], [st.hint.to, '#5dff8a', '2']].forEach(([i, col, n]) => {
        const p = pos[i]; if (!p) return;
        const y = p.y - st.lift[i] * p.h * 0.18;
        ctx.save(); ctx.translate(p.x, y);
        ctx.shadowColor = col; ctx.shadowBlur = 18 * k; ctx.lineWidth = 4; ctx.strokeStyle = col;
        bottlePath(p.w * 1.08, p.h * 1.03); ctx.stroke();
        ctx.shadowBlur = 0;
        const ay = -p.h - 26 - k * 8;
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-11, ay); ctx.lineTo(11, ay); ctx.lineTo(0, ay + 14); ctx.fill();
        ctx.font = '900 15px -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(n, 0, ay - 2);
        ctx.restore();
      });
      if (st.hint.t <= 0) st.hint = null;
    }
    for (const a of st.anims) {
      a.t += dt;
      const u = Math.min(1, a.t / a.dur);
      const ps = pos[a.from], pt = pos[a.to];
      const side = ps.x <= pt.x ? -1 : 1; // which side of the target we pour from
      const ang = side === -1 ? 1.25 : -1.25;
      const mx = pt.x + side * pt.w * 0.15, my = pt.y - pt.h - pt.h * 0.22;
      const bx = mx - ps.h * Math.sin(ang), by = my + ps.h * Math.cos(ang);
      const hx = ps.x, hy = ps.y - ps.h * 0.18;
      let x, y, r;
      if (u < 0.3) { const k = ease(u / 0.3); x = hx + (bx - hx) * k; y = hy + (by - hy) * k; r = ang * k; }
      else if (u < 0.75) { x = bx; y = by; r = ang; }
      else { const k = ease((u - 0.75) / 0.25); x = bx + (ps.x - bx) * k; y = by + (ps.y - by) * k; r = ang * (1 - k); }
      const pp = clamp01((u - 0.3) / 0.45);
      if (u >= 0.3 && u < 0.75) { // liquid stream
        ctx.strokeStyle = hex(a.color); ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(3, pt.w * 0.16 * (1 - Math.abs(pp - 0.5) * 0.8));
        const fillTop = pt.y - pt.h * 0.06 - (pt.h * 0.78 / CAP) * (a.dstBefore.length + a.m * pp);
        ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx, fillTop); ctx.stroke();
      }
      ctx.save(); ctx.translate(x, y); ctx.rotate(r);
      drawBottle(ps.w, ps.h, partial(a.srcBefore, a.m * pp, 0, a.color, st.hidden[a.from]), { sel: false, done: false });
      ctx.restore();
    }
    const finished = st.anims.filter((a) => a.t >= a.dur);
    if (finished.length) { st.anims = st.anims.filter((a) => a.t < a.dur); finished.forEach(finishAnim); }
    for (const s of st.sparkle) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += (s.confetti ? 60 : 500) * dt; s.life -= dt;
      ctx.globalAlpha = Math.max(0, Math.min(1, s.life * 2));
      ctx.fillStyle = s.c;
      if (s.confetti) { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.r + s.life * 6); ctx.fillRect(-5, -3, 10, 6); ctx.restore(); }
      else { ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    st.sparkle = st.sparkle.filter((s) => s.life > 0);
  }
  requestAnimationFrame(frame);
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));

resize();
newLevel(false);
requestAnimationFrame(frame);
