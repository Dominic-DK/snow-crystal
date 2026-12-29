// 결정을 돌리는 동안에도 모습이 또렷한지: 손으로 끄는 빠르기로 45장을 돌린 화면을, 같은 자세로 멈춰 오래 섞은 그림과 견준다.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright'; import { wasm } from '../tools/wasm.mjs';
const root = path.resolve(import.meta.dirname, '..'), type = { '.js': 'text/javascript', '.wasm': 'application/wasm' }; wasm('flake'); let bad = 0; const ok = (y, name, more = '') => { console.log(`${y ? '통과' : '실패'}  ${name}${more ? '  (' + more + ')' : ''}`); if (!y) bad++; };
const page = `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas><script type="module">
import { grower } from '/src/grow.js'; import { Ice, turned } from '/src/ice.js'; import { excessOf } from '/src/climate.js'; const W = 880, H = 800, c = document.getElementById('c'); c.width = W; c.height = H; const ice = new Ice(c), g = await grower(await (await fetch('/src/flake.wasm')).arrayBuffer(), 600);
const read = () => { ice.show({ glow: 0 }); const p = new Uint8Array(W * H * 4); ice.g.readPixels(0, 0, W, H, ice.g.RGBA, ice.g.UNSIGNED_BYTE, p); return p; };
// 얼음이 없는 자리(깊이가 끝없이 먼 자리)
const deep = () => { const g = ice.g, d = new Float32Array(W * H * 4); g.bindFramebuffer(g.FRAMEBUFFER, ice.F); g.readBuffer(g.COLOR_ATTACHMENT1); g.readPixels(0, 0, W, H, g.RGBA, g.FLOAT, d); g.readBuffer(g.COLOR_ATTACHMENT0); g.bindFramebuffer(g.FRAMEBUFFER, null); return i => d[i * 4] > 5e4; };
window.spin = plan => {
  g.reset(1, plan[0][0], excessOf(plan[0][1], plan[0][0])); for (const [t, p, n] of plan) for (let i = 0; i < n; i++) if (!g.tick(t, excessOf(p, t))) break; const m = g.map(1000); ice.load(m); ice.target(W, H); ice.n = 0;
  const N = 45, view = i => ({ rot: turned(-50 + .7 * i, 9 + .9 * i, 30), wide: Math.max(m.half, m.peak * 1.15) * 1.3, lens: .006 }); ice.add(view(0), 5); for (let i = 1; i <= N; i++) ice.add(view(i), 1, m.tall ? 5 : 7); const err = ice.g.getError(), a = read(), far = deep(); ice.n = 0; ice.add(view(N), 160); const b = read();
  // 빈 바탕: 둘레 두 칸까지 얼음이 없는 자리. 거기가 멈춘 그림과 다르면 잔상이다
  let empty = 0, ghost = 0, on = 0, sum = 0; const gap = i => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { const i = (y * W + x) * 4; let e = true; for (let v = -2; e && v < 3; v++) for (let u = -2; u < 3; u++) if (!far((y + v) * W + x + u)) { e = false; break; } if (e) { empty++; if (gap(i) > 18) ghost++; } else { on++; for (let k = 0; k < 3; k++) sum += (a[i + k] - b[i + k]) ** 2; } }
  return { empty, ghost, on, off: Math.sqrt(sum / on / 3), tip: m.tip, peak: Math.round(m.peak), err };
};
window.ready = true;</` + `script>`;
const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x').pathname; if (u === '/') return r.writeHead(200, { 'content-type': 'text/html' }).end(page); const f = path.join(root, u); if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': type[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
const br = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), pg = await br.newPage(); pg.on('pageerror', e => ok(false, '오류', e.message)); await pg.goto(`http://127.0.0.1:${srv.address().port}/`); await pg.waitForFunction(() => window.ready);
for (const [name, plan, most] of [['별', [[-14.8, 109, 400]], 40], ['벽이 선 판', [[-14.8, 109, 60], [-5.2, 107, 70]], 45], ['기둥', [[-6, 106, 250]], 45], ['바늘', [[-5.2, 108, 300]], 45], ['모자 쓴 기둥', [[-6, 105, 250], [-15, 115, 110]], 45]]) {
  const r = await pg.evaluate(a => spin(a), plan); ok(r.empty > 5000 && r.ghost <= r.empty * .002, `${name}: 돌리는 동안 빈 바탕에 잔상이 남지 않는다`, `빈 자리 ${r.empty} 가운데 ${r.ghost}, 반지름 ${r.tip} 높이 ${r.peak}칸`); ok(r.off < most && !r.err, `${name}: 돌리는 동안의 모습이 멈춘 모습과 가깝다`, `차이 ${r.off.toFixed(1)}/255${r.err ? ', GL 오류 ' + r.err : ''}`);
}
await br.close(); srv.close(); console.log(bad ? `\n${bad}가지 실패` : '\n모두 통과'); process.exit(bad ? 1 : 0);
