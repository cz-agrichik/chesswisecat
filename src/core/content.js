/* core/content.js — the content (books of puzzles, openings) from data/ (made by tools/build-data.js from
   content/; the format is in docs/DATA.md — the Android app reads the same files from the site).
   Content.load(onProgress) — at start: data/index.json (never from the cache: new books and openings come
   at once), then every file it lists as <file>?h=<hash> (the browser cache keeps it until it changes).
   The claude.ai artifact has everything inlined (window.CONTENT_INLINE, tools/build-artifact.js); the Node
   tools and tests put it with Content.set. No DOM. */
const Content = (function () {
  const SCHEMA = 1;            // the data/ format this code reads (docs/DATA.md)
  const BASE = 'data/';
  let index = null;
  const files = {};

  /** Everything at once: { 'index.json': {...}, 'books/<id>.json': {...}, 'openings/<id>.json': {...} }. */
  function set(map) {
    const idx = map['index.json'];
    if (!idx || idx.schema !== SCHEMA) throw new Error(`data/index.json: schema ${idx && idx.schema}, this code reads ${SCHEMA}`);
    for (const k of Object.keys(files)) delete files[k];
    Object.assign(files, map);
    index = idx;
  }
  /** A JSON file. A failed request — no network, or the server stumbling (GitHub Pages answers 503 now and then,
      and while a new version is being published a file may be missing for a moment) — is tried again after
      0.6 s and after 2 s before giving up. */
  async function getJSON(url, opts) {
    for (let k = 0; ; k++) {
      try {
        const r = await fetch(url, opts);
        if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
        return await r.json();
      } catch (e) {
        if (k >= 2) throw e;
        await new Promise(res => setTimeout(res, k ? 2000 : 600));
      }
    }
  }
  /** Download data/: onProgress(0…1) by bytes, 6 files at a time (not all at once: a burst of requests is what
      makes the server stumble). Rejects without the network (the page offers to retry). */
  async function load(onProgress) {
    if (window.CONTENT_INLINE) { set(window.CONTENT_INLINE); if (onProgress) onProgress(1); return; }
    const idx = await getJSON(BASE + 'index.json', { cache: 'no-store' });
    if (idx.schema !== SCHEMA) throw new Error('data schema ' + idx.schema);
    const list = idx.books.concat(idx.openings), total = list.reduce((a, x) => a + x.bytes, 0) || 1;
    const map = { 'index.json': idx };
    let done = 0, next = 0;
    const worker = async () => {
      while (next < list.length) {
        const x = list[next++];
        map[x.file] = await getJSON(`${BASE}${x.file}?h=${x.hash}`);
        done += x.bytes;
        if (onProgress) onProgress(done / total);
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, list.length) }, worker));
    set(map);
  }

  const ready = () => !!index;
  const books = () => (index ? index.books : []);
  const openings = () => (index ? index.openings : []);
  const book = id => books().find(b => b.id === id) || null;
  const opening = id => openings().find(o => o.id === id) || null;
  /** The folders of the openings, in their order: [{ id, name }] (an index without them — none). */
  const groups = () => (index && index.groups) || [];
  /** A book's puzzles: [{ id, fen, moves: [uci], rating, themes, url }]. */
  const puzzles = id => { const b = book(id), f = b && files[b.file]; return f ? f.puzzles : []; };
  /** An opening's move tree: { player, start: [uci], root: { fen, children: [{ uci, san, nag?, fen, children? }] } }. */
  const tree = id => { const o = opening(id); return (o && files[o.file]) || null; };
  /** A text of the catalog ({ en, ru, … }) in the language, else English. */
  const text = (o, lang) => (o ? o[lang] || o.en || '' : '');

  return { SCHEMA, set, load, ready, books, openings, groups, book, opening, puzzles, tree, text, version: () => index && index.version };
})();
