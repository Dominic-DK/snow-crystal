// 온도와 습도에서 나오는 값. 온도 °C, 압력 Pa, 수증기량 g/m³. 습도는 "얼음과 균형을 이루는 양보다 얼마나 더 있나"(excess)로 다룬다.
const KB = 1.380649e-23, M1 = 2.99151e-26, RV = 461.523;                 // 볼츠만 상수, 물 분자 하나의 질량(kg), 수증기의 기체 상수
export const MOLECULE = M1, ICE = 917;                                    // 얼음의 밀도 kg/m³
export const K = t => t + 273.15;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, u) => a + (b - a) * u;
const blend = (a, b, u) => Math.exp(mix(Math.log(a), Math.log(b), u));
const line = (xs, ys) => x => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return mix(ys[i - 1], ys[i], (x - xs[i - 1]) / (xs[i] - xs[i - 1])); return ys.at(-1); };

// ---------- 수증기 ----------
// 포화 수증기압: Murphy & Koop (2005)
export const pIce = t => { const T = K(t); return Math.exp(9.550426 - 5723.265 / T + 3.53068 * Math.log(T) - 0.00728332 * T); };
export const pWater = t => { const T = K(t), l = Math.log(T); return Math.exp(54.842763 - 6763.22 / T - 4.21 * l + 0.000367 * T + Math.tanh(0.0415 * (T - 218.8)) * (53.878 - 1331.22 / T - 9.44523 * l + 0.014025 * T)); };
export const gramsAt = (p, t) => 1000 * p / (RV * K(t));                  // 압력 → g/m³
export const iceGrams = t => gramsAt(pIce(t), t);                         // 얼음과 균형을 이루는 양. 이보다 많으면 자라고 적으면 줄어든다
export const cloudExcess = t => gramsAt(pWater(t) - pIce(t), t);           // 구름 속(물방울과 균형)에서 남아도는 양
export const sigmaOf = (excess, t) => excess / iceGrams(t);               // 과포화도(0.15 = 15%)
export const excessOf = (percent, t) => (percent / 100 - 1) * iceGrams(t);
export const humidityIce = (excess, t) => 100 * (1 + sigmaOf(excess, t));
export const even = (excess, t) => Math.abs(sigmaOf(excess, t)) < 5e-4;   // 습도가 100.0%로 읽히는 동안. 붙는 수와 떠나는 수가 같아 결정이 그대로 있다
export const humidityWater = (excess, t) => 100 * (iceGrams(t) + excess) / gramsAt(pWater(t), t);

// ---------- 확산이 대 줄 수 있는 빠르기 ----------
export const diffusivity = t => 2.11e-5 * (K(t) / 273.15) ** 1.94;        // 공기 속 수증기 확산 m²/s(Pruppacher & Klett), 1기압
// 얼면서 나는 열이 성장을 늦추는 정도. 열도 같은 모양으로 퍼지므로 확산을 1/(1+χ)로 줄인 것과 같다
export const heating = t => { const T = K(t), L = 2.838e6, rho = iceGrams(t) / 1000, slope = L / (RV * T * T) - 1 / T; return diffusivity(t) * L * rho * slope / (0.0243 + 7.6e-5 * t); };
// 모양이 수증기를 모으는 힘(정전기의 전기 용량과 같은 식). a: 반지름, c: 높이의 절반. 납작하거나 길쭉한 타원체로 본다
export function capacitance(a, c) {
  if (c < a * .999) { const e = Math.sqrt(1 - (c / a) ** 2); return a * e / Math.asin(e); }
  if (c > a * 1.001) { const A = Math.sqrt(c * c - a * a); return A / Math.log((c + A) / a); }
  return a;
}
// 떨어지며 맞는 바람이 수증기를 더 실어 나르는 정도(환기 계수, Pruppacher & Klett). 낙하 속도는 1mm 안팎 눈결정의 관측값에 맞춘 어림이다
export function ventilation(a, c) { const plate = c < a, v = plate ? .35 * (a / 5e-4) ** .2 : .5 * (c / 5e-4) ** .5, L = plate ? a : 2 * a, X = .87 * Math.sqrt(v * L / 1.25e-5); return X < 1 ? 1 + .14 * X * X : .86 + .28 * X; }
// 얼음이 volume(m³)만큼 느는 데 걸리는 시간(초)
export const secondsFor = (volume, a, c, t, excess) => ICE * volume / (4 * Math.PI * capacitance(a, c) * ventilation(a, c) * diffusivity(t) / (1 + heating(t)) * Math.max(1e-6, Math.abs(excess) / 1000));

// ---------- 온도와 습도 → 자라는 버릇 ----------
// 온도마다 옆으로 얼마나, 위아래로 얼마나 자라는지. 기준은 형태 지도(Nakaya 1954, Kobayashi 1961, Libbrecht arXiv:1910.06389 그림 10.1과 8.16)
// tall: 습한 공기에서 (위아래 성장)/(옆 성장)의 상용로그. 0보다 크면 기둥, 작으면 판
const tall = line([-35, -30, -26, -24, -22, -20, -18, -16.5, -15, -13.5, -12, -10.6, -9.6, -8, -6.5, -5.3, -4.5, -3.9, -3.2, -2, -1, 0],
  [.50, .45, .35, .15, -.35, -.95, -1.35, -1.7, -1.95, -1.7, -1.30, -.50, .15, .66, 1.08, 1.44, 1.0, .15, -.65, -1.25, -1.0, -.5]);
const drama = line([0, .03, .06, .10, .15, .30], [.2, .42, .64, .86, 1, 1.12]);   // 습할수록 한쪽으로 치우친다. 마르면 어느 온도에서나 뭉툭하다
const coldDry = line([0, .05, .09, .15], [-.12, -.35, .25, .5]);                   // -22°C 아래: 덜 습하면 판, 습하면 기둥
// 가지가 갈라지기 시작하는 습도(from)와, 나뭇가지가 되기까지의 폭(span)
const from = line([-35, -26, -22, -20, -18, -16.5, -15, -13.5, -12, -10, -9, -4, -3, -2, -1, 0], [.06, .06, .08, .06, .055, .052, .050, .052, .055, .06, .08, .08, .05, .03, .02, .02]);
const span = line([-35, -26, -22, -20, -18, -16.5, -15, -13.5, -12, -10, -9, -4, -3, -2, -1, 0], [1.2, 1.2, .80, .50, .34, .27, .24, .27, .34, .50, 1.0, .80, .35, .20, .18, .20]);
const HS = [0, .25, .5, .75, 1, 1.3];
const rhoB = line(HS, [.50, .60, .70, .80, .88, 1.0]), rhoA = line(HS, [.36, .43, .47, .50, .53, .57]), turn = line([0, .45, .7, 1.3], [0, 0, 1, 1]);
// 두 계열의 값(논문 부록에서 가져와 다듬음). A: -15°C 둘레, B: 그 밖. [rho, beta, alpha, theta, kappa, mu, gamma]
const setB = h => [rhoB(h), 2.6, .006, .004, .05, .015, .0001];
const setA = h => { const s = turn(h); return [rhoA(h), blend(1.4, 1.3, s), blend(.1, .08, s), blend(.005, .025, s), blend(.001, .003, s), blend(.08, .07, s), blend(.001, .00005, s)]; };
const lamOf = line([.045, .06, .08, .11, .16, .30], [40, 15, 9, 6.5, 4.4, 3.4]), spikeOf = line([.10, .14, .20], [0, .9, 1.8]);

export function habit(t, excess) {
  const e = Math.max(0, excess), cold = clamp((-22 - t) / 3, 0, 1), wet = tall(t) * drama(e), lg = mix(wet, coldDry(e), cold);
  const branch = clamp((e - from(t)) / span(t), 0, 1.3), near = .62 * Math.exp(-(((t + 15) / 1.7) ** 2)) * (1 - .4 * clamp((branch - 1) / .3, 0, 1)) * (.3 + .7 * clamp(branch / .22, 0, 1));
  const a = setA(branch), b = setB(branch), gg = a.map((x, i) => blend(b[i], x, near));
  const spike = spikeOf(e) * Math.exp(-(((t + 5.2) / 1.6) ** 2));
  return { gg: [...gg, 0], ratio: 10 ** lg, thin: lg < -.72, branch, lam: lg > .1 && e > .045 ? lamOf(e) : 1e3, spike: lg > .1 ? spike : 0, lg };
}
// 형태 지도의 구역 이름. 화면의 한마디 설명과 시험이 함께 쓴다
export function region(t, excess) {
  if (even(excess, t)) return 'even'; if (excess < 0) return 'dry';
  const h = habit(t, excess);
  if (h.lg > .1) return h.spike > .5 ? 'needle' : h.lam < 100 ? 'hollow' : 'column';
  if (h.lg > -.3) return 'block';
  // 경계는 이 계산으로 108가지 조건의 결정을 끝까지(3 mm) 키워 정했다. 육각형을 채운 정도가 .93 아래로 내려가면 갈라진 잎, 둘레가 육각형의 3.3배를 넘으면 곁가지가 돋은 별
  const x = h.branch, core = Math.exp(-(((t + 15) / 1.7) ** 2) / 2); if (x < .24 - .19 * core) return 'plate';
  return x < .71 - .22 * core ? 'sector' : core > .77 && x > .95 ? 'fern' : 'star';
}

// ---------- 부착 비율 α = exp(-σ0/σ) 의 문턱 σ0(%) : K. G. Libbrecht, arXiv:1910.06389 그림 4.5, 4.12 에서 읽은 값 ----------
const table = (xs, ys) => { const f = line(xs.map(Math.log), ys.map(Math.log)); return d => Math.exp(f(Math.log(clamp(d, xs[0], xs.at(-1))))); };
const s0Top = table([1, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 10, 12, 15, 20, 30, 50], [.31, .29, .24, .17, .11, .08, .075, .09, .19, .38, .68, 1.35, 1.95, 2.6, 4, 7.5, 18.5]);
const s0Side = table([1, 1.5, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 25, 30, 50], [.004, .015, .036, .1, .33, .5, .65, .76, .8, .76, .62, .45, .3, .21, .19, .28, .6, 1.2, 2.6, 4.3, 7.2, 12, 33]);
export const barriers = t => ({ topThin: s0Top(-t), sideThin: s0Side(-t) });
