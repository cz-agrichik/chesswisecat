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
  const HISTORY_MAX = 1500;   // last entries kept per player for the history screen (puzzles, openings, games; 400 before v96)
  const LEVEL_MAX = 3000;   // the puzzle level set by hand: 0 … LEVEL_MAX
  const GAMES_MAX = 100;    // finished games kept per player (the oldest go); games being played (with Maia) — up to 20
  const GAME_NAME_MAX = 80, GAME_DESC_MAX = 1000;   // a game's name (one line) and description (lines), as the child typed them
  // how a game ended; 'time' (lost on time) and 'agreed' (a draw agreed) — only games played elsewhere (with v141)
  const GAME_ENDS = ['mate', 'stalemate', 'repetition', 'fifty', 'material', 'resign', 'time', 'agreed'];
  /** A game the child played elsewhere (Lichess, a club, a PGN — «В мои игры», app/game.js), not with Maia: its id
      'g_…' (a game with Maia — 'g' and the time in base 36, never «_»); e — the opponent's Elo, me — the child's
      (600…2600, as Maia's levels: the analysis counts with them), op — the opponent's name, oe / ye — the Elo as
      written (none — not known), src — where from ('pgn' | 'lichess:<id>' | 'chesscom:live|daily:<id>'). */
  const isOuterGame = g => !!g && typeof g.id === 'string' && g.id.startsWith('g_');
  const BOOK_MODES = ['p', 'off'];   // a book in lessons: more often / switched off (player.books)
  const validFlow = x => Number.isInteger(x) && x >= 0 && x <= CONFIG.bookPick.max;   // player.bookFlow
  const S = { players: [], currentId: null, muted: !CONFIG.soundOnByDefault, lang: 'en', deleted: {} };
  const listeners = new Set();
  const changed = () => listeners.forEach(fn => fn());

  /* ---------- player records ---------- */
  const int = (x, min = 0) => (Number.isFinite(+x) ? Math.max(min, Math.round(+x)) : min);
  const cleanName = s => String(s || '').trim().slice(0, NAME_MAX);
  /** «Ошибки» (app/mistakes.js): the child's mistakes taken from the analyses of their games, to play again — with the
      good answers and how each went; in the progress (synced, with v143), the analysis itself stays on the device.
      [{ id: gameId:ply, gid, ply, fen0 (null — the first move), opp (the opponent's move before; null), fen, uci —
      the mistake, cls, theme, col, alts — the good answers (UCI), lv, t, n, ok, lrn, s ('clean'|'mistakes'|'shown'|
      null), last }], newest first, up to MBOOK_MAX (the oldest go). */
  const MB_V = 10;   // the book keeps the mistakes of the analysis from this version (app/game.js MK_V) on
  const MBOOK_MAX = 400, MB_THEMES = [8, 0, 1, 2, 3, 4, 5, 11, 6, 7, 10],   // 6, 7 — the aside folders (v156); 10 — «Обжалованные» (v159);
    // 11 — «недооценили ответ соперника» (v161)
    MB_S = ['clean', 'mistakes', 'shown'];
  const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/, FEN_RE = /^[1-8pnbrqkPNBRQK/]{15,71} [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d{1,4} \d{1,4}$/;
  function cleanMbookItem(x) {
    if (!x || typeof x !== 'object') return null;
    const id = String(x.id || ''), gid = String(x.gid || '');
    if (!/^g\w{1,23}:\d{1,4}$/.test(id) || !/^g\w{1,23}$/.test(gid) || !id.startsWith(gid + ':')) return null;
    if (!FEN_RE.test(String(x.fen || '')) || !UCI_RE.test(String(x.uci || '')) || !MB_THEMES.includes(+x.theme)) return null;
    const out = { id, gid, ply: int(x.ply), fen0: FEN_RE.test(String(x.fen0 || '')) ? x.fen0 : null, opp: UCI_RE.test(String(x.opp || '')) ? x.opp : null,
      fen: x.fen, uci: x.uci, cls: Math.min(6, int(x.cls)), theme: +x.theme, col: ['r', 'y', 'n', 'g', 'i'].includes(x.col) ? x.col : 'n',
      alts: (Array.isArray(x.alts) ? x.alts : []).filter(u => UCI_RE.test(String(u))).slice(0, 12),
      lv: Math.min(3000, int(x.lv)) || null, t: int(x.t), n: int(x.n), ok: int(x.ok), lrn: int(x.lrn), s: MB_S.includes(x.s) ? x.s : null, last: int(x.last),
      v: int(x.v) };
    // the analysis's version (v157): found by the rules before 10 (development by pawns too, a tricky move a mistake, no
    // deeper check) — not kept
    if (out.v < MB_V) return null;
    // «не ошибка на нашем уровне»: from which level it is a mistake (up.lv of the analysis; none — not even at 2600)
    if (out.theme === 7) out.ulv = Math.min(3000, int(x.ulv)) || null;
    if (!out.fen0) out.opp = null;
    return out;
  }
  function cleanMbook(v) {
    const out = [], seen = new Set();
    for (const x of Array.isArray(v) ? v : []) { const c = cleanMbookItem(x); if (c && !seen.has(c.id)) { seen.add(c.id); out.push(c); } }
    return out.sort((a, b) => b.t - a.t).slice(0, MBOOK_MAX);
  }
  /** The player's nicknames on chess sites (Lichess, Chess.com…): by them a game from elsewhere knows the child's side
      (app/game.js «В мои игры»). Up to NICKS_MAX, each up to NICK_MAX letters, no repeats (letter case aside). */
  const NICKS_MAX = 10, NICK_MAX = 40;
  function cleanNicks(v) {
    const out = [], seen = new Set();
    for (const x of Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;\n]/) : []) {
      const n = String(x || '').replace(/\s+/g, ' ').trim().slice(0, NICK_MAX).trim();
      if (n && !seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); out.push(n); }
      if (out.length >= NICKS_MAX) break;
    }
    return out;
  }
  /** The level the child's games are analysed at (v157, «Ошибки ищем на уровне …»: who of that level would have played
      what — the themes, «не ошибка на нашем уровне»): MK_MIN…MK_MAX by MK_STEP; none — MK_LEVEL. */
  const MK_LEVEL = 800, MK_MIN = 600, MK_MAX = 2600, MK_STEP = 100;
  const cleanMkLevel = x => (Number.isFinite(+x) && x !== null && x !== '' ? Math.min(MK_MAX, Math.max(MK_MIN, Math.round(+x / MK_STEP) * MK_STEP)) : MK_LEVEL);
  const mkLevel = p => cleanMkLevel(p && p.mklv);
  function setMkLevel(p, v) {
    const lv = cleanMkLevel(v);
    if (lv === MK_LEVEL) delete p.mklv; else p.mklv = lv;
    touch(p);
    return lv;
  }
  /** The volumes of «Ошибки» the lessons take (v162; player.mkOn — their themes): a switch on each — the themes and
      «без темы» (6); «не нашего уровня» (7) and «Обжалованные» (10) — none. Nothing on (the default) — no mistakes in the
      lessons or in «Играть мои ошибки», whatever the share (mkShareOf). */
  const MK_ON = [8, 0, 1, 2, 3, 4, 5, 11, 6];
  const cleanMkOn = v => (Array.isArray(v) ? MK_ON.filter(th => v.some(x => +x === th)) : []);
  const mkOn = p => cleanMkOn(p && p.mkOn);
  /** A volume on or off; the first one on with the share at 0 — the share goes to «Потихоньку» (20%), so that it shows. */
  function setMkOn(p, th, on) {
    const was = mkOn(p), next = on ? cleanMkOn(was.concat(th)) : was.filter(x => x !== +th);
    if (next.length) p.mkOn = next; else delete p.mkOn;
    if (on && !was.length && next.length && !(p.mistakeShare > 0)) p.mistakeShare = CONFIG.drill.shares[1];
    touch(p);
    return next;
  }
  /** The share of a lesson's cards that are mistakes, as it works: 0 while no volume is on. */
  const mkShareOf = p => (mkOn(p).length ? (p && p.mistakeShare) || 0 : 0);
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
      mistakeShare: 0,   // % of a lesson's cards that are the player's mistakes (app/mistakes.js; with openings above 100 — no puzzles)
      drill: { on: {}, mv: {} },   // openings studied in lessons (on[id]) and the level of each learned move (mv['<position> <uci>'])
      books: {},   // a book in lessons (the main Solve): 'p' — more often, 'off' — never; not there — as usual (CONFIG.bookPick)
      bookFlow: CONFIG.bookPick.main,   // the weight of the normal flow beside the books marked «more often» (0…CONFIG.bookPick.max)
      gameRating: CONFIG.game.rating.start,   // the game rating: Elo by the games with Maia started with «Играть»
      ratedGames: [],   // those games still being played (ids): rated once they end (settleRated)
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
    if (CONFIG.drill.shares.includes(+v.mistakeShare)) p.mistakeShare = +v.mistakeShare;
    if (validFlow(v.bookFlow)) p.bookFlow = v.bookFlow;
    const nicks = cleanNicks(v.nicks); if (nicks.length) p.nicks = nicks;
    const mbook = cleanMbook(v.mbook); if (mbook.length) p.mbook = mbook;
    const mklv = cleanMkLevel(v.mklv); if (mklv !== MK_LEVEL) p.mklv = mklv;
    const mkon = cleanMkOn(v.mkOn); if (mkon.length) p.mkOn = mkon;
    if (v.books && typeof v.books === 'object') {
      for (const k of Object.keys(v.books).slice(0, 200)) if (BOOK_MODES.includes(v.books[k])) p.books[String(k).slice(0, 40)] = v.books[k];
    }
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
    if (Array.isArray(v.games)) { const gs = v.games.map(cleanGame).filter(Boolean); if (gs.length) p.games = gs.slice(0, GAMES_MAX + 20); }
    if (v.gameRating !== undefined && v.gameRating !== null) p.gameRating = int(v.gameRating, CONFIG.game.rating.floor);
    if (Array.isArray(v.ratedGames)) p.ratedGames = v.ratedGames.filter(x => typeof x === 'string' && /^g\w{1,23}$/.test(x)).slice(0, 20);
    const L = v.lesson;
    if (L && typeof L === 'object') p.lesson = { num: int(L.num, 1), pts: int(L.pts), n: int(L.n), clean: int(L.clean), r0: int(L.r0) };
    return p;
  }
  /** One history entry: t time (ms), id puzzle, v book id, r puzzle rating, s points (2 clean / 1 mistakes / 0 arrows),
      d rating change, R rating after. Newest first. An opening run: k 'o', id the opening, s its points.
      An opening card: k 'd', id the opening, v the position (FEN), m our move ('1…c5'), x how it went
      ('shown' — introduced, 'ok' — played right, 'fail' — a mistake), r the move's level after, s points (0/1).
      A rating set by hand (only in old histories — the rating can't be edited any more): k 'r', id 'set', r before, d the change, R after.
      A game with Maia: k 'g', id the game, v 'start' (begun) or how it ended for the child ('win' | 'loss' | 'draw'),
      r Maia's level, m the child's colour ('w' | 'b'), x why it ended (GAME_ENDS), s 0, d 0, R the rating (unchanged). */
  function cleanEntry(e) {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string') return null;
    if (e.k === 'g') {
      const v = ['start', 'win', 'loss', 'draw'].includes(e.v) ? e.v : 'start';
      const out = { t: int(e.t), id: e.id.slice(0, 24), v, r: int(e.r), s: 0, d: 0, R: int(e.R), k: 'g', m: e.m === 'b' ? 'b' : 'w' };
      if (v !== 'start' && GAME_ENDS.includes(e.x)) out.x = e.x;
      return out;
    }
    if (e.k === 'm') {   // a mistake of the child's own played again («Ошибки», app/mistakes.js)
      const x = ['clean', 'mistakes', 'shown'].includes(e.x) ? e.x : 'shown';
      return { t: int(e.t), id: e.id.slice(0, 40), v: String(e.v || '').slice(0, 100), r: int(e.r), s: Math.min(2, int(e.s)), d: 0, R: int(e.R),
        k: 'm', m: String(e.m || '').slice(0, 24), x };
    }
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
  function addPlayer(name, avatarIdx, pauseSec, lang, gender, level, openingShare, bookFlow, mistakeShare) {
    const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const p = fresh(id, cleanName(name) || Texts.avName(avatarIdx), AVATARS[avatarIdx]);
    if (pauseSec !== undefined) p.pauseSec = Math.min(30, int(pauseSec));
    if (Texts.isLang(lang)) p.lang = S.lang = lang;
    if (Texts.isGender(gender)) p.gender = gender;
    if (level !== undefined) p.level = cleanLevel(level);
    if (CONFIG.drill.shares.includes(+openingShare)) p.openingShare = +openingShare;
    if (CONFIG.drill.shares.includes(+mistakeShare)) p.mistakeShare = +mistakeShare;
    if (validFlow(bookFlow)) p.bookFlow = bookFlow;
    p.synced = false;
    S.players.push(p); S.currentId = p.id; save(); Cloud.push(p, 50);
    return p;
  }
  /** Rename / change avatar / settings. Progress stays attached to the id. */
  /** level: a number — puzzles of that level; null — by the rating; undefined — leave as is. */
  function updatePlayer(id, { name, avatarIdx, pauseSec, lang, gender, level, openingShare, bookFlow, mistakeShare, nicks }) {
    const p = S.players.find(x => x.id === id); if (!p) return null;
    if (name !== undefined) p.name = cleanName(name) || p.name;
    if (avatarIdx !== undefined && AVATARS[avatarIdx]) p.avatar = AVATARS[avatarIdx];
    if (pauseSec !== undefined) p.pauseSec = Math.min(30, int(pauseSec));
    if (Texts.isLang(lang)) { p.lang = lang; if (p.id === S.currentId) S.lang = lang; }
    if (Texts.isGender(gender)) p.gender = gender;
    if (level !== undefined) p.level = cleanLevel(level);
    if (openingShare !== undefined && CONFIG.drill.shares.includes(+openingShare)) p.openingShare = +openingShare;
    if (mistakeShare !== undefined && CONFIG.drill.shares.includes(+mistakeShare)) p.mistakeShare = +mistakeShare;
    if (validFlow(bookFlow)) p.bookFlow = bookFlow;
    if (nicks !== undefined) { const n = cleanNicks(nicks); if (n.length) p.nicks = n; else delete p.nicks; }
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

  /** Points for a finished puzzle: { mistakes, guided } → 2 / 1 / 0. */
  function pointsFor(result) {
    const P = CONFIG.points;
    return result.guided ? P.shown : result.mistakes ? P.withMistakes : P.clean;
  }

  function lessonOf(p) {
    if (!p.lesson) p.lesson = { num: p.lessonsDone + 1, pts: 0, n: 0, clean: 0, r0: p.rating };
    return p.lesson;
  }

  /** Record one finished puzzle. Returns what changed, for the screens to show. */
  function record(p, puzzle, result) {
    const L = lessonOf(p);   // opened before the rating changes, so r0 is the rating at the lesson start
    const pts = pointsFor(result), win = pts === CONFIG.points.clean && !result.guided && !result.mistakes;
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

  /** A mistake of the child's own played again («Ошибки», app/mistakes.js): the points as a puzzle's (at once — 2, one
      slip — 1, the arrows — 0) go to the player and the lesson; no rating. The history: k 'm', id — the mistake
      (gameId:ply), v — the position before it (FEN), r — its theme, m — the move of the game («3.d3»), x — how it went
      ('clean' | 'mistakes' | 'shown'), s — the points (docs/DATA.md). mk = { id, fen, theme, move }. */
  function recordMistake(p, mk, result) {
    const L = lessonOf(p), pts = pointsFor(result);
    p.points += pts; L.pts += pts; L.n++; if (pts === CONFIG.points.clean) L.clean++;
    p.history.unshift({ t: Date.now(), id: String(mk.id).slice(0, 40), v: mk.fen, r: int(mk.theme), s: pts, d: 0, R: p.rating, k: 'm',
      m: String(mk.move).slice(0, 24), x: result.guided ? 'shown' : result.mistakes ? 'mistakes' : 'clean' });
    if (p.history.length > HISTORY_MAX) p.history.length = HISTORY_MAX;
    const lessonDone = closeLesson(p, L);
    touch(p);
    return { points: pts, lesson: lessonDone || Object.assign({}, L), lessonDone };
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

  /* ---------- books in lessons (core/puzzle-source.js → pickLesson) ---------- */
  /** How a book goes into lessons: 'p' (more often), 'off' (never) or '' (as usual). */
  const bookMode = (p, id) => (p && p.books && BOOK_MODES.includes(p.books[id]) ? p.books[id] : '');
  function setBookMode(p, id, mode) {
    p.books = p.books || {};
    if (BOOK_MODES.includes(mode)) p.books[id] = mode; else delete p.books[id];
    touch(p);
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

  /* ---------- games with Maia (app/game.js) ---------- */
  /** A stored game: id, t0 begun, t last move (ms), c the child's colour, e Maia's level, me the child's level
      (Maia tells how often players of it make the child's moves), m the moves (UCI, space-separated, from the
      start position), res how it ended for the child ('win' | 'loss' | 'draw'; none — still being played), why;
      nm its name, ds its description (both optional, typed on the games' list — kept with the game, so in the account too). */
  function cleanGame(g) {
    if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !/^g[\w]{1,23}$/.test(g.id)) return null;
    const lv = x => Math.min(2600, Math.max(600, int(x, 600)));
    const m = String(g.m || '').trim().replace(/\s+/g, ' ');
    const out = { id: g.id, t0: int(g.t0), t: int(g.t), c: g.c === 'b' ? 'b' : 'w', e: lv(g.e), me: lv(g.me),
      m: /^([a-h][1-8][a-h][1-8][qrbn]?( |$))*$/.test(m) ? m.slice(0, 5000) : '' };
    if (['win', 'loss', 'draw'].includes(g.res)) { out.res = g.res; out.why = GAME_ENDS.includes(g.why) ? g.why : 'resign'; }
    const nm = typeof g.nm === 'string' ? g.nm.replace(/\s+/g, ' ').trim().slice(0, GAME_NAME_MAX).trim() : '';
    if (nm) out.nm = nm;
    // the description: its lines kept (no more than one empty line in a row), the spaces at their ends dropped
    const ds = typeof g.ds === 'string' ? g.ds.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, GAME_DESC_MAX).trim() : '';
    if (ds) out.ds = ds;
    // a game played elsewhere: whom with, their Elo and the child's as written, where from
    const op = typeof g.op === 'string' ? g.op.replace(/\s+/g, ' ').trim().slice(0, 60).trim() : '';
    if (op) out.op = op;
    for (const k of ['oe', 'ye']) { const v = int(g[k], 0); if (v > 0 && v <= 4000) out[k] = v; }
    if (typeof g.src === 'string' && /^(pgn|lichess:[A-Za-z0-9]{8}|chesscom:(live|daily):\d{1,15})$/.test(g.src)) out.src = g.src;
    return out;
  }
  /** «В мои игры»: a game the child played elsewhere, finished (res, why), into the games — by when it was played
      (the list: newest first); no history entry, no game rating (not played here). Kept as the finished games are:
      the newest GAMES_MAX — an older one may not stay (then null). x: { t0, c, m, res, why, nm?, ds?, op?, oe?, ye?, src?, me }. */
  function addOuterGame(p, x) {
    const id = 'g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const lv = v => (v > 0 ? v : 0);
    const g = cleanGame(Object.assign({}, x, { id, t: x.t0, e: lv(x.oe) || 1500, me: lv(x.ye) || x.me }));
    if (!g || !g.res) return null;
    const all = (p.games || []).slice(), at = all.findIndex(y => y.res && y.t < g.t);
    all.splice(at < 0 ? all.length : at, 0, g);
    p.games = all.filter(y => !y.res).slice(0, 20).concat(all.filter(y => y.res).slice(0, GAMES_MAX));
    touch(p);
    return gameOf(p, id);
  }
  const gameMoves = g => (g.m ? g.m.split(' ') : []);
  const gameOf = (p, id) => (p && p.games || []).find(g => g.id === id) || null;
  function gameEntry(p, g, v) {
    const e = { t: Date.now(), id: g.id, v, r: g.e, s: 0, d: 0, R: p.rating, k: 'g', m: g.c };
    if (v !== 'start') e.x = g.why;
    p.history.unshift(e);
    if (p.history.length > HISTORY_MAX) p.history.length = HISTORY_MAX;
  }
  /** Maia's level for a rated game: the game rating on the level's step, within the levels Maia has. */
  function gameLevel(p) {
    const G = CONFIG.game, r = p ? p.gameRating : G.rating.start;
    return Math.min(G.max, Math.max(G.min, Math.round(r / G.step) * G.step));
  }
  /** The rated games that have ended (here or in the app) change the game rating, once: Elo against Maia's level,
      a win 1, a draw ½, a loss 0. A game deleted before its end — not rated. The changes: [{ id, before, after }]. */
  function settleRated(p) {
    const R = CONFIG.game.rating, out = [];
    const left = [];
    for (const id of p.ratedGames || []) {
      const g = gameOf(p, id);
      if (!g) continue;
      if (!g.res) { left.push(id); continue; }
      const s = g.res === 'win' ? 1 : g.res === 'draw' ? 0.5 : 0, before = p.gameRating;
      p.gameRating = Math.max(R.floor, Math.round(before + R.k * (s - expected(before, g.e))));
      out.push({ id, before, after: p.gameRating });
    }
    if (out.length || left.length !== (p.ratedGames || []).length) { p.ratedGames = left; touch(p); }
    return out;
  }
  const isRated = (p, id) => (p && p.ratedGames || []).includes(id);
  /** A new game: the child's colour, Maia's level, the child's level; rated — the game rating changes at its end.
      Goes to the history as begun. */
  function startGame(p, { color, elo, me, rated }) {
    const now = Date.now();
    const g = cleanGame({ id: 'g' + now.toString(36) + Math.random().toString(36).slice(2, 5), t0: now, t: now, c: color, e: elo, me, m: '' });
    if (rated) p.ratedGames = [g.id].concat(p.ratedGames || []).slice(0, 20);
    const all = [g].concat(p.games || []);   // newest first
    p.games = all.filter(x => !x.res).slice(0, 20).concat(all.filter(x => x.res).slice(0, GAMES_MAX));
    gameEntry(p, g, 'start');
    touch(p);
    return g;
  }
  /** A move of the game (the child's or Maia's), saved at once: a game can be left and continued. */
  function gameMove(p, id, uci) {
    const g = gameOf(p, id); if (!g || g.res) return;
    g.m = g.m ? g.m + ' ' + uci : uci; g.t = Date.now();
    touch(p);
  }
  /** The end: how it went for the child and why. Goes to the history. A rated game — the game rating changes:
      { before, after } (else null). */
  function endGame(p, id, res, why) {
    const g = gameOf(p, id); if (!g || g.res) return null;
    g.res = res; g.why = why; g.t = Date.now();
    gameEntry(p, g, res);
    touch(p);
    return settleRated(p).find(x => x.id === id) || null;
  }
  /** A game's name and description (either empty — none): cleaned as when loaded, saved and sent to the account. */
  /** «Ошибки»: the book as it is now (app/mistakes.js), cleaned, newest first, kept and synced. */
  function setMistakeBook(p, list) {
    const b = cleanMbook(list);
    if (b.length) p.mbook = b; else delete p.mbook;
    touch(p);
  }
  function setGameInfo(p, id, { nm, ds }) {
    const g = gameOf(p, id); if (!g) return null;
    const c = cleanGame(Object.assign({}, g, { nm, ds }));
    if (c.nm) g.nm = c.nm; else delete g.nm;
    if (c.ds) g.ds = c.ds; else delete g.ds;
    touch(p);
    return g;
  }
  function deleteGame(p, id) {
    if (!gameOf(p, id)) return;
    p.games = p.games.filter(g => g.id !== id);
    if (!p.games.length) delete p.games;
    touch(p);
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
    AVATARS, NAME_MAX, HISTORY_MAX, cleanNicks, LEVEL_MAX, state: S, load, save, current, setCurrent, addPlayer, updatePlayer, removePlayer, setMuted, levelOf,
    record, recordMistake, recordOpening, openingWindow, setDrillOn, setDrillFam, recordDrill, pointsFor, expected, lessonOf, volumeStats, bookMode, setBookMode,
    startGame, gameMove, endGame, gameLevel, settleRated, isRated, deleteGame, setGameInfo, gameOf, gameMoves, GAMES_MAX, GAME_NAME_MAX, GAME_DESC_MAX,
    addOuterGame, isOuterGame, GAME_ENDS, setMistakeBook, MBOOK_MAX, mkLevel, setMkLevel, MK_LEVEL, MK_MIN, MK_MAX, MK_STEP, MK_ON, mkOn, setMkOn, mkShareOf,
    family, normFamily, familyEmpty, applyFamily, canon, hasProgress,
    initCloud: () => Cloud.init(), markBusy: (id, on) => Cloud.markBusy(id, on),
    onChange: fn => listeners.add(fn),
    // for game/cloud.js only
    _sync: { sanitize, int, ensureCurrent, changed },
  };
})();
