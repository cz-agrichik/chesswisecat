/* level/maia-worker.js — one copy of Maia-3 in a worker of its own, with ONNX Runtime of its own (a module worker).
   Why: ONNX Runtime's «proxy» keeps ONE worker for the whole page, so copies of Maia made on the page all queue in it;
   copies here count truly side by side (level/maia-pool.js makes them). An import map doesn't reach a worker, so
   maia3-js is loaded by a small loader: its files fetched, the bare imports (chess.js, onnxruntime-web) put as full
   addresses of the very versions the pages use, its own relative imports — as blob URLs of the files loaded so.
   Messages: { id, type: 'load', url } → { id } (or { id, error }); { id, type: 'batch', inputs } → { id, res: [{ moves }] }. */
const CDN = 'https://cdn.jsdelivr.net/npm/', MAIA = CDN + 'maia3-js@0.2.0/';
const MAP = { 'chess.js': CDN + 'chess.js@1.4.0/dist/esm/chess.js', 'onnxruntime-web': CDN + 'onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs' };
const loaded = new Map();   // a file's address → the blob URL of it, its imports rewritten
function load(url) {
  if (!loaded.has(url)) loaded.set(url, (async () => {
    let src = await (await fetch(url)).text();
    const re = /(\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"']+)\2/g, specs = new Set();
    for (const m of src.matchAll(re)) specs.add(m[3]);
    const to = {};
    for (const s of specs) to[s] = MAP[s] || (/^\.\.?\//.test(s) ? await load(new URL(s, url).href) : s);
    src = src.replace(re, (all, a, q, s) => a + q + to[s] + q);
    return URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  })());
  return loaded.get(url);
}
let maia = null;
self.onmessage = async e => {
  const { id, type } = e.data;
  try {
    if (type === 'load') {
      const { Maia3 } = await import(await load(MAIA + 'dist/web/index.web.js'));
      maia = new Maia3({ variant: '5m', url: e.data.url, topK: 0 });   // no proxy: this worker is its own
      await maia.load();   // the model from the cache (the page has loaded it once already)
      self.postMessage({ id });
    } else if (type === 'batch') {
      const res = await maia.predictBatch(e.data.inputs, { topK: 0, maxBatchSize: 64 });
      self.postMessage({ id, res: res.map(r => ({ moves: r.moves })) });   // a Map goes through as it is
    }
  } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};
