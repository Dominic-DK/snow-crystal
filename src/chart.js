// 온도와 습도의 지도. 자리마다 그 조건에서 같은 계산으로 끝까지 키운 작은 결정이 놓인다. 끌어서 조건을 고른다.
// 가로는 온도, 세로는 습도가 100%일 때보다 더 들어 있는 수증기의 양(g/m³). 모양을 가르는 것이 습도(%)가 아니라 이 양이어서 관측 기록도 이 축으로 그린다
import { cloudExcess } from './climate.js';
export const COLD = -32, WARM = -1, DRY = -.06, WET = .34;
const TS = [-1, -2.2, -5.2, -8.6, -11.8, -15, -19, -27, -32], US = [0, .5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7].map(x => x / 7);      // 눈금: 일곱 칸이 고르게 놓이도록 온도를 늘이고 줄인다
export const PLACES = TS.slice(1, 8).flatMap(t => [.04, .105, .175, .295].map(e => [t, e]));
const line = (xs, ys, x) => { for (let i = 1; i < xs.length; i++) if ((x - xs[i]) * (xs[i] - xs[i - 1]) <= 0 || i === xs.length - 1) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); }, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const across = t => line(TS, US, clamp(t, COLD, WARM)), along = u => line(US, TS, clamp(u, 0, 1));
export const upward = e => (e - DRY) / (WET - DRY), wetness = v => DRY + clamp(v, 0, 1) * (WET - DRY);
export class Chart {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.minis = new Map(); this.big = 1; }
  size(w, h, dpr) { this.w = w; this.h = h; this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr); this.dpr = dpr; this.box = [26, 24, w - 32, h - 50]; this.low = h < 298; }
  put(t, e) { const [x, y, w, h] = this.box; return [x + across(t) * w, y + (1 - upward(e)) * h]; }
  pick(px, py) { const [x, y, w, h] = this.box; const e = wetness(1 - (py - y) / h); return [along((px - x) / w), Math.abs(e) < .55 * (WET - DRY) / h ? 0 : e]; }      // 100% 선을 누르면 정확히 100%가 된다
  draw(s) {
    const { g, dpr, w: W } = this, [x, y, w, h] = this.box; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, this.h); const [px, py] = this.put(s.t, s.e);
    // 마른 쪽은 살짝 붉게
    const y0 = this.put(0, 0)[1]; let gr = g.createLinearGradient(0, y0, 0, y + h); gr.addColorStop(0, 'rgba(255,170,130,.13)'); gr.addColorStop(1, 'rgba(255,170,130,0)'); g.fillStyle = gr; g.fillRect(x, y0, w, y + h - y0);
    g.lineWidth = 1; g.strokeStyle = 'rgba(190,215,255,.34)'; g.beginPath(); g.moveTo(x, y0 + .5); g.lineTo(x + w, y0 + .5); g.stroke();
    g.setLineDash([2, 4]); g.strokeStyle = 'rgba(190,215,255,.55)'; g.beginPath(); for (let i = 0; i <= 60; i++) { const t = along(i / 60), p = this.put(t, cloudExcess(t)); i ? g.lineTo(...p) : g.moveTo(...p); } g.stroke(); g.setLineDash([]);
    const low = this.low, cell = Math.min(w / 7 * 1.04, h * (low ? .27 : .172));                 // 좁은 화면에서는 가운데 두 줄이 겹치므로 한 줄을 뺀다
    for (const [k, m] of this.minis) { if (low && m.e === .105) continue; const [mx, my] = this.put(m.t, m.e), d = Math.hypot(mx - px, my - py) / cell, near = Math.exp(-d * d * .55), q = cell * (1 + .42 * near); g.globalAlpha = (.62 + .38 * near) * clamp((s.time - m.born) / .5, 0, 1); g.drawImage(m.img, mx - q / 2, Math.min(my, y0 - 1 - q * .46) - q / 2, q, q); }
    g.globalAlpha = 1;
    if (s.trail?.length > 3) { g.lineWidth = 1.6; g.lineCap = 'round'; const n = s.trail.length / 2, step = Math.max(1, Math.floor(n / 160)); let last = null; for (let i = 0; i < n; i += step) { const p = this.put(s.trail[i * 2], s.trail[i * 2 + 1]); if (last) { g.strokeStyle = `rgba(255,214,150,${.10 + .6 * (i / n)})`; g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); } last = p; } }
    gr = g.createRadialGradient(px, py, 2, px, py, 26); gr.addColorStop(0, 'rgba(255,206,140,.55)'); gr.addColorStop(1, 'rgba(255,206,140,0)'); g.fillStyle = gr; g.beginPath(); g.arc(px, py, 26, 0, 7); g.fill();
    g.lineWidth = 2; g.strokeStyle = '#ffe2b8'; g.beginPath(); g.arc(px, py, s.held ? 11 : 8.5, 0, 7); g.stroke(); g.fillStyle = '#fff4e2'; g.beginPath(); g.arc(px, py, 2.6, 0, 7); g.fill();
    g.font = `500 12px ${this.font || 'sans-serif'}`; g.fillStyle = 'rgba(205,222,250,.82)'; g.textAlign = 'right'; for (const e of [0, .1, .2, .3]) g.fillText(e ? e.toFixed(1) : '0', x - 5, this.put(0, e)[1] + 4); g.textAlign = 'left'; g.fillText('남는 수증기 g/m³', 0, 12); g.textAlign = 'center'; for (const t of [-2, -5, -10, -15, -20, -30]) { const u = this.put(t, 0)[0]; g.fillText(`−${-t}°`, clamp(u, x + 12, x + w - 14), y + h + 18); }
  }
}
