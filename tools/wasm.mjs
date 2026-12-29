// src 의 C 파일을 웹어셈블리로 만든다. Apple clang 으로 컴파일하고 Rust 에 딸린 wasm-ld 로 묶는다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
function linker() {
  if (process.env.WASM_LD) return process.env.WASM_LD;
  const base = path.join(os.homedir(), '.rustup/toolchains');
  for (const t of fs.readdirSync(base)) for (const h of fs.readdirSync(path.join(base, t, 'lib/rustlib'))) { const f = path.join(base, t, 'lib/rustlib', h, 'bin/gcc-ld/wasm-ld'); if (fs.existsSync(f)) return f; }
  throw Error('wasm-ld 를 찾지 못했다. rustup 을 설치하거나 WASM_LD 로 자리를 알려 준다');
}
export function wasm(name = 'flake') {
  const src = path.join(root, `src/${name}.c`), out = path.join(root, `src/${name}.wasm`);
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs > fs.statSync(src).mtimeMs) return out;
  const o = path.join(os.tmpdir(), `${name}-${process.pid}.o`);
  execFileSync('clang', ['--target=wasm32', '-O3', '-ffast-math', '-fno-builtin', '-msimd128', '-mbulk-memory', '-nostdlib', '-Wall', '-Wno-unused-function', '-c', src, '-o', o], { stdio: 'inherit' });
  execFileSync(linker(), ['--no-entry', '-O2', '--strip-all', '-z', 'stack-size=65536', '-o', out, o], { stdio: 'inherit' });
  fs.rmSync(o);
  return out;
}
if (process.argv[1] === import.meta.filename) for (const n of process.argv.slice(2).length ? process.argv.slice(2) : ['flake']) console.log(wasm(n), fs.statSync(wasm(n)).size, 'bytes');
