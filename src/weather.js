// 눈송이가 구름 속을 떨어지며 겪는 온도와 습도. 씨앗이 같으면 길도 같다. at(걸음) → [온도 °C, 얼음과의 균형보다 남는 수증기 g/m³]
import { random } from './molecules.js';
const AIR = { plate: [[-13.6, -12.2], [.070, .105]], thin: [[-17.4, -16.3], [.08, .13]], sector: [[-15.6, -14], [.095, .135]], star: [[-15.6, -14.2], [.17, .22]], fern: [[-15.4, -14.6], [.25, .31]] };
const NEXT = { plate: ['star', 'fern', 'sector', 'fern'], thin: ['star', 'fern', 'fern'], sector: ['star', 'fern', 'fern', 'plate'], star: ['fern', 'sector', 'plate', 'sector'], fern: ['sector', 'star', 'plate', 'sector'] };
export function weather(seed) {
  let h = Math.imul(seed ^ 3, 0x9E3779B1); h = Math.imul(h ^ h >>> 15, 0x85EBCA77);                                    // 이웃한 씨앗의 길이 서로 닮지 않게 섞는다
  const r = random((h ^ h >>> 13) >>> 0), pts = [], span = (a, b) => a + (b - a) * r(), pick = l => l[Math.floor(r() * l.length)];
  const put = (n, len, kind) => { const [t, e] = AIR[kind], T = span(...t), E = span(...e); pts.push([n + Math.min(34, len * .3), T, E], [n + len, T + span(-.35, .35), E * span(.93, 1.07)]); };
  if (seed === 1) pts.push(...FIRST);
  else if (r() < .15) { const t = span(-6.6, -5), e = span(.05, .13), m = span(50, 230), k = pick(['sector', 'star', 'plate', 'fern']), len = span(130, 420); pts.push([0, t, e], [m, t + span(-.5, .3), e]); put(m + 30, len, k); put(m + 30 + len, 500, pick(NEXT[k])); }   // 기둥으로 자라다가 판이 자라는 곳으로
  else { let n = 0, kind = pick(['plate', 'sector', 'sector', 'thin', 'star']), len = span(60, 270); const last = span(660, 860), close = r() < .5; while (n < 1000) { put(n, len, kind); n += len; kind = close && n > last ? pick(['sector', 'plate', 'sector']) : pick(NEXT[kind]); len = kind === 'fern' ? span(90, 330) : span(60, 230); if (close && n < last && n + len > last) len = Math.max(60, last - n); if (n > last) len = 1000; } }
  return i => { let k = 1; while (k < pts.length - 1 && pts[k][0] < i) k++; const [a, t0, e0] = pts[k - 1], [b, t1, e1] = pts[k]; let u = Math.min(1, Math.max(0, (i - a) / Math.max(1, b - a))); u = u * u * (3 - 2 * u); return [Math.round((t0 + (t1 - t0) * u) * 100) / 100, Math.round((e0 + (e1 - e0) * u) * 10000) / 10000]; };
}
// 처음 열었을 때의 눈송이. 고른 길이다
export const FIRST = [[0, -14.8, .13], [190, -14.8, .13], [230, -15, .20], [400, -15, .21], [440, -15, .29], [660, -15, .28], [700, -14.2, .115], [1000, -14.2, .11]];
