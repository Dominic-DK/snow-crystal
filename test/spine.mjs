// 골격: 파일을 열면 분자가 붙고, 이어서 눈결정이 자라고, 온도와 습도를 바꾸면 다른 모양이 된다
import path from 'node:path'; import { ok, end, open, state, until, pull, build, shots } from './tool.mjs';
await build(); const { br, pg, errors } = await open('1280x800'), snap = n => pg.screenshot({ path: path.join(shots, `spine-${n}.png`) });
const frozen = () => pg.evaluate(() => window.snow.S.intro?.drop.frozen ?? null);
await until(async () => await frozen() !== null, 5); const f0 = await frozen(); await pg.waitForTimeout(2600); const f1 = await frozen(); await snap('1-분자'); ok('열면 물방울의 분자들이 하나씩 얼음으로 붙는다', f0 !== null && f1 > f0 + 50, `${f0} → ${f1}개`);
const opened = await until(async () => !(await state(pg)).intro, 14); ok('이어서 결정 화면으로 넘어간다', !!opened); const a = await state(pg); await pg.waitForTimeout(6000); const b = await state(pg); await snap('2-결정'); ok('결정이 스스로 자란다', b.tip > a.tip + 20, `끝까지 ${a.tip} → ${b.tip}칸`); ok('그동안 분자도 계속 붙고 떠난다', b.분자 > a.분자 + 200 && b.떠남 > a.떠남 + 200, `붙음 ${b.분자 - a.분자}, 떠남 ${b.떠남 - a.떠남}`);
ok('구름에 맡긴 결정은 납작하다', b.peak < b.tip * .3, `두께 절반 ${b.peak} / 반지름 ${b.tip}`);
await pg.click('#rate'); await pull(pg, -5.4, .11); const c = await state(pg); ok('지도를 끌면 온도와 습도가 바뀐다', Math.abs(c.t + 5.4) < .5 && Math.abs(c.e - .11) < .015 && !c.auto, `${c.t}도 ${c.e}g/m³`); await pg.click('#fresh'); await pg.waitForTimeout(9000); const d = await state(pg); await snap('3-기둥'); ok('영하 5도에서는 길쭉한 기둥이 자란다', d.peak > d.tip * 2, `높이 절반 ${d.peak} / 반지름 ${d.tip}`);
ok('오류 없음', !errors.length, errors[0] || ''); await br.close(); end();
