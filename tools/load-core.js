/* tools/load-core.js — loads the app's non-DOM parts (config, chess rules, the content from data/, puzzle
   source, texts) into a Node vm context, for tests and tools that need the data without a browser.
   Returns the context: ctx.Content, ctx.PuzzleSource, ctx.Texts, … */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DATA = path.join(ROOT, 'data');

/** All of data/ as { 'index.json': {...}, '<file>': {...} } (what Content.set takes). */
function dataFiles() {
  const idx = JSON.parse(fs.readFileSync(path.join(DATA, 'index.json'), 'utf8'));
  const map = { 'index.json': idx };
  for (const x of idx.books.concat(idx.openings)) map[x.file] = JSON.parse(fs.readFileSync(path.join(DATA, x.file), 'utf8'));
  return map;
}

function loadCore() {
  const ctx = { console };
  ctx.window = ctx;
  vm.createContext(ctx);
  // top-level `const X =` in a vm script is not visible on the context; turn it into var
  const run = f => vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8').replace(/^const (\w+) =/gm, 'var $1 ='), ctx, { filename: f });
  run('config.js');
  for (const f of ['core/content.js', 'core/chess.js', 'core/puzzle-source.js', 'core/pgn.js', 'ui/texts.js']) run(f);
  for (const f of fs.readdirSync(path.join(SRC, 'i18n')).sort()) run('i18n/' + f);
  ctx.Content.set(dataFiles());
  return ctx;
}

/** Files the page loads, in order (FILES in index.html). */
function pageFiles() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const block = html.slice(html.indexOf('const FILES'), html.indexOf('];', html.indexOf('const FILES')));
  return [...block.matchAll(/'([\w/.-]+\.(?:css|js))'/g)].map(m => m[1]);
}

module.exports = { loadCore, pageFiles, dataFiles, ROOT, SRC, DATA };
