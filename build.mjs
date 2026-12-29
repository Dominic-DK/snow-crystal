// 파일 하나(dist/index.html)로 묶는다. 작업자 코드, 계산(wasm), 글꼴이 모두 안에 들어간다
import * as esbuild from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import { wasm } from './tools/wasm.mjs'; import { mark } from './tools/minis.mjs';
const root = import.meta.dirname, P = f => path.join(root, f), read = f => fs.readFileSync(P(f), 'utf8'); wasm('flake'); if (JSON.parse(read('assets/minis.json')).mark !== mark()) console.warn('지도의 작은 결정이 지금 계산과 다르다. node tools/minis.mjs 를 돌려 다시 그린다');
const opt = { bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, loader: { '.wasm': 'binary', '.webp': 'dataurl' }, charset: 'utf8', legalComments: 'none' };
const inside = { name: 'worker', setup(b) { b.onResolve({ filter: /^worker:/ }, a => ({ path: path.resolve(a.resolveDir, a.path.slice(7)), namespace: 'worker' })); b.onLoad({ filter: /.*/, namespace: 'worker' }, async a => ({ contents: (await esbuild.build({ ...opt, entryPoints: [a.path] })).outputFiles[0].text, loader: 'text' })); } };
const js = (await esbuild.build({ ...opt, entryPoints: [P('src/app.js')], plugins: [inside] })).outputFiles[0].text;
const font = fs.existsSync(P('assets/snow.woff2')) ? fs.readFileSync(P('assets/snow.woff2')).toString('base64') : '', css = (await esbuild.transform(read('src/style.css'), { loader: 'css', minify: true, target: 'es2022' })).code.replace('FONT', font);
const about = fs.existsSync(P('src/about.html')) ? read('src/about.html') : '';
const html = read('src/page.html').replace('/*CSS*/', () => css).replace('<!--ABOUT-->', () => about).replace('/*JS*/', () => js.replace(/<\/script/gi, '<\\/script')); fs.mkdirSync(P('dist'), { recursive: true }); fs.writeFileSync(P('dist/index.html'), html); console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB`);
