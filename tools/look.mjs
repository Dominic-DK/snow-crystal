// 묶은 페이지를 실제 브라우저로 열어 시간대별로 찍는다.  node tools/look.mjs 출력폴더 폭x높이[@배율] '#now' '[["wait",3],["shot","a"],["key","ArrowUp"],["js","..."],["click",x,y],["drag",x1,y1,x2,y2]]'
import path from 'node:path'; import fs from 'node:fs'; import { chromium } from 'playwright';
export async function open(size = '1440x900', hash = '', opt = {}) {
  const [wh, k] = size.split('@'), [width, height] = wh.split('x').map(Number), br = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const ctx = await br.newContext({ viewport: { width, height }, deviceScaleFactor: +(k || 1), hasTouch: width < 800, isMobile: width < 800, offline: true, ...opt }), pg = await ctx.newPage(), errors = []; pg.on('pageerror', e => errors.push(e.message)); pg.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await pg.goto('file://' + path.resolve(import.meta.dirname, '../dist/index.html') + hash); return { br, pg, errors };
}
export const state = pg => pg.evaluate(() => { const { S, F, surface: s } = window.snow, c = F.cur; return { t: S.t, e: S.e, auto: S.auto, play: S.play, intro: !!S.intro, big: S.big, n: c?.n, total: F.log.length / 2, tip: c?.tip, peak: +c?.peak.toFixed(1), min: +(c?.sec / 60).toFixed(1), done: !!(c?.full || c?.gone), vap: c?.vap, best: c?.best, 분자: s.count.arrived, 떠남: s.count.left, quality: +window.snow.quality.toFixed(2), 견본: window.snow.chart.minis.size }; });
if (process.argv[1] === import.meta.filename) {
  const [out, size, hash, steps] = process.argv.slice(2), { br, pg, errors } = await open(size, hash === '-' ? '' : hash); fs.mkdirSync(out, { recursive: true }); const t0 = Date.now();
  for (const [k, ...a] of JSON.parse(steps)) { if (k === 'wait') await pg.waitForTimeout(a[0] * 1000); else if (k === 'shot') { await pg.screenshot({ path: path.join(out, a[0] + '.png') }); console.log(a[0], `${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(await state(pg))); } else if (k === 'key') for (let i = 0; i < (a[1] || 1); i++) await pg.keyboard.press(a[0]); else if (k === 'js') console.log(JSON.stringify(await pg.evaluate(a[0]))); else if (k === 'click') await pg.mouse.click(a[0], a[1]); else if (k === 'tap') await pg.touchscreen.tap(a[0], a[1]); else if (k === 'drag') { await pg.mouse.move(a[0], a[1]); await pg.mouse.down(); await pg.mouse.move(a[2], a[3], { steps: 12 }); await pg.mouse.up(); } }
  console.log('오류', errors.length, errors.slice(0, 5).join('\n').slice(0, 1500)); await br.close();
}
