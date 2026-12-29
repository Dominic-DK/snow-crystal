// 자라는 도중에 조건을 바꾸면 그 뒤에 붙는 부분만 달라지고, 같은 조건을 같은 차례로 주면 똑같은 결정이 되고, 조금만 달라도 다른 결정이 되는지 본다
import fs from 'node:fs'; import path from 'node:path'; import { ok, end, root } from './tool.mjs'; import { grower } from '../src/grow.js'; import { weather } from '../src/weather.js';
const bytes = fs.readFileSync(path.join(root, 'src/flake.wasm')), make = async () => grower(bytes, 420);
// 얼음이 된 칸마다 붙은 때와 높이
const cells = g => { const p = g.x.pack(), n = g.x.packed(), f = new Float32Array(g.x.memory.buffer, p, n).slice(), R = g.R, H = R >> 1; let o = 16; for (let b = 0; b <= H; b++) o += Math.max(0, R - 2 * b + 1); const m = new Map(); for (let k = 0; k < f[0]; k++, o += 6) if (f[o] > 0) m.set(f[o], [f[o + 3], f[o + 4]]); return m; };
const grow = (g, seed, plan) => { let first = true; for (const [t, e, n] of plan) { if (first) g.reset(seed, t, e), first = false; for (let i = 0; i < n; i++) g.tick(t, e); } return cells(g); }, same = (a, b) => a.size === b.size && [...a].every(([k, v]) => { const w = b.get(k); return w && w[0] === v[0] && w[1] === v[1]; });
const overlap = (a, b) => { let n = 0; for (const k of a.keys()) n += b.has(k); return n / (a.size + b.size - n); };
const [g, h] = [await make(), await make()], half = [[-15, .2, 260]];
const before = grow(g, 3, half), A = grow(g, 3, [...half, [-15, .1, 220]]), B = grow(h, 3, [...half, [-13, .09, 120], [-15, .3, 100]]);
ok('조건을 바꾸기 전에 자란 자리는 그대로 남는다', [...before.keys()].every(k => A.has(k) && B.has(k) && A.get(k)[0] === before.get(k)[0] && B.get(k)[0] === before.get(k)[0]), `${before.size}칸 모두`);
const last = Math.max(...[...before.values()].map(v => v[0])), early = m => [...m].filter(([, v]) => v[0] < last).length; ok('그 앞의 시간에 새로 생긴 자리도 없다', early(A) === early(before) && early(B) === early(before), `${early(before)}, ${early(A)}, ${early(B)}칸`);
ok('그 뒤에 자란 부분은 서로 다르다', overlap(A, B) < .9, `겹침 ${(overlap(A, B) * 100).toFixed(0)}%, 늘어난 칸 ${A.size - before.size}, ${B.size - before.size}`);
const path7 = weather(7), run = (g, seed, at, n = 460) => { g.reset(seed, ...at(0)); for (let i = 0; i < n; i++) g.tick(...at(i)); return cells(g); }, C = run(g, 7, path7), D = run(h, 7, path7); ok('같은 조건을 같은 차례로 주면 한 칸도 다르지 않다', same(C, D), `${C.size}칸`);
const E = run(h, 7, i => { const [t, e] = path7(i); return [t, i > 150 && i < 210 ? e * 1.25 : e]; }), differ = overlap(C, E); ok('도중에 잠깐(60걸음) 습도가 다르면 다른 결정이 된다', !same(C, E) && differ < .97, `겹침 ${(differ * 100).toFixed(0)}%`);
const F1 = grow(g, 3, [[-15, .28, 200], [-14, .1, 200]]), F2 = grow(h, 3, [[-14, .1, 200], [-15, .28, 200]]); ok('같은 조건이라도 차례가 바뀌면 다른 결정이 된다', overlap(F1, F2) < .85, `겹침 ${(overlap(F1, F2) * 100).toFixed(0)}%`);
// 되감기: 돌아가서 같은 조건을 다시 주면 처음과 같고, 다른 조건을 주면 거기서부터 갈라진다
const log = run(g, 7, path7), n0 = 300; g.back(n0); const mid = cells(g), M = run(h, 7, path7, n0); ok('되감은 모습이 그때의 모습과 똑같다', same(mid, M), `${n0}걸음, ${mid.size}칸`); for (let i = n0; i < 460; i++) g.tick(...path7(i), true); ok('되감은 뒤 그대로 다시 키우면 처음 결정으로 돌아온다', same(cells(g), log));
const kinds = await Promise.all([2, 3, 4, 5, 6, 7].map(async s => { const q = await make(); return run(q, s, weather(s), 400); })), pairs = kinds.flatMap((a, i) => kinds.slice(i + 1).map(b => overlap(a, b))); ok('씨앗이 다른 눈송이 여섯은 모두 다르다', Math.max(...pairs) < .93, `가장 닮은 둘의 겹침 ${(Math.max(...pairs) * 100).toFixed(0)}%`);
// 넓은 판에 남는 줄: 온습도가 바뀐 순간의 윤곽 자리에서 두께가 튀는지. 팔에서 15도 벗어난 선을 따라 읽고, 바꾸지 않은 판의 같은 자리와 견준다
const num = h => { const e = h >> 10 & 31, f = h & 1023; return (h >> 15 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * f / 1024); }, bump = (g, tip) => { const m = g.map(900), at = r => num(m.m0[(Math.round(r * Math.sin(.262) / m.px + 4) * m.NU + Math.round(r * Math.cos(.262) / m.px + 4)) * 4 + 1]), r0 = tip * .8966, l = []; for (let r = r0 - 5; r <= r0 + 5; r += .5) l.push(at(r)); return Math.max(...l) - Math.min(...l); };
const plate = (g, after) => { g.reset(4, -12.4, .075); while (g.tip < 130) g.tick(-12.4, .075); const tip = g.tip; while (g.tip < 200) g.tick(...after); return bump(g, tip); }, calmly = plate(g, [-12.4, .075]), sharply = plate(h, [-13, .045]); ok('판에는 조건이 바뀐 순간의 윤곽이 줄로 남는다', sharply > calmly * 2.5 && sharply > .15, `두께 튐 ${sharply.toFixed(2)}, 바꾸지 않은 판 ${calmly.toFixed(2)}`);
end();
