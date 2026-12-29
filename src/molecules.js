// 물 분자를 하나씩 다루는 계산. 길이는 Å(0.1 nm), 시간은 화면의 초.
// 얼음(Ih) 격자: 육각 고리가 물결치듯 이어진 두 겹(이중층)이 c축으로 쌓인다. 분자마다 이웃이 넷이고 수소 둘은 그중 두 방향을 향한다.
import { iceGrams, sigmaOf, habit, K } from './climate.js';

export const LA = 4.519, LC = 7.357, HALF = LC / 2, UP = 0.0622 * LC;      // 격자 상수(약 -15°C, Röttger 1994), 이중층 간격, 이중층 안의 높이차 절반
const ROW = LA * Math.sqrt(3) / 2, TAU = Math.PI * 2;
export const OH = 0.98;                                                     // 산소-수소 거리

export function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());

// ---------- 회전 ----------
export function frameToQuat(b, h, out, o) {                                 // 이등분선 b, 수소를 잇는 방향 h → 사원수
  const n = [b[1] * h[2] - b[2] * h[1], b[2] * h[0] - b[0] * h[2], b[0] * h[1] - b[1] * h[0]];
  const m = [h[0], n[0], b[0], h[1], n[1], b[1], h[2], n[2], b[2]], t = m[0] + m[4] + m[8];
  let x, y, z, w, s;
  if (t > 0) { s = Math.sqrt(t + 1) * 2; w = s / 4; x = (m[7] - m[5]) / s; y = (m[2] - m[6]) / s; z = (m[3] - m[1]) / s; }
  else if (m[0] > m[4] && m[0] > m[8]) { s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; w = (m[7] - m[5]) / s; x = s / 4; y = (m[1] + m[3]) / s; z = (m[2] + m[6]) / s; }
  else if (m[4] > m[8]) { s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; w = (m[2] - m[6]) / s; x = (m[1] + m[3]) / s; y = s / 4; z = (m[5] + m[7]) / s; }
  else { s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; w = (m[3] - m[1]) / s; x = (m[2] + m[6]) / s; y = (m[5] + m[7]) / s; z = s / 4; }
  out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = w;
}
function slerp(a, ai, b, bi, u, out, o) {
  let d = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3];
  const s = d < 0 ? -1 : 1; let l = 0;
  for (let i = 0; i < 4; i++) { const v = a[ai + i] * (1 - u) + s * b[bi + i] * u; out[o + i] = v; l += v * v; }
  l = 1 / Math.sqrt(l); for (let i = 0; i < 4; i++) out[o + i] *= l;
}
function randomQuat(r, out, o) { let l = 0; for (let i = 0; i < 4; i++) { out[o + i] = gauss(r); l += out[o + i] ** 2; } l = 1 / Math.sqrt(l); for (let i = 0; i < 4; i++) out[o + i] *= l; }

// ---------- 격자 ----------
// 자리 (u, v, l, s): l 은 이중층, s 는 두 종류의 자리. 이웃 0-2 는 같은 이중층, 3 은 위나 아래 층
export const isUp = (l, s) => ((l & 1) === 0) === (s === 0);
const NEAR = [[[0, 0], [-1, 0], [0, -1]], [[0, 0], [1, 0], [0, 1]]];
const sx = (u, v, s) => LA * (u + v / 2 + (s ? .5 : 0)), sy = (v, s) => ROW * (v + (s ? 1 / 3 : 0)), sz = (l, s) => HALF * l + (isUp(l, s) ? UP : -UP);

// 수소가 향하는 방향. 산소마다 둘을 내주고 둘을 받는 규칙(버널-파울러)을 지키면서 무질서한 배열을 만든다.
const PU = 12, PV = 12, PL = 4;
export function protons(seed = 7) {
  const r = random(seed), N = PU * PV * PL * 2, give = new Uint8Array(N * 4), mod = (a, n) => ((a % n) + n) % n;
  const id = (u, v, l, s) => ((mod(l, PL) * PV + mod(v, PV)) * PU + mod(u, PU)) * 2 + s;
  const nb = new Int32Array(N * 4), back = new Uint8Array(N * 4);
  for (let l = 0; l < PL; l++) for (let v = 0; v < PV; v++) for (let u = 0; u < PU; u++) for (let s = 0; s < 2; s++) {
    const i = id(u, v, l, s);
    for (let k = 0; k < 3; k++) { nb[i * 4 + k] = id(u + NEAR[s][k][0], v + NEAR[s][k][1], l, 1 - s); back[i * 4 + k] = k; }
    nb[i * 4 + 3] = id(u, v, l + (isUp(l, s) ? 1 : -1), s); back[i * 4 + 3] = 3;
    // 질서 있는 시작 배열: 세로 결합은 아래 분자가 내주고, 가로 결합은 위쪽 분자가 하나만 내준다
    const up = isUp(l, s); give[i * 4 + 3] = up ? 1 : 0; for (let k = 0; k < 3; k++) give[i * 4 + k] = up ? (k === 0 ? 1 : 0) : (k === 0 ? 0 : 1);
  }
  const seen = new Int32Array(N).fill(-1);                                   // 내주는 결합을 따라가다 되돌아온 고리를 통째로 뒤집는다
  for (let n = 0; n < N * 6; n++) {
    const path = [], hop = []; let i = Math.floor(r() * N);
    seen.fill(-1);
    while (seen[i] < 0) { seen[i] = path.length; path.push(i); const o = []; for (let k = 0; k < 4; k++) if (give[i * 4 + k]) o.push(k); const k = o[Math.floor(r() * 2)]; hop.push(k); i = nb[i * 4 + k]; }
    for (let q = seen[i]; q < path.length; q++) { const a = path[q], k = hop[q], b = nb[a * 4 + k]; give[a * 4 + k] = 0; give[b * 4 + back[a * 4 + k]] = 1; }
  }
  return { give, id };
}
const ORDER = protons();
export function bond(l, s, k, out = [0, 0, 0]) {                             // 이웃 k 로 향하는 단위 벡터
  if (k === 3) { out[0] = out[1] = 0; out[2] = isUp(l, s) ? 1 : -1; return out; }
  const [du, dv] = NEAR[s][k], dx = LA * (du + dv / 2 + (s ? -.5 : .5)), dy = ROW * (dv + (s ? -1 / 3 : 1 / 3)), dz = isUp(l, s) ? -2 * UP : 2 * UP, m = Math.hypot(dx, dy, dz);
  out[0] = dx / m; out[1] = dy / m; out[2] = dz / m; return out;
}
function pose(u, v, l, s, out, o) {                                          // 그 자리에 놓인 분자의 방향
  const i = ORDER.id(u, v, l, s), g = []; for (let k = 0; k < 4; k++) if (ORDER.give[i * 4 + k]) g.push(bond(l, s, k));
  const [p, q] = g, b = [p[0] + q[0], p[1] + q[1], p[2] + q[2]], h = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], bl = Math.hypot(...b), hl = Math.hypot(...h);
  frameToQuat(b.map(x => x / bl), h.map(x => x / hl), out, o);
}

// 온도와 습도에서 분자 화면의 빠르기를 정한다
export const GAS_AT_15 = 340, SPEED = 400, GAIN = 4, PHI = 2.3, TRY = 240, CELL = LA * LA * Math.sqrt(3) / 2 * HALF / 2;                     // -15°C 포화일 때 상자 안 수증기 분자 수, 분자의 화면 속도(Å/초), 과포화를 몇 배로 키워 보여 주나, 결합 하나의 세기(kT), 표면 가까이의 분자가 1초에 몇 번 붙을 자리를 살피나, 분자 하나가 얼음에서 차지하는 부피(Å³)
export function rates(t, excess) {
  // 두 면이 자라는 빠르기의 비는 결정 전체의 버릇(climate.js)에서 온다. 느린 면은 닿은 분자가 붙는 확률이 낮고, 떨어지는 확률도 같은 비율로 낮다(그래야 포화에서 균형이 맞는다)
  const vapor = iceGrams(t) / iceGrams(-15), lean = 10 ** (habit(t, Math.max(.05, Math.abs(excess))).lg * 1.1);
  return { sigma: sigmaOf(excess, t), phi: PHI, top: Math.max(.03, Math.min(1, lean)), side: Math.max(.03, Math.min(1, 1 / lean)), vapor, hop: 9 * Math.sqrt(vapor), speed: SPEED * Math.sqrt(K(t) / K(-15)) };
}

// ---------- 결정의 모서리: 윗면(z)과 옆면(y)이 만나는 곳 ----------
export class Surface {
  constructor({ nu = 36, rows = 20, layers = 11, spareRows = 9, spareLayers = 8, air = 62, seed = 1 } = {}) {
    Object.assign(this, { nu, nv: rows + spareRows, nl: layers + spareLayers, rows, layers, air });
    this.r = random(seed); this.Lx = nu * LA; this.N = nu * this.nv * this.nl * 2; this.cap = this.N + 4000;
    this.y0 = -ROW * (rows - 1 / 3); this.z0 = -HALF * (layers - .5);         // 처음 옆면과 윗면이 원점에 오게
    this.wideY = air - this.y0; this.wideZ = air - this.z0; this.volume = this.Lx * (this.wideY * this.wideZ - this.y0 * this.z0);   // 상자의 두 변(얼음이 자라면 상자째 따라간다)과 수증기가 있는 공간
    this.occ = new Int32Array(this.N).fill(-1); this.nh = new Uint8Array(this.N); this.nz = new Uint8Array(this.N);
    this.nb = new Int32Array(this.N * 4); this.seen = new Int32Array(this.N); this.look = 0;
    const c = this.cap; this.pos = new Float32Array(c * 3); this.quat = new Float32Array(c * 4); this.vel = new Float32Array(c * 3); this.spin = new Float32Array(c * 3);
    this.site = new Int32Array(c).fill(-1); this.kind = new Uint8Array(c);    // 0 빈 칸 1 수증기 2 붙은 분자
    this.a0 = new Float32Array(c * 3); this.q0 = new Float32Array(c * 4); this.anim = new Float32Array(c).fill(1); this.heat = new Float32Array(c); this.fade = new Float32Array(c).fill(1); this.clear = new Uint8Array(c);
    this.free = []; for (let i = c - 1; i >= 0; i--) this.free.push(i);
    this.gas = []; this.face = []; this.inFace = new Int32Array(c).fill(-1); this.moving = new Set();
    this.count = { arrived: 0, left: 0, hops: 0, entered: 0, escaped: 0, bounced: 0, dropped: 0, top: 0, side: 0, start: 0 }; this.time = 0; this.shiftV = 0; this.shiftL = 0;
    this.tq = new Float32Array(4);
    for (let l = 0; l < this.nl; l++) for (let v = 0; v < this.nv; v++) for (let u = 0; u < nu; u++) for (let s = 0; s < 2; s++) {
      const i = this.id(u, v, l, s);
      for (let k = 0; k < 3; k++) { const y = v + NEAR[s][k][1]; this.nb[i * 4 + k] = y < 0 ? -2 : y >= this.nv ? -1 : this.id((u + NEAR[s][k][0] + nu) % nu, y, l, 1 - s); }
      const z = l + (isUp(l, s) ? 1 : -1); this.nb[i * 4 + 3] = z < 0 ? -2 : z >= this.nl ? -1 : this.id(u, v, z, s);
    }
    for (let l = 0; l < layers; l++) for (let v = 0; v < rows; v++) for (let u = 0; u < nu; u++) for (let s = 0; s < 2; s++) this.put(this.take(), this.id(u, v, l, s), 0);
    this.count.start = this.solid; this.set(-15, .2);
    this.advance(); for (let i = 0; i < this.want(); i++) this.enter(true);
  }
  id(u, v, l, s) { return ((l * this.nv + v) * this.nu + u) * 2 + s; }
  coords(i) { const s = i & 1, j = i >> 1; return [j % this.nu, Math.floor(j / this.nu) % this.nv, Math.floor(j / this.nu / this.nv), s]; }
  where(i, out, o) {
    const s = i & 1, j = i >> 1, u = j % this.nu, r = (j - u) / this.nu, v = r % this.nv, l = (r - v) / this.nv, L = this.Lx;
    let x = (this.x0 + sx(u, v, s)) % L; if (x > L / 2) x -= L; out[o] = x; out[o + 1] = this.y0 + sy(v, s); out[o + 2] = this.z0 + sz(l, s);
  }
  get solid() { let n = 0; for (let i = 0; i < this.N; i++) n += this.occ[i] >= 0; return n; }
  set(t, excess) { this.env = rates(t, excess); this.t = t; }
  want() { return Math.round(GAS_AT_15 * this.env.vapor * Math.max(.15, 1 + GAIN * this.env.sigma)); }          // 상자에 있어야 할 수증기 분자 수
  thrown(m) { const { r, vel } = this, s = this.env.speed / 1.6; for (let k = 0; k < 3; k++) vel[m * 3 + k] = gauss(r) * s; }
  take() { const m = this.free.pop(); this.fade[m] = 1; return m; }
  // 자리가 바뀌면 이웃의 결합 수를 고친다
  link(i, d) { for (let k = 0; k < 4; k++) { const n = this.nb[i * 4 + k]; if (n < 0) continue; if (k < 3) this.nh[n] += d; else this.nz[n] += d; const m = this.occ[n]; if (m >= 0) this.sort(m); } }
  bonds(i) { let n = this.nh[i] + this.nz[i]; for (let k = 0; k < 4; k++) if (this.nb[i * 4 + k] === -2) n++; return n; }   // 상자 뒤쪽은 얼음이 이어진 것으로 센다
  sort(m) {                                                                  // 결합이 모자란 분자만 움직일 후보
    const i = this.site[m], on = i >= 0 && this.bonds(i) < 4, at = this.inFace[m];
    if (on && at < 0) { this.inFace[m] = this.face.length; this.face.push(m); }
    else if (!on && at >= 0) { const z = this.face.pop(); if (z !== m) { this.face[at] = z; this.inFace[z] = at; } this.inFace[m] = -1; }
  }
  put(m, i, move, same) {                                                    // same: 떼었다가 제자리에 되돌린다(미끄러지던 중이면 그대로 이어 간다)
    this.kind[m] = 2; this.site[m] = i; this.occ[i] = m; this.link(i, 1); this.sort(m); if (same) return;
    { const w = ((i >> 1) - (i >> 1) % this.nu) / this.nu, y = this.y0 + ROW * (w % this.nv + 1 / 3), z = this.z0 + HALF * Math.floor(w / this.nv) + UP; if (y > this.farY) this.farY = y; if (z > this.farZ) this.farZ = z; }
    if (!move) { this.where(i, this.pos, m * 3); const [u, v, l, s] = this.coords(i); pose(u, v + this.shiftV, l + this.shiftL, s, this.quat, m * 4); this.anim[m] = 1; return; }
    for (let k = 0; k < 3; k++) this.a0[m * 3 + k] = this.pos[m * 3 + k]; for (let k = 0; k < 4; k++) this.q0[m * 4 + k] = this.quat[m * 4 + k];
    this.anim[m] = 0; this.moving.add(m);
  }
  lift(m) { const i = this.site[m]; this.occ[i] = -1; this.site[m] = -1; this.link(i, -1); this.sort(m); return i; }
  // 상자 둘레의 네 면에서 바깥 공기의 분자가 들어온다. 면을 지나는 분자의 속도 분포를 그대로 써야 상자 안의 밀도가 고르다
  enter(anywhere) {
    if (!this.free.length) return; const { r, pos: p, y0, z0 } = this, a = this.wideY, b = this.wideZ, m = this.take(), o = m * 3;
    p[o] = (r() - .5) * this.Lx; this.thrown(m);
    if (anywhere) { do { p[o + 1] = y0 + r() * a; p[o + 2] = z0 + r() * b; } while (p[o + 1] < this.edgeY + 3 && p[o + 2] < this.edgeZ + 3); }
    else {
      const q = r() * 2 * (a + b), k = q < a || (q >= a + b && q < 2 * a + b) ? 2 : 1, far = q < a + b, w = this.env.speed / 1.6 * Math.sqrt(-2 * Math.log(1 - r()));
      p[o + 3 - k] = k === 2 ? y0 + r() * a : z0 + r() * b; p[o + k] = (k === 2 ? z0 : y0) + (far ? (k === 2 ? b : a) - .01 : .01); this.vel[o + k] = far ? -w : w;
      if (this.near(p[o + 1], p[o + 2])) { const c = this.cell(p[o], p[o + 1], p[o + 2]); if (c === -2 || (c >= 0 && this.occ[c] >= 0)) { this.free.push(m); return; } }   // 그 자리가 얼음이면 들어올 수 없다
      this.count.entered++;
    }
    this.kind[m] = 1; this.gas.push(m); this.heat[m] = 0; this.clear[m] = 0; this.fade[m] = anywhere ? 1 : 0; randomQuat(r, this.quat, m * 4); for (let k = 0; k < 3; k++) this.spin[o + k] = gauss(r) * 3;
  }
  near(y, z) { return y < this.farY + 6 && z < this.farZ + 6; }                // 얼음과 얼음에 닿는 빈자리의 공간이 모두 들어가는 범위
  // 그 점이 들어 있는 격자 자리(가장 가까운 자리). 어느 자리든 차지하는 공간의 크기가 같다. 상자의 뒤쪽 밖은 -2, 앞쪽 밖은 -1
  cell(x, y, z) {
    y -= this.y0; z -= this.z0; const X = (x - this.x0) / LA, v0 = Math.floor(y / ROW), l0 = Math.floor(z / HALF); let best = 1e9, U = 0, V = 0, L = 0, S = 0;
    for (let s = 0; s < 2; s++) for (let v = v0 - 1; v <= v0 + 1; v++) {
      const h = X - v / 2 - s / 2, u = Math.round(h), dx = (h - u) * LA, dy = y - sy(v, s), q = dx * dx + dy * dy; if (q >= best) continue;
      for (let l = l0; l <= l0 + 1; l++) { const dz = z - sz(l, s), d = q + dz * dz; if (d < best) { best = d; U = u; V = v; L = l; S = s; } }
    }
    return V < 0 || L < 0 ? -2 : V >= this.nv || L >= this.nl ? -1 : this.id(((U % this.nu) + this.nu) % this.nu, V, L, S);
  }
  // 상자 뒤쪽으로 끊긴 결합은 반만 센다. 그래야 상자의 벽이 얼음을 끌어당기지도 밀어내지도 않는다
  energy(i) { let n = this.nh[i] + this.nz[i]; for (let k = 0; k < 4; k++) if (this.nb[i * 4 + k] === -2) n += .5; return PHI * n; }
  // 이 자리가 윗면 쪽이면 윗면의, 옆면 쪽이면 옆면의 붙기 쉬운 정도
  onTop(i) { const s = i & 1, j = i >> 1, w = (j - j % this.nu) / this.nu, v = w % this.nv, l = (w - v) / this.nv; return this.z0 + sz(l, s) - this.edgeZ > this.y0 + sy(v, s) - this.edgeY; }
  ease(i) { return this.onTop(i) ? this.env.top : this.env.side; }
  // 붙는 일과 떠나는 일은 서로 거꾸로다. 떠도는 분자가 얼음에 닿은 빈자리의 공간에 들어서면 정해진 확률로 붙고, 떠나는 분자는 그 자리의 공간 어딘가에서 아무 방향으로나 날아오른다.
  // 떠나는 빠르기는 습도 100%의 수증기 속에서 이웃 둘과 닿은 자리(결합 넷의 절반)에 붙는 수와 떠나는 수가 같도록 정해진다. 그래서 온도가 몇 도든 100%에서는 어느 면도 자라거나 줄지 않는다
  step(dt) {
    const { r, env, pos, vel, count, occ, nh, nz } = this, L = this.Lx, Y = this.y0 + this.wideY, Z = this.z0 + this.wideZ; this.time += dt; this.shed(dt / 2, 2);
    const n = dt * TRY, times = Math.max(1, Math.round(n)), odds = Math.min(1, n / times), h = dt / times;
    for (let g = 0; g < this.gas.length; g++) {                                // 수증기: 곧게 날다가 가끔 공기 분자와 부딪혀 방향이 바뀐다
      const m = this.gas[g], o = m * 3; let gone = false; if (this.clear[m] === 2) { this.clear[m] = 0; continue; }
      if (this.fade[m] < 1) this.fade[m] = Math.min(1, this.fade[m] + dt * 4);
      this.turn(m, dt);
      const y1 = pos[o + 1] + vel[o + 1] * dt, z1 = pos[o + 2] + vel[o + 2] * dt, by = !this.clear[m] && this.near(Math.min(y1, pos[o + 1]), Math.min(z1, pos[o + 2]));
      if (!by) { pos[o] += vel[o] * dt; pos[o + 1] = y1; pos[o + 2] = z1; if (this.clear[m] && !this.near(y1, z1)) this.clear[m] = 0; }
      else {
        let hit = 0;
        for (let q = 0; q < times; q++) {
          const x = pos[o] + vel[o] * h, y = pos[o + 1] + vel[o + 1] * h, z = pos[o + 2] + vel[o + 2] * h, c = y >= this.y0 && z >= this.z0 && this.near(y, z) ? this.cell(x, y, z) : -1;
          if (c === -2 || (c >= 0 && occ[c] >= 0)) { for (let k = 0; k < 3; k++) vel[o + k] = -vel[o + k]; hit++; count.bounced++; continue; }                     // 얼음에 부딪히면 튕겨 나온다
          pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
          if (c >= 0 && nh[c] + nz[c] > 0 && r() < this.ease(c) * odds) { count.arrived++; this.heat[m] = 1; this.put(m, c, true); gone = true; break; }
        }
        if (hit === times && times > 1) { const c = this.cell(pos[o], pos[o + 1], pos[o + 2]), b = [0, 0, 1]; if (c >= 0) this.outward(c, b); for (let k = 0; k < 3; k++) vel[o + k] = b[k] * env.speed; this.clear[m] = 1; }   // 있던 자리를 다른 분자가 차지했으면 밀려난다
      }
      if (gone) { this.gas[g--] = this.gas.at(-1); this.gas.pop(); continue; }
      if (r() < dt * .7) this.thrown(m);
      if (pos[o] > L / 2) pos[o] -= L; else if (pos[o] < -L / 2) pos[o] += L;
      if (pos[o + 1] > Y || pos[o + 2] > Z || pos[o + 1] < this.y0 || pos[o + 2] < this.z0) { count.escaped++; this.kind[m] = 0; this.free.push(m); this.gas[g--] = this.gas.at(-1); this.gas.pop(); }
    }
    const flow = this.want() / this.volume * env.speed / 1.6 * .39894 * L * 2 * (this.wideY + this.wideZ) * dt; for (let i = Math.floor(flow) + (r() < flow % 1 ? 1 : 0); i > 0; i--) this.enter(false);
    this.shed(dt / 2);
    for (const m of this.moving) {
      const u = this.anim[m] = Math.min(1, this.anim[m] + dt / .16), k = u * u * (3 - 2 * u), o = m * 3, i = this.site[m];
      if (i < 0) { this.moving.delete(m); continue; }
      this.where(i, this.tq, 0); let dx = this.tq[0] - this.a0[o]; if (dx > L / 2) dx -= L; else if (dx < -L / 2) dx += L;
      if (this.fade[m] < k) this.fade[m] = k; pos[o] = this.a0[o] + dx * k; pos[o + 1] = this.a0[o + 1] + (this.tq[1] - this.a0[o + 1]) * k; pos[o + 2] = this.a0[o + 2] + (this.tq[2] - this.a0[o + 2]) * k;
      const [uu, v, l, s] = this.coords(i); pose(uu, v + this.shiftV, l + this.shiftL, s, this.tq, 0); slerp(this.q0, m * 4, this.tq, 0, k, this.quat, m * 4);
      if (u >= 1) { this.moving.delete(m); this.where(i, pos, o); }
    }
    for (const m of this.face) if (this.heat[m] > 0) this.heat[m] = Math.max(0, this.heat[m] - dt * .55);
    this.advance();
  }
  // 표면: 이웃이 적은 분자일수록 자주 옮겨 가거나 떨어져 나간다
  shed(dt, flown = 0) {                                                       // flown 2: 떠난 분자가 이 걸음의 비행을 이미 마쳤다
    const { r, env, occ, nh, nz } = this, each = GAS_AT_15 * env.vapor / this.volume * CELL * TRY * dt, rounds = Math.max(1, Math.ceil(each * Math.max(env.top, env.side) * Math.exp(env.phi) / .6)), off = each / rounds, two = 2 * env.phi, move = 1 - Math.exp(-env.hop * dt / rounds);
    for (let w = 0; w < rounds; w++) for (let f = 0; f < this.face.length; f++) {
      const m = this.face[f], i = this.site[m], e = this.energy(i), u = r() - off * this.ease(i) * Math.exp(two - e);
      if (u < 0) this.leave(m, i, flown);
      else if (u < move) {
        let j = this.nb[i * 4 + Math.floor(r() * 4)]; if (j < 0) continue;
        if (r() < .75) { j = this.nb[j * 4 + Math.floor(r() * 4)]; if (j < 0 || j === i) continue; }
        if (occ[j] >= 0 || nh[j] + nz[j] === 0 || this.holds(i)) continue;
        this.lift(m); const de = nh[j] + nz[j] ? this.energy(j) - e : -99;
        if (de >= 0 || r() < Math.exp(de)) { this.put(m, j, true); this.heat[m] = Math.max(this.heat[m], .75); this.count.hops++; } else this.put(m, i, false, true);
      }
    }
  }
  // 자리 i 의 공간 어딘가에서 날아오른다. 화면 한 장(1/60초) 안에 다시 붙으면 표면에서 옮겨 간 것이고, 그때까지 날고 있으면 떠난 것이다
  leave(m, i, flown) {
    const { r, occ, nh, nz, vel } = this, o = m * 3, p = [0, 0, 0], q = [0, 0, 0], h = 1 / TRY; this.where(i, p, 0);
    do for (let k = 0; k < 3; k++) q[k] = p[k] + (r() - .5) * 5.4; while (this.cell(q[0], q[1], q[2]) !== i);
    if (q[1] < this.y0 || q[2] < this.z0 || this.holds(i)) return; this.lift(m); this.thrown(m); let to = i;
    for (let n = 0; ; n++) {
      const x = q[0] + vel[o] * h, y = q[1] + vel[o + 1] * h, z = q[2] + vel[o + 2] * h; if (n === 4 || y < this.y0 || z < this.z0 || !this.near(y, z)) { to = -1; break; }
      const c = this.cell(x, y, z); if (c === -2 || (c >= 0 && occ[c] >= 0)) { if (!n) break; for (let k = 0; k < 3; k++) vel[o + k] = -vel[o + k]; continue; }   // 얼음 속을 향해서는 날아오르지 못한다. 얼음 속에서 날아와 붙는 분자가 없기 때문이다
      q[0] = x; q[1] = y; q[2] = z; if (c >= 0 && nh[c] + nz[c] > 0 && r() < this.ease(c)) { to = c; break; }
    }
    if (to < 0) { this.kind[m] = 1; this.gas.push(m); this.clear[m] = flown; this.heat[m] = 1; this.count.left++; for (let k = 0; k < 3; k++) { if (this.anim[m] > 0) this.pos[o + k] += q[k] - p[k]; this.spin[o + k] = gauss(r) * 4; } }   // 화면에 보이던 자리에서 날아간 만큼만 옮긴다
    else if (to === i) this.put(m, i, false, true); else { this.put(m, to, true); this.count.hops++; }
  }
  // 자리 i 가 비면 얼음에서 떨어져 허공에 남는 분자가 생기나. 그런 움직임은 거꾸로 일어날 수 없으므로(허공에서는 붙지 못한다) 하지 않는다
  holds(i) {
    const { nb, occ, seen } = this, line = [];
    for (let k = 0; k < 4; k++) {
      const a = nb[i * 4 + k]; if (a < 0 || occ[a] < 0) continue; const mark = ++this.look; seen[a] = mark; line.length = 0; line.push(a); let far = false;
      for (let q = 0; q < line.length && line.length < 14 && !far; q++) for (let j = 0; j < 4; j++) { const b = nb[line[q] * 4 + j]; if (b === -2) { far = true; break; } if (b >= 0 && b !== i && occ[b] >= 0 && seen[b] !== mark) { seen[b] = mark; line.push(b); } }
      if (!far && line.length < 14) return true;
    }
    return false;
  }
  turn(m, dt) {
    const q = this.quat, o = m * 4, s = this.spin, k = m * 3, x = s[k] * dt / 2, y = s[k + 1] * dt / 2, z = s[k + 2] * dt / 2, a = q[o], b = q[o + 1], c = q[o + 2], w = q[o + 3];
    q[o] = a + w * x + y * c - z * b; q[o + 1] = b + w * y + z * a - x * c; q[o + 2] = c + w * z + x * b - y * a; q[o + 3] = w - x * a - y * b - z * c;
    const l = 1 / Math.hypot(q[o], q[o + 1], q[o + 2], q[o + 3]); for (let i = 0; i < 4; i++) q[o + i] *= l;
  }
  outward(i, d) { const [, , l, s] = this.coords(i), b = [0, 0, 0]; d[0] = d[1] = d[2] = 0; for (let k = 0; k < 4; k++) { const n = this.nb[i * 4 + k]; if (n === -1 || (n >= 0 && this.occ[n] < 0)) { bond(l, s, k, b); for (let q = 0; q < 3; q++) d[q] += b[q]; } } const m = Math.hypot(...d) || 1; for (let q = 0; q < 3; q++) d[q] /= m; if (m < .01) d[2] = 1; }
  edgeY = 0; edgeZ = 0; farY = -1e9; farZ = -1e9; tick = 0; x0 = 0;                                     // x0: 상자를 옆으로 한 줄 옮기면 격자가 반 칸 어긋나므로 그만큼 되돌린다
  // 면이 얼마나 나아갔는지 재고, 너무 나오면 상자를 한 줄 옮긴다(뒤쪽 줄은 상자 밖으로 나간다)
  advance() {
    if (this.tick++ % 6) return;
    const { nu, nv, nl, occ } = this; let side = 0, top = 0; const full = nu * 2, lm = Math.max(1, Math.floor((this.edgeZ - this.z0) / HALF / 2)), vm = Math.max(1, Math.floor((this.edgeY - this.y0) / ROW / 2));
    for (let v = 0; v < nv; v++) { let n = 0; for (let l = 0; l < lm; l++) for (let u = 0; u < nu; u++) n += (occ[this.id(u, v, l, 0)] >= 0) + (occ[this.id(u, v, l, 1)] >= 0); side += n / (full * lm); }
    for (let l = 0; l < nl; l++) { let n = 0; for (let v = 0; v < vm; v++) for (let u = 0; u < nu; u++) n += (occ[this.id(u, v, l, 0)] >= 0) + (occ[this.id(u, v, l, 1)] >= 0); top += n / (full * vm); }
    this.sideRows = side; this.topLayers = top; this.edgeY = this.y0 + ROW * (side - 1 / 3); this.edgeZ = this.z0 + HALF * (top - .5);
    let fv = nv - 1, fl = nl - 1; const any = (a, f) => { for (let q = 0; q < a; q++) for (let u = 0; u < nu; u++) for (let s = 0; s < 2; s++) if (occ[f(u, q, s)] >= 0) return true; return false; };
    while (fv > 0 && !any(nl, (u, l, s) => this.id(u, fv, l, s))) fv--; while (fl > 0 && !any(nv, (u, v, s) => this.id(u, v, fl, s))) fl--; this.farY = this.y0 + ROW * (fv + 1 / 3); this.farZ = this.z0 + HALF * fl + UP;
    count(this);
    if (side > this.rows + 3) this.shift(1, 0); if (top > this.layers + 3) this.shift(0, 2);
    if (side < this.rows - 6) this.shift(-1, 0); if (top < this.layers - 6) this.shift(0, -2);
  }
  shift(dv, dl) {                                                            // 격자를 한 줄(또는 두 층) 밀어 다시 매긴다
    const all = [];
    for (let i = 0; i < this.N; i++) { const m = this.occ[i]; if (m >= 0) all.push([m, ...this.coords(i)]); }
    this.occ.fill(-1); this.nh.fill(0); this.nz.fill(0); for (const m of this.face) this.inFace[m] = -1; this.face = [];
    this.shiftV += dv; this.shiftL += dl; const dy = dv * ROW, dz = dl * HALF; this.y0 += dy; this.z0 += dz; this.x0 = (this.x0 + dv * LA / 2) % this.Lx;
    for (const [m, u, v, l, s] of all) { const V = v - dv, Lr = l - dl; if (V < 0 || Lr < 0 || V >= this.nv || Lr >= this.nl) { this.kind[m] = 0; this.site[m] = -1; this.free.push(m); this.moving.delete(m); this.count.dropped++; continue; } this.site[m] = this.id(u, V, Lr, s); }
    for (const [m] of all) if (this.site[m] >= 0) this.occ[this.site[m]] = m;
    const fill = []; if (dv < 0) for (let l = 0; l < this.nl; l++) for (let u = 0; u < this.nu; u++) for (let s = 0; s < 2; s++) if (this.occ[this.id(u, 1, l, s)] >= 0) fill.push(this.id(u, 0, l, s));
    if (dl < 0) for (let l = 0; l < -dl; l++) for (let v = 0; v < this.nv; v++) for (let u = 0; u < this.nu; u++) for (let s = 0; s < 2; s++) if (this.occ[this.id(u, v, -dl, s)] >= 0) fill.push(this.id(u, v, l, s));
    for (let i = 0; i < this.N; i++) if (this.occ[i] >= 0) for (let k = 0; k < 4; k++) { const n = this.nb[i * 4 + k]; if (n >= 0) k < 3 ? this.nh[n]++ : this.nz[n]++; }
    for (const i of fill) if (this.occ[i] < 0) { this.put(this.take(), i, false); this.count.dropped--; }
    for (let i = 0; i < this.N; i++) if (this.occ[i] >= 0) this.sort(this.occ[i]);
    // 옮긴 만큼 장면 전체를 되밀어 화면에서는 멈춰 있는 것처럼 보인다
    this.offY = (this.offY || 0) + dy; this.offZ = (this.offZ || 0) + dz;
    for (const [m] of all) if (this.site[m] >= 0 && this.anim[m] >= 1) this.where(this.site[m], this.pos, m * 3);
  }
}
function count(s) { s.count.side = s.sideRows + s.shiftV - s.rows; s.count.top = s.topLayers + s.shiftL - s.layers; }

// ---------- 시작: 과냉각 물방울이 언다 ----------
// 분자마다 얼었는지(0..1)를 들고 있고, 언 이웃이 많을수록 빨리 언다. 물일 때는 자리에서 벗어나 계속 흔들린다.
export class Droplet {
  constructor({ radius = 25, seed = 3, t = -15 } = {}) {
    const r = this.r = random(seed), n = Math.ceil(radius / LA) + 2, L = Math.ceil(radius / HALF) + 1, sites = new Map(), P = [], Q = [], key = (u, v, l, s) => `${u},${v},${l},${s}`;
    const cx = sx(1, 0, 0) - LA / 2 + LA / 2, cy = sy(0, 0) - ROW * 2 / 3 + ROW * 4 / 3;                  // 육각 고리의 한가운데
    for (let l = -L; l <= L; l++) for (let v = -n; v <= n; v++) for (let u = -2 * n; u <= 2 * n; u++) for (let s = 0; s < 2; s++) {
      const x = sx(u, v, s) - cx, y = sy(v, s) - cy, z = sz(l, s) - HALF / 2 * 0, d = Math.hypot(x, y, z); if (d > radius + Math.sin(x * .3 + y * .2) * 1.5) continue;
      sites.set(key(u, v, l, s), P.length / 3); P.push(x, y, z); const q = new Float32Array(4); pose(u, v, l, s, q, 0); Q.push(...q);
    }
    this.n = P.length / 3; this.home = new Float32Array(P); this.fixed = new Float32Array(Q); this.pos = new Float32Array(P); this.quat = new Float32Array(Q); this.wild = new Float32Array(Q.length); this.off = new Float32Array(P.length); this.ice = new Float32Array(this.n); this.heat = new Float32Array(this.n); this.nb = new Int32Array(this.n * 4).fill(-1);
    for (const [k, i] of sites) { const [u, v, l, s] = k.split(',').map(Number); for (let q = 0; q < 3; q++) this.nb[i * 4 + q] = sites.get(key(u + NEAR[s][q][0], v + NEAR[s][q][1], l, 1 - s)) ?? -1; this.nb[i * 4 + 3] = sites.get(key(u, v, l + (isUp(l, s) ? 1 : -1), s)) ?? -1; }
    for (let i = 0; i < this.n; i++) { randomQuat(r, this.wild, i * 4); for (let k = 0; k < 3; k++) this.off[i * 3 + k] = gauss(r) * 1.25; }
    this.t = t; this.time = 0; this.frozen = 0; this.begun = false;
  }
  begin() { this.begun = true; for (let i = 0; i < this.n; i++) if (Math.hypot(this.home[i * 3], this.home[i * 3 + 1], this.home[i * 3 + 2]) < 6.2) this.ice[i] = .01; }
  step(dt) {
    const { r, ice, off, home, pos, wild, nb } = this, k = Math.sqrt(dt); this.time += dt; let frozen = 0;
    const cool = Math.min(24, Math.max(3, -this.t)), rate = .55 + cool / 24;                              // 더 차가우면 언 면이 빨리 퍼진다
    for (let i = 0; i < this.n; i++) {
      const o = i * 3;
      if (this.begun && ice[i] === 0) { let n = 0; for (let q = 0; q < 4; q++) { const j = nb[i * 4 + q]; if (j >= 0 && ice[j] > .6) n++; } if (n && r() < 1 - Math.exp(-rate * [0, 1.6, 7, 16, 30][n] * dt)) { ice[i] = .01; this.heat[i] = 1; } }
      else if (ice[i] > 0 && ice[i] < 1) ice[i] = Math.min(1, ice[i] + dt * 3.4);
      if (ice[i] > .5) frozen++;
      if (this.heat[i] > 0) this.heat[i] = Math.max(0, this.heat[i] - dt * .9);
      const f = ice[i], w = 1 - f * f * (3 - 2 * f);
      for (let q = 0; q < 3; q++) { off[o + q] += -off[o + q] * 2.2 * dt + gauss(r) * 2.6 * k; pos[o + q] = home[o + q] + off[o + q] * (w * .98 + .045); }
      if (w > 0) { const q = i * 4; for (let z = 0; z < 4; z++) wild[q + z] += gauss(r) * 1.1 * k; const l = 1 / Math.hypot(wild[q], wild[q + 1], wild[q + 2], wild[q + 3]); for (let z = 0; z < 4; z++) wild[q + z] *= l; slerp(this.fixed, q, wild, q, w, this.quat, q); }
      else for (let z = 0; z < 4; z++) this.quat[i * 4 + z] = this.fixed[i * 4 + z];
    }
    this.frozen = frozen;
  }
}
