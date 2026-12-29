// 화면과 따로 도는 계산. 눈송이 하나를 키우고, 부탁받은 만큼 자란 모습을 돌려준다.
import { grower } from './grow.js';
import wasm from './flake.wasm';
const mod = WebAssembly.compile(wasm); let main, last = Promise.resolve();
const at = (g, s) => { if (!s) return null; const b = s[1] / .8660254, a = s[0] - b / 2; return g.x.vapor(Math.round(a), Math.round(b)); };
const tipAir = g => g.x.vapor(g.tip, 0);
const answer = (g, m, trail) => ({ map: g.map(m.width || 900, trail), n: g.count, total: g.log.length / 2, sec: g.sec, now: g.now, tip: g.tip, peak: g.peak, full: g.full, gone: g.gone, vol: g.vol, vap: at(g, m.spot), best: tipAir(g) });
const jobs = {
  async new(m) { main ??= await grower(await mod, 600); main.reset(m.seed, m.t, m.e); return answer(main, m); },
  // 걸음마다 온도와 습도. 이미 지나온 걸음과 같으면 그대로 되풀이하고, 다르면 거기서부터 새로 갈라진다
  async run(m) {
    const g = main; for (let i = 0; i < m.list.length && !g.stuck(m.list[i], m.list[i + 1]); i += 2) { const t = m.list[i], e = m.list[i + 1], k = g.count * 2, old = k < g.log.length; if (old && g.log[k] === t && g.log[k + 1] === e) g.tick(t, e, true); else { if (old) g.cut(); g.tick(t, e); } }
    return answer(g, m, true);
  },
  async back(m) { main.back(m.n); return answer(main, m); },
  async spot(m) { return { vap: at(main, m.spot), best: tipAir(main) }; },
};
self.onmessage = ({ data: m }) => { last = last.then(async () => { try { const r = await jobs[m.k](m), b = r.map ? ['m0', 'm1', 'm2', 'm3', 'm4', 'm5'].filter(k => r.map[k]).map(k => r.map[k].buffer) : []; self.postMessage({ id: m.id, ...r }, b); } catch (e) { self.postMessage({ id: m.id, error: String(e?.message || e) }); } }); };
