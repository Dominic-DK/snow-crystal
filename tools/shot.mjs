// 눈송이 한 장을 그려 PNG 로 저장한다.  node tools/shot.mjs 설정.json 출력폴더 [이름...]   설정: {base:{...}, shots:{이름:{...}}}
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright'; import { wasm } from './wasm.mjs';
const root = path.resolve(import.meta.dirname, '..'); wasm('flake'); const type = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': type[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
const [cfg, out, ...only] = process.argv.slice(2), { base, shots } = JSON.parse(fs.readFileSync(cfg)); fs.mkdirSync(out, { recursive: true });
const merge = (a, b) => { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? merge(a?.[k] || {}, b[k]) : b[k]; return o; };
const br = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), groups = {};
for (const [n, s] of Object.entries(shots)) if (!only.length || only.includes(n)) { const o = merge(base, s); (groups[JSON.stringify([o.plan, o.R, o.seed, o.sky, o.till])] ??= []).push([n, o]); }
const jobs = Object.values(groups).sort((a, b) => b.length - a.length);                     // 같은 결정은 한 번만 키우고, 다른 결정은 나란히
await Promise.all(Array.from({ length: Math.min(+(process.env.J || 4), jobs.length) }, async () => {
const pg = await br.newPage(); pg.on('pageerror', e => console.log('[오류]', e.message));
await pg.goto(`http://127.0.0.1:${srv.address().port}/tools/shot.html`); await pg.waitForFunction(() => window.make);
for (let g; g = jobs.shift();) for (const [n, o] of g) { const r = await pg.evaluate(o => window.make(o), o); fs.writeFileSync(path.join(out, n + '.png'), Buffer.from(r.png, 'base64')); delete r.png; console.log(n, Object.entries(r).map(([k, v]) => `${k} ${Math.round(v * 10) / 10}`).join(' · ')); }
await pg.close(); }));
await br.close(); srv.close();
