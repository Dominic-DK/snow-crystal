// 계산 작업자를 부르는 창구. call(이름, 값) → 답을 기다린다
export function engine(src) {
  const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), w = new Worker(url), wait = new Map(); let id = 0;
  w.onmessage = ({ data }) => { const f = wait.get(data.id); wait.delete(data.id); data.error ? f[1](Error(data.error)) : f[0](data); };
  w.onerror = e => { for (const f of wait.values()) f[1](Error(e.message || '계산을 시작하지 못했다')); wait.clear(); };
  return (k, o = {}) => new Promise((ok, no) => { wait.set(++id, [ok, no]); w.postMessage({ id, k, ...o }); });
}
