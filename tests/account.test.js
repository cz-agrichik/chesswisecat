/* Signing in with Google and Telegram (game/account.js) against a fake Firebase and a fake Telegram: the page is served over
   http (sign-in refuses file://), the Firebase libraries are replaced by an in-page fake whose
   Firestore lives here in Node and is shared by every browser of the test (exposeFunction).
   Checks: the first sign-in writes the family; changes go to the account; another device with
   different progress gets "What to keep?" and nothing changes without "Replace for sure?";
   the device that took over is the main one and the first one goes stale at once; adopt;
   an empty device takes the account silently; no network → pending, then written; the trap
   against replacing without confirmation; deleting the account (another Google account refused; the family and the
   row go, the Google user too, the players stay; a device still linked to it signs out at its next start and does not
   write the account anew). */
const http = require('http'), fs = require('fs'), path = require('path');
const { ROOT, assert, shot } = require('./helpers');

const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
function serve() {
  const server = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

/* ---------- the fake Firestore (Node side) ---------- */
function store() {
  const docs = new Map(), pages = new Set();
  let t = 1;
  const S = {
    docs, pages,
    get: p => (docs.has(p) ? JSON.parse(JSON.stringify(docs.get(p))) : null),
    async commit(writes) {
      for (const w of writes) {
        const data = JSON.parse(JSON.stringify(w.data), (k, v) => (v && v.__ts ? { __tsms: t++ } : v));
        docs.set(w.path, w.merge && docs.has(w.path) ? Object.assign(docs.get(w.path), data) : data);
      }
      for (const pg of pages) {
        for (const w of writes) pg.evaluate(([p, d]) => window.__fsNotify && window.__fsNotify(p, d), [w.path, S.get(w.path)]).catch(() => {});
      }
    },
  };
  return S;
}

/* ---------- the fake Firebase (page side) ---------- */
const FAKE = () => {
  const auth = {
    get currentUser() {
      let u; try { u = JSON.parse(localStorage.getItem('__fakeAuth') || 'null'); } catch (e) { u = null; }
      if (!u) return null;
      // a fresh sign-in before deleting (the same account only), and deleting the user
      return Object.assign(u, {
        async reauthenticateWithPopup() { const n = window.__fakeUser; if (!n) throw { code: 'auth/popup-closed-by-user' }; if (n.uid !== u.uid) throw { code: 'auth/user-mismatch' }; return { user: n }; },
        async delete() { localStorage.setItem('__fakeDeleted', u.uid); localStorage.removeItem('__fakeAuth'); },
      });
    },
    onAuthStateChanged(cb) { setTimeout(() => cb(this.currentUser), 0); return () => {}; },
    async signInWithPopup() {
      const u = window.__fakeUser; if (!u) throw { code: 'auth/popup-closed-by-user' };
      localStorage.setItem('__fakeAuth', JSON.stringify(u));
      return { user: u };
    },
    async signOut() { localStorage.removeItem('__fakeAuth'); },
    async signInAnonymously() { const u = { uid: 'anon-' + Math.random().toString(36).slice(2), isAnonymous: true }; localStorage.setItem('__fakeAuth', JSON.stringify(u)); return { user: u }; },
  };
  const toPage = v => JSON.parse(JSON.stringify(v), (k, x) => (x && x.__blob ? { toUint8Array: () => Uint8Array.from(x.__blob) }
    : x && x.__tsms ? { toMillis: () => x.__tsms } : x));
  const fromPage = v => JSON.parse(JSON.stringify(v, (k, x) => (x instanceof Uint8Array ? Array.from(x) : x)));
  const net = async (op, arg) => { if (window.__fsOffline) throw { code: 'unavailable' }; return window.__fs(op, arg); };
  const watchers = {};
  window.__fsNotify = (p, d) => (watchers[p] || []).forEach(cb => cb({ exists: !!d, data: () => toPage(d) }));
  const ref = p => ({
    path: p,
    collection: c => ({ doc: id => ref(`${p}/${c}/${id}`) }),
    onSnapshot(cb) { (watchers[p] = watchers[p] || []).push(cb); return () => { watchers[p] = watchers[p].filter(x => x !== cb); }; },
  });
  const db = {
    collection: c => ({ doc: id => ref(`${c}/${id}`) }),
    async runTransaction(fn) {
      const writes = [];
      const t = {
        async get(r) { const d = await net('get', r.path); return { exists: !!d, data: () => toPage(d) }; },
        set(r, data, opt) { writes.push({ path: r.path, data: fromPage(data), merge: !!(opt && opt.merge) }); },
        delete(r) { writes.push({ path: r.path, data: null }); },
      };
      const out = await fn(t);
      await net('commit', writes);
      return out;
    },
  };
  const firestore = () => db;
  firestore.FieldValue = { serverTimestamp: () => ({ __ts: 1 }) };
  firestore.Blob = { fromUint8Array: b => ({ __blob: Array.from(b) }) };
  const authFn = () => auth;
  authFn.GoogleAuthProvider = function () {};
  window.firebase = { apps: [], initializeApp(c) { this.apps.push(c); }, auth: authFn, firestore };
};
const CONFIG_JS = `const ACCOUNT_CONFIG = { firebase: { apiKey: 'test', authDomain: 'test.firebaseapp.com', projectId: 'test', appId: '1' },
  telegram: { clientId: 42 }, firebaseSdk: 'https://www.gstatic.com/firebasejs/10.12.2/', telegramSdk: 'https://oauth.telegram.org/js/telegram-login.js?3' };`;
// the Telegram sign-in window: answers with the user in window.__tgUser (none — closed)
const TG_JS = `window.Telegram = { Login: { auth(opts, cb) { setTimeout(() => cb(window.__tgUser ? { user: window.__tgUser } : { error: 'popup closed' }), 10); } } };`;

module.exports = {
  name: 'account: Google and Telegram sign-in, the family in the account (fake Firebase)',
  browser: true,
  async run(browser) {
    const server = await serve(), base = `http://127.0.0.1:${server.address().port}/index.html`;
    const fsd = store(), all = [];
    const ROW = 'users/google:u1', FAM = 'users/google:u1/data/family';
    const USER = { uid: 'u1', displayName: 'Andrey G', email: 'a@example.com', photoURL: '' };
    async function device(storage) {
      const ctx = await browser.newContext({ viewport: { width: 400, height: 860 } });
      const p = await ctx.newPage();
      p.errors = [];
      p.on('pageerror', e => p.errors.push(e.message));
      await p.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
      await p.route(/gstatic\.com\/firebasejs/, r => r.fulfill({ contentType: 'application/javascript', body: '' }));
      await p.route(/account-config\.js/, r => r.fulfill({ contentType: 'application/javascript', body: CONFIG_JS }));
      await p.route(/oauth\.telegram\.org/, r => r.fulfill({ contentType: 'application/javascript', body: TG_JS }));
      await p.exposeFunction('__fs', (op, arg) => (op === 'get' ? fsd.get(arg) : fsd.commit(arg)));
      await p.addInitScript(FAKE);
      await p.goto(base);
      await p.evaluate(s => { localStorage.clear(); if (s) localStorage.setItem('chesswisecat.v1', JSON.stringify(s)); }, storage);
      await p.reload(); await p.waitForFunction(() => typeof App !== 'undefined' && document.querySelector('#app > :not(.boot)')); await p.waitForTimeout(150);
      await p.evaluate(u => { window.__fakeUser = u; Account.PUSH_EVERY = 150; }, USER);
      fsd.pages.add(p); all.push(ctx);
      return p;
    }
    const player = (id, name, played, extra = {}) => Object.assign({ id, v: 2, name, avatar: '🦄', rating: 300 + played, bestRating: 300 + played, points: played * 2, played, clean: played, best: {}, recent: [], lang: 'ru', pauseSec: 0, history: [] }, extra);
    const fam = () => { const d = fsd.get(FAM); return d && JSON.parse(require('zlib').gunzipSync(Buffer.from(d.gz.__blob)).toString()); };
    const names = f => f.players.map(x => x.name).join();
    const reloadWait = async p => { await p.waitForLoadState('load'); await p.waitForTimeout(600); await p.evaluate(u => { window.__fakeUser = u; Account.PUSH_EVERY = 150; }, USER).catch(() => {}); };
    try {
      // A: a device with Маша (has progress) signs in → the account is empty → the family is written there
      const A = await device({ players: [player('pm', 'Маша', 5)], currentId: 'pm' });
      await A.click('.chip'); await A.waitForTimeout(150);
      assert(await A.isVisible('.acccard .acc-google') && await A.isVisible('.acccard .acc-telegram'), 'the players screen shows Google and Telegram');
      await shot(A, 'account-guest');
      await A.click('.acc-google'); await A.waitForTimeout(500);
      const row = fsd.get(ROW);
      assert(row && row.provider === 'google' && /Chrome/.test(row.device) && row.browserId === (await A.evaluate(() => Account.state.id)), 'row written by A: ' + JSON.stringify(row));
      assert(names(fam()) === 'Маша', 'the family is in the account');
      assert(await A.isVisible('.acccard.on'), 'the card shows the signed-in account');
      await shot(A, 'account-in');

      // a change on A goes to the account (after PUSH_EVERY)
      await A.evaluate(() => Progress.updatePlayer(Progress.current().id, { level: 777 })); await A.waitForTimeout(500);
      assert(fam().players[0].level === 777, 'a change reached the account');

      // B: another device with Петя (different progress) → "What to keep?"; "don't sign in" changes nothing
      const B = await device({ players: [player('pp', 'Петя', 3)], currentId: 'pp' });
      await B.click('.chip'); await B.click('.acc-google'); await B.waitForTimeout(500);
      assert(await B.isVisible('.accmodal [data-pick="remote"]'), 'B is asked what to keep');
      await shot(B, 'account-choice');
      await B.click('.accmodal [data-pick=""]'); await B.waitForTimeout(300);
      assert(!(await B.evaluate(() => Account.signedIn())) && names(fam()) === 'Маша' && fsd.get(ROW).browserId !== (await B.evaluate(() => Account.state.id)), '"don\'t sign in" changes nothing');

      // again → "take from the account" → the confirm screen; "yes" is off for 3 seconds
      await B.click('.acc-google'); await B.waitForTimeout(500);
      await B.click('.accmodal [data-pick="remote"]'); await B.waitForTimeout(200);
      assert(await B.isDisabled('.accmodal [data-yes]'), '"Yes, replace" is disabled at first');
      await shot(B, 'account-confirm');
      assert(names((await B.evaluate(() => Progress.family()))) === 'Петя', 'nothing replaced before confirming');
      await B.waitForTimeout(3200);
      await Promise.all([B.waitForNavigation(), B.click('.accmodal [data-yes]')]);
      await reloadWait(B);
      assert(names(await B.evaluate(() => Progress.family())) === 'Маша', 'B took the family from the account');
      assert(fsd.get(ROW).browserId === (await B.evaluate(() => Account.state.id)), 'B is the main one now');

      // A goes stale at once (watch) and offers only "Load from the account"
      await A.waitForTimeout(300);
      assert(await A.isVisible('.accstale [data-adopt]'), 'A shows "out of date"');
      assert(/Chrome/.test(await A.innerText('.accstale .accwhere')), 'the stale screen says which device took over: ' + await A.innerText('.accstale'));
      await shot(A, 'account-stale');
      // B changes something, then A adopts it and becomes the main one; B goes stale
      await B.evaluate(() => Progress.updatePlayer(Progress.current().id, { level: 888 })); await B.waitForTimeout(500);
      await Promise.all([A.waitForNavigation(), A.click('.accstale [data-adopt]')]);
      await reloadWait(A);
      assert((await A.evaluate(() => Progress.current().level)) === 888 && fsd.get(ROW).browserId === (await A.evaluate(() => Account.state.id)), 'A adopted the account and is the main one');
      await B.waitForTimeout(300);
      assert(await B.isVisible('.accstale'), 'B is out of date now');
      // B is stale: its changes don't reach the account
      await B.evaluate(() => Progress.updatePlayer(Progress.current().id, { level: 111 })); await B.waitForTimeout(400);
      assert(fam().players[0].level === 888, 'a stale device writes nothing');

      // C: an empty device takes the account silently
      const C = await device(null);
      await Promise.all([C.waitForNavigation(), C.evaluate(() => document.querySelector('.acc-google').click())]);   // the new-player form is open on top
      await reloadWait(C);
      assert(names(await C.evaluate(() => Progress.family())) === 'Маша' && fsd.get(ROW).browserId === (await C.evaluate(() => Account.state.id)), 'an empty device takes the account without asking');
      await A.waitForTimeout(300);
      assert(await A.isVisible('.accstale'), 'A is stale again');
      // the account holds a family written by another version of the app (fields this version doesn't keep / adds
      // differently): A still adopts it and becomes the main one — no loop of "out of date"
      {
        const f = fam(); f.players.forEach(x => { delete x.drill; delete x.openingShare; x.oldField = 1; });
        const d = fsd.get(FAM); d.gz = { __blob: Array.from(require('zlib').gzipSync(JSON.stringify(f))) }; fsd.docs.set(FAM, d);
      }
      await Promise.all([A.waitForNavigation(), A.click('.accstale [data-adopt]')]);
      await reloadWait(A);
      assert(fsd.get(ROW).browserId === (await A.evaluate(() => Account.state.id)) && !(await A.isVisible('.accstale')), 'A adopted a family of another version');
      await reloadWait(C); await C.waitForTimeout(300);
      // no network: adopt says so and stays (no reload into the same screen)
      await C.evaluate(() => { window.__fsOffline = true; }); await C.click('.accstale [data-adopt]'); await C.waitForTimeout(400);
      assert(await C.isVisible('.accstale .accerr') && await C.isEnabled('.accstale [data-adopt]'), 'a failed adopt is shown, the button is back');
      await C.evaluate(() => { window.__fsOffline = false; });
      // and back to C for the rest (an adopt by C)
      await Promise.all([C.waitForNavigation(), C.click('.accstale [data-adopt]')]);
      await reloadWait(C);
      assert(fsd.get(ROW).browserId === (await C.evaluate(() => Account.state.id)), 'C is the main one again');

      // no network on C: the change waits (yellow line), then goes
      await C.evaluate(() => { window.__fsOffline = true; Progress.updatePlayer(Progress.current().id, { level: 900 }); }); await C.waitForTimeout(500);
      assert(await C.evaluate(() => Account.unsent()), 'no network → pending');
      await C.evaluate(() => App.go('players')); await C.waitForTimeout(150);
      assert(await C.isVisible('.accpend'), 'the card shows unsent changes');
      await C.evaluate(() => { window.__fsOffline = false; return Account.flush(); }); await C.waitForTimeout(200);
      assert(!(await C.evaluate(() => Account.unsent())) && fam().players[0].level === 900, 'written when the network is back');

      // the trap: replacing a non-empty different version without confirmation throws and changes nothing
      const trap = await C.evaluate(() => {
        const row = { _family: { players: [Object.assign({}, Progress.family().players[0], { rating: 1, played: 99 })] } };
        try { Account.takeRemote(row, false); return 'replaced'; } catch (e) { return e; }
      });
      assert(trap === 'unconfirmedOverwrite' && (await C.evaluate(() => Progress.current().level)) === 900, 'the trap: ' + trap);

      // signing out keeps the progress here
      await C.click('.acccard .btn.ghost'); await C.waitForTimeout(200);
      assert(!(await C.evaluate(() => Account.signedIn())) && names(await C.evaluate(() => Progress.family())) === 'Маша', 'signed out, progress stays');

      // deleting the account: C signs in again (the same family — no question) and deletes it
      await C.click('.acc-google'); await C.waitForTimeout(500);
      assert(await C.evaluate(() => Account.signedIn() && Account.linked()), 'C is in again');
      // another Google account in the fresh sign-in → refused, nothing deleted
      await C.evaluate(() => { window.__fakeUser = { uid: 'u2', displayName: 'Someone', email: 's@example.com', photoURL: '' }; });
      await C.click('.acccard .accdel'); await C.waitForTimeout(200);
      assert(await C.isDisabled('.accmodal [data-yes]'), '"Delete for good" is disabled at first');
      await shot(C, 'account-delete');
      await C.waitForTimeout(3200); await C.click('.accmodal [data-yes]'); await C.waitForTimeout(400);
      assert(fsd.get(ROW) && fsd.get(FAM) && await C.evaluate(() => Account.signedIn()), 'another Google account deletes nothing');
      // the same account → the family and the row go, the Google user too; the players stay; signed out
      await C.evaluate(u => { window.__fakeUser = u; }, USER);
      await C.click('.acccard .accdel'); await C.waitForTimeout(3300); await C.click('.accmodal [data-yes]'); await C.waitForTimeout(500);
      assert(!fsd.get(ROW) && !fsd.get(FAM), 'the account is deleted: ' + JSON.stringify(fsd.get(ROW)));
      assert(await C.evaluate(() => localStorage.getItem('__fakeDeleted') === 'u1' && !Account.signedIn()), 'the Google user is deleted, C is signed out');
      assert(names(await C.evaluate(() => Progress.family())) === 'Маша', 'the players stay on C');
      assert(await C.isVisible('.acccard .acc-google'), 'the card offers signing in again');
      // A is still linked to it (stale): at its next start it signs out by itself and doesn't make the account again
      await A.reload(); await reloadWait(A); await A.waitForTimeout(400);
      assert(!(await A.evaluate(() => Account.signedIn())) && !fsd.get(ROW), 'A signed out, the account is not made anew');
      assert(names(await A.evaluate(() => Progress.family())) === 'Маша', 'the players stay on A');
      // D: Telegram — the account is telegram:<number>, the database session is anonymous
      const D = await device({ players: [player('pl', 'Лёва', 4)], currentId: 'pl' });
      await D.evaluate(() => { window.__tgUser = { id: 555, name: 'Папа Лёвы', preferred_username: 'leva_dad' }; });
      await D.click('.chip'); await D.click('.acc-telegram'); await D.waitForTimeout(500);
      const tg = fsd.get('users/telegram:555');
      assert(tg && tg.provider === 'telegram' && tg.tgId === '555' && tg.tgUsername === 'leva_dad' && tg.providerName === 'Папа Лёвы', 'Telegram row: ' + JSON.stringify(tg));
      assert(fsd.get('users/telegram:555/data/family'), 'the family is in the Telegram account');
      assert((await D.evaluate(() => JSON.parse(localStorage.getItem('__fakeAuth')).isAnonymous)) === true, 'anonymous Firebase session for Telegram');
      assert((await D.innerText('.acccard')).includes('@leva_dad'), 'the card shows the Telegram user');
      await shot(D, 'account-telegram');
      // the Telegram window closed → nothing happens
      await D.click('.acccard .btn.ghost'); await D.waitForTimeout(200);
      await D.evaluate(() => { window.__tgUser = null; }); await D.click('.acc-telegram'); await D.waitForTimeout(300);
      assert(!(await D.evaluate(() => Account.signedIn())), 'closed Telegram window → not signed in');
      for (const p of [A, B, C, D]) assert(!p.errors.length, p.errors.join('\n'));
    } finally {
      for (const c of all) await c.close();
      server.close();
    }
  },
};
