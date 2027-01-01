/* app/account-ui.js — signing in on screen (Google or Telegram): the card "Progress in the account" on the
   players screen, and the dialogs of game/account.js: "Checking with the account…",
   "What to keep?" + "Replace for sure?" (only at sign-in, when this device and the account
   differ), "This device is out of date" (signed in on another device). Grown-ups' place:
   the children never see these unless a grown-up signs in.
   The claude.ai artifact has no sign-in (Account.supported) — it syncs on its own (game/cloud.js). */
const AccountUI = (function () {
  const { h, esc, $ } = UI;
  const T = Texts;
  let busy = false, armTimer = 0, choiceCtx = null, startSync = null;
  const NAMES = { google: 'Google', telegram: 'Telegram' };
  const ICONS = { google: 'G', telegram: '✈' };

  function init() {
    if (!Account.supported()) return;
    Account.load();
    Account.onStale = showStale;
    Account.onGone = () => { closeSticky(); UI.toast(T.t('accGone')); App.render(); };
    Account.onBusy = on => { if (on) showSyncing(); };
    Account.onChange = () => { const c = $('.acccard'); if (c) c.replaceWith(card()); };
    if (Account.signedIn()) startSync = Account.sync().then(r => synced(r));
    window.addEventListener('pagehide', () => Account.flush());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') Account.flush(); });
    window.addEventListener('online', () => Account.flush());
  }

  /* ---------- sticky dialogs (no ✕, no closing by tapping outside) ---------- */
  let stickyEl = null;
  function sticky(html) {
    closeSticky();
    stickyEl = h(`<div class="modal-bd acc-bd" role="dialog" aria-modal="true"><div class="modal card accmodal">${html}</div></div>`);
    document.body.append(stickyEl);
    const f = stickyEl.querySelector('button'); if (f) setTimeout(() => f.focus(), 30);
    return stickyEl;
  }
  function closeSticky() { if (stickyEl) { stickyEl.remove(); stickyEl = null; } clearInterval(armTimer); }
  function showSyncing() { sticky(`<h2>☁️ ${esc(T.t('accSyncing'))}</h2>`); }
  /** The family from the account is in this browser now: reload the page. */
  function reloadIfNeeded() {
    if (!Account.reloadNeeded) return false;
    sticky(`<h2>☁️ ${esc(T.t('accLoading'))}</h2>`);
    setTimeout(() => location.reload(), 600);
    return true;
  }

  /* ---------- the card on the players screen ---------- */
  function card() {
    const s = Account.state, on = Account.signedIn();
    const el = h(`<section class="card acccard ${on ? 'on' : ''}"><h2>☁️ <span></span></h2><div class="accbody"></div></section>`);
    el.querySelector('h2 span').textContent = T.t('accTitle');
    const body = el.querySelector('.accbody');
    if (on) {
      const who = h(`<div class="accwho">${s.photo ? `<img src="${esc(s.photo)}" alt="" referrerpolicy="no-referrer">` : '<span class="accav">👤</span>'}<div><b></b><small></small></div></div>`);
      who.querySelector('b').textContent = s.providerName || s.email || s.username || NAMES[s.provider];
      who.querySelector('small').textContent = NAMES[s.provider] + (s.email && s.email !== s.providerName ? ' · ' + s.email : s.username ? ' · @' + s.username : '');
      if (Account.unsent()) who.querySelector('div').append(h(`<small class="accpend">● ${esc(T.t('accUnsent'))}</small>`));
      body.append(who, h(`<p>${esc(T.t('accIn'))}</p>`));
      const out = h(`<button class="btn ghost small">${esc(T.t('accOut'))}</button>`);
      out.onclick = signOut;
      // deleting the account for good (Google Play's rule): quiet, under "Sign out", behind a confirmation
      const del = h(`<button class="accdel" type="button">${esc(T.t('accDelete'))}</button>`);
      del.onclick = showDelete;
      body.append(out, del);
    } else {
      body.append(h(`<p>${esc(T.t('accGuest'))}</p>`));
      // the ones set up first; one not set up yet is pale, "soon"
      const list = Account.PROVIDERS.slice().sort((a, b) => Account.configured(b) - Account.configured(a));
      const btns = h('<div class="accbtns"></div>');
      for (const p of list) {
        const ok = Account.configured(p);
        const b = h(`<button class="btn wide accbtn acc-${p} ${ok ? '' : 'off'}" data-provider="${p}"><span class="g" aria-hidden="true">${ICONS[p]}</span> ${esc(T.t('accSignIn', NAMES[p]))}${ok ? '' : ` <small>${esc(T.t('accSoon'))}</small>`}</button>`);
        b.onclick = () => signIn(p, b);
        btns.append(b);
        Account.preload(p);   // the libraries in advance: the sign-in window opens right on the tap
      }
      body.append(btns);
    }
    body.append(h(`<a class="accprivacy" href="privacy.html" target="_blank" rel="noopener">${esc(T.t('accPrivacy'))}</a>`));
    return el;
  }

  /* ---------- actions ---------- */
  async function signIn(p, btn) {
    if (busy) return;
    if (!Account.configured(p)) return UI.toast(errorText('notConfigured', p));
    busy = true;
    const label = btn.innerHTML; btn.disabled = true; btn.textContent = T.t('accSigningIn');
    const r = await Account.signIn(p);
    busy = false;
    closeSticky();
    if (!r.ok) {
      btn.disabled = false; btn.innerHTML = label;
      // «не получилось» — with the code of what failed (Firebase's, v162): so a report from a phone says what it was
      if (r.error !== 'cancelled') UI.toast(errorText(r.error, p) + (r.error === 'failed' && p === 'google' && Account.lastCode ? ` (${Account.lastCode})` : ''));
      return;
    }
    if (r.result === 'ask') return showChoice('panel');
    if (reloadIfNeeded()) return;
    UI.toast(T.t('accToastIn', who()) + (r.result === 'pending' ? ' ' + T.t('accToastPending') : ''));
    App.render();
  }
  async function signOut() {
    await Account.signOut();
    UI.toast(T.t('accToastOut'));
    App.render();
  }
  /* ---------- deleting the account ---------- */
  // as "Replace for sure?": what goes, what stays; "Delete for good" comes alive after 3 seconds
  function showDelete() {
    if (busy || !Account.signedIn()) return;
    const prov = NAMES[Account.state.provider];
    const el = sticky(`<h2>${esc(T.t('accDelTitle'))}</h2><p>${esc(T.t('accDelText', prov))}</p>
      <p><b>${esc(T.t('accDelUndo'))}</b></p>
      <div class="row2"><button class="btn" data-back>${esc(T.t('accBack'))}</button><button class="btn danger" data-yes disabled>${esc(T.t('accDelYes'))}</button></div>`);
    el.querySelector('[data-back]').onclick = closeSticky;
    const yes = el.querySelector('[data-yes]');
    yes.onclick = () => deleteAccount(yes);
    arm(yes, T.t('accDelYes'));
  }
  /** A dangerous button comes alive after 3 seconds — not to press it with a double tap or by habit. */
  function arm(btn, label) {
    let left = 3;
    const tick = () => { if (left <= 0) { clearInterval(armTimer); btn.disabled = false; btn.textContent = label; return; } btn.disabled = true; btn.textContent = `${label} (${left})`; left--; };
    tick(); armTimer = setInterval(tick, 1000);
  }
  async function deleteAccount(yes) {
    if (busy || yes.disabled) return;
    busy = true; yes.disabled = true; yes.textContent = T.t('accDeleting');
    const r = await Account.deleteAccount();
    busy = false;
    closeSticky();
    if (!r.ok) {
      const n = NAMES[Account.state.provider] || '';
      if (r.error !== 'cancelled') UI.toast(r.error === 'mismatch' ? T.t('accDelMismatch', n) : r.error === 'failed' ? T.t('accDelFailed') : errorText(r.error));
      App.render(); return;
    }
    UI.toast(T.t('accToastDeleted'));
    App.render();
  }
  function errorText(code, p) { return T.t('accErr', code, NAMES[p || Account.state.provider] || ''); }
  const who = () => { const s = Account.state; return `${s.providerName || s.email || s.username || ''} (${NAMES[s.provider]})`; };
  /** At start: the comparison at sign-in hadn't happened (no network) and now they differ — ask when the screen is free. */
  function synced(r) {
    if (reloadIfNeeded()) return;
    if (r && r.result === 'ask') showChoice('start');
    const c = $('.acccard'); if (c) c.replaceWith(card());
  }

  /* ---------- "What to keep?" ---------- */
  // 🚨 Only at sign-in. One version is wiped for good. So: under each button in red — what will be lost;
  // the second screen "Replace for sure?" with the same list; its button comes alive after 3 seconds.
  const solvedOf = p => p.played || 0;
  function playerLine(p) { return T.t('accPlayerLine', p.avatar || '', p.name || '', p.rating || 0, solvedOf(p)); }
  function versionHtml(v, savedAt) {
    const ps = (v && v.players) || [];
    const list = ps.length ? `<ul>${ps.map(p => `<li>${esc(playerLine(p))}</li>`).join('')}</ul>` : `<p class="muted">${esc(T.t('accEmptyVer'))}</p>`;
    return list + (savedAt ? `<small class="muted">${esc(T.t('accSaved', new Date(savedAt).toLocaleString(T.locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })))}</small>` : '');
  }
  /** Players of victim that would be lost (have progress and differ in winner). */
  function lossList(victim, winner) {
    const W = new Map(((winner && winner.players) || []).map(p => [p.id, p]));
    const lost = ((victim && victim.players) || []).filter(p => Progress.hasProgress(p) && (!W.has(p.id) || Progress.canon(p) !== Progress.canon(W.get(p.id))));
    return lost.length ? `<ul>${lost.map(p => `<li>${esc(playerLine(p))}</li>`).join('')}</ul>` : `<ul><li>${esc(T.t('accNothing'))}</li></ul>`;
  }
  function showChoice(ctx = choiceCtx) {
    const c = Account.choice();
    if (!c) return closeSticky();
    choiceCtx = ctx;
    const prov = NAMES[c.provider];
    const el = sticky(`<h2>${esc(T.t('accChoiceTitle'))}</h2><p>${esc(T.t('accChoiceText', prov))}</p>
      <div class="accvers">
        <div class="accver"><b>${esc(T.t('accHere'))}</b>${versionHtml(c.local.family)}
          <button class="btn" data-pick="local">${esc(T.t('accKeepHere'))}</button><small class="muted">${esc(T.t('accKeepHereSub'))}</small>
          <div class="acclost">⚠️ ${esc(T.t('accLostCloud'))}${lossList(c.remote.family, c.local.family)}</div></div>
        <div class="accver"><b>${esc(T.t('accCloud', prov))}</b>${versionHtml(c.remote.family, c.savedAt)}
          <button class="btn" data-pick="remote">${esc(T.t('accTakeCloud'))}</button><small class="muted">${esc(T.t('accTakeCloudSub'))}</small>
          <div class="acclost">⚠️ ${esc(T.t('accLostHere'))}${lossList(c.local.family, c.remote.family)}</div></div>
      </div>
      <button class="btn ghost wide" data-pick="">${esc(T.t(c.login ? 'accNoLogin' : 'accLater'))}</button>`);
    el.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => pick(b.dataset.pick));
  }
  async function pick(which) {
    if (busy) return;
    if (which) return showConfirm(which);
    busy = true;
    const c = Account.choice();
    await Account.choose(null);
    busy = false;
    closeSticky();
    UI.toast(T.t(c && c.login ? 'accToastCancel' : 'accToastLater'));
    App.render();
  }
  function showConfirm(which) {
    const c = Account.choice();
    if (!c) return closeSticky();
    const keepLocal = which === 'local';
    const el = sticky(`<h2>${esc(T.t('accSure'))}</h2>
      <div class="accloss"><b>${esc(T.t('accForever', T.t(keepLocal ? 'accWhereCloud' : 'accWhereHere', NAMES[c.provider])))}</b>${keepLocal ? lossList(c.remote.family, c.local.family) : lossList(c.local.family, c.remote.family)}</div>
      <p>${esc(T.t('accStays'))}</p>${versionHtml(keepLocal ? c.local.family : c.remote.family)}
      <p><b>${esc(T.t('accNoUndo'))}</b></p>
      <div class="row2"><button class="btn" data-back>${esc(T.t('accBack'))}</button><button class="btn danger" data-yes disabled>${esc(T.t('accYes'))}</button></div>`);
    el.querySelector('[data-back]').onclick = () => showChoice();
    const yes = el.querySelector('[data-yes]');
    yes.onclick = () => confirmPick(which, yes);
    // "Yes, replace" comes alive after 3 seconds — not to skip it with a double tap or by habit
    arm(yes, T.t('accYes'));
  }
  async function confirmPick(which, yes) {
    if (busy || yes.disabled) return;
    yes.disabled = true; yes.textContent = T.t('accReplacing');
    busy = true;
    const c = Account.choice();
    const r = await Account.choose(which, true);
    busy = false;
    if (!r.ok) { UI.toast(errorText('offline', c && c.provider)); return showChoice(); }
    if (reloadIfNeeded()) return;
    closeSticky();
    UI.toast((c && c.login ? T.t('accToastIn', who()) + ' ' : '')
      + T.t(which === 'local' ? 'accToastLocal' : 'accToastRemote') + (r.pending ? ' ' + T.t('accToastPending') : ''));
    App.render();
  }

  /* ---------- "This device is out of date" ---------- */
  function showStale() {
    App.hidePause();
    const r = Account.staleRow, me = Account.deviceName();
    // who took over: the device and when (rows written before v68 have no device)
    const whoTook = r && (r.device || r.at) ? `<p class="accwhere"><small>${esc(T.t('accStaleWho', r.device || '?', r.at > 1e12 ? new Date(r.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : ''))}<br>${esc(T.t('accStaleHere', me))}</small></p>` : '';
    const el = sticky(`<h2>${esc(T.t('accStaleTitle'))}</h2><p>${esc(T.t('accStaleText'))}</p>${whoTook}<p class="accerr" hidden></p><button class="btn wide" data-adopt>${esc(T.t('accAdopt'))}</button>`);
    el.classList.add('accstale');
    const b = el.querySelector('[data-adopt]'), err = el.querySelector('.accerr');
    b.onclick = async () => {
      b.disabled = true; b.textContent = T.t('accAdopting'); err.hidden = true;
      const res = await Account.adopt();
      if (res.ok) return location.reload();
      // not loaded: say so and stay here (reloading would only show this screen again)
      err.textContent = T.t('accAdoptFailed') + (res.detail ? ` (${res.detail})` : '');
      err.hidden = false; b.disabled = false; b.textContent = T.t('accAdopt');
    };
  }

  return { init, card, showChoice, startSync: () => startSync };
})();
