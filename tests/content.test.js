/* Loading data/ at start (core/content.js, app/main.js): no network → a word and "Try again", which works;
   the files are asked as <file>?h=<hash> (cached until they change), index.json never from the cache;
   the single-file artifact has everything inlined and needs no data/. */
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const { assert, serve, ROOT, shot } = require('./helpers');

module.exports = {
  name: 'content: data/ is downloaded at start, retry without network, the artifact has it inlined',
  browser: true,
  async run(browser) {
    const base = await serve();
    const p = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    let offline = true;
    const asked = [];
    await p.route(/\/data\//, r => { asked.push(r.request().url().replace(base, '')); return offline ? r.abort() : r.continue(); });
    await p.goto(base + 'index.html');
    await p.waitForSelector('.boot .btn:not([hidden])');
    assert(/(internet|интернет|διαδίκτυο)/i.test(await p.innerText('.boot-msg')), 'no network: says so');
    await shot(p, 'content-offline');
    offline = false;
    await p.click('.boot .btn');
    await p.waitForFunction(() => document.querySelector('#app > :not(.boot)'));
    assert(asked.includes('data/index.json') && asked.some(u => /^data\/books\/fork\.json\?h=[0-9a-f]{16}$/.test(u)), 'index.json, then files by hash: ' + asked.slice(0, 4).join(' '));
    assert(await p.evaluate(() => PuzzleSource.getVolumes().length === Content.books().length && OpeningBook.list('kids').length === 3), 'books and openings are there');
    assert(!errors.length, errors.join('\n'));
    await p.close();

    // the single-file artifact: no data/ next to it
    const out = path.join(os.tmpdir(), 'chesswisecat-artifact', 'index.html');
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build-artifact.js'), out]);
    const a = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const aerr = []; a.on('pageerror', e => aerr.push(e.message));
    await a.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    await a.goto(require('url').pathToFileURL(out).href);
    await a.waitForFunction(() => document.querySelector('#app > :not(.boot)'));
    assert(await a.evaluate(() => Content.books().length > 30 && !!Content.tree('sicilian')), 'the artifact has the data inlined');
    assert(!aerr.length, aerr.join('\n'));
    await a.close();
  },
};
