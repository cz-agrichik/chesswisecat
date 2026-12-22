/* core/puzzle-source.js — turns raw puzzle data into volumes (books on the shelf)
   and decides which puzzle comes next. This is the single place to swap in a
   smarter selection algorithm later: the rest of the app only calls
   PuzzleSource.getVolumes() / getVolume(id) / getMixed() / pickNext(volume, player) / pickLesson(player). */
const PuzzleSource = (function () {
  function splitCSV(line) {
    if (line.indexOf('"') < 0) return line.split(',');
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur); return out;
  }

  function parseCSV(text) {
    const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return [];
    let col = { id: 0, fen: 1, moves: 2, rating: 3, themes: 7, url: 8 };
    if (/fen/i.test(lines[0]) && /moves/i.test(lines[0])) {
      const hdr = splitCSV(lines.shift()).map(s => s.trim().toLowerCase());
      const f = n => hdr.indexOf(n);
      col = { id: f('puzzleid'), fen: f('fen'), moves: f('moves'), rating: f('rating'), themes: f('themes'), url: f('gameurl') };
    }
    return lines.map(l => {
      const c = splitCSV(l), get = k => (col[k] >= 0 ? String(c[col[k]] || '').trim() : '');
      return {
        id: get('id'), fen: get('fen'),
        moves: get('moves').split(/\s+/).filter(Boolean),
        rating: +get('rating') || 0,
        themes: get('themes').split(/\s+/).filter(Boolean),
        url: get('url'),
      };
    });
  }

  function isValid(p) {
    if (!p.id || !p.fen || p.moves.length < 2) return false;
    try {
      let s = ChessCore.parseFEN(p.fen);
      for (const u of p.moves) { const m = ChessCore.findMove(s, u); if (!m) return false; s = ChessCore.make(s, m); }
      return true;
    } catch (e) { return false; }
  }

  function parseBook(csv, volId) {
    const seen = new Set(), out = [];
    for (const p of parseCSV(csv)) {
      if (seen.has(p.id)) continue;
      if (!isValid(p)) { console.warn('Puzzle skipped (invalid):', volId, p.id); continue; }
      seen.add(p.id); p.vol = volId; out.push(p);
    }
    return out;
  }

  let cache = null, mixed = null;
  const mixes = new Map();   // books together (the ids joined) → their puzzles, each once
  /** Books on the shelf, in order. */
  function getVolumes() {
    if (cache) return cache;
    // the books from data/ (core/content.js): order, colours, titles (Texts.bookTitle); the puzzles there are
    // checked already (tools/build-data.js uses parseCSV / isValid below)
    cache = Content.books().map((def, i) => (
      { id: def.id, index: i, color: def.color || null, puzzles: Content.puzzles(def.id).map(p => Object.assign({ vol: def.id }, p)) }
    )).filter(v => v.puzzles.length);
    return cache;
  }
  const getVolume = id => getVolumes().find(v => v.id === id) || null;
  /** Some books together: their puzzles, each once. */
  function mixOf(vols) {
    const key = vols.map(v => v.id).join(' ');
    if (!mixes.has(key)) {
      const seen = new Set(), puzzles = [];
      for (const v of vols) for (const z of v.puzzles) if (!seen.has(z.id)) { seen.add(z.id); puzzles.push(z); }
      mixes.set(key, { id: 'mix', index: -1, puzzles, mixed: true });
    }
    return mixes.get(key);
  }
  /** All books together: what the main Solve button starts (its puzzles — pickLesson). */
  function getMixed() {
    if (mixed) return mixed;
    mixed = Object.assign({}, mixOf(getVolumes()), { id: 'all' });
    return mixed;
  }

  /** How likely a puzzle is, by its rating vs the player's (CONFIG.ratingWindow):
      inside [x+low, x+high] → 1; every `step` further out halves it; beyond
      `maxSteps` steps → 0 (never picked while anything closer exists). */
  function ratingWeight(puzzleRating, playerRating) {
    const W = CONFIG.ratingWindow, x = playerRating, r = puzzleRating;
    const out = r < x + W.low ? (x + W.low) - r : r > x + W.high ? r - (x + W.high) : 0;
    if (!out) return 1;
    const k = Math.ceil(out / W.step);
    return k > W.maxSteps ? 0 : Math.pow(0.5, k);
  }

  function weightedPick(list, weightOf) {
    let total = 0; const ws = list.map(z => { const w = weightOf(z); total += w; return w; });
    if (total <= 0) return null;
    let u = Math.random() * total;
    for (let i = 0; i < list.length; i++) { u -= ws[i]; if (u < 0) return list[i]; }
    return list[list.length - 1];
  }

  /** Next puzzle for this player from the volume. Current rule:
      1) never-seen puzzles first; 2) then puzzles not yet solved cleanly; 3) then anything.
      Inside each group the choice is random, weighted by ratingWeight (closer to the
      player's level = likelier). The last CONFIG.avoidRecent puzzles are skipped when
      possible. If nothing in the volume is within the window, the puzzles closest to
      the player's level are used instead. */
  function pickNext(vol, player) {
    const all = vol.puzzles; if (!all.length) return null;
    const best = (player && player.best) || {};
    // the puzzle level set by a grown-up, else the rating (game/progress.js → levelOf)
    const x = player && Number.isFinite(player.level) ? player.level : player && Number.isFinite(player.rating) ? player.rating : CONFIG.rating.start;
    const recent = new Set(((player && player.recent) || []).slice(0, Math.min(CONFIG.avoidRecent, all.length - 1)));
    const pool = all.filter(z => !recent.has(z.id));
    const weight = z => ratingWeight(z.rating, x);
    const groups = [
      pool.filter(z => best[z.id] === undefined),
      pool.filter(z => best[z.id] !== undefined && best[z.id] < CONFIG.points.clean),
      pool,
    ];
    for (const g of groups) { const z = weightedPick(g, weight); if (z) return z; }
    // nothing within the window: take the nearest-rated puzzles (still preferring unseen)
    const src = groups.find(g => g.length) || all;
    const dist = z => Math.abs(z.rating - (x + (CONFIG.ratingWindow.low + CONFIG.ratingWindow.high) / 2));
    const dmin = Math.min(...src.map(dist));
    const near = src.filter(z => dist(z) - dmin < CONFIG.ratingWindow.step);
    return near[Math.floor(Math.random() * near.length)];
  }

  /** A puzzle from the volume at random (the last CONFIG.avoidRecent skipped while there is a choice). */
  function pickRandom(vol, player) {
    const all = vol.puzzles; if (!all.length) return null;
    const recent = new Set(((player && player.recent) || []).slice(0, Math.min(CONFIG.avoidRecent, all.length - 1)));
    const pool = all.filter(z => !recent.has(z.id));
    const src = pool.length ? pool : all;
    return src[Math.floor(Math.random() * src.length)];
  }

  /** The books of a lesson for this player (player.books, Progress.bookMode): the normal flow — the books not switched
      off (all of them when every book is off) — and the books marked «more often». */
  function lessonBooks(player) {
    const marks = (player && player.books) || {}, vols = getVolumes();
    const on = vols.filter(v => marks[v.id] !== 'off');
    return { flow: on.length ? on : vols, more: on.filter(v => marks[v.id] === 'p') };
  }
  /** The weight of the normal flow for this player: their own (✏️ → player.bookFlow, 0…max) or CONFIG.bookPick.main. */
  function flowWeight(player) {
    const W = CONFIG.bookPick, x = player && player.bookFlow;
    return Number.isInteger(x) && x >= 0 && x <= W.max ? x : W.main;
  }
  /** The chance of a puzzle of a lesson coming from a book marked «more often» (each one), 0…1. */
  function moreShare(player) {
    const W = CONFIG.bookPick, n = lessonBooks(player).more.length;
    return n ? W.priority / (flowWeight(player) + n * W.priority) : 0;
  }
  /** The chance of a puzzle of a lesson coming from the normal flow, 0…1 (no book marked — 1). */
  function flowShare(player) {
    const n = lessonBooks(player).more.length;
    return n ? 1 - n * moreShare(player) : 1;
  }

  /** The next puzzle of a lesson (the main Solve): the normal flow (pickNext over the books not switched off)
      with the player's weight (flowWeight), or one of the books marked «more often» (weight CONFIG.bookPick.priority
      each) — a puzzle from it at random. The weight 0 and no book marked — the normal flow all the same. */
  function pickLesson(player) {
    const W = CONFIG.bookPick, B = lessonBooks(player), flow = mixOf(B.flow);
    const ways = [{ w: flowWeight(player), vol: flow }].concat(B.more.map(v => ({ w: W.priority, vol: v })));
    const way = weightedPick(ways, x => x.w) || ways[0];
    return (way.vol === flow ? pickNext(flow, player) : pickRandom(way.vol, player)) || pickNext(flow, player);
  }

  return { getVolumes, getVolume, getMixed, pickNext, pickRandom, pickLesson, lessonBooks, moreShare, flowShare, flowWeight, ratingWeight, parseCSV, isValid, parseBook };
})();
