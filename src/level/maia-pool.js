/* level/maia-pool.js — Maia counting on several cores: the page's own Maia (proxy — ONNX Runtime's one worker) and
   n − 1 copies, each in a worker of its own (level/maia-worker.js). A batch takes a free copy or waits for one; so as
   many batches count at once as there are copies. Used by maia-level.html and the games with Maia (game/engines.js). */

/** How many copies this device can take: half the cores, at most 4, fewer with little memory. */
export function copiesFor(cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 8) {
  return Math.max(1, Math.min(4, Math.floor(Math.max(2, cores) / 2), mem <= 2 ? 1 : mem <= 4 ? 2 : 4));
}

/** A copy in a worker: load(url), then batch(inputs) → [{ moves }]. */
class WorkerMaia {
  constructor() {
    this.w = new Worker(new URL('maia-worker.js', import.meta.url), { type: 'module' });
    this.next = 0; this.wait = new Map();
    this.w.onmessage = e => { const { id, error, res } = e.data, p = this.wait.get(id); if (!p) return; this.wait.delete(id); if (error) p.reject(new Error(error)); else p.resolve(res); };
    this.w.onerror = e => { for (const p of this.wait.values()) p.reject(new Error('maia worker: ' + (e.message || 'failed'))); this.wait.clear(); };
  }
  ask(msg) { const id = ++this.next; return new Promise((resolve, reject) => { this.wait.set(id, { resolve, reject }); this.w.postMessage(Object.assign({ id }, msg)); }); }
  load(url) { return this.ask({ type: 'load', url }); }
  predictBatch(inputs) { return this.ask({ type: 'batch', inputs }); }
}

/** The pool: first — the page's Maia (loaded), url — where its model came from (the copies take it from the cache).
    onSize(k) — a copy more is ready. → { predict(inputs), size(), active() }. */
export function makePool(first, url, n = copiesFor(), onSize = () => {}) {
  const idle = [first], wait = [];
  let size = 1, active = 0;
  const free = m => { const w = wait.shift(); if (w) w(m); else idle.push(m); };
  for (let k = 1; k < n; k++) {
    const m = new WorkerMaia();
    m.load(url).then(() => { size++; onSize(size); free(m); }, e => console.warn('maia: a copy in a worker failed:', e));
  }
  return {
    size: () => size,
    active: () => active,
    async predict(inputs) {
      const m = idle.length ? idle.pop() : await new Promise(res => wait.push(res));
      active++;
      try { return await m.predictBatch(inputs, { topK: 0, maxBatchSize: 64 }); }
      finally { active--; free(m); }
    },
  };
}
