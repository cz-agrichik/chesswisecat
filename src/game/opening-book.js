/* game/opening-book.js — all the openings a player can learn (data/openings/<id>.json via core/content.js),
   turned into move trees once: node = { san, nag, uci, move, state, parent, children } (as core/pgn.js
   makes them — the same tree for the learning code). A game: { id, icon, kind: 'kids' | 'adult', main,
   player, root, start } — start is the node where the learning starts (a grown-up chapter that continues
   another one starts after its first moves; the children's ones at the root). */
const OpeningBook = (function () {
  const C = ChessCore;
  let games = null;
  function node(parent, j) {
    const move = C.findMove(parent.state, j.uci);
    if (!move) throw new Error(`illegal ${j.uci} after ${parent.san || 'start'}`);
    const n = { san: j.san, nag: j.nag || '', uci: j.uci, move, state: C.make(parent.state, move), parent, children: [] };
    n.children = (j.children || []).map(c => node(n, c));
    return n;
  }
  function build(meta) {
    const t = Content.tree(meta.id);
    if (!t) return null;
    const root = { san: null, nag: '', uci: null, move: null, state: C.parseFEN(t.root.fen), parent: null, children: [] };
    root.children = (t.root.children || []).map(c => node(root, c));
    let start = root;
    for (const u of t.start || []) start = start.children.find(c => c.uci === u) || start;
    return { id: meta.id, icon: meta.icon, art: meta.art, rating: meta.rating, round: meta.round, kind: meta.kind, group: meta.group, player: t.player, root, start };
  }
  function load() {
    if (games) return games;
    games = {};
    for (const o of Content.openings()) {
      try { const g = build(o); if (g) games[o.id] = g; } catch (e) { console.warn('Opening skipped:', o.id, e.message); }
    }
    return games;
  }
  const get = id => load()[id] || null;
  /** The openings of one kind, in their order. */
  const list = kind => Content.openings().filter(o => o.kind === kind).map(o => get(o.id)).filter(Boolean);
  /** The openings this player can see: the children's ones; the grown-up ones too for «Папакот». */
  const visible = adult => list('kids').concat(adult ? list('adult') : []);
  return { get, list, visible };
})();
