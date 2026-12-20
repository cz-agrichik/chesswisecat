/* tests/helpers.js — shared bits for the browser tests (Playwright + Chromium).
   The site is served over http from this folder (the page downloads data/ — fetch can't read file://),
   Google Fonts are blocked so tests don't depend on the network, and every test starts with its own
   localStorage. The jsDelivr CDN (Maia for a game: maia3-js, onnxruntime-web, chess.js) is answered from
   node_modules — the same packages and versions, devDependencies in package.json (npm install). */
const path = require('path'), fs = require('fs'), http = require('http');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'out');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.mjs': 'application/javascript', '.wasm': 'application/wasm' };
/** A static server of the project folder: resolves to its base URL (http://127.0.0.1:<port>/). One per process. */
let serving = null;
function serve() {
  if (serving) return serving;
  serving = new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const p = path.join(ROOT, decodeURIComponent(new (require('url').URL)(req.url, 'http://x').pathname));
      if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
      fs.createReadStream(p).pipe(res);
    });
    server.unref();
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}/`));
  });
  return serving;
}
fs.mkdirSync(OUT, { recursive: true });

/** An npm package's folder in node_modules (the project's or NODE_PATH's), or null. */
function pkgDir(name) {
  const bases = [path.join(ROOT, 'node_modules')].concat((process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean));
  for (const b of bases) { const d = path.join(b, name); if (fs.existsSync(path.join(d, 'package.json'))) return d; }
  return null;
}
/** https://cdn.jsdelivr.net/npm/<package>@<version>/<file> → that file from node_modules (the version must match). */
function cdnFile(url) {
  const m = /^https:\/\/cdn\.jsdelivr\.net\/npm\/((?:@[^/]+\/)?[^@/]+)@([^/]+)\/([^?#]*)/.exec(url);
  const d = m && pkgDir(m[1]);
  if (!d || JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).version !== m[2]) return null;
  const f = path.join(d, m[3]);
  return f.startsWith(d) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null;
}

function assert(cond, msg) { if (!cond) throw new Error(msg); }

/** A fresh page; `storage` (optional) is written to localStorage before the app starts. */
/** A page of the site (not started): errors collected, fonts blocked, jsDelivr answered from node_modules. */
async function openPage(browser, file, { width = 360, height = 740 } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_|fonts/.test(m.text())) page.errors.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
  await page.route(/^https:\/\/cdn\.jsdelivr\.net\//, r => {
    const f = cdnFile(r.request().url());
    if (!f) return r.abort();
    r.fulfill({ path: f, contentType: TYPES[path.extname(f)] || 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.route(/huggingface\.co/, r => r.abort());
  // CORES=8 node tests/run.js … — the page believes it has so many cores (the pools of Maia and Stockfish grow)
  if (process.env.CORES) await page.addInitScript(n => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => n }), +process.env.CORES);
  await page.goto((await serve()) + file);
  return page;
}
async function openApp(browser, { width = 360, height = 740, storage = null } = {}) {
  const page = await openPage(browser, 'index.html', { width, height });
  await page.evaluate(s => { localStorage.clear(); if (s) localStorage.setItem('chesswisecat.v1', JSON.stringify(s)); }, storage);
  await page.reload();
  await page.waitForFunction(() => typeof App !== 'undefined' && document.querySelector('#app > :not(.boot)'));
  await page.waitForTimeout(150);
  return page;
}
/** A saved state with one player (rating 120, no pause after mistakes). */
const onePlayer = (extra = {}) => ({ players: [Object.assign({ id: 'p1', v: 2, name: 'Тёма', avatar: '🐱', rating: 120, best: {}, recent: [], pauseSec: 0, lang: 'en' }, extra)], currentId: 'p1' });

/* ---- driving a puzzle ---- */
const state = page => page.evaluate(() => { const s = App.debug().session, pc = s.puzzle; return { phase: pc.phase, ply: pc.ply, left: pc.left, guided: pc.guided, say: document.querySelector('#say').textContent, id: s.z.id }; });
const playRight = page => page.evaluate(() => { const pc = App.debug().session.puzzle; pc._attempt(ChessCore.findMove(pc.board.state, pc.p.moves[pc.ply])); });
const playWrong = page => page.evaluate(() => {
  const pc = App.debug().session.puzzle, exp = pc.p.moves[pc.ply];
  const m = ChessCore.legal(pc.board.state).find(x => ChessCore.uci(x) !== exp && ChessCore.status(ChessCore.make(pc.board.state, x)) !== 'mate');
  pc._attempt(m);
});
async function solveRest(page) {
  for (let i = 0; i < 12; i++) {
    const s = await state(page);
    if (s.phase === 'done') return s;
    if (s.phase === 'player') await playRight(page);
    await page.waitForTimeout(1200);
  }
  return state(page);
}
const shot = (page, name, full = false) => page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full });

module.exports = { ROOT, OUT, serve, assert, pkgDir, openPage, openApp, onePlayer, state, playRight, playWrong, solveRest, shot };
