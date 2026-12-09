/* game/progress.js — players and their progress: Elo rating, points, lessons,
   best result per puzzle, a short history of solved puzzles, language and gender.
   Saved in localStorage; syncing between devices is game/cloud.js. Players are keyed by a stable id (name and avatar can be
   edited). Saved in localStorage and, when the page runs as a claude.ai artifact,
   synced through the artifact database. */
const Progress = (function () {
  // Who the child can be: one row of six in the picker.
  const AVATARS = ['🦸', '🧚', '🧑‍🚀', '🦄', '🐱', '🦖'];
  // Avatar names (for screen readers / a default name) are in ui/texts.js.
  // Avatars from earlier versions stay valid until the player picks a new one.
  const LEGACY_AVATARS = ['🧙', '🥷', '🧜', '🤖', '👑', '🦉', '🐬', '🐉', '🐶', '🚀', '🌈', '⚡', '🦊', '🐻', '🐼', '🐯', '🦁', '🐸', '🐵', '🐰', '🐨', '🐙', '🐧'];
  const validAvatar = a => AVATARS.includes(a) || LEGACY_AVATARS.includes(a);
  const SCHEMA = 2;
  const NAME_MAX = 14;
  const HISTORY_MAX = 400;   // last puzzles kept per player for the history screen
  const LEVEL_MAX = 3000;   // the puzzle level set by hand: 0 … LEVEL_MAX
  const S = { players: [], currentId: null, muted: !CONFIG.soundOnByDefault, lang: 'en', deleted: {} };
  const listeners = new Set();
  const changed = () => listeners.forEach(fn => fn());

  /* ---------- player records ---------- */
  const int = (x, min = 0) => (Number.isFinite(+x) ? Math.max(min, Math.round(+x)) : min);
  const cleanName = s => String(s || '').trim().slice(0, NAME_MAX);
  /** The puzzle level: a whole number 0 … LEVEL_MAX, or null (by the rating). */
  const cleanLevel = x => (x === null || x === undefined || x === '' || !Number.isFinite(+x) ? null : Math.min(LEVEL_MAX, Math.max(0, Math.round(+x))));
  /** What the puzzles are picked by: the level set by hand, else the rating. */
  const levelOf = p => (p && p.level != null ? p.level : p ? p.rating : CONFIG.rating.start);

  function fresh(id, name, avatar, now = Date.now()) {
    return {
      id, v: SCHEMA, name: cleanName(name) || Texts.t('defaultName'), avatar: validAvatar(avatar) ? avatar : AVATARS[0],
      rating: CONFIG.rating.start, bestRating: CONFIG.rating.start,
      points: 0, played: 0, clean: 0, best: {}, recent: [], lesson: null, lessonsDone: 0,
      pauseSec: CONFIG.mistakePauseSec, lang: 'en', gender: 'n', history: [], openings: {},
      level: null,   // the puzzle level set by a grown-up (null — by the rating); the rating itself is never edited
      openingShare: CONFIG.drill.defaultShare,   // % of a lesson's cards that are opening cards (game/drill.js)
      drill: { on: {}, mv: {} },   // openings studied in lessons (on[id]) and the level of each learned move (mv['<position> <uci>'])
      createdAt: now, updatedAt: now,
    };
  }

  /** Validate a stored/remote record. Old-schema records keep only id, name and avatar. */
  function sanitize(id, v) {
    if (!v || typeof v !== 'object' || typeof id !== 'string' || !/^[\w.~:@+-]{1,60}$/.test(id)) return null;
    const p = fresh(id, v.name, v.avatar, int(v.createdAt));
    p.updatedAt = int(v.updatedAt);
    if (v.pauseSec !== undefined) p.pauseSec = Math.min(30, int(v.pauseSec));
    if (Texts.isLang(v.lang)) p.lang = v.lang;
    if (Texts.isGender(v.gender)) p.gender = v.gender;
    p.level = cleanLevel(v.level);
    if (CONFIG.drill.shares.includes(+v.openingShare)) p.openingShare = +v.openingShare;
    if (v.v !== SCHEMA) return p;
    if (v.drill && typeof v.drill === 'object') {
      for (const id of Object.keys(v.drill.on || {}).slice(0, 200)) if (v.drill.on[id]) p.drill.on[String(id).slice(0, 40)] = true;
      for (const id of Object.keys(v.drill.fam || {}).slice(0, 200)) if (v.drill.fam[id]) (p.drill.fam = p.drill.fam || {})[String(id).slice(0, 40)] = true;
      // the levels: "<position> <move>" → level (game/drill.js)
      for (const k of Object.keys(v.drill.mv || {}).slice(0, 10000)) p.drill.mv[String(k).slice(0, 140)] = Math.min(CONFIG.drill.topLevel, int(v.drill.mv[k]));
      // the old format (per opening) — converted to mv right here when the openings are loaded
      for (const id of Object.keys(v.drill.lv || {}).slice(0, 200)) {
        const src = v.drill.lv[id] || {}, dst = (p.drill.lv = p.drill.lv || {})[String(id).slice(0, 40)] = {};
        for (const k of Object.keys(src).slice(0, 2000)) dst[String(k).slice(0, 100)] = Math.min(CONFIG.drill.topLevel, int(src[k]));
      }
      try { if (typeof Content !== 'undefined' && Content.ready()) Drill.migrate(p); } catch (e) { /* stays as it is */ }
    }
    p.rating = int(v.rating, CONFIG.rating.floor);
    p.bestRating = Math.max(p.rating, int(v.bestRating));
    p.points = int(v.points); p.played = int(v.played); p.clean = int(v.clean); p.lessonsDone = int(v.lessonsDone);
    if (v.best && typeof v.best === 'object') {
      for (const k of Object.keys(v.best).slice(0, 50000)) p.best[String(k).slice(0, 40)] = Math.min(CONFIG.points.clean, int(v.best[k]));
    }
    if (Array.isArray(v.history)) p.history = v.history.slice(0, HISTORY_MAX).map(cleanEntry).filter(Boolean);
    if (v.openings && typeof v.openings === 'object') {
      for (const k of Object.keys(v.openings).slice(0, 100)) { const o = v.openings[k] || {}; p.openings[String(k).slice(0, 40)] = { n: int(o.n), best: int(o.best), t0: int(o.t0), got: int(o.got) }; }
    }
    if (Array.isArray(v.recent)) p.recent = v.recent.filter(x => typeof x === 'string').map(x => x.slice(0, 40)).slice(0, 50);
    const L = v.lesson;
    if (L && typeof L === 'object') p.lesson = { num: int(L.num, 1), pts: int(L.pts), n: int(L.n), clean: int(L.clean), r0: int(L.r0) };
    return p;
  }
  /** One history entry: t time (ms), id puzzle, v book id, r puzzle rating, s points (2 clean / 1 mistakes / 0 arrows),
      d rating change, R rating after. Newest first. An opening run: k 'o', id the opening, s its points.
      An opening card: k 'd', id the opening, v the position (FEN), m our move ('1…c5'), x how it went
      ('shown' — introduced, 'ok' — played right, 'fail' — a mistake), r the move's level after, s points (0/1).
      A rating set by hand (only in old histories — the rating can't be edited any more): k 'r', id 'set', r before, d the change, R after. */
  function cleanEntry(e) {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string') return null;
    const o = e.k === 'o';   // an opening run: s = points earned, not 0..2
    const out = { t: int(e.t), id: e.id.slice(0, 40), v: String(e.v || '').slice(0, 40), r: int(e.r), s: Math.min(o ? 99 : 2, int(e.s)),
      d: Number.isFinite(+e.d) ? Math.round(+e.d) : 0, R: int(e.R) };
    if (o) out.k = 'o';
    if (e.k === 'r') { out.k = 'r'; out.s = 0; }
    if (e.k === 'd') {
      out.k = 'd'; out.v = String(e.v || '').slice(0, 100);
      if (e.m) out.m = String(e.m).slice(0, 24);
      if (['shown', 'ok', 'fail'].includes(e.x)) out.x = e.x;
    }
    return out;
  }

  function load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(CONFIG.storageKey) || 'null'); } catch (e) { /* storage unavailable */ }
    if (!raw) {   // first run of this version: carry over names and avatars
      for (const k of CONFIG.legacyStorageKeys || []) {
        try { raw = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { raw = null; }
        if (raw) break;
      }
    }
    if (raw && typeof raw === 'object') {
      if (Array.isArray(raw.players)) S.players = raw.players.map(p => { const v = sanitize(p && p.id, p); if (v) v.synced = !!p.synced && p.v === SCHEMA; return v; }).filter(Boolean);
      S.currentId = raw.currentId || null;
      if (typeof raw.muted === 'boolean') S.muted = raw.muted;
      if (Texts.isLang(raw.lang)) S.lang = raw.lang;
      if (raw.deleted && typeof raw.deleted === 'object') S.deleted = raw.deleted;
    }
    ensureCurrent(); save();
  }
  function save() {
    try { localStorage.setItem(CONFIG.storageKey, JSON.stringify({ players: S.players, currentId: S.currentId, muted: S.muted, lang: S.lang, deleted: S.deleted })); } catch (e) { /* ignore */ }
    if (typeof Account !== 'undefined') Account.progressSaved();   // signed in: the family goes to the account (game/account.js)
  }

  /* ---------- the family as one whole (game/account.js keeps it in the Google account) ---------- */
  /** JSON with the keys sorted: the same data → the same text, whatever order the fields were set in. */
  function canon(v) {
    return JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
      ? Object.keys(x).sort().reduce((o, key) => { o[key] = x[key]; return o; }, {}) : x));
  }
  /** All players with everything they have — what moves between devices. Who is chosen now and the sound stay here. */
  const family = () => ({ players: S.players.map(p => { const o = Object.assign({}, p); delete o.synced; return o; }) });
  /** The family as this version keeps it (what applyFamily would make of it): to compare versions written by
      different versions of the app — fields one keeps and another doesn't are not a difference. */
  const normFamily = v => ({ players: (v && Array.isArray(v.players) ? v.players : []).map(p => sanitize(p && p.id, p)).filter(Boolean)
    .map(x => { delete x.synced; return x; }) });
  const hasProgress = p => !!(p && (p.played || p.points || p.lessonsDone || (p.history || []).length || Object.keys(p.openings || {}).length
    || Object.keys((p.drill && p.drill.mv) || {}).length || Object.keys((p.drill && p.drill.lv) || {}).length));
  /** Nothing to lose: no player has played anything (names and avatars alone don't count). */
  const familyEmpty = v => !v || !(v.players || []).some(hasProgress);
  /** Replace the whole family with v (from the account). */
  function applyFamily(v) {
    S.players = (v && Array.isArray(v.players) ? v.players : []).map(p => { const x = sanitize(p && p.id, p); if (x) x.synced = false; return x; }).filter(Boolean);
    ensureCurrent(); if (current()) S.lang = current().lang;
    save(); changed();
  }
  function ensureCurrent() { if (!S.players.find(p => p.id === S.currentId)) S.currentId = S.players[0] ? S.players[0].id : null; }
  const current = () => S.players.find(p => p.id === S.currentId) || null;
  function setCurrent(id) { S.currentId = id; const p = current(); if (p) S.lang = p.lang; save(); }
  function addPlayer(name, avatarIdx, pauseSec, lang, gender, level, openingShare) {
    const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const p = fresh(id, cleanName(name) || Texts.avName(avatarIdx), AVATARS[avatarIdx]);
    if (pauseSec !== undefined) p.pauseSec = Math.min(30, int(pauseSec));
    if (Texts.isLang(lang)) p.lang = S.lang = lang;
    if (Texts.isGender(gender)) p.gender = gender;
    if (level !== undefined) p.level = cleanLevel(level);
    if (CONFIG.drill.shares.includes(+openingShare)) p.openingShare = +openingShare;
    p.synced = false;
    S.players.push(p); S.currentId = p.id; save(); Cloud.push(p, 50);
    return p;
  }
  /** Rename / change avatar / settings. Progress stays attached to the id. */
  /** level: a number — puzzles of that level; null — by the rating; undefined — leave as is. */
  function updatePlayer(id, { name, avatarIdx, pauseSec, lang, gender, level, openingShare }) {
    const p = S.players.find(x => x.id === id); if (!p) return null;
    if (name !== undefined) p.name = cleanName(name) || p.name;
    if (avatarIdx !== undefined && AVATARS[avatarIdx]) p.avatar = AVATARS[avatarIdx];
    if (pauseSec !== undefined) p.pauseSec = Math.min(30, int(pauseSec));
    if (Texts.isLang(lang)) { p.lang = lang; if (p.id === S.currentId) S.lang = lang; }
    if (Texts.isGender(gender)) p.gender = gender;
    if (level !== undefined) p.level = cleanLevel(level);
    if (openingShare !== undefined && CONFIG.drill.shares.includes(+openingShare)) p.openingShare = +openingShare;
    touch(p);
    return p;
  }
  /** Delete a player for good. In the cloud the record is replaced by a small tombstone
      ({ deleted: true }) so that other devices drop it too instead of uploading it again. */
  function removePlayer(id) {
    const p = S.players.find(x => x.id === id); if (!p) return false;
    S.players = S.players.filter(x => x !== p);
    S.deleted[id] = Date.now();
    const ids = Object.keys(S.deleted); if (ids.length > 200) delete S.deleted[ids[0]];
    if (S.currentId === id) S.currentId = null;
    ensureCurrent(); if (current()) S.lang = current().lang;
    save(); changed();
    Cloud.markDeleted(id);
    return true;
  }
  function touch(p) { p.updatedAt = Date.now(); p.synced = false; save(); Cloud.push(p); }
  function setMuted(v) { S.muted = !!v; save(); }

  /* ---------- rating, points, lessons ---------- */
  /** Expected score of the player against a puzzle (Elo). */
  const expected = (r, puzzleRating) => 1 / (1 + Math.pow(10, (puzzleRating - r) / 400));

  /** Points for a finished puzzle: { mistakes, hints, guided } → 2 / 1 / 0. A hint counts as a mistake. */
  function pointsFor(result) {
    const P = CONFIG.points;
    return result.guided ? P.shown : result.mistakes || result.hints ? P.withMistakes : P.clean;
  }

  function lessonOf(p) {
    if (!p.lesson) p.lesson = { num: p.lessonsDone + 1, pts: 0, n: 0, clean: 0, r0: p.rating };
    return p.lesson;
  }

  /** Record one finished puzzle. Returns what changed, for the screens to show. */
  function record(p, puzzle, result) {
    const L = lessonOf(p);   // opened before the rating changes, so r0 is the rating at the lesson start
    const pts = pointsFor(result), win = pts === CONFIG.points.clean && !result.guided && !result.mistakes && !result.hints;
    const R = CONFIG.rating, before = p.rating;
    const pr = puzzle.rating || p.rating;
    p.rating = Math.max(R.floor, Math.round(p.rating + R.k * ((win ? 1 : 0) - expected(p.rating, pr))));
    p.bestRating = Math.max(p.bestRating, p.rating);
    p.points += pts; p.played++; if (win) p.clean++;
    const had = p.best[puzzle.id];
    p.best[puzzle.id] = had === undefined ? pts : Math.max(had, pts);
    p.recent = [puzzle.id].concat(p.recent.filter(x => x !== puzzle.id)).slice(0, 40);
    p.history.unshift({ t: Date.now(), id: puzzle.id, v: puzzle.vol || '', r: int(puzzle.rating), s: pts, d: p.rating - before, R: p.rating });
    if (p.history.length > HISTORY_MAX) p.history.length = HISTORY_MAX;

    L.pts += pts; L.n++; if (win) L.clean++;
    const lessonDone = closeLesson(p, L);
    touch(p);
    return { points: pts, win, rating: p.rating, delta: p.rating - before, lesson: lessonDone || Object.assign({}, L), lessonDone };
  }
  /** The lesson is complete when its points reach the goal: returns the finished lesson. */
  function closeLesson(p, L) {
    if (L.pts < CONFIG.lessonGoal) return null;
    const done = Object.assign({}, L, { pts: Math.min(L.pts, CONFIG.lessonGoal), r1: p.rating });
    p.lessonsDone++; p.lesson = null;
    return done;
  }

  /** An opening's points window (CONFIG.openings.windowHours): { t0, got } — when it
      started and the best result earned in it; null when no window is open now. */
  function openingWindow(p, id, now = Date.now()) {
    const o = p.openings && p.openings[id], W = CONFIG.openings.windowHours * 3600e3;
    return o && o.t0 && now - o.t0 < W ? { t0: o.t0, got: o.got, ends: o.t0 + W } : null;
  }
  /** Record a finished opening run: the child gets only the points not earned yet in
      the current window (they go to the player and the lesson; no rating change); the
      run goes to the history; the best result per opening is kept. */
  function recordOpening(p, id, total) {
    const L = lessonOf(p), now = Date.now();
    total = int(total);
    const o = Object.assign({ n: 0, best: 0, t0: 0, got: 0 }, p.openings[id]);
    if (!openingWindow(p, id, now)) { o.t0 = now; o.got = 0; }
    const before = o.got, award = Math.max(0, total - before);
    o.got = Math.max(before, total); o.n++; o.best = Math.max(o.best, total);
    p.openings[id] = o;
    p.points += award; L.pts += award;
    p.history.unshift({ t: now, id, v: '', r: total, s: award, d: 0, R: p.rating, k: 'o' });
    if (p.history.length > HISTORY_MAX) p.history.length = HISTORY_MAX;
    const lessonDone = closeLesson(p, L);
    touch(p);
    return { award, total, before, lesson: lessonDone || Object.assign({}, L), lessonDone };
  }

  /* ---------- opening cards (game/drill.js) ---------- */
  /** Study an opening in lessons, or stop. */
  function setDrillOn(p, id, on) {
    p.drill = p.drill || { on: {}, lv: {} };
    if (on) p.drill.on[id] = true; else delete p.drill.on[id];
    touch(p);
  }
  /** "All familiar" for an opening: its moves skip meeting by the arrow (at least level 1). */
  function setDrillFam(p, id, on) {
    p.drill = p.drill || { on: {}, mv: {} };
    p.drill.fam = p.drill.fam || {};
    if (on) p.drill.fam[id] = true; else delete p.drill.fam[id];
    if (!Object.keys(p.drill.fam).length) delete p.drill.fam;
    touch(p);
  }
  /** A finished opening card (game/drill.js). r = { kind, okKeys, failNode, point }:
      kind — the target: 'shown' (met, level 0 → 1) | 'clean' | 'alt' (+points, +1 level) | 'wrong'
      (−1 level), or 'route-fail' (a mistake on the way: that move −1 level, a green one back to yellow);
      okKeys — our moves on the way played right (+1 level each, up to topLevel); point — the way
      was played to the target (+points). Points go to the player and the lesson (no rating change).
      History: the target's result, or the move missed on the way (a right way is not written). */
  function recordDrill(p, card, r) {
    const D = CONFIG.drill, L = lessonOf(p);
    p.drill = p.drill || { on: {}, mv: {} };
    // levels are per move in a position (Drill.setLevel → drill.mv), whatever opening the card came from
    const gid = card.g.id, set = (k, x) => Drill.setLevel(p, gid, k, x);
    for (const k of r.okKeys || []) set(k, Math.min(D.topLevel, Math.max(D.maxLevel, Drill.stored(p, gid, k) + 1)));
    const label = n => `${n.parent.state.full}${n.parent.state.turn === 'w' ? '.' : '…'}${n.san}`;
    const entry = (n, x, after, s) => ({ t: Date.now(), id: card.g.id, v: ChessCore.toFEN(n.parent.state), m: label(n), x, r: after, s, d: 0, R: p.rating, k: 'd' });
    // a missed move: a green one back to yellow (greenLevel − 1), others one level down
    const down = x => (x >= D.greenLevel ? D.greenLevel - 1 : Math.max(0, x - 1));
    let pts = r.point ? D.points : 0, before = Drill.levelOf(p, card.g.id, card.key), after = before, e;
    if (r.kind === 'route-fail') {
      const k = Drill.keyOf(r.failNode.parent.state);
      const after1 = down(Drill.levelOf(p, gid, k));
      set(k, after1);
      e = entry(r.failNode, 'fail', after1, 0);
    } else {
      // the target: a red move up to maxLevel; a yellow or green leaf further (up to topLevel)
      after = r.kind === 'shown' ? Math.max(before, 1) : r.kind === 'wrong' ? down(before)
        : Math.min(before < D.maxLevel ? D.maxLevel : D.topLevel, before + 1);
      if (r.kind === 'clean' || r.kind === 'alt') pts += D.points;
      set(card.key, after);
      e = entry(card.move, r.kind === 'shown' ? 'shown' : r.kind === 'wrong' ? 'fail' : 'ok', after, pts);
    }
    e.s = pts;
    p.points += pts; L.pts += pts;
    p.history.unshift(e);
    if (p.history.length > HISTORY_MAX) p.history.length = HISTORY_MAX;
    const lessonDone = closeLesson(p, L);
    touch(p);
    return { points: pts, before, level: after, learned: r.kind !== 'route-fail' && before < D.maxLevel && after >= D.maxLevel, routeFail: r.kind === 'route-fail',
      lesson: lessonDone || Object.assign({}, L), lessonDone };
  }

  /** Ticks for a volume: how many puzzles were met / solved / solved cleanly. */
  function volumeStats(p, vol) {
    let seen = 0, solved = 0, clean = 0;
    for (const z of vol.puzzles) {
      const b = p ? p.best[z.id] : undefined;
      if (b === undefined) continue;
      seen++; if (b >= CONFIG.points.withMistakes) solved++; if (b >= CONFIG.points.clean) clean++;
    }
    return { n: vol.puzzles.length, seen, solved, clean };
  }

  return {
    AVATARS, NAME_MAX, HISTORY_MAX, LEVEL_MAX, state: S, load, save, current, setCurrent, addPlayer, updatePlayer, removePlayer, setMuted, levelOf,
    record, recordOpening, openingWindow, setDrillOn, setDrillFam, recordDrill, pointsFor, expected, lessonOf, volumeStats,
    family, normFamily, familyEmpty, applyFamily, canon, hasProgress,
    initCloud: () => Cloud.init(), markBusy: (id, on) => Cloud.markBusy(id, on),
    onChange: fn => listeners.add(fn),
    // for game/cloud.js only
    _sync: { sanitize, int, ensureCurrent, changed },
  };
})();
