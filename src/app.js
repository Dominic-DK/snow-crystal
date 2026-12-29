// 화면. 계산은 작업자(worker.js)가 하고, 여기서는 조건을 정해 보내고 돌아온 모습을 이어서 보여 준다.
import { region, humidityIce, excessOf, cloudExcess, even } from './climate.js';
import { CELL, SEED, STEP } from './grow.js';
import { Ice, turned } from './ice.js';
import { Beads } from './beads.js';
import { Surface, Droplet } from './molecules.js';
import { Chart, PLACES, COLD, WARM, DRY, WET, across, upward } from './chart.js';
import { weather } from './weather.js';
import { engine } from './engine.js';
import source from 'worker:./worker.js';
import sheet from '../assets/minis.webp';

const $ = id => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, u) => a + (b - a) * u, ease = u => u * u * (3 - 2 * u), clock = () => performance.now() / 1000;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, canvas = $('gl');
const S = { seed: 1, t: -13.6, e: .115, auto: true, play: true, big: 0, want: 0, scrub: null, held: false, intro: null, spot: null, fast: 1 };
const F = { cur: null, next: null, from: null, p: 1, busy: false, goal: null, tag: 0, log: [], rec: [[0, SEED, 4, SEED]] };           // 눈송이의 계산된 모습(cur)과 다음 모습(next). goal: 되감아 달라고 부탁해 둔 걸음
let ice, beads, surface, call, chart, path, W, H, dpr, G = {}, U = [1, 0, 0, 0, 1, 0, 0, 0, 1], cam = 26, still = 0, quality = .8, slow = 0, touched = -99, R = turned(0, 0, 0), local = .1;

// ---------- 자라기 ----------
const CHUNK = 4, PACE = 12;                                                    // 한 번에 부탁하는 걸음 수(짝수여야 한 번에 자라는 칸 수가 늘 같다), 초당 걸음 수(한 걸음 = 반 칸)
const at = n => n * 2 < F.log.length ? [F.log[n * 2], F.log[n * 2 + 1]] : S.auto ? path(n) : [S.t, S.e];
const batch = () => CHUNK * (S.fast > 1 ? 2 : 1);
const width = () => clamp(Math.round(G.r * dpr * 1.25), 260, 1150);
const grows = (t, e) => e > 0 && !even(e, t), dries = (t, e) => e < 0 && !even(e, t);
const ended = (c = F.cur) => !!c && (c.gone || c.full && grows(...at(c.n)));                         // 이 공기에서는 더 달라질 것이 없다: 모두 날아갔거나, 다 자랐는데 공기가 여전히 습하다
async function start(seed) {
  const tag = ++F.tag; S.seed = seed; path = weather(seed); if (S.auto) [S.t, S.e] = path(0); if (!grows(S.t, S.e)) { S.e = .08; S.note = clock() + 7; }      // 마른 공기에서는 새 눈송이가 생기지 못하므로 습도를 올리고, 올렸다고 잠시 알린다
  Object.assign(F, { next: null, busy: true, goal: null, log: [], rec: [[0, SEED, 4, SEED]], p: 1 }); S.scrub = null; S.play = true; S.spot = null;
  const r = await call('new', { seed, t: S.t, e: S.e, width: width() }); if (tag !== F.tag) return; F.busy = false; F.from = null; show(r);
}
function show(r) { F.from = F.cur && r.n > F.cur.n ? F.cur : null; F.cur = r; F.p = 0; F.fresh = true; F.rec[Math.ceil(r.n / CHUNK)] = [r.n, r.now, r.peak, r.tip]; }
function order() {
  if (F.busy || F.next || !F.cur || !S.play || S.scrub !== null || ended()) return; const list = [], n = F.cur.n, tag = F.tag, k = batch(); for (let i = 0; i < k; i++) list.push(...at(n + i)); F.busy = true;
  call('run', { list, width: width(), spot: lattice(place()) }).then(r => { if (tag !== F.tag) return; F.busy = false; const m = (r.n - n) * 2; let same = F.log.length >= r.n * 2; for (let i = 0; same && i < m; i++) same = F.log[n * 2 + i] === list[i]; if (!same) { F.log.length = n * 2; F.log.push(...list.slice(0, m)); F.rec.length = Math.min(F.rec.length, Math.ceil(n / CHUNK) + 1); } F.next = r; }, fail);
}
function advance(dt) {
  if (!F.cur || S.scrub !== null) return; if (F.cur.gone && S.play && !F.busy && !F.next && grows(...at(F.cur.n))) return start(S.seed).catch(fail);      // 모두 날아간 뒤 공기가 다시 습해지면 새 결정이 생긴다
  if (S.play) { F.p += dt * PACE * S.fast / Math.max(1, F.cur.n - (F.from?.n ?? F.cur.n - CHUNK)); if (F.p >= 1) { if (F.next) { const n = F.next; F.next = null; show(n); } else F.p = 1; } }
  order();
}
const record = n => { let i = clamp(Math.floor(n / CHUNK), 0, F.rec.length - 1); while (i > 0 && !F.rec[i]) i--; let j = i + 1; while (j < F.rec.length && !F.rec[j]) j++; const a = F.rec[i], b = F.rec[j] || a, u = b === a ? 0 : clamp((n - a[0]) / (b[0] - a[0]), 0, 1); return [mix(a[1], b[1], u), mix(a[2], b[2], u), mix(a[3], b[3], u)]; };
// 지금 화면에 보이는 정도: 걸음, 아직 가려 둘 만큼(lag), 높이 비율(zs), 줄어드는 윤곽이 옮겨 간 정도(melt), 보이는 폭(tip), 마지막에 전체가 줄어드는 비율(left)
function seen() {
  const c = F.cur, f = F.from; if (S.scrub !== null) { const [now, peak] = record(Math.min(S.scrub, c.n)), lag = Math.max(0, c.now - now); return { n: S.scrub, lag, zs: clamp(peak / c.peak, .02, 1), melt: 1, tip: c.tip - lag }; }
  if (!f) return { n: c.n, lag: 0, zs: 1, melt: 1, tip: c.tip }; const p = Math.min(1, F.p), n = mix(f.n, c.n, p); if (c.map.m5 && c.gone) return { n, lag: 0, zs: 1 / c.map.slim, melt: p < 1 ? 0 : 1, tip: f.tip, left: Math.max(.03, 1 - p) };      // 마지막 남은 얼음은 전체가 고르게 줄어 사라진다
  if (c.map.m5) return { n, lag: 0, zs: 1 + (1 / c.map.slim - 1) * (1 - p), melt: p, tip: mix(f.tip, c.tip, p) };
  const lag = (1 - p) * Math.max(0, c.now - f.now); return { n, lag, zs: c.peak > f.peak ? mix(f.peak, c.peak, p) / c.peak : 1, melt: 1, tip: c.tip - lag };
}
// 되감기: 끄는 동안에는 들고 있는 모습에서 그 뒤에 붙은 부분을 가려 바로 보여 준다. 그 사이에 마른 적이 있거나 더 자란 뒤로 가면 새로 받아 온다. 놓으면 정확한 모습을 받아 온다
let seek = 0; const total = () => F.log.length / 2, dried = (a, b) => { for (let i = Math.floor(a); i < b; i++) if (dries(F.log[i * 2], F.log[i * 2 + 1])) return true; return false; }, lacks = n => n > F.cur.n + 1 || dried(n, F.cur.n);
function go(m, end) {
  const tag = ++F.tag; F.next = null; F.busy = true; F.goal = Math.round(m);
  call('back', { n: F.goal, width: width(), spot: lattice(place()) }).then(r => { if (tag !== F.tag) return; F.busy = false; F.goal = null; F.cur = r; F.from = null; F.p = 1; F.fresh = true; if (end) S.scrub = null; else if (S.scrub !== null && lacks(S.scrub)) go(S.scrub); }, fail);
}
function scrub(n, end) {
  if (!F.cur || !total()) return; n = clamp(n, 0, total()); S.scrub = n; touched = clock(); clearTimeout(seek);
  if (end) go(n, true); else if (lacks(n)) { if (F.goal === null) go(n > F.cur.n + 1 && !dried(F.cur.n, total()) ? total() : n); } else seek = setTimeout(() => S.scrub !== null && !S.dragging && go(S.scrub), 260);
}
const fail = e => { console.error(e); $('sorry').hidden = false; $('sorry').textContent = `계산이 멈췄다. 새로고침하면 다시 시작한다. (${e.message})`; };

// ---------- 조건 ----------
const tenth = t => Math.round(clamp(t, COLD, WARM) * 10) / 10, here = () => S.auto && S.at || [S.t, S.e]; let hold = null;
// 온도만 바꿀 때는 습도(%)를 지킨다. 지도 끝에 막혀 못 지키는 온도를 지나도 돌아오면 되찾도록 처음 값을 기억해 둔다
function heat(t) { const [t0, e0] = here(), h = !S.auto && hold?.e === S.e ? hold.h : humidityIce(e0, t0); set(t, excessOf(h, tenth(t))); hold = { h, e: S.e }; }
function damp(d) { const [t, e] = here(), h = humidityIce(e, t); set(t, excessOf(d > 0 ? Math.floor(h + .02) + 1 : Math.ceil(h - .02) - 1, t)); }      // 습도만 1%씩
function set(t, e, held) {
  S.t = tenth(t); S.e = Math.round(clamp(e, DRY, WET) * 1e6) / 1e6; S.auto = false; S.held = held ?? S.held; S.note = 0; touched = clock(); $('tap').className = 'none'; $('iT').value = S.t; $('iE').value = Math.round(humidityIce(S.e, S.t));
  const head = S.scrub !== null ? Math.round(S.scrub) : F.goal ?? (F.next || F.cur)?.n; if (F.cur && head * 2 < F.log.length) { F.log.length = head * 2; F.rec.length = Math.ceil(head / CHUNK) + 1; }      // 되감은 자리에서 조건을 바꾸면 거기서부터 새로 자란다
  S.play = true;
}
function drift() { S.auto = !S.auto; touched = clock(); if (S.auto && (F.cur?.full || F.cur?.gone)) start(S.seed + 1); }
const HOW = '오른쪽 지도를 누르거나 끌면 온도와 습도가 바뀌고, 그에 따라 자라는 모양이 달라진다. 결정을 끌면 돌아가고, 두드리면 그 자리의 분자가 보인다.';
const TELL = {
  even: '붙는 분자와 떠나는 분자의 수가 같다. 결정이 자라지도 줄지도 않고 그대로 있다.',
  dry: '공기가 말라 표면을 떠나는 분자가 더 많다. 뾰족한 끝부터 줄어들고 모서리가 둥글어진다.',
  plate: '위아래의 두 면에는 분자가 잘 붙지 않는다. 옆으로 넓어져 육각형 판이 된다.',
  sector: '모서리가 수증기를 먼저 받아 앞서 나간다. 여섯 갈래의 넓은 잎이 된다.',
  star: '앞서 나간 끝이 수증기를 더 많이 받는다. 가지가 뻗고 옆에도 작은 가지가 돋는다.',
  fern: '수증기가 넘쳐 곁가지가 촘촘히 돋는다. 양치식물 잎 같은 모양이 된다.',
  block: '위아래와 옆이 비슷한 빠르기로 자라 뭉툭한 육각기둥이 된다.',
  column: '위아래로 더 빨리 자란다. 속이 찬 육각기둥이 된다.',
  hollow: '기둥 끝의 가장자리만 수증기를 받는다. 가운데가 뒤처져 속이 빈 기둥이 된다.',
  needle: '영하 5도 둘레의 습한 공기에서는 위아래로만 길게 뻗어 바늘이 된다.',
  cap: '기둥이 판이 자라는 온도로 옮겨 왔다. 기둥 양 끝에 판이 하나씩 자란다.',
  wall: '넓은 결정이 기둥이 자라는 온도로 옮겨 왔다. 가장자리에서 벽이 위아래로 자라 오른다.',
  full: '다 자랐다. 아래 막대로 되감아 다른 온도와 습도를 주면 그 뒤만 다르게 자란다.',
  raised: '마른 공기에서는 눈송이가 생기지 않는다. 그래서 습도를 100% 위로 올렸다.',
  gone: '모두 날아갔다. 습도를 100% 위로 올리면 새 결정이 생긴다.',
};
// 지금의 온습도로 옮겨 온 때 결정이 납작했는지 길쭉했는지를 기록에서 찾아 이야기를 고른다
function story(t, e, n) {
  const c = F.cur; if (!c) return ''; if (S.note > clock()) return TELL.raised; if (S.scrub === null && ended()) return c.gone ? TELL.gone : TELL.full;
  const r = region(t, e), flat = /plate|sector|star|fern/, high = /column|hollow|needle/, kind = flat.test(r) ? flat : high.test(r) ? high : null; if (!kind) return TELL[r];
  let i = Math.min(Math.floor(n), total()); while (i > 0 && kind.test(region(F.log[i * 2 - 2], F.log[i * 2 - 1]))) i--;
  const [, peak, tip] = record(i), two = c.map.split > 0 && record(n)[0] > c.now - c.map.split;                      // two: 이미 판이 두 장으로 갈라졌다
  return kind === flat ? two || peak > 25 && peak > tip * .6 ? TELL.cap : TELL[r] : two || tip > 30 && peak < tip * .8 ? TELL.wall : TELL[r];
}

// ---------- 자리 잡기 ----------
function layout() {
  W = innerWidth; H = innerHeight; dpr = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); const slim = W <= 520 || W <= 1100 && W < H || W <= 760 && H > 560, low = !slim && H <= 560, snug = !slim && !low && W <= 1180 && W >= H, air = $('air').getBoundingClientRect(), edge = slim ? 18 : low ? 16 : 36; S.slim = slim;
  if (slim) { const y = H - air.height - 74, r = clamp(Math.min(W, H) * .14, 44, 96); document.documentElement.style.setProperty('--time', y + 'px'); G = { x: W / 2, y: (56 + y - 30) / 2 + 4, r: Math.min(W / 2 - 20, (y - 96) / 2), lx: W - edge - r, ly: 62 + r, lr: r, turn: -13 }; }                       // 돋보기가 두 팔 사이에 오도록 결정을 조금 돌린다
  else if (low) { const right = air.left - 24, r = 46; G = { x: (edge + right) / 2 + 24, y: (H - 58) / 2 + 2, r: Math.min((right - edge) / 2 - 24, (H - 74) / 2), lx: edge + r, ly: 58 + r, lr: r, turn: 4 }; }
  else if (snug) { const right = air.left - 30, r = clamp(H * .11, 56, 100), top = S.intro || S.want ? 150 : $('say').getBoundingClientRect().bottom + 6, foot = H - 150, x = (edge + right) / 2 + Math.min(60, (right - edge) * .1), y = (top + foot) / 2; G = { x, y, r: Math.min(right - x, (foot - top) / 2), lx: edge + r, ly: H - 132 - r, lr: r, turn: 4 }; document.documentElement.style.setProperty('--lens', r * 2 + 'px'); }      // 폭이 좁으면 막대를 왼쪽 전체에 두고 돋보기를 그 위에 올린다
  else { const right = air.left - 40, r = clamp(H * .15, 78, 128), x = (edge + right) / 2 + Math.min(84, (right - edge) * .1), y = (H - 110) / 2 + 14; G = { x, y, r: Math.min(right - x, x - edge, y - 26), lx: edge + r, ly: H - 66 - r, lr: r, turn: 4 }; }
  const l = $('lens').style; l.left = G.lx - G.lr + 'px'; l.top = G.ly - G.lr + 'px'; l.width = l.height = G.lr * 2 + 'px';
  const p = $('plot').getBoundingClientRect(); chart.font = getComputedStyle(document.body).fontFamily; chart.size(p.width, p.height, dpr); const s = $('strip'), b = s.getBoundingClientRect(); s.width = b.width * dpr; s.height = b.height * dpr;
  // 점선의 이름은 점선 위에 적되, 낮은 지도에서는 결정들과 겹치므로 아래 줄 끝에 적는다
  const [cx, cy] = chart.put(-12.4, cloudExcess(-12.4)), [, ey] = chart.put(-1, 0); $('cloud').className = chart.low ? 'key' : ''; Object.assign($('cloud').style, chart.low ? { left: 'auto', right: '8px', top: ey + 4 + 'px' } : { left: cx + 'px', right: 'auto', top: cy - 21 + 'px' }); Object.assign($('even').style, { left: (chart.low ? 8 : chart.box[0] + 5) + 'px', top: ey + 4 + 'px' }); still = 0;
}
const shiftOf = (x, y) => { const m = Math.min(W, H); return [(2 * x - W) / m, (H - 2 * y) / m]; };
const place = () => S.spot && (S.spot.length > 2 ? [S.spot[0] * F.cur.tip, S.spot[1] * F.cur.tip] : S.spot);                        // 고른 자리의 [가로, 세로]. 기둥 옆면에서 고른 것은 폭과 높이에 대한 비로 적어 두어 자라도 몸통에 붙어 있다
const lattice = s => s && [s[0] * .8660254 + s[1] * .5, s[1] * .8660254 - s[0] * .5];                // 화면 좌표의 자리를 격자의 팔 방향으로 돌린다
const mul = (a, b) => { const o = []; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o.push(a[r] * b[c * 3] + a[r + 3] * b[c * 3 + 1] + a[r + 6] * b[c * 3 + 2]); return o; };
const spin = (dx, dy) => { U = mul(turned(dy, dx, 0), U); const n = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, a = n(U.slice(0, 3)); let b = U.slice(3, 6); const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; b = n(b.map((x, i) => x - d * a[i])); U = [...a, ...b, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; still = 0; };

// ---------- 그리기 ----------
let aimed = [0, 0], zoom = 1, tilt = 0, roam = { yaw: 24, pitch: 33, dist: 1 }, wire = null, seenBy = null;
function view(dt, time, v) {
  const c = F.cur, tip = Math.max(3, v.tip), peak = c.peak * v.zs, long = clamp((peak / tip - .45) / 1.1, 0, 1); tilt += (ease(long) - tilt) * (1 - Math.exp(-dt * 1.6));
  const goal = Math.max(17, Math.hypot(tip, peak) * 1.02), wane = S.scrub === null && (c.gone || dries(...at(Math.max(0, Math.ceil(v.n) - 1)))), near = (2.4 + 45 / goal) * Math.sqrt(S.fast), lead = S.play && S.scrub === null && !wane && !ended() ? PACE * STEP * S.fast / goal / near : 0;      // 어느 쪽으로 돌려도 들어오는 거리로, 자라는 빠르기만큼 미리 물러난다
  cam *= Math.exp((Math.log(wane ? clamp(cam, goal, goal / .4) : goal) + lead - Math.log(cam)) * (1 - Math.exp(-dt * near)));      // 줄어드는 동안에는 따라 다가가지 않아 작아지는 것이 보이게 하고, 화면의 절반보다 작아지면 그때 다가간다
  const sway = calm || still > 1.5 ? 0 : 1; view.a = (view.a || 0) + dt * sway; const a = view.a;
  R = mul(U, mul(turned(0, 0, -13 * tilt), turned(mix(-13, 68, tilt) + 3.2 * Math.sin(a * .37), mix(9, 4, tilt) + 4.2 * Math.sin(a * .29 + 1), mix(G.turn, 50, tilt) + 2 * Math.sin(a * .17))));
  return { rot: R, lag: v.lag, zs: v.zs, melt: v.melt, tip: v.tip, wide: cam * Math.min(W, H) / 2 / (G.r * .9 * zoom * (v.left ?? 1)), shift: shiftOf(G.x, G.y), lens: .006, dim: 1 - .5 * tilt };
}
function project(P, V) { const p = [0, 1, 2].map(r => R[r] * P[0] + R[r + 3] * P[1] + R[r + 6] * P[2]), D = V.wide * 5, k = D / (D - p[2]) / V.wide, m = Math.min(W, H); return [((p[0] * k + V.shift[0]) * m + W) / 2, (H - (p[1] * k + V.shift[1]) * m) / 2]; }
const shown = V => ({ tip: Math.max(3, V.tip), peak: F.cur.peak * V.zs });                                      // 지금 화면에 보이는 폭과 높이(칸)
function spotPoint(V, v) {                                                    // 돋보기가 보고 있는 자리. 고르지 않았으면 돋보기에 가장 가까운 가지 끝
  const c = F.cur, z = c.peak * v.zs, tip = Math.max(3, v.tip); if (S.spot) { const [p, q, h] = S.spot; return project(h === undefined ? [p, q, R[8] > 0 ? z : -z] : [p * tip, q * tip, h * z], V); }
  let best = null; for (let k = 0; k < 6; k++) for (const s of c.map.tall ? [1, -1] : [0]) { const a = (k + .5) * Math.PI / 3, q = project([Math.cos(a) * tip, Math.sin(a) * tip, s * z], V), d = Math.hypot(q[0] - G.lx, q[1] - G.ly) - (wire?.k === k * 2 + (s < 0) ? 40 : 0); if (!best || d < best.d) best = { d, q, k: k * 2 + (s < 0) }; } wire = { ...wire, k: best.k }; return best.q;
}
const px = v => Math.max(2, Math.round(v * dpr));
function render(dt, time) {
  const v = seen(), V = view(dt, time, v), tall = F.cur.map.tall, trust = S.scrub !== null ? tall ? 4 : 5 : S.dragging ? tall ? 5 : 7 : S.fast > 1 ? tall ? 7 : 9 : tall ? 9 : 16, k = ease(S.big), ds = 2 * G.lr, moved = still < 1.5, sc = moved ? quality : 1; if (F.fresh) { ice.load(F.cur.map); F.fresh = false; still = 0; } if (S.play && !ended() || S.scrub !== null || F.p !== F.was) still = 0; F.was = F.p;
  const full = [0, 0, canvas.width, canvas.height], ring = [px(G.lx - G.lr), canvas.height - px(G.ly + G.lr), px(ds), px(ds)], hole = [px(G.lx), canvas.height - px(G.ly), G.lr * dpr];
  if (k < 1) { ice.target(Math.round(canvas.width * sc), Math.round(canvas.height * sc)); if (ice.n < 1) ice.add(V, 5); if (moved || ice.n < 220) ice.add(V, moved && dpr < 1.5 && quality > .9 ? 2 : 1, moved ? trust : 1e9); ice.show({}, null, full); }
  const M = { yaw: roam.yaw + (calm ? 0 : 5 * Math.sin(time * .11)), pitch: Math.min(88.5, roam.pitch + (calm ? 0 : 2 * Math.sin(time * .17))), aim: [0, aimed[0] - 13, aimed[1] - 5], fov: 30, wrap: surface.Lx, expo: .92, glow: .06 }, over = ease(clamp((M.pitch - 48) / 34, 0, 1)); M.rad = [mix(1.34, 1.08, over), mix(.92, .70, over)];      // 위에서 볼수록 원자를 조금 작게 그려 육각 고리 사이가 보이게 한다
  if (k === 0) { beads.target(px(ds * 1.3), px(ds * 1.3)); beads.surface(surface); if (S.lost < 1) beads.draw({ ...M, dist: 128, near: [53, 82], fog: [118, 270], hole, most: .02, fade: 1 - S.lost }, ring); }
  else {
    const b = clamp(quality * .95, .5, 1), m = Math.min(W, H), s0 = ds / m, sh = [mix(2 * G.lx / W - 1, 2 * G.x / W - 1, k), mix(1 - 2 * G.ly / H, 1 - 2 * G.y / H, k)]; beads.target(Math.round(canvas.width * b), Math.round(canvas.height * b)); beads.surface(surface);
    const far = mix(128, 150 * roam.dist, k); beads.draw({ ...M, dist: far, near: [far * .41, far * .64], fog: [mix(118, 135 * roam.dist, k), mix(270, 330 * roam.dist, k)], wide: k > .3, scale: mix(s0, 1.12, k), shift: sh, hole: k < 1 ? [mix(G.lx, W / 2, k) * dpr, canvas.height - mix(G.ly, H / 2, k) * dpr, mix(G.lr, Math.hypot(W, H) / 1.8, k) * dpr] : null, most: mix(.02, .013, k) }, full);
    if (k === 1) { ice.target(px(ds), px(ds)); if (ice.n < 1) ice.add({ ...V, shift: [0, 0], wide: cam * 1.22 }, 4); if (moved || ice.n < 160) ice.add({ ...V, shift: [0, 0], wide: cam * 1.22 }, 1, moved ? trust : 1e9); ice.show({ hole }, null, ring); }
  }
  seenBy = V; const q = spotPoint(V, v), l = $('wire').children, dx = G.lx - q[0], dy = G.ly - q[1], d = Math.hypot(dx, dy) || 1; for (const [n, x] of [['cx', q[0]], ['cy', q[1]]]) l[0].setAttribute(n, x.toFixed(1)); for (const [n, x] of [['x1', q[0] + dx / d * 7], ['y1', q[1] + dy / d * 7], ['x2', G.lx - dx / d * (G.lr + 5)], ['y2', G.ly - dy / d * (G.lr + 5)]]) l[1].setAttribute(n, x.toFixed(1)); $('wire').style.opacity = S.big || F.cur.gone || d < G.lr + 14 ? 0 : '';
  return { v, V };
}

// ---------- 글과 막대 ----------
let said = 0, flow = [];
function words(time, v) {
  const [t, e] = S.held || (!S.auto && S.scrub === null && v.n > total() - 2 * batch() - 1) ? [S.t, S.e] : at(Math.max(0, Math.min(Math.floor(v.n), Math.max(0, total() - 1)))); S.at = [t, e]; if (time - said < .14) return; said = time; const c = F.cur, sec = c.sec * (S.scrub !== null && c.n ? clamp(S.scrub / c.n, 0, 1) : 1), [, peak, tip] = record(v.n), wide = 2 * tip * CELL * 1000, long = 2 * peak * CELL * 1000, mm = x => x < .1 ? `${Math.round(x * 1000)} µm` : `${x.toFixed(2)} mm`;
  put('oT', `−${Math.abs(t).toFixed(1)}°`); const h = humidityIce(e, t), off = Math.abs(h - 100), H100 = `${off >= .05 && off < .95 ? h.toFixed(1) : Math.round(h)}%`; put('oH', H100); if (!S.held) for (const [n, x, say] of [[$('iT'), t, `영하 ${Math.abs(t).toFixed(1)}도`], [$('iE'), Math.round(h), H100]]) if (!S.auto || n !== document.activeElement) n.value = x, n.ariaValueText = say;  put('oS', c.gone && S.scrub === null ? '지름 0' : long > wide * 1.2 ? `길이 ${mm(long)}` : `지름 ${mm(wide)}`); put('oW', `실제로는 ${sec < 90 ? `${Math.round(sec)}초` : sec < 5400 ? `${Math.round(sec / 60)}분` : `${Math.floor(sec / 3600 + 1 / 120)}시간 ${Math.round(sec / 60) % 60}분`}`);
  const runs = S.play && !ended(); $('play').classList.toggle('off', !runs); $('play').ariaLabel = runs ? '멈추기' : '이어서 자라기'; $('drift').ariaPressed = S.auto; put('drift', S.auto ? '구름에 맡기는 중' : '구름에 맡기기'); $('iN').max = total(); $('iN').value = Math.round(v.n);
  if (S.big > .5) { const n = surface.count; flow.push([time, n.arrived, n.left]); while (flow.length > 2 && time - flow[0][0] > 6) flow.shift(); const a = flow[0], b = flow.at(-1), s = Math.max(.5, b[0] - a[0]), x = Math.round((b[1] - a[1]) / s), y = Math.round((b[2] - a[2]) / s); const now = `지금 1초에 ${x}개가 붙고 ${y}개가 떠난다.`; put('say', `산호색은 떠도는 물 분자, 푸른색은 얼음에 붙은 분자, 노란빛은 방금 붙거나 떨어진 분자다. 이웃 여럿과 닿으면 남고 홀로 앉으면 곧 떠난다. ${now} 끌어서 위에서 내려다보면 육각형 고리가 보인다.`); put('tell', S.slim ? `산호색은 떠도는 물 분자, 푸른색은 얼음에 붙은 분자다. ${now}` : story(t, e, v.n)); } else { put('say', HOW); put('tell', story(t, e, v.n)); }
  const nm = S.big > .5, unit = nm ? 10 * 3.732 * 1.12 * Math.min(W, H) / 2 / (150 * roam.dist) : G.r * .9 * zoom / cam / (CELL * 1000), nice = [.005, .01, .02, .05, .1, .2, .5, 1, 2].find(x => x * unit > 52) || 2; $('scale').firstElementChild.style.width = nice * unit + 'px'; $('scale').lastElementChild.textContent = nm ? `${nice} nm` : nice < .1 ? `${nice * 1000} µm` : `${nice} mm`;
}
const put = (id, s) => { const n = $(id); if (n.dataset.s !== s) { n.dataset.s = s; (n.id === 'lens' ? n.firstElementChild : n).textContent = s; } };
const INKS = [[255, 205, 150], [214, 214, 235], [140, 196, 255], [158, 150, 255]], tone = t => { const u = across(t) * 3, i = Math.min(2, Math.floor(u)); return `rgb(${INKS[i].map((x, k) => Math.round(mix(x, INKS[i + 1][k], u - i)))})`; };
function strip(v) {
  const c = $('strip'), g = c.getContext('2d'), w = c.width / dpr, h = c.height / dpr, n = Math.max(1000, total() + 40), x = i => 9 + i / n * (w - 18), base = h - 12; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(180,205,255,.22)'; g.fillRect(9, base, w - 18, 1.5);
  const m = total(), step = Math.max(1, Math.floor(n / (w - 18) * 2)); for (let i = 0; i < m; i += step) { const t = F.log[i * 2], e = F.log[i * 2 + 1], y = clamp(e / WET, 0, 1) * (h - 20) + 2; g.globalAlpha = i <= v.n ? .95 : .35; g.fillStyle = tone(t); if (e >= 0) g.fillRect(x(i), base - y, 2.05, y); else g.fillRect(x(i), base + 2, 2.05, 5); } g.globalAlpha = 1;
  const k = x(v.n); g.fillStyle = '#fff'; g.fillRect(k - .75, 2, 1.5, base - 1); g.beginPath(); g.arc(k, base + .5, 6, 0, 7); g.fill();
}

// ---------- 처음: 물방울이 언다 ----------
function opening(dt, time) {
  const I = S.intro; I.time += dt; if (!I.drop.begun && I.time > .9) I.drop.begin(); if (!I.out) for (let i = 0; i < 2; i++) I.drop.step(Math.min(.02, dt * .8)); if (!I.out && I.drop.frozen >= I.drop.n * .995 && (I.hold = (I.hold || 0) + dt) > .9) I.out = .001; if (I.out) I.out += dt / 2.6;
  const u = clamp(I.out || 0, 0, 1), k = Math.exp(u * 5.2), b = clamp(quality * 1.2, .7, dpr > 1 ? 1 : 1.35); beads.target(Math.round(canvas.width * b), Math.round(canvas.height * b));
  if (u > .4 && F.cur) { const z = ease(clamp((u - .4) / .6, 0, 1));      // 멀어져 점이 된 물방울 자리에서 결정이 나타나 커진다
    if (F.fresh) { ice.load(F.cur.map); F.fresh = false; } const V = view(dt, time, seen()); V.wide *= Math.exp((1 - z) * 2.9); const w = ease(clamp((u - .56) / .44, 0, 1)); V.shift = V.shift.map(x => x * w); ice.target(Math.round(canvas.width * quality), Math.round(canvas.height * quality)); ice.add(V, 2, 4); ice.show({}, null, [0, 0, canvas.width, canvas.height]); }
  beads.droplet(I.drop); beads.draw({ yaw: I.time * 3 * (calm ? 0 : 1), pitch: 86, up: [0, 1, 0], dist: 330, aim: [0, 0, 0], fov: Math.atan(.1139 * k) * 360 / Math.PI, fog: [320, 420], focus: 310, blur: 9, most: .008, hole: null, fade: 1 - ease(clamp((u - .42) / .16, 0, 1)), warm: 1 }, [0, 0, canvas.width, canvas.height]);
  put('say', I.out ? '이 육각형이 그대로 커져 눈결정이 된다.' : I.drop.begun && I.drop.frozen > 40 ? '얼기 시작한 자리에서 분자들이 육각형으로 줄을 선다.' : '구름 속, 영하 15도에서도 얼지 않은 물방울이 있다.'); if (u >= 1) begin();
}
function begin() { if (!S.intro) return; S.intro = null; document.body.classList.remove('intro'); $('skip').hidden = true; still = 0; touched = clock(); put('say', HOW); layout(); }

// ---------- 되풀이 ----------
let before = 0; const pace = [];
// 느리면 그리는 해상도를 낮춘다. 픽셀을 절반 넘게 줄여도 빨라지지 않으면 그림 탓이 아니므로(다른 프로그램이 바쁠 때) 되돌리고 한동안 그대로 둔다
function tune(raw, time) {
  pace.push(raw); if (pace.length <= 24) return; pace.shift(); if ((slow -= raw) >= 0) return; const l = [...pace].sort((a, b) => a - b), mean = l.reduce((a, b) => a + b) / l.length, least = dpr > 1 ? .34 : .45;
  if (l[12] > .0182 || l[20] > .0215) {
    if (time < (tune.hold || 0) && mean < tune.at * 1.3) return; const c = tune.cut ??= { q: quality, mean, n: 0 };
    if (c.n >= 4 && mean > c.mean * .9) { quality = c.q; tune.at = mean; tune.hold = time + (tune.wait = Math.min(240, (tune.wait || 15) * 2)); tune.cut = null; slow = 1; }
    else { quality = Math.max(least, quality * .9); c.n++; slow = .45; tune.top = quality * 1.04; tune.rest = time + 20; }
  } else { tune.cut = null; if (l[20] < .0178 && quality < (time > (tune.rest || 0) ? 1 : tune.top || 1)) { quality = Math.min(1, quality * 1.05); slow = .7; } }
}
function frame(ms) {
  requestAnimationFrame(frame); const time = ms / 1000, raw = Math.max(.001, time - before), dt = Math.min(.05, raw); before = time; if (!F.cur && !S.intro) return;
  tune(raw, time);
  if (S.intro) return opening(dt, time);
  advance(dt); const bare = !!F.cur.gone && S.scrub === null; if (bare && S.want) swap(); S.lost = clamp((S.lost || 0) + (bare ? dt : -dt) / .7, 0, 1); $('lens').classList.toggle('none', bare && !S.want); S.big = clamp(S.big + Math.sign(S.want - S.big) * dt / (calm ? .01 : .85), 0, 1); still += dt;
  const c = F.cur, rel = c.vap == null ? 1 : c.vap < 0 ? .45 : clamp(c.vap / Math.max(1e-6, c.best), 0, 1); const [t, e] = S.at || [S.t, S.e]; local += ((e > 0 ? e * rel : e) - local) * (1 - Math.exp(-dt * 5)); surface.set(t, local); if (S.play || S.scrub !== null || ended()) surface.step(Math.min(dt, .034)); aimed[0] += (surface.edgeY - aimed[0]) * (1 - Math.exp(-dt * 3)); aimed[1] += (surface.edgeZ - aimed[1]) * (1 - Math.exp(-dt * 3));
  const { v } = render(dt, time); words(time, v); strip(v); chart.draw({ t: S.at?.[0] ?? S.t, e: S.at?.[1] ?? S.e, trail: F.log.slice(Math.max(0, Math.round(v.n) * 2 - 640), Math.round(v.n) * 2), held: S.held, time });
  if (S.auto && (c.full || c.gone) && S.scrub === null && time - touched > 16 && (c.idle = (c.idle || 0) + dt) > 14) start(S.seed + 1);
}
// 지도에 놓일 작은 결정들. 같은 계산으로 끝까지 키워 만들 때 한 장에 그려 둔 것(tools/minis.mjs)을 자리마다 나누고, 밝기를 투명도로 바꿔 어두운 바탕에 얹는다
async function minis() {
  const all = new Image(); all.src = sheet; await all.decode(); const s = all.width / 7, now = clock();
  for (const [i, [t, e]] of PLACES.entries()) { const img = document.createElement('canvas'); img.width = img.height = s; const q = img.getContext('2d', { willReadFrequently: true }); q.drawImage(all, -(i % 7) * s, -Math.floor(i / 7) * s); const d = q.getImageData(0, 0, s, s), D = d.data; for (let k = 0; k < D.length; k += 4) { const a = Math.max(D[k], D[k + 1], D[k + 2], 1); for (let j = 0; j < 3; j++) D[k + j] = D[k + j] * 255 / a; D[k + 3] = clamp((a - 5) * 1.03, 0, 255); } q.putImageData(d, 0, 0); chart.minis.set(`${t},${e}`, { t, e, img, born: now + i * .03 }); }
}

// ---------- 손 ----------
function hands() {
  const plot = $('plot'), touch = e => { const b = plot.getBoundingClientRect(); set(...chart.pick(e.clientX - b.left, e.clientY - b.top), true); };
  plot.addEventListener('pointerdown', e => { plot.setPointerCapture(e.pointerId); touch(e); }); plot.addEventListener('pointermove', e => S.held && touch(e)); for (const k of ['pointerup', 'pointercancel']) plot.addEventListener(k, () => S.held = false);
  // 숫자: 옆의 단추를 누르거나, 위아래로 끌거나, 휠을 굴려 조금씩 바꾼다
  for (const [n, p] of [...$('read').children].entries()) {
    let sum = 0, y = null; const step = k => { for (let i = Math.abs(k); i > 0; i--) n ? damp(Math.sign(k)) : heat(here()[0] + Math.sign(k) * .5); }, roll = (d, unit) => { sum += d; const k = Math.trunc(sum / unit); sum -= k * unit; step(-k); };
    p.addEventListener('wheel', e => { e.preventDefault(); roll(e.deltaY, 40); }, { passive: false }); for (const [i, b] of [...p.querySelectorAll('button')].entries()) b.onclick = () => step(i ? -1 : 1);
    p.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; p.setPointerCapture(e.pointerId); y = e.clientY; sum = 0; }); p.addEventListener('pointermove', e => { if (y === null) return; roll(e.clientY - y, 7); y = e.clientY; }); for (const k of ['pointerup', 'pointercancel']) p.addEventListener(k, () => y = null);
  }
  const track = $('track'), pull = (e, end) => { const b = track.getBoundingClientRect(), n = Math.max(1000, total() + 40); scrub((e.clientX - b.left - 9) / (b.width - 18) * n, end); };
  track.addEventListener('pointerdown', e => { track.setPointerCapture(e.pointerId); S.dragging = 'track'; S.play = false; pull(e); }); track.addEventListener('pointermove', e => S.dragging === 'track' && pull(e)); for (const k of ['pointerup', 'pointercancel']) track.addEventListener(k, e => { if (S.dragging !== 'track') return; S.dragging = null; pull(e, true); });
  const fingers = new Map(); let far = 0, gone = 0;
  canvas.addEventListener('pointerdown', e => { if (S.intro) return begin(); canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); gone = 0; S.dragging = 'turn'; });
  canvas.addEventListener('pointermove', e => { const p = fingers.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; fingers.set(e.pointerId, [e.clientX, e.clientY]); gone += Math.hypot(dx, dy); touched = clock();
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (far) closer(d / far); far = d; return; } if (gone < 5) return; if (S.want) { roam.yaw -= dx * .25; roam.pitch = clamp(roam.pitch + dy * .2, 8, 88); } else spin(dx * .35, dy * .35); });
  for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, e => { if (!fingers.delete(e.pointerId)) return; far = 0; if (!fingers.size) S.dragging = null; if (k === 'pointerup' && gone < 5 && !S.want) choose(e.clientX, e.clientY); });
  const closer = k => { if (S.want) roam.dist = clamp(roam.dist / k, .45, 1.5); else zoom = clamp(zoom * k, .6, 9); still = 0; }; canvas.addEventListener('wheel', e => { e.preventDefault(); closer(Math.exp(-e.deltaY * .0016)); }, { passive: false }); canvas.addEventListener('dblclick', home);
  $('lens').onclick = swap; $('play').onclick = play; $('fresh').onclick = () => { touched = clock(); start(1 + Math.floor(Math.random() * 1e6)); }; $('drift').onclick = drift; $('rate').onclick = () => { S.fast = S.fast > 1 ? 1 : 3; $('rate').ariaPressed = S.fast > 1; }; $('ask').onclick = () => { const d = $('about'); d.showModal(); d.focus({ preventScroll: true }); d.scrollTop = 0; }; $('about').onclick = e => { if (e.target === $('about')) e.target.close(); }; $('skip').onclick = begin;
  $('iT').oninput = e => heat(+e.target.value); $('iE').oninput = e => { const [t] = here(); set(t, excessOf(+e.target.value, t)); }; $('iN').oninput = e => { S.play = false; scrub(+e.target.value, true); };
  addEventListener('keydown', e => {
    if ($('about').open || e.metaKey || e.ctrlKey || e.altKey) return; if (S.intro) { if (e.key !== 'Tab') { e.preventDefault(); begin(); } return; } const [t] = here(), b = e.target.matches?.('button') && (e.key === ' ' || e.key === 'Enter'), onT = e.target.id === 'iT', onH = e.target.id === 'iE', warm = [heat, t + .5], cold = [heat, t - .5], wet = [damp, 1], dry = [damp, -1], move = { ArrowLeft: onH ? dry : warm, ArrowRight: onH ? wet : cold, ArrowUp: onT ? warm : wet, ArrowDown: onT ? cold : dry }[e.key];      // 좌우는 온도(지도에서 표시가 움직이는 쪽), 위아래는 습도. 막대 하나에 있을 때는 네 방향이 모두 그 값만 바꾼다
    if (b || e.target === $('iN')) return; if (move) { e.preventDefault(); return move[0](move[1]); }
    const key = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : /^Key/.test(e.code) ? e.code[3].toLowerCase() : e.key;      // 한글 자판에서도 글쇠의 자리로 알아듣는다
    const f = { ' ': play, n: $('fresh').onclick, m: swap, c: drift, f: $('rate').onclick, 0: home, ',': () => { S.play = false; scrub((S.scrub ?? F.cur.n) - 30, true); }, '.': () => { S.play = false; scrub((S.scrub ?? F.cur.n) + 30, true); }, Escape: S.want ? swap : null }[key]; if (f) { e.preventDefault(); f(); }
  });
  let r = 0; addEventListener('resize', () => { cancelAnimationFrame(r); r = requestAnimationFrame(layout); });
}
function play() { touched = clock(); if (ended()) { S.play = true; go(0, true); } else S.play = !S.play; }
function swap() { touched = clock(); S.want = 1 - S.want; document.body.classList.toggle('deep', !!S.want); flow = []; $('lens').ariaLabel = S.want ? '결정 화면으로 돌아가기' : '분자 화면으로 바꾸기'; put('lens', S.want ? '결정으로 돌아가기' : '여기의 분자 보기'); }
function home() { U = [1, 0, 0, 0, 1, 0, 0, 0, 1]; zoom = 1; roam = { yaw: 24, pitch: 33, dist: 1 }; S.spot = null; still = 0; }
// 화면의 점에서 나간 눈길이 결정을 감싼 육각기둥에 처음 닿는 자리를 고른다. 손끝만큼(14px)은 빗나가도 받아 준다
function choose(x, y) {
  const V = seenBy, c = shown(V), [sx, sy] = shiftOf(x, y), D = V.wide * 5, back = p => [0, 1, 2].map(i => R[i * 3] * p[0] + R[i * 3 + 1] * p[1] + R[i * 3 + 2] * p[2]), o = back([0, 0, D]), d = back([(sx - V.shift[0]) * V.wide, (sy - V.shift[1]) * V.wide, -D]);
  const pad = 28 / Math.min(W, H) * V.wide, slabs = [0, 1, 2].map(k => [Math.cos(k * Math.PI / 3), Math.sin(k * Math.PI / 3), 0, c.tip * .8660254 + pad]).concat([[0, 0, 1, c.peak + pad]]); let near = -1e9, far = 1e9, side = 0;
  for (const [i, [a, b, e, half]] of slabs.entries()) { const p = o[0] * a + o[1] * b + o[2] * e, q = (d[0] * a + d[1] * b + d[2] * e) || 1e-9, t0 = Math.min((-half - p) / q, (half - p) / q), t1 = Math.max((-half - p) / q, (half - p) / q); if (t0 > near) near = t0, side = i; far = Math.min(far, t1); }
  const [p, q, h] = o.map((v, i) => v + d[i] * near), in6 = c.tip * .8660254 / (c.tip * .8660254 + pad);
  S.spot = near > far ? null : side < 3 && c.peak > c.tip * .5 ? [p / c.tip * in6, q / c.tip * in6, clamp(h / c.peak, -1, 1)] : [p, q];
  still = 0; call('spot', { spot: lattice(place()) }).then(r => { if (F.cur) { F.cur.vap = r.vap; F.cur.best = r.best; } }, fail);
}

// ---------- 시작 ----------
async function boot() {
  chart = new Chart($('map')); try { ice = new Ice(canvas); beads = new Beads(ice.g); } catch (e) { console.error(e); $('sorry').hidden = false; $('sorry').textContent = '지금 브라우저의 그래픽 기능(WebGL2)이 꺼져 있어 그림을 그릴 수 없다. 브라우저를 완전히 종료했다가 다시 켜 주세요. 그래도 안 되면 다른 브라우저에서 열어 주세요.'; return; }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); $('sorry').hidden = false; $('sorry').textContent = '그래픽이 잠시 끊겼다. 새로고침하면 다시 시작한다.'; });
  call = engine(source); surface = new Surface({ seed: 4 }); for (let i = 0; i < 240; i++) surface.step(1 / 60); put('lens', '여기의 분자 보기'); layout(); hands();
  const quick = /now/.test(location.hash) || calm; if (!quick) { S.intro = { time: 0, drop: new Droplet({ radius: 21, seed: 5 }) }; $('skip').hidden = false; } else { document.body.classList.remove('intro'); put('say', HOW); layout(); } start(1).catch(fail); requestAnimationFrame(frame); document.fonts?.ready.then(layout);
  minis().catch(e => console.warn(e));
}
window.snow = { S, F, set, get surface() { return surface; }, get quality() { return quality; }, set quality(q) { quality = q; slow = 4; }, get chart() { return chart; }, get G() { return G; }, get cam() { return cam; }, project: P => seenBy && project(P, seenBy), get corners() { if (!F.cur || !seenBy) return null; const c = shown(seenBy); return [1, -1].flatMap(s => [0, 1, 2, 3, 4, 5].map(k => project([Math.cos((k + .5) * Math.PI / 3) * c.tip, Math.sin((k + .5) * Math.PI / 3) * c.tip, s * c.peak], seenBy))); }, get samples() { return ice.n; }, get still() { return still; } };
boot();
