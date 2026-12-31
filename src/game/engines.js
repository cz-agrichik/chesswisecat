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
    if (!sf) sf = startSF().catch(e => { sf = null; throw e; });
    return sf;
  }
  /** A Stockfish worker, ready for UCI: { send, until, chain }. */
  function startSF() {
    return new Promise((resolve, reject) => {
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
      w.onerror = e => reject(new Error('stockfish: ' + (e.message || 'failed to start')));
      const t = setTimeout(() => { w.terminate(); reject(new Error('stockfish: no answer')); }, 30000);
      u.until(/^readyok/).then(() => { clearTimeout(t); resolve(u); });
      u.send('uci'); u.send('isready');
    });
  }

  /** One search on a worker: the balance (as evaluate) and the best move (uci, or null — none: mate, stalemate). */
  function search(u, fen, opt = {}) {
    const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w', other = turn === 'w' ? 'b' : 'w';
    const job = u.chain.then(() => {
      let score = null;
      const done = u.until(/^bestmove/, l => {
        const m = / score (cp|mate) (-?\d+)( (lower|upper)bound)?/.exec(l);
        if (m && !m[3]) score = { kind: m[1], v: +m[2] };
      });
      u.send('position fen ' + fen);
      u.send(`go depth ${opt.depth || CONFIG.game.sfDepth} movetime ${opt.ms || CONFIG.game.sfMs}`);
      return done.then(line => {
        const b = /^bestmove (\S+)/.exec(line), best = b && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(b[1]) ? b[1] : null;
        if (!score) return { score: { cp: 0 }, best };
        if (score.kind === 'cp') return { score: { cp: turn === 'w' ? score.v : -score.v }, best };
        return { score: { mate: Math.abs(score.v), win: score.v > 0 ? turn : other }, best };
      });
    });
    u.chain = job.catch(() => {});
    return job;
  }

  /* ---- the analysis of a finished game (level/mistakes.js): a few workers of its own, side by side ---- */
  // ≈ hundreds of positions: up to 3 workers (the cores but one), each one search at a time; a search goes to the
  // worker with the fewest waiting. The game's own Stockfish (loadSF) is not among them.
  let apool = null;
  function analysePool() {
    if (!apool) {
      const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
      apool = Array.from({ length: n }, () => ({ u: startSF(), wait: 0 }));
    }
    return apool;
  }
  /** Stockfish on a position for the analysis: { score: { cp } | { mate, win }, best: uci | null }. opt — { ms, depth }
      instead of CONFIG.game.sfMs / sfDepth (the appeal in «Ошибки»: a longer look). */
  async function analyse(fen, opt) {
    const w = analysePool().reduce((a, b) => (b.wait < a.wait ? b : a));
    w.wait++;
    try { return await search(await w.u, fen, opt); } finally { w.wait--; }
  }
  /** A deeper look at some moves of a position, side by side (level/mistakes.js 2c — each mistake checked): one search
      (CONFIG.game.sfDeepDepth plies or sfDeepMs) of only those moves (searchmoves), each a line of its own (MultiPV) →
      Map uci → the judgement of the position after it, from White's side, as a search of that position would say it
      (a mate counted from there: ours in n — n − 1 after our move). A move with no exact line — not in the map. */
  async function deep(fen, ucis, opt) {
    const w = analysePool().reduce((a, b) => (b.wait < a.wait ? b : a));
    w.wait++;
    try { return await searchMoves(await w.u, fen, ucis, opt); } finally { w.wait--; }
  }
  function searchMoves(u, fen, ucis, opt = {}) {
    const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w', other = turn === 'w' ? 'b' : 'w';
    const job = u.chain.then(() => {
      const lines = new Map();
      const done = u.until(/^bestmove/, l => {
        const m = / multipv \d+ score (cp|mate) (-?\d+)( (lower|upper)bound)?.* pv (\S+)/.exec(l);
        if (m && !m[3]) lines.set(m[5], { kind: m[1], v: +m[2] });
      });
      u.send(`setoption name MultiPV value ${ucis.length}`);
      u.send('position fen ' + fen);
      u.send(`go depth ${opt.depth || CONFIG.game.sfDeepDepth} movetime ${opt.ms || CONFIG.game.sfDeepMs} searchmoves ${ucis.join(' ')}`);   // searchmoves — last: it takes the rest
      return done.then(() => {
        u.send('setoption name MultiPV value 1');   // the worker's other searches — one line, as before
        const out = new Map();
        for (const [mv, s] of lines) {
          if (!ucis.includes(mv)) continue;
          out.set(mv, s.kind === 'cp' ? { cp: turn === 'w' ? s.v : -s.v }
            : s.v > 0 ? { mate: s.v - 1, win: turn } : { mate: -s.v, win: other });
        }
        return out;
      });
    });
    u.chain = job.catch(() => {});
    return job;
  }

  /** The n best moves of a position, each with its line (MultiPV n; CONFIG.game.sfMs / sfDepth or opt): [{ uci, score }],
      the best first — score from White's side, as search says it (the position's judgement if that move is played,
      a mate counted from here). Fewer than n — as many as there are legal moves. On the analysis's workers. */
  async function top(fen, n = 2, opt) {
    const w = analysePool().reduce((a, b) => (b.wait < a.wait ? b : a));
    w.wait++;
    try { return await searchTop(await w.u, fen, n, opt); } finally { w.wait--; }
  }
  function searchTop(u, fen, n, opt = {}) {
    const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w', other = turn === 'w' ? 'b' : 'w';
    const job = u.chain.then(() => {
      const lines = new Map();   // multipv index → the last exact line
      const done = u.until(/^bestmove/, l => {
        const m = / multipv (\d+) score (cp|mate) (-?\d+)( (lower|upper)bound)?.* pv (\S+)/.exec(l);
        if (m && !m[4]) lines.set(+m[1], { uci: m[6], kind: m[2], v: +m[3] });
      });
      u.send(`setoption name MultiPV value ${n}`);
      u.send('position fen ' + fen);
      u.send(`go depth ${opt.depth || CONFIG.game.sfDepth} movetime ${opt.ms || CONFIG.game.sfMs}`);
      return done.then(() => {
        u.send('setoption name MultiPV value 1');
        return [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, s]) => ({ uci: s.uci,
          score: s.kind === 'cp' ? { cp: turn === 'w' ? s.v : -s.v } : { mate: Math.abs(s.v), win: s.v > 0 ? turn : other } }))
          .filter(x => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(x.uci));
      });
    });
    u.chain = job.catch(() => {});
    return job;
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
  // Several copies of the model (src/level/maia-pool.js): the game's own (loadMaia) and copies in workers of their own,
  // each with its own ONNX Runtime (the proxy is one worker for the page: copies made here would queue in it). The
  // search asks a round's batches at once, a batch takes a free copy.
  let pool = null;
  function makePool() {
    if (!pool) pool = Promise.all([loadMaia(), import(abs('src/level/maia-pool.js'))])
      .then(([first, P]) => P.makePool(first, maiaUrl, P.copiesFor()))
      .catch(e => { pool = null; throw e; });
    return pool;
  }
  /** Maia on many positions at once: [{ fen, priorFens, selfElo, oppoElo }] → [{ moves }] — on a free copy. */
  async function predictBatch(inputs) { return (await makePool()).predict(inputs); }
  /** The level search (src/level/search.js, an ES module shared with maia-level.html). */
  const levelSearch = () => import(abs('src/level/search.js'));
  /** The child's mistakes and their kinds (src/level/mistakes.js, an ES module: the rules of tools/maia_mistakes.py). */
  const mistakes = () => import(abs('src/level/mistakes.js'));

  return { load, ask, evaluate, newGame, loadMaia, predictBatch, levelSearch, analyse, deep, top, mistakes };
})();
