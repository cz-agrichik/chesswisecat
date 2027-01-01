/* game/account.js — signing in with Google or Telegram and keeping the family's progress
   in the account. A port of the sign-in of «Λόγος» (grecheskiy.com, platform/account.js): the
   same rules, one part (the whole family).

   Without signing in everything stays in this browser (game/progress.js, localStorage).
   Signed in: the account is one row in Firestore, users/<accountId>, accountId =
   'google:<Firebase uid>' or 'telegram:<Telegram user number>' — the same on every device.
   Telegram: "Log In With Telegram" (OpenID Connect); for the database the browser signs in to
   Firebase anonymously. Known weak spot (as in «Λόγος»): the rules let any signed-in Firebase
   user to telegram:<number> rows, and the id_token is not verified — whoever knows the number
   can read and overwrite that family. Fix if ever needed: a Cloud Function that checks the
   id_token and issues a custom token with uid telegram:<number>, and rules uid == accountId. The progress is one document,
   users/<accountId>/data/family: all players (names, avatars, settings, rating, points,
   lessons, best results, history, openings), gzip-compressed. What belongs to the device
   only (who is chosen now, sound) stays here.

   Browser and account. The main version is in the account; ONE browser writes to it — the
   one signed in last (the "main" one, its number is browserId in the row). All other
   browsers of the account are stale — even when another child plays there.
   • Signing in (link) is the only place where the browser and the account are compared,
     and the family is taken WHOLE from one side: the account is empty → the browser is
     written there; the browser has nothing to lose → the account is taken; the same →
     nothing; different → the grown-up chooses (choose). Then this browser is the main one (claim).
   • The main browser writes its changes (push) — not more often than PUSH_EVERY, and at once
     when the tab is hidden or closed and when the network comes back (flush).
   • Signed in elsewhere → this browser is stale: found at start, at a write, and at once
     while the page is open (watch). A stale browser is offered one thing only: load the
     version from the account (adopt) — and it is the main one again.

   🚨 Choosing at sign-in wipes one of the versions. So a non-empty different version can be
   replaced only with the grown-up's confirmation (choose(which, true) — the second screen
   "Replace for sure?"). A trap for bugs: takeRemote and claim without it don't replace —
   they shout to the console (alarm) and throw 'unconfirmedOverwrite'. Nothing is remembered
   until the choice is made (held — in memory only): saying "don't sign in" loses nothing.

   Deleting the account (deleteAccount — Google Play's rule for apps with accounts; the Android app does the same):
   the family and the row go, and the Google user from Firebase Authentication; this browser keeps its players. A
   linked browser that finds its row gone (at start, at a write, while watching) signs out by itself (gone) — it does
   NOT write the account anew.

   Every exchange with the account is a Firestore transaction: without the network it fails
   instead of waiting in a queue, and the changes wait (profilePending).
   The Firebase libraries are loaded only to sign in and for those signed in.
   Errors are codes (the words are in i18n): notConfigured, offline, fileProtocol,
   cancelled, popupBlocked, domain, failed. */
const Account = {
  KEY: 'chesswisecat.account.v1',
  PROVIDERS: ['google', 'telegram'],
  /** { id — this browser's own number (always there), provider: null | 'google' | 'telegram', uid, providerName,
   *    email, username (Telegram), photo, since, fbUid (Google), accountId, linked — accountId this browser was compared with and became the main
   *    one for (none — not compared yet: next start), profilePending — changes not in the account yet }. */
  state: null,
  /** A difference waiting for the grown-up's choice (memory only): { acc, remote, login }. */
  held: null,
  stale: false,
  onStale: null,
  /** The account was deleted elsewhere and this browser signed out (gone): tell the grown-up. */
  onGone: null,
  unwatch: null,
  /** The family from the account has been put into this browser: the page is to be reloaded. */
  reloadNeeded: false,
  /** What is in the account now (by the last read or write): { row, family } — not to write the same again. */
  sent: null,
  PUSH_EVERY: 20000,
  rev: 0,
  onBusy: null,
  onChange: null,
  MAX_DOC: 1000000,   // bytes: a Firestore document is up to 1 MiB (and firestore.rules)

  load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) { s = null; }
    if (!s || !s.id) s = { id: 'b-' + Date.now().toString(36) + '-' + this.randomPart(), provider: null };
    this.state = s;
    this.held = null; this.stale = false; this.unwatch = null; this.reloadNeeded = false; this.sent = null;
    this.failing = false;
    this.lastFamily = this.familyText();
    this.save();
    return s;
  },
  save() { try { localStorage.setItem(this.KEY, JSON.stringify(this.state)); } catch (e) { /* storage unavailable */ } },
  randomPart() {
    try { return Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(36)).join(''); } catch (e) { return (performance.now() * 1e3 | 0).toString(36); }
  },

  signedIn() { return !!(this.state && this.state.provider); },
  /** p — a provider; none — any of them. */
  configured(p) {
    const C = typeof ACCOUNT_CONFIG !== 'undefined' ? ACCOUNT_CONFIG : {};
    if (!C.firebase) return false;
    if (!p) return true;
    return p === 'google' ? true : p === 'telegram' ? !!(C.telegram && C.telegram.clientId) : false;
  },
  /** Signing in makes sense here: not the claude.ai artifact (it can't reach Firebase; it has its own sync). */
  supported() { return !window.ARTIFACT_BUILD; },

  // ---------- what goes between the browser and the account ----------
  /** Parts, each whole: get — the value in this browser, set — replace it with the account's, row — the value
   *  in the account row (null — not there yet), empty — "nothing to lose here". */
  parts: {
    family: {
      get: () => Progress.family(),
      set: v => Account.applyFamily(v),
      row: r => r._family || null,
      empty: v => Progress.familyEmpty(v),
    },
  },
  familyText() { try { return Progress.canon(Progress.family()); } catch (e) { return null; } },
  applyFamily(v) {
    if (!v || this.same(v, Progress.family())) return;
    this.applying = true;
    try { Progress.applyFamily(v); } finally { this.applying = false; }
    this.lastFamily = this.familyText();
    this.reloadNeeded = true;
  },
  snapshot() { const o = {}; for (const k in this.parts) o[k] = this.parts[k].get(); return o; },
  fromRow(row) { const o = {}; for (const k in this.parts) o[k] = this.parts[k].row(row); return o; },
  /** The same family — as this version of the app sees them (a version written by an older or newer app may
   *  have fields this one doesn't keep: that is not a difference, or adopting it would never end). */
  sameAll(a, b) { return Object.keys(this.parts).every(k => this.same(a[k], b[k])); },
  same(a, b) { return a === b || (a != null && b != null && Progress.canon(Progress.normFamily(a)) === Progress.canon(Progress.normFamily(b))); },
  /** What victim loses if winner's version is taken: parts where victim has something and winner (if it has the part) differs. */
  losses(victim, winner) {
    return Object.keys(this.parts).filter(k => !this.parts[k].empty(victim[k]) && winner[k] != null && !this.same(victim[k], winner[k]));
  },
  /** 'push' browser → account, 'pull' account → browser, 'same', 'ask' the grown-up. */
  decide(local, remote) {
    if (!remote) return 'push';
    if (this.sameAll(local, remote)) return 'same';
    if (!this.losses(local, remote).length) return 'pull';
    if (!this.losses(remote, local).length) return 'push';
    return 'ask';
  },
  /** Parts this browser doesn't have — take them from the account: nothing to lose. */
  fillMissing(row) {
    if (!row) return;
    const local = this.snapshot(), v = this.fromRow(row);
    for (const k of Object.keys(this.parts)) if (local[k] == null && v[k] != null) this.parts[k].set(v[k]);
    this.save();
  },
  accountIdOf(who) {
    if (who.provider === 'google') return who.fbUid ? 'google:' + who.fbUid : null;
    if (who.provider === 'telegram') return who.uid ? 'telegram:' + who.uid : null;
    return null;
  },
  linked() { const s = this.state; return !!(s.accountId && s.linked === s.accountId); },

  /** Sign in. { ok: true, result } — in; result 'ask' — the account and this browser differ: wait for choose();
   *  { ok: false, error }. */
  async signIn(p = 'google') {
    if (!this.configured(p)) return { ok: false, error: 'notConfigured' };
    if (location.protocol === 'file:') return { ok: false, error: 'fileProtocol' };
    if (navigator.onLine === false) return { ok: false, error: 'offline' };
    try {
      const u = p === 'google' ? await this.google() : await this.telegram();
      const acc = { provider: p, uid: String(u.uid), providerName: (u.name || u.username || u.email || '').trim(), email: u.email || '',
        username: u.username || '', photo: u.photo || '', fbUid: u.fbUid || null };
      acc.accountId = this.accountIdOf(acc);
      if (this.onBusy) this.onBusy(true);
      try { return { ok: true, ...(await this.link(acc)) }; } finally { if (this.onBusy) this.onBusy(false); }
    } catch (e) {
      if (e === 'unconfirmedOverwrite') throw e;
      return { ok: false, error: typeof e === 'string' ? e : 'failed', detail: String(e && (e.code || e.message) || e) };
    }
  },
  finish(acc) { Object.assign(this.state, acc, { since: Date.now() }); this.save(); },
  /** Sign out: a guest of this browser again. The progress stays here. */
  async signOut() {
    const was = this.state.provider;
    for (const k of ['provider', 'uid', 'providerName', 'email', 'username', 'photo', 'since', 'fbUid', 'accountId', 'linked', 'profilePending']) delete this.state[k];
    this.state.provider = null;
    this.held = null; this.stale = false;
    this.unwatchRow();
    this.save();
    this.changed();
    // Google — out of Firebase too; the anonymous user of Telegram stays (signs in again — the same row)
    try { if (was === 'google' && window.firebase && firebase.apps.length) await firebase.auth().signOut(); } catch (e) { /* out anyway */ }
  },

  /** Delete the account for good (the card's «Удалить аккаунт»; Google Play asks every app with accounts for it): the
   *  family and the row in Firestore, then — Google — the Firebase user too (Firebase deletes one only after a fresh
   *  sign-in: the Google window once more, the same account). Every device of the account signs out by itself (gone).
   *  This browser keeps its players and is a guest again. { ok: true } | { ok: false, error: 'cancelled' |
   *  'popupBlocked' | 'mismatch' | 'offline' | 'failed' }. */
  async deleteAccount() {
    const s = this.state;
    if (!this.signedIn() || !s.accountId) return { ok: false, error: 'failed' };
    if (location.protocol === 'file:') return { ok: false, error: 'fileProtocol' };
    if (navigator.onLine === false) return { ok: false, error: 'offline' };
    try {
      const auth = this.fbReady() || await this.fbAuth();   // started — no waiting before the Google window (Safari)
      if (s.provider === 'google') await this.freshGoogle(auth);
      else await this.session(s);
      const db = await this.fbDb();
      this.unwatchRow();   // our own deletion is not "deleted elsewhere"
      await this.within(db.runTransaction(async t => {
        t.delete(this.partRef(db, s.accountId, 'family'));
        t.delete(this.userRef(db, s.accountId));
      }), 20000);
      // Google: the sign-in itself (name, e-mail) — out of Firebase Authentication too
      if (s.provider === 'google' && auth.currentUser) { try { await this.within(auth.currentUser.delete(), 20000); } catch (e) { this.warn(e); } }
    } catch (e) {
      this.warn(e);
      return { ok: false, error: typeof e === 'string' ? (e === 'sessionLost' ? 'failed' : e) : /permission/.test((e && e.code) || '') ? 'failed' : 'offline' };
    }
    await this.signOut();
    return { ok: true };
  },
  /** Google: a fresh sign-in, with the account this browser is in (Firebase wants one before deleting the user). */
  async freshGoogle(auth) {
    const s = this.state, provider = new firebase.auth.GoogleAuthProvider();
    try {
      const u = auth.currentUser;   // the window asked for before any wait (Safari)
      const res = await (u && u.uid === s.fbUid && u.reauthenticateWithPopup ? u.reauthenticateWithPopup(provider) : auth.signInWithPopup(provider));
      if (!res || !res.user || res.user.uid !== s.fbUid) throw 'mismatch';
    } catch (e) {
      if (e === 'mismatch') { try { if (auth.currentUser && auth.currentUser.uid !== s.fbUid) await auth.signOut(); } catch (x) { /* out anyway */ } throw e; }
      const code = (e && e.code) || '';
      throw /user-mismatch/.test(code) ? 'mismatch' : /popup-closed|cancelled-popup/.test(code) ? 'cancelled' : /popup-blocked/.test(code) ? 'popupBlocked'
        : /network/.test(code) ? 'offline' : 'failed';
    }
  },
  /** The account was deleted — on another device, or by its owner in the console: sign out here; the players stay. */
  async gone() {
    if (!this.signedIn()) return 'gone';
    await this.signOut();
    if (this.onGone) try { this.onGone(); } catch (e) { /* UI */ }
    return 'gone';
  },

  // ---------- browser and account (Firestore) ----------
  /** Compare at sign-in. acc — a new sign-in (remembered only after the choice); none — signed in before but not compared yet. */
  async link(acc = null) {
    const who = acc || this.state;
    let remote;
    try {
      remote = await this.readRow(who);
    } catch (e) {
      if (acc) this.finish(acc);   // couldn't read (no network) — signed in anyway, compare at the next start
      return { result: this.failed(e) };
    }
    const d = this.decide(this.snapshot(), remote && this.fromRow(remote));
    if (d === 'ask') { this.held = { acc, remote, login: !!acc }; return { result: 'ask', choice: this.choice() }; }
    if (d === 'pull') this.takeRemote(remote, false); else this.fillMissing(remote);
    if (acc) this.finish(acc);
    return { result: await this.claim(remote, !!acc).then(() => d, e => { if (e === 'unconfirmedOverwrite') throw e; return this.failed(e); }) };
  },
  choice() {
    const h = this.held;
    if (!h) return null;
    return { local: this.snapshot(), remote: this.fromRow(h.remote), savedAt: this.millis(h.remote.updatedAt), provider: (h.acc || this.state).provider, login: h.login };
  },
  millis(t) { return t && t.toMillis ? t.toMillis() : typeof t === 'number' ? t : null; },
  /** The grown-up's choice: 'local' — keep this browser's version, 'remote' — take the account's, null — don't
   *  choose (a new sign-in is cancelled). 🚨 Replacing needs confirmed = true (the second screen). */
  async choose(which, confirmed = false) {
    const h = this.held;
    if (!h) return { ok: false, error: 'failed' };
    if (which !== 'local' && which !== 'remote') {
      this.held = null;
      if (h.acc && h.acc.provider === 'google') { try { await firebase.auth().signOut(); } catch (e) { /* out anyway */ } }
      return { ok: true, cancelled: true };
    }
    if (confirmed !== true) return { ok: false, error: 'notConfirmed' };
    this.held = null;
    if (which === 'remote') this.takeRemote(h.remote, true); else this.fillMissing(h.remote);
    if (h.acc) this.finish(h.acc);
    const r = await this.claim(h.remote, h.login, which === 'local').then(() => true, e => { if (e === 'unconfirmedOverwrite') throw e; return this.failed(e); });
    return { ok: true, pending: r !== true };
  },
  /** 🚨 Replace this browser's version with the account's. Silently — only if nothing is lost here. */
  takeRemote(row, confirmed = false) {
    const local = this.snapshot(), v = this.fromRow(row);
    if (!confirmed && this.losses(local, v).length) throw this.alarm('this browser\'s version almost got replaced without confirmation', local, v);
    for (const k of Object.keys(this.parts)) if (v[k] != null) this.parts[k].set(v[k]);
    this.save();
  },
  alarm(what, was, now) {
    try { console.error('🚨 Account: ' + what, { was, now }); } catch (e) { /* no console */ }
    return 'unconfirmedOverwrite';
  },

  /** At start (signed in before): not compared yet — compare; main — write what's unwritten and watch; not main — stale. */
  async sync() {
    const s = this.state;
    if (!this.signedIn() || location.protocol === 'file:' || !this.configured()) return { result: 'pending' };
    if (!this.linked()) return this.link();
    try {
      const remote = await this.readRow(s);
      if (!remote) return { result: await this.gone() };   // linked, and the row is no more: the account was deleted
      if (remote.browserId !== s.id) return { result: this.goStale(remote) };
      if (!remote || s.profilePending || !this.sameAll(this.snapshot(), this.fromRow(remote))) await this.push();
      this.watch();
      return { result: 'ok' };
    } catch (e) {
      return { result: e === 'stale' ? 'stale' : this.failed(e) };
    }
  },
  async saveToAccount() {
    if (this.stale) return { result: 'stale' };
    if (!this.linked()) return this.link();
    try { await this.push(); return { result: 'push' }; } catch (e) { return { result: e === 'stale' || e === 'gone' ? e : this.failed(e) }; }
  },
  /** This browser is stale: take the account's version (the account wins, no questions) and be the main one again.
   *  The account's version was just taken whole, so writing it back is confirmed (claim … true). */
  async adopt() {
    try {
      const remote = await this.readRow(this.state);
      if (!remote) { await this.gone(); return { ok: true, gone: true }; }   // deleted meanwhile: nothing to adopt — signed out
      this.takeRemote(remote, true);
      await this.claim(remote, false, true);
      return { ok: true };
    } catch (e) { this.warn(e); return { ok: false, error: e === 'tooBig' ? 'tooBig' : 'offline', detail: String((e && (e.code || e.message)) || e) }; }
  },
  /** Where this browser is: "Chrome · Windows" (+ the site when it isn't the usual one) — shown on the stale screen of the others. */
  deviceName() {
    const ua = navigator.userAgent || '';
    const br = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /YaBrowser/.test(ua) ? 'Yandex' : /Firefox\//.test(ua) ? 'Firefox'
      : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac'
      : /Linux/.test(ua) ? 'Linux' : '';
    const app = window.matchMedia && matchMedia('(display-mode: standalone)').matches ? 'app' : '';
    const site = /(^|\.)wisecatchess\.com$/.test(location.hostname) && location.protocol === 'https:' ? '' : location.protocol + '//' + location.host;
    return [br, os, app, site].filter(Boolean).join(' · ').slice(0, 100);
  },
  goStale(row) {
    if (row) this.staleRow = { device: row.device || null, at: this.millis(row.updatedAt) };
    if (!this.stale && this.signedIn()) {
      this.stale = true;
      this.unwatchRow();
      if (this.onStale) this.onStale();
    }
    return 'stale';
  },
  /** Changes that could not be written (no network) — worth a yellow dot. */
  unsent() { return !!(this.state && this.state.profilePending && this.failing); },
  failed(e) {
    this.failing = true;
    if (this.signedIn()) { this.state.profilePending = true; this.save(); this.changed(); }
    this.warn(e);
    return 'pending';
  },
  warn(e) { try { console.warn('Account: not synced —', (e && (e.code || e.message)) || e); } catch (x) { /* no console */ } },

  // ---------- the family changed here → to the account ----------
  /** Progress.save() calls this: the family changed — mark it and write it (not more often than PUSH_EVERY). */
  progressSaved() {
    if (!this.state || this.applying) return;
    const text = this.familyText();
    if (text === this.lastFamily) return;
    this.lastFamily = text;
    this.rev++;
    if (!this.signedIn() || !this.linked() || this.stale) return;
    if (!this.state.profilePending) { this.state.profilePending = true; this.save(); this.changed(); }
    this.later();
  },
  later() {
    if (this.pushTimer) return;
    this.pushTimer = setTimeout(() => { this.pushTimer = null; this.flush(); }, this.PUSH_EVERY);
  },
  changed() { if (this.onChange) try { this.onChange(); } catch (e) { /* UI */ } },
  /** Write what's unwritten now (tab hidden or closed, network back). */
  flush() {
    const s = this.state;
    if (!s || !s.profilePending || !this.signedIn() || !this.linked() || this.stale || location.protocol === 'file:') return Promise.resolve({ result: 'none' });
    return this.saveToAccount();
  },

  /** Firebase: app and auth; the libraries on demand. */
  async fbAuth() {
    const C = ACCOUNT_CONFIG;
    await this.loadScript(C.firebaseSdk + 'firebase-app-compat.js');
    await this.loadScript(C.firebaseSdk + 'firebase-auth-compat.js');
    if (!firebase.apps.length) firebase.initializeApp(C.firebase);
    return firebase.auth();
  },
  async fbDb() {
    await this.fbAuth();
    await this.loadScript(ACCOUNT_CONFIG.firebaseSdk + 'firebase-firestore-compat.js');
    return firebase.firestore();
  },
  fbUser(auth) {
    if (auth.currentUser) return Promise.resolve(auth.currentUser);
    return new Promise(resolve => { const off = auth.onAuthStateChanged(u => { off(); resolve(u); }); });
  },
  /** Not longer than ms: without the network Firestore waits forever — and we have to answer. */
  within(promise, ms = 8000) { return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject('offline'), ms))]); },
  /** The Firebase session the rules need: Google — exactly this user (lost — compare after the next sign-in);
   *  Telegram — any, none → anonymous (Firebase → Authentication → Anonymous must be on). */
  async session(who) {
    if (!this.configured()) throw 'notConfigured';
    const auth = await this.fbAuth();
    const u = await this.within(this.fbUser(auth));
    if (who.provider === 'google') { if (!u || u.uid !== who.fbUid) throw 'sessionLost'; return; }
    if (!u) await this.within(auth.signInAnonymously());
  },
  userRef(db, id) { return db.collection('users').doc(id); },
  partRef(db, id, part) { return this.userRef(db, id).collection('data').doc(part); },
  /** The account row (null — none yet); the family in row._family (null — not there yet). Row and family in one transaction. */
  async readRow(who) {
    if (!who.accountId) throw 'noAccountId';
    await this.session(who);
    const db = await this.fbDb();
    let snap = null, fs = null;
    await this.within(db.runTransaction(async t => {
      snap = await t.get(this.userRef(db, who.accountId));
      fs = snap.exists ? await t.get(this.partRef(db, who.accountId, 'family')) : null;
    }));
    if (!snap.exists) { this.sent = { row: null, family: null }; return null; }
    const row = snap.data();
    const json = fs && fs.exists ? await this.unpack(fs.data()) : null;
    row._family = json ? JSON.parse(json) : null;
    this.sent = { row: this.rowKey(row), family: json && Progress.canon(row._family) };
    return row;
  },
  rowKey(r) { return JSON.stringify(['accountId', 'provider', 'providerName', 'email', 'tgId', 'tgUsername', 'photo', 'browserId', 'device'].map(k => (r[k] == null ? null : r[k]))); },
  /** A data document: JSON gzip-compressed (Firestore Bytes, field gz); no CompressionStream — JSON as a string (json). */
  async packDoc(json) {
    const doc = { size: json.length, browserId: this.state.id, updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
    if (typeof CompressionStream !== 'undefined' && firebase.firestore.Blob) {
      const bytes = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
      if (bytes.length > this.MAX_DOC) throw 'tooBig';
      doc.gz = firebase.firestore.Blob.fromUint8Array(bytes);
    } else {
      if (new TextEncoder().encode(json).length > this.MAX_DOC) throw 'tooBig';
      doc.json = json;
    }
    return doc;
  },
  /** What to write besides the row — only what changed against sent. */
  async plan(sent) {
    const v = this.parts.family.get(), text = v == null ? null : Progress.canon(v);
    return { text, family: text != null && text !== sent.family ? await this.packDoc(JSON.stringify(v)) : null };
  },
  writePlan(t, db, id, p) { if (p.family) t.set(this.partRef(db, id, 'family'), p.family); },
  sentAfter(sent, p, rowKey) { return { row: rowKey, family: p.text != null ? p.text : sent.family }; },
  async unpack(d) {
    if (d.gz) {
      const bytes = d.gz.toUint8Array ? d.gz.toUint8Array() : d.gz;
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    }
    return d.json || null;
  },
  rowData(remote, login) {
    const s = this.state, ts = firebase.firestore.FieldValue.serverTimestamp();
    const tg = s.provider === 'telegram';
    const cut = (v, n) => (v ? String(v).slice(0, n) : null);   // the same limits as firestore.rules
    const data = { accountId: s.accountId, provider: s.provider, providerName: cut(s.providerName, 200) || '', email: cut(s.email, 200),
      tgId: tg ? cut(s.uid, 40) : null, tgUsername: tg ? cut(s.username, 64) : null, photo: cut(s.photo, 1000), browserId: s.id,
      device: this.deviceName(), updatedAt: ts };
    if (login) data.lastLoginAt = ts;
    if (!remote) data.createdAt = ts;
    return data;
  },
  /** Become the main browser: write the row and the family from this browser.
   *  🚨 A non-empty different version in the account — only with confirmed. */
  async claim(remote, login, confirmed = false) {
    const s = this.state;
    if (remote && !confirmed) {
      const v = this.fromRow(remote);
      if (this.losses(v, this.snapshot()).length) throw this.alarm('the account\'s version almost got replaced without confirmation', v, this.snapshot());
    }
    const rev = this.rev, db = await this.fbDb(), data = this.rowData(remote, login), sent = this.sent || {};
    const p = await this.plan(sent);
    await this.within(db.runTransaction(async t => {
      t.set(this.userRef(db, s.accountId), data, { merge: true });
      this.writePlan(t, db, s.accountId, p);
    }), 30000);
    this.sent = this.sentAfter(sent, p, this.rowKey(data));
    s.linked = s.accountId; this.stale = false; this.failing = false;
    if (rev === this.rev) delete s.profilePending; else { s.profilePending = true; this.later(); }
    this.save();
    this.changed();
    this.watch();
  },
  /** Write the changes, only while this browser is still the main one; otherwise it is stale (throw 'stale'). */
  async push() {
    const s = this.state;
    await this.session(s);
    const rev = this.rev, db = await this.fbDb(), ref = this.userRef(db, s.accountId);
    const sent = this.sent || {};
    const p = await this.plan(sent);
    let other = false, missing = false, rowKey = sent.row;
    await this.within(db.runTransaction(async t => {
      const snap = await t.get(ref), row = snap.exists ? snap.data() : null;
      other = row && row.browserId !== s.id ? row : null;
      missing = !row && this.linked();   // the main browser's row is no more: the account was deleted — not to make it again
      if (other || missing) return;
      const data = this.rowData(row, false);
      rowKey = this.rowKey(data);
      if (!row || rowKey !== this.rowKey(row) || p.family) t.set(ref, data, { merge: true });
      this.writePlan(t, db, s.accountId, p);
    }), 30000);
    if (other) { this.goStale(other); throw 'stale'; }
    if (missing) { await this.gone(); throw 'gone'; }
    this.sent = this.sentAfter(sent, p, rowKey);
    this.failing = false;
    if (rev === this.rev) delete s.profilePending; else { s.profilePending = true; this.later(); }
    this.save();
    this.changed();
  },
  /** While the page is open — watch the row: another browser became the main one → this one is stale. */
  watch() {
    if (this.unwatch || this.stale) return;
    try {
      this.unwatch = firebase.firestore().collection('users').doc(this.state.accountId).onSnapshot(snap => {
        const row = snap.exists ? snap.data() : null;
        if (row && row.browserId && row.browserId !== this.state.id) this.goStale(row);
        else if (!row && !(snap.metadata && snap.metadata.fromCache) && this.linked()) this.gone();   // deleted on another device
      }, e => this.warn(e));
    } catch (e) { this.warn(e); }
  },
  unwatchRow() { if (this.unwatch) { try { this.unwatch(); } catch (e) { /* already */ } this.unwatch = null; } },

  /** Load the sign-in library in advance (when the button is shown): then the sign-in window opens right on the tap.
   *  Google: Firebase's auth started too (v162) — on an iPhone (Safari) it readies its helper frame from the auth domain
   *  only then, and a window opened later than the tap (after that frame loads) is blocked there. */
  preload(p) {
    if (!this.configured(p) || location.protocol === 'file:') return;
    const C = ACCOUNT_CONFIG;
    const fb = [C.firebaseSdk + 'firebase-app-compat.js', C.firebaseSdk + 'firebase-auth-compat.js'];   // Telegram too: the row in the database
    (p === 'telegram' ? [C.telegramSdk, ...fb] : fb).reduce((pr, src) => pr.then(() => this.loadScript(src)), Promise.resolve())
      .then(() => (p === 'google' ? this.fbAuth() : null)).catch(() => {});
  },
  /** Firebase's auth, if already started (no waiting: a sign-in window must open right on the tap). */
  fbReady() {
    try { return window.firebase && firebase.apps && firebase.apps.length && firebase.auth ? firebase.auth() : null; } catch (e) { return null; }
  },
  scripts: {},
  loadScript(src) {
    if (this.scripts[src]) return this.scripts[src];
    return (this.scripts[src] = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src; el.async = true;
      el.onload = () => resolve();
      el.onerror = () => { el.remove(); delete this.scripts[src]; reject('offline'); };
      document.head.appendChild(el);
    }));
  },
  /** Google through Firebase Authentication (a pop-up window). Not async on purpose (v162): with Firebase started
   *  (preload) the window is asked for in the same tap — an iPhone's Safari opens no window a moment later. The code
   *  of a failure — lastCode (shown with «failed»). */
  google() {
    const go = auth => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).then(res => {
      const u = res.user;
      return { uid: u.uid, fbUid: u.uid, name: u.displayName, email: u.email, photo: u.photoURL };
    }, e => {
      const code = this.lastCode = String((e && (e.code || e.message)) || e || '');
      throw /popup-closed|cancelled-popup/.test(code) ? 'cancelled' : /popup-blocked/.test(code) ? 'popupBlocked'
        : /unauthorized-domain|operation-not-allowed/.test(code) ? 'domain' : /network/.test(code) ? 'offline' : 'failed';
    });
    this.lastCode = '';
    const auth = this.fbReady();
    return auth ? go(auth) : this.fbAuth().then(go);
  },
  /** Telegram: "Log In With Telegram" (OpenID Connect) — a pop-up; the answer is id_token (JWT) and the user. The account — the Telegram number. */
  async telegram() {
    const C = ACCOUNT_CONFIG;
    await this.loadScript(C.telegramSdk);
    const L = window.Telegram && window.Telegram.Login;
    if (!L || !L.auth) throw 'failed';
    const lang = typeof Texts !== 'undefined' ? Texts.lang() : 'en';
    const data = await new Promise(resolve => L.auth({ client_id: Number(C.telegram.clientId), lang }, resolve));
    if (!data || data.error) throw data && /closed|cancel/i.test(data.error) ? 'cancelled' : 'failed';
    const u = data.user || this.jwtClaims(data.id_token) || {};
    const uid = u.id || u.sub;   // id — the Telegram user number (sub — the fallback)
    if (!uid) throw 'failed';
    return { uid, name: u.name || [u.given_name, u.family_name].filter(Boolean).join(' '), username: u.preferred_username, photo: u.picture };
  },
  /** Claims of a JWT without checking the signature (only to show the name). */
  jwtClaims(token) {
    try {
      const b = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(b + '==='.slice((b.length + 3) % 4));
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    } catch (e) { return null; }
  },
};
