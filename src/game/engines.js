/* game/engines.js — the opponent and the judge of a game (app/game.js), loaded when the game screen opens:
   the first time ≈ 40 MB, then from the browser's cache. Both run in the child's browser, no server.
   - Maia-3 (CSSLab, University of Toronto): a model of human play — for a position and a rating, how often
     players of that rating make each move. Not in the repository: the npm packages from the jsDelivr CDN
     (maia3-js and its model, ONNX Runtime Web, chess.js; exact versions — the bare imports of maia3-js are
     mapped by an import map added here, before the first module); the model, if jsDelivr fails, from Hugging Face.
   This file itself is loaded only when the game is opened (App.openGame).
   - Stockfish 19 lite (vendor/stockfish…, 2 MB — a worker must come from the site itself): a Web Worker
     speaking UCI; single-threaded, so the site needs no special headers (GitHub Pages can't send them).
   Versions and licences: vendor/README.md. */
const Engines = (function () {
  const CDN = 'https://cdn.jsdelivr.net/npm/', MAIA = CDN + 'maia3-js@0.2.0/';
  const MODELS = [MAIA + 'models/maia3_5m.onnx', 'https://huggingface.co/cemoss17/maia3-onnx/resolve/main/maia3_5m.onnx'];
  const SF = 'vendor/stockfish-19.0.2/stockfish-19-lite-single.js';
  const IMPORTS = { 'chess.js': CDN + 'chess.js@1.4.0/dist/esm/chess.js', 'onnxruntime-web': CDN + 'onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs' };
  const abs = p => new URL(p, document.baseURI).href;
  let maia = null, sf = null, progress = null, maiaUrl = MODELS[0];

  /** The bare imports of maia3-js → these exact versions: an import map, added before the first module of the
      page (the site has no modules of its own, so nothing has been resolved yet). */
  function importMap() {
    if (document.querySelector('script[type="importmap"]')) return;
    const s = document.createElement('script');
    s.type = 'importmap'; s.textContent = JSON.stringify({ imports: IMPORTS });
    document.head.append(s);
  }

  /** Maia, loaded once. onProgress(0…1) while the model downloads (from the cache it comes at once). */
  function loadMaia(onProgress) {
    if (onProgress) progress = onProgress;
    if (!maia) maia = (async () => {
      importMap();
      const { Maia3 } = await import(MAIA + 'dist/web/index.web.js');
      let error;
      for (const url of MODELS) {
        try {
          // proxy: ONNX Runtime runs the model in its own worker — the page doesn't freeze while Maia counts (a move in
          // a game, the level by a game: many positions at once)
          const m = new Maia3({ variant: '5m', url, topK: 0, proxy: true, onProgress: (a, b) => progress && b && progress(a / b) });
          await m.load();
          maiaUrl = url;   // the copies for the level search come from the same place
          return m;
        } catch (e) { error = e; console.warn('maia: the model from', url, 'failed:', e); }
      }
      throw error;
    })().catch(e => { maia = null; throw e; });
    return maia;
  }

  /** Maia's view of a position: { moves: Map uci → share of players of `elo`, move: one of them picked by
      those shares }. `history` — the game's moves so far (UCI from the start; she looks at the last 8). */
  async function ask(fen, history, elo, oppoElo) {
    const m = await loadMaia();
    const r = await m.predict({ fen, priorMoves: history.slice(), selfElo: elo, oppoElo: oppoElo || elo, topK: 0, temperature: 1 });
    return { moves: r.moves, move: r.bestMove };
  }

  /* ---- Stockfish: one worker, one search at a time ---- */
  function loadSF() {
    if (!sf) sf = new Promise((resolve, reject) => {
      const w = new Worker(abs(SF)), listeners = new Set();
      const u = {
        send: c => w.postMessage(c),
        /** Lines until one matches `re` (each line to onLine first). */
        until: (re, onLine) => new Promise(res => {
          const f = l => { if (onLine) onLine(l); if (re.test(l)) { listeners.delete(f); res(l); } };
          listeners.add(f);
        }),
        chain: Promise.resolve(),
      };
      w.onmessage = e => { for (const f of [...listeners]) f(String(e.data)); };
      w.onerror = e => { sf = null; reject(new Error('stockfish: ' + (e.message || 'failed to start'))); };
      const t = setTimeout(() => { sf = null; w.terminate(); reject(new Error('stockfish: no answer')); }, 30000);
      u.until(/^readyok/).then(() => { clearTimeout(t); resolve(u); });
      u.send('uci'); u.send('isready');
    });
    return sf;
  }

  /** The balance of a position, from White's side: { cp } (centipawns) or { mate: moves, win: 'w' | 'b' }
      (mate: 0 — already mated). Searches go one after another. */
  function evaluate(fen) {
    const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w', other = turn === 'w' ? 'b' : 'w';
    return loadSF().then(u => {
      const job = u.chain.then(() => {
        let score = null;
        const done = u.until(/^bestmove/, l => {
          const m = / score (cp|mate) (-?\d+)( (lower|upper)bound)?/.exec(l);
          if (m && !m[3]) score = { kind: m[1], v: +m[2] };
        });
        u.send('position fen ' + fen);
        u.send(`go depth ${CONFIG.game.sfDepth} movetime ${CONFIG.game.sfMs}`);
        return done.then(() => {
          if (!score) return { cp: 0 };
          if (score.kind === 'cp') return { cp: turn === 'w' ? score.v : -score.v };
          return { mate: Math.abs(score.v), win: score.v > 0 ? turn : other };
        });
      });
      u.chain = job.catch(() => {});
      return job;
    });
  }
  /** A new game: Stockfish forgets the old one. */
  function newGame() { return loadSF().then(u => { u.send('ucinewgame'); u.send('isready'); return u.until(/^readyok/); }); }

  /** Both engines, loaded (onProgress — the model's download). */
  const load = onProgress => Promise.all([loadMaia(onProgress), loadSF()]);

  /* ---- the level by the games played (app/game.js): Maia in batches, the search of level/search.js ---- */
  // Several copies of the model (each its own ONNX Runtime worker), as many as the cores and the memory allow: the
  // search asks a round's batches at once, a batch takes a free copy. The first copy is the game's own (loadMaia).
  const CORES = Math.max(2, navigator.hardwareConcurrency || 4), MEM = navigator.deviceMemory || 8;
  const COPIES = Math.max(1, Math.min(4, Math.floor(CORES / 2), MEM <= 2 ? 1 : MEM <= 4 ? 2 : 4));
  const idle = [], wait = [];
  let copies = null;
  function makeCopies() {
    if (!copies) copies = loadMaia().then(async first => {
      idle.push(first);
      const { Maia3 } = await import(MAIA + 'dist/web/index.web.js');
      for (let k = 1; k < COPIES; k++) {
        const m = new Maia3({ variant: '5m', url: maiaUrl, topK: 0, proxy: true });
        m.load().then(() => free(m), e => console.warn('maia: a copy failed:', e));   // from the cache, a moment
      }
    }).catch(e => { copies = null; throw e; });
    return copies;
  }
  const take = () => (idle.length ? Promise.resolve(idle.pop()) : new Promise(res => wait.push(res)));
  function free(m) { const w = wait.shift(); if (w) w(m); else idle.push(m); }
  /** Maia on many positions at once: [{ fen, priorFens, selfElo, oppoElo }] → [{ moves }] — on a free copy. */
  async function predictBatch(inputs) {
    await makeCopies();
    const m = await take();
    try { return await m.predictBatch(inputs, { topK: 0, maxBatchSize: 64 }); } finally { free(m); }
  }
  /** The level search (src/level/search.js, an ES module shared with maia-level.html). */
  const levelSearch = () => import(abs('src/level/search.js'));

  return { load, ask, evaluate, newGame, loadMaia, predictBatch, levelSearch };
})();
