/* game/opening-book.js — all the openings a player can learn, parsed once: the children's
   (data/openings.js) and the grown-up ones (data/openings-adult.js, one study, a chapter per
   opening). A game: Pgn.parseGame + { id, icon, kind: 'kids' | 'adult', main?, start } —
   start is the node where the learning starts (a grown-up chapter that continues another
   one starts after its first moves, Pgn.startNode; the children's ones at the root). */
const OpeningBook = (function () {
  let games = null;
  const ADULT = () => (typeof ADULT_OPENINGS !== 'undefined' ? ADULT_OPENINGS : []);
  function load() {
    if (games) return games;
    games = {};
    for (const o of OPENINGS) {
      try { const g = Pgn.parseGame(o.pgn); games[o.id] = Object.assign(g, { id: o.id, icon: o.icon, kind: 'kids', start: g.root }); }
      catch (e) { console.warn('Opening skipped (bad PGN):', o.id, e.message); }
    }
    if (ADULT().length) {
      let chapters = [];
      try { chapters = Pgn.parseStudy(ADULT_STUDY); } catch (e) { console.warn('Grown-up study skipped:', e.message); }
      ADULT().forEach((o, i) => { const g = chapters[i]; if (g) games[o.id] = Object.assign(g, { id: o.id, icon: o.icon, main: o.main, kind: 'adult', start: Pgn.startNode(g.root) }); });
    }
    return games;
  }
  const get = id => load()[id] || null;
  /** The openings of one kind, in their order. */
  const list = kind => (kind === 'adult' ? ADULT() : OPENINGS).map(o => get(o.id)).filter(Boolean);
  /** The openings this player can see: the children's ones; the grown-up ones too for «Папакот». */
  const visible = adult => list('kids').concat(adult ? list('adult') : []);
  return { get, list, visible };
})();
