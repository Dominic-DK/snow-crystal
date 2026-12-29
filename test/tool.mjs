// 시험들이 함께 쓰는 것: 확인 한 줄, 페이지 열기, 화면 조작
import fs from 'node:fs'; import path from 'node:path'; export { open, state } from '../tools/look.mjs';
export const root = path.resolve(import.meta.dirname, '..'), shots = path.join(root, 'shots/test'); fs.mkdirSync(shots, { recursive: true });
let bad = 0; export const ok = (name, pass, seen = '') => { console.log(`${pass ? '통과' : '실패'}  ${name}${seen !== '' ? `  (${seen})` : ''}`); if (!pass) bad++; };
export const end = () => { console.log(bad ? `\n실패 ${bad}` : '\n모두 통과'); process.exit(bad ? 1 : 0); };
export const until = async (f, sec = 20, step = 150) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > sec * 1000) return null; await new Promise(r => setTimeout(r, step)); } };
// 지도에서 그 온도와 습도의 자리(화면 좌표)
export const spot = (pg, t, e) => pg.evaluate(([t, e]) => { const b = document.getElementById('plot').getBoundingClientRect(), [x, y] = window.snow.chart.put(t, e); return [b.left + x, b.top + y]; }, [t, e]);
export const pull = async (pg, t, e) => { const [x, y] = await spot(pg, t, e); await pg.mouse.move(x - 30, y + 14); await pg.mouse.down(); await pg.mouse.move(x, y, { steps: 6 }); await pg.mouse.up(); };
export const build = async () => { const { execFileSync } = await import('node:child_process'); execFileSync('node', [path.join(root, 'build.mjs')], { stdio: 'pipe' }); };
