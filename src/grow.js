// 눈송이 하나를 키우는 제어. 한 걸음(tick)마다 온도와 습도를 받아 옆과 위아래로 조금씩 키우고, 걸린 실제 시간을 센다.
import { habit, secondsFor, even } from './climate.js';
export const CELL = 3e-6, STEP = .5, LIMIT = 500, SEED = 7, REST = 3;      // 칸 하나의 크기(m), 한 걸음에 자라는 칸 수, 다 자란 크기(칸), 처음 언 물방울의 반지름(칸), 자라지도 줄지도 않는 한 걸음의 시간(초)
export async function grower(bytes, R = 600) {
  const mod = bytes instanceof WebAssembly.Module ? bytes : await WebAssembly.compile(bytes), { exports: x } = await WebAssembly.instantiate(mod);
  if (!x.create(R)) throw Error('메모리가 모자라다');
  const f32 = (p, n) => new Float32Array(x.memory.buffer, p, n);
  const g = {
    x, R, seed: 1, log: [], keys: [],                                       // log: 걸음마다 [온도, 습도], keys: 되돌릴 자리
    reset(seed = 1, t = -15, e = .15) {
      const h = habit(t, e); g.seed = seed; g.log = []; g.keys = []; g.aim = SEED; g.tall = 0; g.sec = 0; g.last = h.gg[0]; g.gone = false; g.peak = 4; g.count = 0;
      const s = k => { const v = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453; return (v - Math.floor(v)) * 6.283; }; g.ph = [s(1), s(2), s(3), s(4)]; g.gust = []; for (let n = 26 + 6 * s(5), k = 6; n < 1400; n += 22 + 9 * s(k++)) g.gust.push([n, .1 + .3 * (s(k + 60) / 6.283) ** 2]);
      f32(x.param(), 10).set([...h.gg, 0, 4]); x.reset(); x.fresh(); x.grow(90000, SEED); g.vol = x.stat(7); g.keep();
    },
    // 한 걸음. 되돌려 다시 키울 때도 이 함수를 같은 차례로 부르므로 결과가 똑같다
    tick(t, e, again) {
      if (!again) g.log.push(t, e);
      if (even(e, t)) { g.count++; g.sec += g.dt = REST; return true; }        // 습도 100%: 모습은 그대로이고 시간만 간다
      const h = habit(t, e), n = g.steps, P = f32(x.param(), 10), [a, b, c, d] = g.ph;
      const w = Math.sin(n * .155 + a) + .7 * Math.sin(n * .415 + b) + .5 * Math.sin(n * .95 + c);      // 공기의 잔 흔들림. 판에 나이테 같은 무늬를 남긴다
      P.set(h.gg); const sway = (.008 + .022 * Math.min(1, h.branch * 2)) * (.35 + .65 * Math.min(1, g.tip / 220)); 
      // 띠(rib): 공기가 갑자기 바뀌거나 잠깐 흔들리면 가장자리가 두꺼워져, 그때의 윤곽이 결정에 선으로 남는다. 앞선 기록만 보고 정하므로 되돌려 키워도 같다
      let rib = 0; if (h.thin) { for (let i = 0, k = 1; i < 9 && n - i > 0; i++, k *= .7) { const j = (n - i) * 2; rib += k * (Math.abs(g.log[j + 1] - g.log[j - 1]) / .03 + Math.abs(g.log[j] - g.log[j - 2]) / 1.2); } rib = .5 * Math.min(1, rib); for (const [m, s] of g.gust) if (Math.abs(n - m) < 6) rib += s * Math.exp(-(((n - m) / 1.8) ** 2)); }
      P[4] *= 1 + sway * w + rib; P[5] *= 1 + .35 * sway * w; P[8] = h.thin ? 1 : 0; P[9] = Math.min(4.6, 2.6 + g.tip * .012);
      if (h.gg[0] !== g.last) { x.scale_vapor(h.gg[0] / g.last); g.last = h.gg[0]; }
      g.count = n + 1; const tip = g.tip, was = g.vol;
      if (e > 0) {
        const da = h.ratio <= 1 ? STEP : STEP / h.ratio, dz = h.ratio <= 1 ? STEP * h.ratio * (h.thin ? .3 : 1) : STEP;
        g.aim = Math.min(Math.max(g.aim + da, tip), tip + 3); const until = Math.min(LIMIT, Math.floor(g.aim)); if (until > tip) x.grow(9000, until);
        g.tall += dz; if (g.tall > .12) { g.peak = x.lift(g.tall, h.lam, h.spike); g.tall = 0; }
      } else {
        // 마른 공기: 옆과 위아래로 같은 비율로 준다(확산으로 마르는 타원체는 납작한 정도가 변하지 않는다). 마를수록 빨리 준다
        const f = STEP * (1.6 + 1.2 * Math.min(1, e / -.06)) / Math.max(tip, g.peak); g.aim = Math.min(g.aim, tip) - f * tip; if (g.aim < tip) x.dry(9000, Math.ceil(g.aim));
        g.peak = x.thin(f * (.5 + .5 * Math.min(1, g.peak / tip)), Math.max(3, tip * .08)); if (g.tip < 2) { g.gone = true; x.vanish(); }
      }
      g.vol = x.stat(7); g.rate = 0;
      const cube = CELL ** 3 * .8660254 * 2, s = secondsFor(Math.abs(g.vol - was) * cube, Math.max(1, g.tip) * CELL, g.peak * CELL, t, e) * !g.gone; g.sec += s; g.dt = s;
      if (g.count % (e < 0 ? 16 : 32) === 0 && !g.gone) g.keep(again);                   // 마를 때는 한 걸음이 더 오래 걸리므로 되돌릴 자리를 촘촘히 둔다
      return !g.done;
    },
    stuck(t, e) { return g.gone || g.full && e > 0 && !even(e, t); },        // 이 공기에서는 더 달라질 것이 없다
    get tip() { return x.stat(0); }, get now() { return x.stat(5); }, get steps() { return g.count; },
    get full() { return g.tip >= LIMIT || g.peak >= LIMIT; },               // 다 자랐다. 더 자라지는 않지만 마른 공기에서는 줄어든다
    get done() { return g.gone || g.full; },
    // ---------- 되돌리기 ----------
    // 적어 둔 뒤 그것을 다시 펴서 이어 간다. 되돌아와 이어 키울 때와 셈의 차례가 같아져 결과가 한 칸도 다르지 않다
    keep(again) { const p = x.pack(), n = x.packed(); if (g.count) x.unpack(); if (!again) g.keys.push({ n: g.count, box: f32(p, n).slice(), v: [g.aim, g.tall, g.sec, g.last, g.vol, g.peak] }); if (g.keys.length > 120) g.keys = g.keys.filter((k, i) => i % 2 === 0 || i > 90); },      // 오래 키우고 말리면 앞쪽 자리를 하나 걸러 버린다. 거기로 되감을 때 조금 더 셈할 뿐 결과는 같다
    back(n) {                                                               // n 걸음째의 모습으로. 가까운 자리를 펴고 거기서 다시 키운다
      n = Math.max(0, Math.min(n, g.log.length / 2)); let i = g.keys.length - 1; while (i > 0 && g.keys[i].n > n) i--;
      const k = g.keys[i]; x.pack(); f32(x.pack(), k.box.length).set(k.box); f32(x.param(), 10)[0] = k.v[3]; x.unpack(); [g.aim, g.tall, g.sec, g.last, g.vol, g.peak] = k.v; g.count = k.n; g.gone = false;
      for (let q = k.n; q < n; q++) g.tick(g.log[q * 2], g.log[q * 2 + 1], true);
    },
    cut() { g.log.length = g.count * 2; g.keys = g.keys.filter(k => k.n <= g.count); },   // 여기서부터 새로 키운다
    // ---------- 그릴 자료 ----------
    // trail: 지난번 지도 뒤에 사라진 칸까지 그려 담고, 지금 윤곽은 m5 에 따로 적는다. 화면에서 두 윤곽 사이를 옮겨 가며 줄어드는 모습을 잇는다
    map(width, trail) {
      if (!trail) x.fresh(); const lost = x.stat(13) > 0, slim = x.stat(12), tip = g.tip, half = x.stat(11) * 1.035 + 5, soft = Math.min(1, .8 + tip / 1000), peak = x.stat(9), split = x.stat(6) < 1e8;
      // 높낮이가 큰 정도(0-1). 길쭉하거나, 얇은 판에 벽이 서거나, 판이 두 장으로 갈라지면 나온 빛이 다시 얼음에 들어가므로 길을 끝까지 따라간다
      const deep = split ? 1 : Math.min(1, Math.max(0, (peak - tip * .5 - 3) / (tip * .25 + 4), (peak - x.stat(10) - 4) / (12 + tip * .1))), tall = deep > 0, px = Math.max(half / width, tall ? .24 : .085), NU = Math.ceil(half / px) + 8, NV = Math.ceil(half * .57735 / px) + 8, wr0 = Math.min(4.6, .5 + tip * .0125, Math.max(.6, peak)), wr = split ? wr0 : wr0 + (Math.min(.6, tip * .006) - wr0) * deep;   // wr: 판에 새겨지는 잔무늬의 높이
      f32(x.shape(), 16).set([tall ? 1 : 0, .8, 1.6 * Math.min(1, tip / 60), Math.max(2.5, Math.min(16, 3 + tip * .029)), wr, 0, (.85 + .3 * deep) * soft, (1.35 + .45 * deep) * soft]); if (!x.relief(NU, NV, px)) throw Error('메모리가 모자라다');
      const W2 = NU + 1 >> 1, V2 = NV + 1 >> 1, u16 = (p, n) => new Uint16Array(x.memory.buffer, p, n).slice();
      x.fresh(); return { NU, NV, px, half, tip, slim, now: g.now, peak: x.peak(), low: x.stat(10), wr, tall, deep, split: split ? g.now - x.stat(6) : 0, m0: u16(x.map0(), NU * NV * 4), m1: tall ? u16(x.map1(), NU * NV * 2) : null, W2, V2, m2: tall ? u16(x.map2(), W2 * V2 * 4) : null, m3: tall ? u16(x.map3(), W2 * V2 * 4) : null, m4: split ? u16(x.map4(), NU * NV) : null, m5: lost ? u16(x.map5(), NU * NV) : null };
    },
  };
  return g;
}
