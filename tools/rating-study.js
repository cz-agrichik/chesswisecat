/* tools/rating-study.js — the study behind game/levels.js: what Lichess rapid (and FIDE / ФШР) players have who
   solve puzzles at a given puzzle rating (ours ≈ Lichess puzzles). Real players of recent Lichess rapid arenas
   (every band: ≤1300 … open), their public ratings by the Lichess API.
       node tools/rating-study.js [--players 15000] [--write] [--save sample.csv]
       node tools/rating-study.js --from sample.csv [--write]          (the analysis again, no network)
   A personal Lichess API token (lichess.org/account/oauth/token, no scopes needed) makes the requests yours,
   and Lichess lets them go faster (about 10 000 players / 10 min; anonymous — about 4 500, then a long pause).
   As in bestopening/best_first_move.py it comes from a file: LICHESS_TOKEN (environment), else
   tools/lichess_token.txt, else ../bestopening/lichess_token.txt (the openings generator's), else the tool asks
   and keeps it in tools/lichess_token.txt (not in git); an empty answer — anonymous, slowly.
   Steps: past rapid arenas from lichess.org/tournament/history/* → their players (/api/tournament/{id}/results)
   → a random sample of them, 300 at a time (/api/users, POST) → only players who really solve puzzles and
   play rapid: 200+ puzzles and 30+ rapid games, settled ratings (not provisional, RD ≤ 90), seen in 60 days,
   not closed or marked → the median rapid (and quartiles) by the puzzle rating; the ФШР → rapid offset from
   players who wrote a FIDE rating (1400–2000) in their profile; each rank's threshold = the puzzle rating where
   the median rapid reaches the rank's ЕВСК norm + the offset (game/levels.js says why). Then a report, and with
   --write the block between the rating-study marks of src/game/levels.js is replaced (then: npm test, VERSION).
   --save writes the sample without names (ratings only) to re-run the analysis later with --from.
   Lichess asks for one request at a time and a pause after a 429: the tool waits. */
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), LEVELS = path.join(ROOT, 'src', 'game', 'levels.js');
const HOST = 'https://lichess.org';
const RULES = { puzGames: 200, rapGames: 30, rd: 90, days: 60, fideLo: 1400, fideHi: 2000 };

/* ---------- the analysis (also used by the tests) ---------- */
const pct = (v, q) => { const s = v.slice().sort((a, b) => a - b), i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
const median = v => pct(v, 0.5);
const settled = (p, games) => p && p.games >= games && p.rd <= RULES.rd && !p.prov;

/** Players [{ puz, rap, fide, seen (days ago), bad }] (puz/rap: { rating, rd, games, prov }) → the ones who count. */
function usable(players) {
  return players.filter(u => !u.bad && u.seen <= RULES.days && settled(u.puz, RULES.puzGames) && settled(u.rap, RULES.rapGames));
}

/** Bins of the puzzle rating, 100 wide, merged until each has `minN` players: [[centre, p25, median, p75, n]].
    The medians are made non-decreasing (pooling neighbours), so the curve can be inverted. */
function bins(pairs, minN = 20) {
  const sorted = pairs.slice().sort((a, b) => a[0] - b[0]), groups = [];
  let cur = [];
  for (let lo = Math.floor(sorted[0][0] / 100) * 100, i = 0; i < sorted.length; lo += 100) {
    while (i < sorted.length && sorted[i][0] < lo + 100) cur.push(sorted[i++]);
    if (cur.length >= minN) { groups.push(cur); cur = []; }
  }
  if (cur.length) { if (cur.length < minN && groups.length) groups[groups.length - 1].push(...cur); else groups.push(cur); }   // a thin last bin joins the one before
  const out = groups.map(g => { const xs = g.map(p => p[0]), ys = g.map(p => p[1]); return [Math.round((xs[0] + xs[xs.length - 1]) / 2 / 10) * 10, pct(ys, .25), median(ys), pct(ys, .75), g.length]; });
  // pool adjacent violators: a median below the one before is averaged with it
  for (let k = 1; k < out.length; k++) if (out[k][2] < out[k - 1][2]) { const m = (out[k][2] * out[k][4] + out[k - 1][2] * out[k - 1][4]) / (out[k][4] + out[k - 1][4]); out[k][2] = out[k - 1][2] = m; if (k > 1) k -= 2; }
  return out.map(b => b.map(Math.round));
}

/** Piecewise-linear interpolation through [[x, y]…], straight on past the ends (as game/levels.js). */
function interp(pts, x) {
  let i = 0;
  while (i < pts.length - 2 && x > pts[i + 1][0]) i++;
  const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
  return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
}
/** The x where the curve reaches y (the curve goes up). */
function inverse(pts, y) { let lo = -2000, hi = 6000; for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (interp(pts, m) < y) lo = m; else hi = m; } return lo; }

const NORMS = { n: 1100, b: 1200, r: 1300, q: 1500, k: 1700, c: 1900 };   // ЕВСК: opponents' average ФШР for 50 %

/** The whole analysis: { players, rapid, fshrToRapid, at, fide, corr, puzMinusRap }. */
function analyze(players, oldOffset = 150) {
  const ok = usable(players);
  if (ok.length < 200) throw new Error(`only ${ok.length} usable players — too few for a study`);
  const pairs = ok.map(u => [u.puz.rating, u.rap.rating]);
  const b = bins(pairs);
  const rapid = b.map(([c, p25, med, p75]) => [c, p25, med, p75]);
  const fide = players.filter(u => !u.bad && u.fide >= RULES.fideLo && u.fide <= RULES.fideHi && settled(u.rap, RULES.rapGames));
  const fshrToRapid = fide.length >= 30 ? Math.round(median(fide.map(u => u.rap.rating - u.fide)) / 10) * 10 : oldOffset;
  const curve = rapid.map(r => [r[0], r[2]]), at = {};
  for (const [id, norm] of Object.entries(NORMS)) at[id] = Math.round(inverse(curve, norm + fshrToRapid) / 10) * 10;
  const xs = pairs.map(p => p[0]), ys = pairs.map(p => p[1]), mx = xs.reduce((a, c) => a + c) / xs.length, my = ys.reduce((a, c) => a + c) / ys.length;
  let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return { players: ok.length, rapid, fshrToRapid, fideN: fide.length, at, corr: +(sxy / Math.sqrt(sxx * syy)).toFixed(3), puzMinusRap: Math.round(median(pairs.map(p => p[0] - p[1]))) };
}

/** The new rating-study block of game/levels.js. */
function block(r, date) {
  const rows = r.rapid.map(x => `[${x.join(', ')}]`), lines = [];
  for (let i = 0; i < rows.length; i += 5) lines.push(rows.slice(i, i + 5).join(', '));
  return `  // <rating-study> — written by tools/rating-study.js; edit by hand only to try numbers
  const STUDY = {
    date: '${date}', players: ${r.players}, note: 'Lichess rapid-arena players, ${RULES.puzGames}+ puzzles, settled puzzle and rapid ratings',
    // puzzle rating (bin centre) → rapid: [p25, median, p75]
    rapid: [${lines.join(',\n      ')}],
    fshrToRapid: ${r.fshrToRapid},   // Lichess rapid ≈ FIDE/ФШР + this (FIDE ${RULES.fideLo}–${RULES.fideHi}, self-reported)
    // the first puzzle rating of each level (its rank's norm + fshrToRapid → the puzzle rating by \`rapid\`)
    at: { ${Object.entries(r.at).map(([k, v]) => `${k}: ${v}`).join(', ')} },
  };
  // </rating-study>`;
}
/** game/levels.js with the block replaced. */
function rewrite(src, r, date) {
  const re = /  \/\/ <rating-study>[\s\S]*?\/\/ <\/rating-study>/;
  if (!re.test(src)) throw new Error('no rating-study marks in src/game/levels.js');
  return src.replace(re, block(r, date));
}

/* ---------- the network ---------- */
const sleep = ms => new Promise(res => setTimeout(res, ms));
const OWN_TOKEN = path.join(__dirname, 'lichess_token.txt'), GEN_TOKEN = path.join(ROOT, '..', 'bestopening', 'lichess_token.txt');
let TOKEN = '', pace = 40000;   // between /api/users requests; 18 s with a token (10 000 players / 10 min)

/** The token: the environment, our file, the openings generator's file, or asked (and kept in our file). */
async function loadToken() {
  const read = f => { try { return fs.readFileSync(f, 'utf8').trim(); } catch (e) { return ''; } };
  let t = (process.env.LICHESS_TOKEN || '').trim() || read(OWN_TOKEN) || read(GEN_TOKEN);
  if (!t && process.stdin.isTTY) {
    console.log('A Lichess token makes the study faster: https://lichess.org/account/oauth/token (no scopes needed).');
    const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
    t = (await new Promise(res => rl.question('Paste it and press Enter (empty — anonymous, slow): ', res))).trim();
    rl.close();
    if (t) fs.writeFileSync(OWN_TOKEN, t);
  }
  TOKEN = t; pace = t ? 18000 : 40000;
}

async function get(url, opts = {}, tries = 6) {
  for (let k = 0; k < tries; k++) {
    const res = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ 'User-Agent': 'chesswisecat rating-study' }, TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}, opts.headers || {}) }));
    if (res.status === 429) { const w = 65000 * (k + 1); process.stdout.write(` [429: waiting ${w / 1000}s]`); pace *= 1.5; await sleep(w); continue; }
    if (res.status === 401 && TOKEN) {   // a wrong or revoked token: forget ours, go on anonymously
      console.log('\nthe token is not accepted (401): going on anonymously' + (fs.existsSync(OWN_TOKEN) ? '; tools/lichess_token.txt is removed' : ''));
      if (fs.existsSync(OWN_TOKEN)) fs.unlinkSync(OWN_TOKEN);
      TOKEN = ''; pace = 40000; continue;
    }
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return res;
  }
  throw new Error(`${url}: still 429`);
}

/** The arenas of a lichess.org/tournament/history page: [{ id, name, rapid }] (rapid — a rated standard rapid one). */
function arenasIn(html) {
  return [...html.matchAll(/href="\/tournament\/([A-Za-z0-9]{8})"><span class="name">([^<]*)<\/span><span>([^<]*)<\/span>/g)]
    .map(([, id, name, info]) => ({ id, name, rapid: /• Rapid • Rated/.test(info) }));
}

async function collect(want) {
  // 1. past rapid arenas (every band) from the history pages
  const arenas = [];
  for (const freq of ['hourly', 'daily', 'weekly', 'monthly']) {
    for (let page = 1; page <= (freq === 'hourly' ? 45 : 8); page++) {
      const html = await (await get(`${HOST}/tournament/history/${freq}?page=${page}`)).text();
      const rows = arenasIn(html);
      if (!rows.length) break;
      for (const a of rows) if (a.rapid && !arenas.some(x => x.id === a.id)) arenas.push(a);
      await sleep(800);
    }
  }
  console.log(`rapid arenas: ${arenas.length}`);
  // 2. their players, until there are enough names
  const names = new Set();
  for (const a of arenas) {
    const t = await (await get(`${HOST}/api/tournament/${a.id}/results?nb=1000`, { headers: { Accept: 'application/x-ndjson' } })).text();
    for (const l of t.split('\n')) { try { const p = JSON.parse(l); if (p.username) names.add(p.username.toLowerCase()); } catch (e) { /* a blank line */ } }
    process.stdout.write(`\rplayers: ${names.size}   `);
    if (names.size >= want * 1.5) break;
    await sleep(1000);
  }
  // 3. a random sample of them, 300 at a time
  const ids = [...names];
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const take = ids.slice(0, want), out = [], now = Date.now();
  console.log(`\nlooking up ${take.length} players${TOKEN ? ' (as you)' : ' (anonymously: slow)'}…`);
  const perf = p => (p ? { rating: p.rating, rd: p.rd, games: p.games, prov: !!p.prov } : null);
  for (let i = 0; i < take.length; i += 300) {
    const res = await get(`${HOST}/api/users`, { method: 'POST', body: take.slice(i, i + 300).join(','), headers: { 'Content-Type': 'text/plain' } });
    for (const u of await res.json()) {
      const pf = u.perfs || {}, pr = u.profile || {};
      out.push({ puz: perf(pf.puzzle), rap: perf(pf.rapid), fide: pr.fideRating || null, rcf: pr.rcfRating || null, seen: Math.round((now - (u.seenAt || 0)) / 864e5), bad: !!(u.tosViolation || u.disabled) });
    }
    process.stdout.write(`\rlooked up: ${out.length} / ${take.length}   `);
    if (i + 300 < take.length) await sleep(pace);
  }
  console.log();
  return out;
}

/* ---------- the sample file (no names) ---------- */
const COLS = ['seen', 'bad', 'puz', 'puz_rd', 'puz_g', 'puz_prov', 'rap', 'rap_rd', 'rap_g', 'rap_prov', 'fide', 'rcf'];
function toCsv(players) {
  const f = p => (p ? [p.rating, p.rd, p.games, p.prov ? 1 : 0] : ['', '', '', '']);
  return COLS.join(',') + '\n' + players.map(u => [u.seen, u.bad ? 1 : 0, ...f(u.puz), ...f(u.rap), u.fide || '', u.rcf || ''].join(',')).join('\n') + '\n';
}
function fromCsv(text) {
  return text.trim().split('\n').slice(1).map(l => {
    const v = l.split(','), n = i => (v[i] === '' ? null : +v[i]);
    const p = i => (v[i] === '' ? null : { rating: n(i), rd: n(i + 1), games: n(i + 2), prov: n(i + 3) === 1 });
    return { seen: n(0), bad: n(1) === 1, puz: p(2), rap: p(6), fide: n(10), rcf: n(11) };
  });
}

/* ---------- the report ---------- */
function report(r, old) {
  console.log(`\nusable players: ${r.players} (200+ puzzles and 30+ rapid games, settled); puzzle ~ rapid r = ${r.corr}; median puzzle − rapid = ${r.puzMinusRap}`);
  console.log('puzzle rating → Lichess rapid (25 % · median · 75 %):');
  for (const [c, a, m, b] of r.rapid) console.log(`  ${String(c).padStart(5)}  ${a} · ${m} · ${b}`);
  console.log(`ФШР/FIDE → rapid: +${r.fshrToRapid} (${r.fideN} players with a FIDE rating ${RULES.fideLo}–${RULES.fideHi})`);
  console.log('level thresholds (puzzle rating): ' + Object.entries(r.at).map(([k, v]) => `${k} ${v}${old && old.at[k] != null ? ` (was ${old.at[k]})` : ''}`).join(', '));
}

module.exports = { arenasIn, analyze, usable, bins, interp, inverse, rewrite, block, toCsv, fromCsv, NORMS, RULES };

if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2), val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
    if (!val('--from')) await loadToken();
    const players = val('--from') ? fromCsv(fs.readFileSync(val('--from'), 'utf8')) : await collect(+(val('--players') || 15000));
    if (val('--save')) { fs.writeFileSync(val('--save'), toCsv(players)); console.log(`saved: ${val('--save')}`); }
    const src = fs.readFileSync(LEVELS, 'utf8');
    const oldAt = /at: \{([^}]*)\}/.exec(src.slice(src.indexOf('<rating-study>')));
    const old = oldAt ? { at: Object.fromEntries(oldAt[1].split(',').map(s => s.split(':').map(x => x.trim())).map(([k, v]) => [k, +v])) } : null;
    const oldOffset = +((/fshrToRapid: (\d+)/.exec(src) || [])[1] || 150);
    const r = analyze(players, oldOffset);
    report(r, old);
    if (args.includes('--write')) {
      fs.writeFileSync(LEVELS, rewrite(src, r, new Date().toISOString().slice(0, 10)));
      console.log('\nsrc/game/levels.js: the study block is rewritten. Next: npm test, then bump VERSION in index.html.');
    }
  })().catch(e => { console.error('\n' + (e && e.message || e)); process.exit(1); });
}
