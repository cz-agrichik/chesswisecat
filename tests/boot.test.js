/* Starting the site when the server stumbles: GitHub Pages sometimes answers 503 (and while a new version is
   being published a file can be missing for a moment) — the data request is tried again and the site starts,
   without "Check the internet". Only when the server keeps failing does the page say so. */
const { openApp, onePlayer, assert } = require('./helpers');

module.exports = {
  name: 'start: a stumbling server is tried again',
  browser: true,
  async run(browser) {
    const p = await openApp(browser, { storage: onePlayer({ lang: 'ru' }) });
    let hits = 0;
    await p.route(/data\/index\.json/, r => (++hits === 1 ? r.fulfill({ status: 503, body: 'busy' }) : r.continue()));
    await p.reload();
    await p.waitForFunction(() => document.querySelector('#app > :not(.boot)') || !document.querySelector('.boot-msg').hidden, null, { timeout: 15000 });
    assert(hits === 2 && await p.evaluate(() => !!document.querySelector('.home')), `one 503, then the site starts (requests: ${hits})`);

    await p.unroute(/data\/index\.json/);
    await p.route(/data\/index\.json/, r => r.fulfill({ status: 503, body: 'busy' }));
    await p.reload();
    await p.waitForSelector('.boot-msg:not([hidden])', { timeout: 15000 });
    const msg = await p.evaluate(() => [document.querySelector('.boot-msg').textContent, Texts.t('loadFailed'), !document.querySelector('.boot .btn').hidden]);
    assert(msg[0] === msg[1] && msg[2], 'the server keeps failing: the page says so, with "Try again": ' + msg);
    await p.close();
  },
};
