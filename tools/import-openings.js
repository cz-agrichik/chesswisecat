/* tools/import-openings.js — new or updated opening studies (PGN) into the site in one go, with a report of
   what that means for the children's progress. Run from anywhere:
       node tools/import-openings.js <file.pgn>... [--kind kids|adult] [--only] [--stale id,id] [--fixtures] [--dry]
   For every file:
     - the opening: an upload's "0defe64a-" prefix and the generator's "1000"/"2000" are dropped from the name
       (italian1000.pgn → italian); an opening of the catalog with that id gets the new study, else a new one;
       a file with several chapters updates the catalog's study of the same file name (white2000.pgn) — the
       chapters keep their numbers, the report says which ones changed;
     - the side: Orientation, else "--color black|white" in the Annotator header (the generator), else White;
     - the rating the study is for ("rating": the number of the file's name, italian1000 → 1000, or of the
       Event header, "Студия 1000 rapid …");
     - copied as is to content/openings/<id>.pgn (a study with chapters: under its own name).
   --kind     the kind of new openings (default kids).
   --only     the files are the whole set of their kind: the other openings of that kind leave the catalog.
   --stale    ids that left the catalog before but whose files are still on the owner's computer: into the .bat too.
   --fixtures also the Android tests' reference data (tools/export-fixtures.js).
   --dry      only the report, nothing written.
   Then data/ is rebuilt (tools/build-data.js). The report, for every opening: our moves (to learn) before →
   after, how many of the moves already learned stay (knowledge is per move in a position, drill.mv — it
   carries over between openings and versions), which are new and which are gone, the maximum points of a
   run (a record above it is shown as the maximum), and what is left to do by hand: names in every language
   for a new opening, its picture (art). Files that left the catalog are deleted here; on the owner's computer
   they are listed in delete-old-files.bat (the project's root folder) — run it there once, it deletes itself. */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const BD = require('./build-data');
const ROOT = path.resolve(__dirname, '..'), CONTENT = path.join(ROOT, 'content'), CAT = path.join(CONTENT, 'catalog.json');
const FIXTURES = path.join('android', 'core', 'src', 'test', 'resources', 'fixtures', 'data');
const LIVES = 5, MAIN = 3, LINE = 1, PER_LIFE = 2;   // as CONFIG.openings (src/config.js)

const args = process.argv.slice(2), flag = f => args.includes(f);
const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const files = args.filter((a, i) => !a.startsWith('--') && !['--kind', '--stale'].includes(args[i - 1]));
const KIND = val('--kind') || 'kids';
if (!files.length || !['kids', 'adult'].includes(KIND)) {
  console.log('usage: node tools/import-openings.js <file.pgn>... [--kind kids|adult] [--only] [--stale id,id] [--fixtures] [--dry]');
  process.exit(1);
}

const ctx = BD.core(), C = ctx.ChessCore, Pgn = ctx.Pgn;
// the pictures the site can draw (the catalog's "art")
const artCtx = {}; require('vm').createContext(artCtx);
require('vm').runInContext(fs.readFileSync(path.join(ROOT, 'src', 'ui', 'opening-art.js'), 'utf8').replace(/^const (\w+) =/m, 'var $1 ='), artCtx);
const ARTS = artCtx.OpeningArt.names;
const cat = JSON.parse(fs.readFileSync(CAT, 'utf8'));
const key = s => C.toFEN(s).split(' ').slice(0, 4).join(' ');

/** A study's knowledge: our moves (first move at our turn) as "position uci" → the line to it; also-good moves;
    the number of lines and the maximum points of a run. */
function study(g, kind) {
  const start = kind === 'adult' ? Pgn.startNode(g.root) : g.root;
  const ours = new Map(), seen = new Set();
  let also = 0;
  (function walk(n, line) {
    if (!n.children.length) return;
    if (n.state.turn === g.player) {
      const k = key(n.state), c = n.children[0];
      if (!seen.has(k)) { seen.add(k); ours.set(`${k} ${c.uci}`, line.concat(c.san).join(' ')); also += n.children.length - 1; }
      walk(c, line.concat(c.san));
    } else n.children.forEach(c => walk(c, line.concat(c.san)));
  })(start, []);
  const lines = Pgn.lines(start, g.player).length;
  return { player: g.player, ours, also, lines, max: MAIN + (lines - 1) * LINE + LIVES * PER_LIFE, sig: JSON.stringify(shape(g.root)) };
}
const shape = n => [n.uci || '', n.nag || 0, n.children.map(shape)];
const games = (text, chapter) => (chapter ? Pgn.parseStudy(text)[chapter - 1] : Pgn.parseGame(text));
const current = o => { try { return study(games(fs.readFileSync(path.join(CONTENT, o.source), 'utf8'), o.chapter), o.kind); } catch (e) { return null; } };
const nameOf = f => path.basename(f).replace(/^[0-9a-f]{8}-/, '').replace(/\.pgn$/i, '');
const idOf = f => nameOf(f).toLowerCase().replace(/[-_]?\d+$/, '').replace(/[^a-z0-9-]+/g, '-');
const title = id => id.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
/** The rating the study is for: the number of the file's name, else of the Event header; none → null. */
const ratingOf = (f, g) => { const m = /(\d{3,4})$/.exec(nameOf(f)) || /(?:^|\D)(\d{3,4})(?:\D|$)/.exec(g.headers.Event || ''); return m ? +m[1] : null; };

const before = new Map(cat.openings.map(o => [o.id, current(o)]));
const known = new Set([...before.values()].flatMap(s => (s ? [...s.ours.keys()] : [])));
const report = [], todo = [], writes = [], gone = [];
const fmt = l => l.length ? l.slice(0, 6).map(x => '      ' + x).join('\n') + (l.length > 6 ? `\n      … and ${l.length - 6} more` : '') : '';

for (const f of files) {
  const text = fs.readFileSync(f, 'utf8'), chapters = Pgn.parseStudy(text);
  if (chapters.length > 1) {   // a whole study: the catalog's chapters of the same file
    const src = `openings/${nameOf(f)}.pgn`, entries = cat.openings.filter(o => o.source === src);
    if (!entries.length) { console.error(`${f}: ${chapters.length} chapters and no opening of the catalog reads ${src} — map the chapters in content/catalog.json by hand`); process.exit(1); }
    writes.push([f, src]);
    const r = ratingOf(f, chapters[0]);
    if (r) for (const o of entries) o.rating = r;
    report.push(`${src}: ${chapters.length} chapters (the catalog uses ${entries.length})${r ? ', rating ' + r : ''}`);
    for (const o of entries) {
      const a = before.get(o.id), g = chapters[o.chapter - 1];
      if (!g) { report.push(`  ${o.id}: chapter ${o.chapter} is gone — fix content/catalog.json`); continue; }
      const b = study(g, o.kind);
      report.push(`  ${o.id} (chapter ${o.chapter}): ${a && a.sig === b.sig ? 'the same tree' : `changed: ${a ? a.ours.size : 0} → ${b.ours.size} moves of ours`}`);
    }
    continue;
  }
  const id = idOf(f), g = chapters[0], b = study(g, KIND);
  let o = cat.openings.find(x => x.id === id);
  const a = o ? before.get(id) : null;
  if (!o) {
    o = { id, kind: KIND, icon: '♞', name: { en: title(id) }, main: null, source: `openings/${id}.pgn` };
    const last = cat.openings.map(x => x.kind).lastIndexOf(KIND);
    cat.openings.splice(last + 1, 0, o);
    todo.push(`${id}: names in ru, el, uz, kk (and en: "${title(id)}"), "main" if wanted, "icon" (emoji: shown where the picture is unknown), "art" (a new picture: then node tools/export-art.js for the app), and "round": "up" if the plate should show the next level — content/catalog.json`);
  } else if (o.chapter) { console.error(`${f}: ${id} is chapter ${o.chapter} of ${o.source} — import the whole study file`); process.exit(1); }
  writes.push([f, o.source]);
  const rating = ratingOf(f, g);
  if (rating) o.rating = rating; else todo.push(`${id}: no rating in the file's name or Event — "rating" in content/catalog.json if wanted`);
  const kept = a ? [...a.ours.keys()].filter(k => b.ours.has(k)) : [];
  const lost = a ? [...a.ours.entries()].filter(([k]) => !b.ours.has(k)) : [];
  const fresh = [...b.ours.entries()].filter(([k]) => !known.has(k));
  const shared = [...b.ours.keys()].filter(k => known.has(k) && !(a && a.ours.has(k)));
  report.push(`${id} (${b.player === 'b' ? 'Black' : 'White'}${rating ? ', ' + rating : ''}${a ? '' : ', NEW'}): ${a ? a.ours.size + ' → ' : ''}${b.ours.size} moves of ours, ${b.also} also-good, ${b.lines} lines, run max ${a ? a.max + ' → ' : ''}${b.max}`
    + (a && a.sig === b.sig ? ' — the same tree' : '')
    + (a && a.player !== b.player ? ` — THE SIDE CHANGED (${a.player} → ${b.player})` : ''));
  if (a) report.push(`    knowledge kept: ${kept.length} of ${a.ours.size}`);
  if (shared.length) report.push(`    known from other openings: ${shared.length}`);
  if (fresh.length) report.push(`    new to learn: ${fresh.length}\n${fmt(fresh.map(x => x[1]))}`);
  if (lost.length) report.push(`    gone (the knowledge stays in the profile, unused): ${lost.length}\n${fmt(lost.map(x => x[1]))}`);
  if (a && b.max < a.max) report.push(`    a record above ${b.max} is shown as ${b.max}`);
  if (!ARTS.includes(o.art)) todo.push(`${id}: "art" — one of ${ARTS.join(', ')} or a new picture in src/ui/opening-art.js (now the emoji ${o.icon})`);
}
if (flag('--only')) {
  const ids = new Set(files.filter(f => Pgn.parseStudy(fs.readFileSync(f, 'utf8')).length === 1).map(idOf));
  for (const o of cat.openings.filter(x => x.kind === KIND && !ids.has(x.id))) gone.push(o);
  cat.openings = cat.openings.filter(o => !gone.includes(o));
  for (const o of gone) report.push(`${o.id}: leaves the catalog (its ticks, records and history rows stay in the profiles; history shows "Openings")`);
}

console.log(report.join('\n'));
if (flag('--dry')) { console.log('\n--dry: nothing written'); process.exit(0); }

// write: the studies, the catalog, data/; the files that left
for (const [f, src] of writes) fs.copyFileSync(f, path.join(CONTENT, src));
fs.writeFileSync(CAT, JSON.stringify(cat, null, 2) + '\n');
const out = BD.build(), w = BD.write(out);
console.log('\n' + w.line);
const old = [];
const used = new Set(cat.openings.map(o => o.source));
for (const id of (val('--stale') || '').split(',').filter(Boolean)) {
  if (cat.openings.some(o => o.id === id)) { console.log(`--stale ${id}: it is in the catalog, skipped`); continue; }
  gone.push({ id, source: `openings/${id}.pgn`, stale: true });
}
for (const o of gone) {
  if (!used.has(o.source) && fs.existsSync(path.join(CONTENT, o.source))) fs.unlinkSync(path.join(CONTENT, o.source));
  if (!used.has(o.source)) old.push(path.join('content', o.source));   // the .bat checks that it is there
  old.push(path.join('data', 'openings', `${o.id}.json`));
  const fx = path.join(ROOT, FIXTURES, 'openings', `${o.id}.json`);
  if (fs.existsSync(fx)) fs.unlinkSync(fx);
  old.push(path.join(FIXTURES, 'openings', `${o.id}.json`));
}
if (flag('--fixtures')) execFileSync(process.execPath, [path.join(__dirname, 'export-fixtures.js')], { stdio: 'inherit' });
if (old.length) console.log(`\n${writeDeleteBat(old)}: ${old.length} file(s) for the owner's computer`);
if (todo.length) console.log('\nby hand:\n' + todo.map(t => '  - ' + t).join('\n'));
console.log('\nthen: node tests/run.js (all green), bump VERSION in index.html if src/ changed');

/** delete-old-files.bat in the project's root: deletes the given files (paths from the root) if they are there,
    then itself. ASCII only (cmd reads a .bat in the console's code page). Returns its name. */
function writeDeleteBat(paths) {
  const name = 'delete-old-files.bat', lines = ['@echo off', 'rem Deletes files that left the catalog (made by tools/import-openings.js). Then deletes itself.', 'cd /d "%~dp0"'];
  for (const p of [...new Set(paths)]) { const w = p.split(path.sep).join('\\'); lines.push(`if exist "${w}" del "${w}" && echo deleted ${w}`); }
  lines.push('echo Done. Commit and push the deletions.', 'pause', '(goto) 2>nul & del "%~f0"');
  fs.writeFileSync(path.join(ROOT, name), lines.join('\r\n') + '\r\n');
  return name;
}
