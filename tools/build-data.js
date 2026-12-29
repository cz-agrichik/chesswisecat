/* tools/build-data.js — the content (books of puzzles, openings) from content/ → data/, the form the site
   and the Android app read (docs/DATA.md describes it). Run it after every change in content/:
       node tools/build-data.js           — build data/
       node tools/build-data.js --check   — only check that data/ is up to date (tests/data.test.js does it too)
   content/ — what people edit, as it comes:
     catalog.json         — the order, ids, colours, icons (emoji + "art", a picture of src/ui/opening-art.js)
                            and names (every language) of books and openings
     books/<id>.csv       — a Lichess puzzle CSV, as is
     openings/<id>.pgn    — a Lichess study chapter (or a whole study + "chapter" in the catalog), as is
   data/ — made by this tool, never by hand:
     index.json           — the catalog + for every file its hash and size (clients download only what changed)
     books/<id>.json      — the puzzles, checked (every move legal) and without duplicates
     openings/<id>.json   — the move tree with the position (FEN) after every move: no PGN parsing, no SAN
                            and no chess rules needed to read it; the position keys of the progress come from it.
   A file's name has no hash: the hash is in index.json, the site asks for <file>?h=<hash>. */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const CONTENT = path.join(ROOT, 'content'), DATA = path.join(ROOT, 'data');
const SCHEMA = 1;              // data/ format — docs/DATA.md; a breaking change → +1 (and the app must learn it first)
const LANGS = ['en', 'ru', 'el', 'uz', 'kk', 'es', 'id'];

/** The chess rules, the PGN reader and the CSV reader of the site (one code for both). */
function core() {
  const ctx = { console };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['core/chess.js', 'core/pgn.js', 'core/puzzle-source.js'])
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8').replace(/^const (\w+) =/gm, 'var $1 ='), ctx, { filename: f });
  return ctx;
}

const hash = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const json = v => JSON.stringify(v);
const fail = msg => { throw new Error('build-data: ' + msg); };
/** A text in every language: { en, ru, el, uz, kk } (a plain string — the same in all of them). English is required. */
function texts(v, what) {
  if (v == null) return null;
  const o = typeof v === 'string' ? Object.fromEntries(LANGS.map(l => [l, v])) : v;
  if (!o.en) fail(`${what}: no English text`);
  return o;
}

function build() {
  const ctx = core(), C = ctx.ChessCore, Pgn = ctx.Pgn, PS = ctx.PuzzleSource;
  const cat = JSON.parse(fs.readFileSync(path.join(CONTENT, 'catalog.json'), 'utf8'));
  const out = {};                     // data path → text
  const ids = new Set();
  const uniq = (id, what) => { if (!/^[a-z0-9-]{1,40}$/.test(id)) fail(`${what} id '${id}': a-z, 0-9, - only`); if (ids.has(id)) fail(`duplicate id '${id}'`); ids.add(id); };

  // ---- books ----
  const books = cat.books.map(b => {
    uniq(b.id, 'book');
    const raw = PS.parseCSV(fs.readFileSync(path.join(CONTENT, b.source), 'utf8'));
    const seen = new Set(), puzzles = [];
    for (const p of raw) {
      if (seen.has(p.id)) continue;
      if (!PS.isValid(p)) fail(`${b.id}: invalid puzzle ${p.id}`);
      seen.add(p.id);
      puzzles.push({ id: p.id, fen: p.fen, moves: p.moves, rating: p.rating, themes: p.themes, url: p.url });
    }
    if (!puzzles.length) fail(`${b.id}: no puzzles`);
    const file = `books/${b.id}.json`, text = json({ schema: SCHEMA, id: b.id, puzzles });
    out[file] = text;
    const e = { id: b.id, color: b.color, title: texts(b.title, b.id) };
    if (b.spine) e.spine = b.spine;   // the shorter text for the book's spine, per language (none — the title)
    return Object.assign(e, { file, hash: hash(text), bytes: Buffer.byteLength(text), count: puzzles.length });
  });

  // ---- openings ----
  const studies = {};
  const gameOf = o => {
    const text = fs.readFileSync(path.join(CONTENT, o.source), 'utf8');
    if (!o.chapter) return Pgn.parseGame(text);
    const ch = studies[o.source] = studies[o.source] || Pgn.parseStudy(text);
    return ch[o.chapter - 1] || fail(`${o.id}: no chapter ${o.chapter} in ${o.source}`);
  };
  const tree = n => {
    const o = { uci: n.uci, san: n.san, fen: C.toFEN(n.state) };
    if (n.nag) o.nag = n.nag;
    if (n.children.length) o.children = n.children.map(tree);
    return o;
  };
  const openings = cat.openings.map(o => {
    uniq(o.id, 'opening');
    if (!['kids', 'adult'].includes(o.kind)) fail(`${o.id}: kind is 'kids' or 'adult'`);
    let g;
    try { g = gameOf(o); } catch (e) { fail(`${o.id}: ${e.message}`); }
    // where the learning starts: the root, or (a chapter continuing another one) after its first moves
    const startNode = o.kind === 'adult' ? Pgn.startNode(g.root) : g.root, start = [];
    for (let n = startNode; n !== g.root; n = n.parent) start.unshift(n.uci);
    const lines = Pgn.lines(startNode, g.player);
    const moves = lines.reduce((a, l) => a + l.moves.length, 0);
    if (!moves) fail(`${o.id}: nothing to learn`);
    const root = { fen: C.toFEN(g.root.state), children: g.root.children.map(tree) };
    const file = `openings/${o.id}.json`, text = json({ schema: SCHEMA, id: o.id, player: g.player, start, root });
    out[file] = text;
    const e = { id: o.id, kind: o.kind, icon: o.icon || '♞' };
    if (o.art) e.art = o.art;   // the picture (src/ui/opening-art.js); the emoji stays for clients without it
    if (o.rating) e.rating = o.rating;   // the Lichess rapid the study is made of (1000, 2000)
    if (o.round) e.round = o.round;      // the pupils' level it is for: that rapid's level ('down') or the next ('up')
    if (o.group) {                       // the folder it is in (the catalog's "groups": the grown-up openings by study)
      if (!(cat.groups || []).some(x => x.id === o.group)) fail(`${o.id}: group '${o.group}' is not in "groups"`);
      e.group = o.group;
    }
    return Object.assign(e, { player: g.player, name: texts(o.name, o.id), main: texts(o.main, o.id),
      file, hash: hash(text), bytes: Buffer.byteLength(text), moves });
  });

  const version = hash(json([books, openings].map(l => l.map(x => x.hash))) + json(cat));
  // the folders of the openings, in their order (a list may have none: then no folders)
  const groups = (cat.groups || []).map(x => { uniq(x.id, 'group'); return { id: x.id, name: texts(x.name, x.id) }; });
  out['index.json'] = JSON.stringify(Object.assign({ schema: SCHEMA, version, langs: LANGS, books, openings }, groups.length ? { groups } : {}), null, 1) + '\n';
  return out;
}

/** What differs between the built data and data/ on disk: [paths]. */
function diff(out) {
  const bad = Object.keys(out).filter(f => { const p = path.join(DATA, f); return !fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== out[f]; });
  const list = d => (fs.existsSync(path.join(DATA, d)) ? fs.readdirSync(path.join(DATA, d)).map(f => `${d}/${f}`) : []);
  const extra = list('books').concat(list('openings')).filter(f => !out[f]);
  return bad.concat(extra.map(f => f + ' (not in the catalog)'));
}

/** Write the built data to data/ (files no longer in the catalog are deleted): { changed, removed: [paths], line }. */
function write(out) {
  const removed = [];
  for (const d of ['books', 'openings']) {
    const dir = path.join(DATA, d);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(dir)) if (!out[`${d}/${f}`]) { fs.unlinkSync(path.join(dir, f)); removed.push(`${d}/${f}`); }   // removed from the catalog
  }
  let changed = 0;
  for (const [f, text] of Object.entries(out)) {
    const p = path.join(DATA, f);
    if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') === text) continue;
    fs.writeFileSync(p, text); changed++;
  }
  const idx = JSON.parse(out['index.json']);
  const kb = Object.values(out).reduce((a, t) => a + Buffer.byteLength(t), 0) / 1024;
  const line = `data/: ${idx.books.length} books (${idx.books.reduce((a, b) => a + b.count, 0)} puzzles), ${idx.openings.length} openings, ${kb.toFixed(0)} KB; ${changed} file(s) changed; version ${idx.version}`;
  return { changed, removed, line };
}

module.exports = { build, write, diff, core, SCHEMA, LANGS };

if (require.main === module) {
  const out = build();
  if (process.argv.includes('--check')) {
    const d = diff(out);
    console.log(d.length ? 'data/ is out of date: ' + d.join(', ') + '\nrun: node tools/build-data.js' : 'data/ is up to date');
    process.exit(d.length ? 1 : 0);
  }
  console.log(write(out).line);
}
