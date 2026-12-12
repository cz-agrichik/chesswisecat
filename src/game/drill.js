/* game/drill.js — opening cards inside a lesson. No DOM. The numbers are in CONFIG.drill.

   Every move of ours in an opening (the move the study plays where it's our turn) has a level, per
   player, per opening, per position: 0…greenLevel.
     grey   — can't be learned yet (some move of ours before it is not learned);
     red    — to learn: all our moves before it are learned (the start position counts as learned),
              its own level is below maxLevel (0 — not met yet, 1–2 — being learned);
     yellow — learned (maxLevel…greenLevel−1);
     green  — known for sure (greenLevel and up; light 5, green 6, dark from darkLevel): played by
              itself on the way, but asked now and then like a yellow one (1/3 at 5, 1/9 at 6, …;
              right → +1, a mistake → back to yellow); dark ones are played fastSpeed times faster.
   A card = one red move (the target). It starts at the opening's start position; the way to the
   target is played: the opponent's moves and our green ones by themselves, our yellow ones by the
   child (each right one +1 level). A mistake on the way: a pause, the arrow, then the card ends
   (that move −1 level). Reached the target after playing at least one move → +points. The target:
   level 0 — the arrow (0 → 1); level 1–2 — right or another good move +points and +1 level, a
   mistake −1 level.

   Which card comes: a random one, by weights. A red move — 1 + every move of ours behind it in all the
   checked openings (the same move in several openings — all their trees; an opening that starts after it,
   its first moves played by themselves, is behind it too), so a move that opens much comes first — 1.e4
   that nine openings start with is learned at once, before the ends of the lines.
   The yellow LEAVES (our last move of a line — no move of ours after it, so no card would play it on the
   way) — 1, the green leaves less (1/3 at 5, 1/9 at 6, …). So the drill never ends: the ends of the
   lines keep coming back now and then. A yellow or green target: right → +1 level, a mistake → one
   level down (a green one — back to yellow).
   "All familiar" (drill.fam[id]): every move of that opening is at least level 1 — no meeting by the
   arrow, the moves are learned by heart at once.

   Other good moves: every move the checked openings play (or allow) in the same position counts as
   good — the same position can be in several openings.

   What is learned is a MOVE IN A POSITION, not a move of an opening: the level is kept per
   "<position> <uci>" (drill.mv, Drill.moveKey) — the same move in the same position is the same knowledge
   in every opening (regrouping or renaming openings keeps it). Which move a card asks is the one of the
   card's opening; the others there are "also good". Old progress (drill.lv[opening][position]) is
   converted when a player is loaded (Progress → Drill.migrate).

   Drill.cards(player) — red moves of the checked openings; Drill.pick / maybe — one card; Drill.chances —
   how often each card comes (the list «Ходы в обучении» on the openings screen);
   Drill.accepted(player, state) — good moves (uci); Drill.colour(player, game, key);
   DrillController — one card on a board. */
const Drill = (function () {
  /** The position without the move counters: the same position whatever the move number. */
  const keyOf = state => ChessCore.toFEN(state).split(' ').slice(0, 4).join(' ');
  const cache = new Map();   // game id → { items, moves, byKey }

  /** All our moves of an opening: [{ node — the position, move — the node of our move, key,
      before — keys of our moves on the way }] (one per position); moves: key → uci of every move of
      ours the opening has there; trunk — our moves played by themselves before the opening's start
      (moveKeys); has — every moveKey of ours the opening has (its moves and the trunk). */
  function index(g) {
    if (cache.has(g.id)) return cache.get(g.id);
    const items = [], byKey = new Map(), moves = new Map();
    (function walk(n, before) {
      if (!n.children.length) return;
      if (n.state.turn === g.player) {
        const key = keyOf(n.state);
        const set = moves.get(key) || new Set(); n.children.forEach(c => set.add(c.uci)); moves.set(key, set);
        if (!byKey.has(key)) { const it = { g, node: n, move: n.children[0], key, before }; byKey.set(key, it); items.push(it); }
        walk(n.children[0], before.concat(key));
      } else n.children.forEach(c => walk(c, before));
    })(g.start || g.root, []);
    // a leaf: no move of ours after it (no item has it as the last move of its way)
    const inner = new Set(items.map(it => it.before[it.before.length - 1]).filter(Boolean));
    for (const it of items) it.leaf = !inner.has(it.key);
    const trunk = [];
    for (let n = g.start || g.root; n && n.parent; n = n.parent) if (n.parent.state.turn === g.player) trunk.push(moveKey(keyOf(n.parent.state), n.uci));
    const has = new Set(trunk.concat(items.map(it => moveKey(it.key, it.move.uci))));
    const r = { items, moves, byKey, trunk, has };
    cache.set(g.id, r);
    return r;
  }
  const items = g => index(g).items;

  const D = () => CONFIG.drill;
  const isOn = (p, id) => !!(p.drill && p.drill.on && p.drill.on[id]);
  /** "All familiar": no meeting by the arrow — every move of the opening is at least level 1. */
  const isFam = (p, id) => !!(p.drill && p.drill.fam && p.drill.fam[id]);
  /** The knowledge: the position (keyOf, 4 FEN fields) + our move (uci). */
  const moveKey = (key, uci) => key + ' ' + uci;
  /** The knowledge key of the opening's move in the position `key` (null — the opening has no move there). */
  function moveKeyOf(gid, key) {
    const g = OpeningBook.get(gid), it = g && index(g).byKey.get(key);
    return it ? moveKey(key, it.move.uci) : null;
  }
  /** The stored level of the opening's move in the position (without "all familiar"). */
  const stored = (p, gid, key) => { const mk = moveKeyOf(gid, key); return (mk && p.drill && p.drill.mv && p.drill.mv[mk]) || 0; };
  const levelOf = (p, id, key) => Math.max(stored(p, id, key), isFam(p, id) ? 1 : 0);
  function setLevel(p, gid, key, lv) {
    const mk = moveKeyOf(gid, key);
    if (!mk) return;
    p.drill = p.drill || { on: {}, mv: {} };
    (p.drill.mv = p.drill.mv || {})[mk] = lv;
  }
  /** Old progress drill.lv[opening id][position] → drill.mv[position + move] (the higher level when two
      openings had it). What can't be converted (an opening or a position not in data/ now) stays in lv. */
  function migrate(p) {
    const old = p && p.drill && p.drill.lv;
    if (!old) return;
    const mv = p.drill.mv = p.drill.mv || {};
    for (const id of Object.keys(old)) {
      for (const key of Object.keys(old[id] || {})) {
        const mk = moveKeyOf(id, key);
        if (!mk) continue;
        mv[mk] = Math.max(mv[mk] || 0, old[id][key]);
        delete old[id][key];
      }
      if (!Object.keys(old[id] || {}).length) delete old[id];
    }
    if (!Object.keys(old).length) delete p.drill.lv;
  }
  const checked = p => OpeningBook.visible(App.isPapakot(p)).filter(g => isOn(p, g.id));
  const ready = (p, it) => it.before.every(k => levelOf(p, it.g.id, k) >= D().maxLevel);

  /** 'grey' | 'red' | 'yellow' | 'light' | 'green' | 'dark' for our move in the position `key`. */
  function colour(p, g, key) {
    const it = index(g).byKey.get(key), lv = levelOf(p, g.id, key);
    if (lv >= D().darkLevel) return 'dark';
    if (lv > D().greenLevel) return 'green';
    if (lv >= D().greenLevel) return 'light';
    if (lv >= D().maxLevel) return 'yellow';
    return it && ready(p, it) ? 'red' : 'grey';
  }

  /** The way from the start to the target position: the nodes of the moves, in order. */
  function pathTo(it) {
    const path = [];
    for (let n = it.node; n && n !== (it.g.start || it.g.root); n = n.parent) path.unshift(n);
    return path;
  }
  /** What is behind each move of ours in these openings: moveKey → the moves of ours after it (moveKeys). The
      same move in several openings — the moves after it in every one of them; an opening that starts later
      (its first moves played by themselves) — behind each move of ours on that way too. */
  function behindOf(games) {
    const behind = new Map();
    for (const g of games) {
      const { items: its, byKey, trunk } = index(g);   // trunk: our moves played by themselves before the start
      for (const x of its) {
        const mk = moveKey(x.key, x.move.uci);
        for (const bm of trunk.concat(x.before.map(k => moveKey(k, byKey.get(k).move.uci)))) {
          if (bm === mk) continue;
          let s = behind.get(bm);
          if (!s) behind.set(bm, s = new Set());
          s.add(mk);
        }
      }
    }
    return behind;
  }
  /** How likely a move is to be a card (0 — never): red 1 + `behind` (how many moves of ours are behind it),
      a yellow leaf 1, a green leaf 1/3 at 5, 1/9 at 6, … */
  function weight(p, it, behind = 0) {
    const lv = levelOf(p, it.g.id, it.key);
    if (!ready(p, it)) return 0;
    if (lv < D().maxLevel) return 1 + behind;
    if (!it.leaf) return 0;
    return lv < D().greenLevel ? 1 : Math.pow(D().askBase, -(lv - D().greenLevel + 1));
  }
  /** What a card can ask now: red moves and the leaves (with their weights; behind — how many moves of ours
      are behind the move in the checked openings). */
  function cards(p) {
    const out = [], seen = new Set(), games = checked(p), behind = behindOf(games);
    for (const g of games) {
      for (const it of items(g)) {
        const mk = moveKey(it.key, it.move.uci);
        if (seen.has(mk)) continue;   // the same move in another checked opening: one card
        seen.add(mk);
        const b = behind.has(mk) ? behind.get(mk).size : 0, w = weight(p, it, b);
        if (w > 0) out.push(Object.assign({ level: levelOf(p, g.id, it.key), weight: w, behind: b, path: pathTo(it) }, it));
      }
    }
    return out;
  }
  /** The checked openings that have this move (moveKey) — as a move of theirs or played by itself before their start. */
  const openingsWith = (p, mk) => checked(p).filter(g => index(g).has.has(mk));
  /** How often each card comes in the long run (0…1, in the same order) if nothing changes: pick() never gives
      the same card twice in a row, so a card of weight w out of the total W comes in a share ∝ w·(W − w) (the
      steady state of that chain), not w/W; one card — always. The order is the same as by weight. */
  function chances(cs) {
    if (cs.length < 2) return cs.map(() => 1);
    const W = cs.reduce((s, c) => s + c.weight, 0), raw = cs.map(c => c.weight * (W - c.weight)), S = raw.reduce((s, x) => s + x, 0);
    return raw.map(x => x / S);
  }
  /** A random red card — not the same as the last one when there is another (with few cards a plain random
      pick often repeats and feels like "in a row"). */
  let last = null;
  function pick(p) {
    const all = cards(p), c = all.length > 1 ? all.filter(x => moveKey(x.key, x.move.uci) !== last) : all;
    let r = Math.random() * c.reduce((s, x) => s + x.weight, 0), it = null;
    for (const x of c) { it = x; if ((r -= x.weight) < 0) break; }
    last = it && moveKey(it.key, it.move.uci);
    return it;
  }
  /** Every move of ours the checked openings have in this position (uci). */
  function accepted(p, state) {
    const key = keyOf(state), set = new Set();
    for (const g of checked(p)) { const m = index(g).moves.get(key); if (m) m.forEach(u => set.add(u)); }
    return set;
  }
  /** How much of an opening is learned: { learned (yellow + green), green (all shades), studying (red),
      by colour: red, yellow, light, green6 (plain green), dark; total }. */
  function mastery(p, g) {
    const c = { grey: 0, red: 0, yellow: 0, light: 0, green: 0, dark: 0 };
    const its = items(g);
    for (const it of its) c[colour(p, g, it.key)]++;
    const green = c.light + c.green + c.dark;
    return { learned: c.yellow + green, green, studying: c.red, red: c.red, yellow: c.yellow, light: c.light, green6: c.green, dark: c.dark, total: its.length };
  }
  /** A lesson's next card: an opening card with the player's share (%) if there is one, else null. */
  function maybe(p) {
    const share = Number.isFinite(p.openingShare) ? p.openingShare : D().defaultShare;
    if (share <= 0 || Math.random() * 100 >= share) return null;
    return pick(p);
  }
  return { keyOf, items, cards, pick, maybe, accepted, mastery, levelOf, stored, setLevel, moveKey, moveKeyOf, migrate,
    isOn, isFam, checked, colour, pathTo, weight, chances, openingsWith };
})();

/* DrillController — one opening card on a BoardController (see the top of the file).
   onEvent(type, data):
     'start'      — the card begins at the start position
     'route-turn' { node } — the child is to play a learned move on the way
     'route-ok'   — a move on the way was right
     'auto'       — our green move was played by itself
     'reached'    { point } — the target position is on the board; point: the way was played (+points)
     'your-turn'  { arrow } — the target move: arrow (level 0) or by heart
     'alt' { ms } / 'wrong' / 'pause' { ms } / 'resume' / 'guide-turn'
     'done' { kind, okKeys, failNode, point } — kind: 'shown' | 'clean' | 'alt' | 'wrong' (the target)
                  or 'route-fail' (a mistake on the way; failNode — that move); okKeys — the moves on
                  the way played right; point — the way was played to the target */
class DrillController {
  constructor(board, card, { player, pauseMs = 3000, onEvent } = {}) {
    this.board = board; this.card = card;
    this.player = card.g.player;
    this.pl = player;
    this.pauseMs = pauseMs;
    this.emit = onEvent || (() => {});
    this.timers = new Set();
    this.path = card.path || [];
    this.i = 0;                    // the next move on the way
    this.okKeys = []; this.played = 0;
    this.onTarget = false; this.arrow = false; this.alt = false; this.wrong = false; this.failed = false;
    this.phase = 'idle';
    board.onAttempt = m => this._attempt(m);
  }
  rnd() { return Math.random(); }
  later(ms, fn) { const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms); this.timers.add(t); }
  dispose() { for (const t of this.timers) clearTimeout(t); this.timers.clear(); this.board.setInteractive(null); this.board.onAttempt = () => {}; }

  get node() { return this.onTarget ? this.card.move : this.path[this.i]; }   // the move expected now

  start() {
    const s = this.card.g.start || this.card.g.root;
    this.phase = 'intro';
    this.board.clearHints(); if (this.board.clearGlyphs) this.board.clearGlyphs();
    this.board.setPosition(s.state, this.player);
    if (s.move) this.board.setLastMove(s.move);
    this.emit('start');
    this.later(500, () => this._next());
  }
  /** The next move on the way, or the target. */
  _next() {
    if (this.i >= this.path.length) return this._reach();
    const n = this.path[this.i];
    const ours = n.parent.state.turn === this.player;
    const lv = ours ? Drill.levelOf(this.pl, this.card.g.id, Drill.keyOf(n.parent.state)) : 0;
    const D = CONFIG.drill;
    // the opponent's move, or our green one — unless this time it is asked (1/3 at 5, 1/9 at 6, …)
    const ask = ours && (lv < D.greenLevel || this.rnd() < Math.pow(D.askBase, -(lv - D.greenLevel + 1)));
    if (!ask) {
      this.board.playMove(n.move); this.i++;
      if (ours) this.emit('auto');
      return this.later(!ours ? 450 : lv >= D.darkLevel ? Math.round(380 / D.fastSpeed) : 380, () => this._next());
    }
    this.phase = 'player'; this.arrow = false; this.alt = false;
    this.board.setInteractive(this.player);
    this.emit('route-turn', { node: n });
  }
  _reach() {
    this.onTarget = true; this.arrow = this.card.level === 0;
    const point = this.played > 0;
    this.emit('reached', { point });
    this.later(point ? 900 : 0, () => {
      this.phase = 'player';
      this.board.setInteractive(this.player);
      if (this.arrow) this._arrow();
      this.emit('your-turn', { arrow: this.arrow });
    });
  }
  _arrow() { const m = this.node.move; this.board.clearHints(); this.board.showArrow(m.from, m.to, 'solution'); }
  _finish(kind, extra) {
    this.phase = 'done'; this.board.setInteractive(null); this.board.clearHints();
    this.later(450, () => this.emit('done', Object.assign({ kind, okKeys: this.okKeys, point: this.onTarget && this.played > 0 }, extra)));
  }

  _attempt(m) {
    if (this.phase !== 'player') return;
    const n = this.node, uci = ChessCore.uci(m);
    if (uci === n.uci) {
      this.board.playMove(n.move);
      if (this.onTarget) {
        const kind = this.card.level === 0 ? 'shown' : this.wrong ? 'wrong' : this.alt ? 'alt' : 'clean';
        return this._finish(kind);
      }
      if (this.failed) return this._finish('route-fail', { failNode: n });   // the arrow move after a mistake on the way: the card ends
      if (!this.alt) this.okKeys.push(Drill.keyOf(n.parent.state));
      this.played++; this.i++;
      this.phase = 'route'; this.board.setInteractive(null);
      this.emit('route-ok');
      return this.later(450, () => this._next());
    }
    this.board.reject(m);
    const good = Drill.accepted(this.pl, n.parent.state);
    if (!this.arrow && good.has(uci)) {   // a good move too: a green blink, then the arrow
      this.alt = true; this.arrow = true;
      this.phase = 'paused'; this.board.setInteractive(null);
      this.emit('alt', { ms: 1000 });
      return this.later(1000, () => { this.phase = 'player'; this.board.setInteractive(this.player); this._arrow(); this.emit('guide-turn'); });
    }
    if (!this.arrow) { this.arrow = true; if (this.onTarget) this.wrong = true; else this.failed = true; }
    this.emit('wrong', { route: !this.onTarget });
    const ms = this.pauseMs;
    const after = () => { this.phase = 'player'; this.board.setInteractive(this.player); this._arrow(); this.emit('resume'); };
    if (ms > 0) { this.phase = 'paused'; this.board.setInteractive(null); this.emit('pause', { ms }); this.later(ms, after); }
    else after();
  }
}
