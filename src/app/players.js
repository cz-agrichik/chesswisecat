/* app/players.js — choosing, creating, editing and deleting players. Settings per
   player: name, avatar, language, gender, pause after a mistake, the puzzle level (empty —
   by the rating; a number — puzzles of that level), the nicknames on chess sites (by them a game from elsewhere knows
   the child's side: app/game.js «В мои игры»). The rating itself can't be edited:
   it only says how the child plays, the level only says which puzzles to give.
   The form has three tabs: who (name, avatar, language, gender), learning (pause, shares, books, level), nicknames. */
(function () {
  const { h, esc } = UI;
  const T = Texts;

  const TABS = [['who', '🙂'], ['learn', '🎓'], ['nicks', '♟']];   // the player form's tabs: key, icon

  function playersScreen() {
    const S = Progress.state;
    const el = h('<section class="page"><h1></h1><div class="pgrid"></div></section>');
    el.querySelector('h1').textContent = T.t(S.players.length ? 'whoSolves' : 'helloName');
    const grid = el.querySelector('.pgrid');
    for (const p of S.players) {
      const card = h(`<div class="pcard-wrap"><button class="pcard ${p.id === S.currentId ? 'on' : ''}"><span class="av">${p.avatar}</span><b></b><small>🏅 ${p.rating}${p.level != null ? ` · 🎯 ${p.level}` : ''}</small></button><button class="pedit">✏️</button></div>`);
      card.querySelector('b').textContent = p.name;
      card.querySelector('.pedit').setAttribute('aria-label', T.t('editOf', p.name));
      card.querySelector('.pcard').onclick = () => { Progress.setCurrent(p.id); App.go('home'); };
      card.querySelector('.pedit').onclick = () => playerModal(p);
      grid.append(card);
    }
    const add = h(`<button class="pcard add"><span class="plus">+</span><b>${esc(T.t('newPlayer'))}</b></button>`);
    add.onclick = () => playerModal(null); grid.append(add);
    if (Account.supported()) el.append(AccountUI.card());   // ☁️ progress in the Google account (app/account-ui.js)
    if (!S.players.length) setTimeout(() => playerModal(null), 60);
    return el;
  }

  /** Create (p = null) or edit a player — a sheet that comes up from the bottom (a dialog on a wide screen).
      Editing saves every change at once (a quiet «Saved» in the header) — «Done» only closes. Creating keeps a
      draft until «Done». Changing the language redraws the form in that language straight away. */
  function playerModal(p, draft) {
    const d = draft || { name: p ? p.name : '', av: p ? Progress.AVATARS.indexOf(p.avatar) : 0, ps: App.pauseSecOf(p), lang: p ? p.lang : T.lang(), gender: p ? p.gender : 'n', lv: p && p.level != null ? p.level : '', sh: p && Number.isFinite(p.openingShare) ? p.openingShare : CONFIG.drill.defaultShare, mk: p && Number.isFinite(p.mistakeShare) ? p.mistakeShare : 0, bf: PuzzleSource.flowWeight(p), nk: p && p.nicks ? p.nicks.join(', ') : '', tab: 'who' };
    if (d.av < 0) d.av = 0;
    T.setLang(d.lang); T.setGender(d.gender);
    const SH = CONFIG.drill.shares, BF = CONFIG.bookPick.max;
    const el = h(`<form class="pform" autocomplete="off">
      <div class="pf-head"><h2>${esc(T.t(p ? 'editPlayer' : 'newPlayer'))}</h2><span class="pf-saved" aria-live="polite"></span>
        <button class="btn small pf-done" type="submit">${esc(T.t('done'))}</button></div>
      <div class="pf-tabs" role="tablist">${TABS.map(([k, ic]) => `<button type="button" class="pf-tab" role="tab" data-t="${k}" id="pft-${k}" aria-controls="pfp-${k}">${ic} ${esc(T.t('pfTab_' + k))}</button>`).join('')}</div>
      <div class="pf-body">
       <div class="pf-pane" role="tabpanel" data-t="who" id="pfp-who" aria-labelledby="pft-who">
        <div class="pf-who">
          <span class="pf-av" aria-hidden="true"></span>
          <label class="pf-name"><span class="pf-lbl">${esc(T.t('name'))}</span><input name="nm" maxlength="${Progress.NAME_MAX}" placeholder="${esc(T.t('namePh'))}" enterkeyhint="done"></label>
        </div>
        <div class="avs" role="radiogroup" aria-label="${esc(T.t('whoAreYou'))}">${Progress.AVATARS.map((a, i) => `<button type="button" class="avb" data-i="${i}" role="radio" aria-label="${esc(T.avName(i))}">${a}</button>`).join('')}</div>
        <div class="pf-group">
          <div class="pf-row"><span class="pf-lbl">${esc(T.t('language'))}</span>
            <div class="seg lang" role="radiogroup" aria-label="${esc(T.t('language'))}">${T.LANGS.map(l => `<button type="button" class="segb" data-l="${l.code}" role="radio"><span class="flag">${l.flag}</span>${l.name}</button>`).join('')}</div></div>
          <div class="pf-row"><span class="pf-lbl">${esc(T.t('genderQ'))}</span>
            <div class="seg gen" role="radiogroup" aria-label="${esc(T.t('genderQ'))}">${T.GENDERS.map(x => `<button type="button" class="segb" data-g="${x}" role="radio">${{ m: '👦', f: '👧', n: '🙂' }[x]} ${esc(T.genderName(x))}</button>`).join('')}</div></div>
        </div>
        ${p ? `<button type="button" class="linkbtn danger" data-del>🗑 ${esc(T.t('delPlayer'))}</button>` : ''}
       </div>
       <div class="pf-pane" role="tabpanel" data-t="learn" id="pfp-learn" aria-labelledby="pft-learn">
        <div class="pf-group">
          <div class="pf-row"><span class="pf-lbl">${esc(T.t('pauseLabel'))}</span>
            <div class="seg ps" role="radiogroup" aria-label="${esc(T.t('pauseLabel'))}">${CONFIG.pauseOptions.map(x => `<button type="button" class="segb" data-s="${x}" role="radio">${esc(x ? T.t('sec', x) : T.t('none'))}</button>`).join('')}</div></div>
          <div class="pf-row"><span class="pf-lbl">♞ ${esc(T.t('drillShareLabel'))}<b class="pf-val sh-val"></b></span>
            <input class="pf-range sh" name="sh" type="range" min="0" max="${SH.length - 1}" step="1" aria-label="${esc(T.t('drillShareLabel'))}"></div>
          <div class="pf-row"><span class="pf-lbl">💡 ${esc(T.t('mkShareLabel'))}<b class="pf-val mk-val"></b></span>
            <input class="pf-range mk" name="mk" type="range" min="0" max="${SH.length - 1}" step="1" aria-label="${esc(T.t('mkShareLabel'))}">
            <small class="muted fieldhint mk-hint"></small></div>
          <div class="pf-row"><span class="pf-lbl">📚 ${esc(T.t('bookFlowLabel'))}<b class="pf-val bf-val"></b></span>
            <input class="pf-range bf" name="bf" type="range" min="0" max="${BF}" step="1" aria-label="${esc(T.t('bookFlowLabel'))}">
            <small class="muted fieldhint bf-hint"></small></div>
          <label class="pf-row"><span class="pf-lbl">🎯 ${esc(T.t('levelLabel'))}</span>
            <input name="lv" type="number" inputmode="numeric" min="0" max="${Progress.LEVEL_MAX}" step="50" placeholder="${esc(T.t('levelAuto'))}">
            <small class="muted fieldhint">${esc(T.t('levelHint', p ? p.rating : CONFIG.rating.start))}</small></label>
        </div>
       </div>
       <div class="pf-pane" role="tabpanel" data-t="nicks" id="pfp-nicks" aria-labelledby="pft-nicks">
        <div class="pf-group">
          <label class="pf-row"><span class="pf-lbl">♟ ${esc(T.t('nicksLabel'))}</span>
            <input name="nk" maxlength="400" placeholder="${esc(T.t('nicksPh'))}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done">
            <small class="muted fieldhint">${esc(T.t('nicksHint'))}</small></label>
        </div>
       </div>
      </div></form>`);
    const mark = (sel, attr, val) => el.querySelectorAll(sel).forEach(x => { const on = x.dataset[attr] === String(val); x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
    const showAv = () => { el.querySelector('.pf-av').textContent = Progress.AVATARS[d.av]; mark('.avb', 'i', d.av); };
    // the mistakes' share: as the openings'; together above 100% — no puzzles (the hint says so). No volume of «Ошибки»
    // switched on (v162) — it would do nothing: 0, still, and the hint says where to switch them on (the value kept)
    const mkOff = !(p && Progress.mkOn(p).length);
    const showMk = () => {
      const i = mkOff ? 0 : Math.max(0, SH.indexOf(d.mk)); el.mk.value = i; el.mk.disabled = mkOff;
      el.querySelector('.mk-val').textContent = `${T.t('mkShares')[i]} · ${SH[i]}%`; el.mk.style.setProperty('--p', `${i / (SH.length - 1) * 100}%`);
      const hint = el.querySelector('.mk-hint');
      hint.textContent = mkOff ? T.t('mkShareNoOn') : d.sh + d.mk > 100 ? T.t('mkShareOver', d.sh + d.mk) : ''; hint.hidden = !hint.textContent;
    };
    const showSh = () => { const i = Math.max(0, SH.indexOf(d.sh)); el.sh.value = i; el.querySelector('.sh-val').textContent = `${T.t('drillShares')[i]} · ${SH[i]}%`; el.sh.style.setProperty('--p', `${i / (SH.length - 1) * 100}%`); if (el.mk) showMk(); };
    // the weight of the normal flow beside the ⭐ books (CONFIG.bookPick): the hint counts this player's ⭐ books
    const showBf = () => {
      const probe = { books: p ? p.books : {}, bookFlow: d.bf }, n = PuzzleSource.lessonBooks(probe).more.length;
      el.bf.value = d.bf; el.querySelector('.bf-val').textContent = String(d.bf); el.bf.style.setProperty('--p', `${d.bf / BF * 100}%`);
      el.querySelector('.bf-hint').textContent = T.t('bookFlowHint', d.bf, n, Math.round(PuzzleSource.flowShare(probe) * 100), Math.round(PuzzleSource.moreShare(probe) * 100));
    };
    // the tabs: one pane at a time; the chosen tab survives redrawing the form in another language (d.tab)
    const showTab = () => {
      el.querySelectorAll('.pf-tab').forEach(b => { const on = b.dataset.t === d.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
      el.querySelectorAll('.pf-pane').forEach(x => { x.hidden = x.dataset.t !== d.tab; });
      el.querySelector('.pf-body').scrollTop = 0;
    };
    el.querySelectorAll('.pf-tab').forEach(b => b.onclick = () => { if (d.tab !== b.dataset.t) { d.tab = b.dataset.t; showTab(); } });
    el.querySelector('.pf-tabs').onkeydown = e => {   // ← → between the tabs, as a tab list does
      const i = TABS.findIndex(([k]) => k === d.tab), j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -9;
      if (j < -1) return; e.preventDefault(); d.tab = TABS[(j + TABS.length) % TABS.length][0]; showTab(); el.querySelector('.pf-tab.on').focus();
    };
    showTab(); showAv(); showSh(); showMk(); showBf();
    mark('.ps .segb', 's', d.ps); mark('.lang .segb', 'l', d.lang); mark('.gen .segb', 'g', d.gender);
    el.nm.value = d.name; el.lv.value = d.lv; el.nk.value = d.nk;

    // editing: every change is saved straight away (typing — a moment after the last key)
    const levelOf = () => (String(d.lv).trim() === '' || !Number.isFinite(+d.lv) ? null : +d.lv);   // empty — by the rating
    let timer = 0, savedTimer = 0;
    const saved = el.querySelector('.pf-saved');
    function save(now) {
      if (!p) return;
      clearTimeout(timer);
      const go = () => {
        Progress.updatePlayer(p.id, { name: d.name, avatarIdx: d.av, pauseSec: d.ps, lang: d.lang, gender: d.gender, level: levelOf(), openingShare: d.sh, bookFlow: d.bf, mistakeShare: d.mk, nicks: d.nk });
        saved.textContent = '✓ ' + T.t('saved'); saved.classList.add('on');
        clearTimeout(savedTimer); savedTimer = setTimeout(() => saved.classList.remove('on'), 1400);
      };
      if (now) go(); else timer = setTimeout(go, 400);
    }
    const flush = () => { if (timer) save(true); };

    el.querySelectorAll('.avb').forEach(b => b.onclick = () => { d.av = +b.dataset.i; showAv(); save(true); });
    el.querySelectorAll('.gen .segb').forEach(b => b.onclick = () => { d.gender = b.dataset.g; T.setGender(d.gender); mark('.gen .segb', 'g', d.gender); save(true); });
    el.querySelectorAll('.ps .segb').forEach(b => b.onclick = () => { d.ps = +b.dataset.s; mark('.ps .segb', 's', d.ps); save(true); });
    el.sh.oninput = () => { d.sh = SH[+el.sh.value]; showSh(); save(); };
    el.mk.oninput = () => { d.mk = SH[+el.mk.value]; showMk(); save(); };
    el.bf.oninput = () => { d.bf = +el.bf.value; showBf(); save(); };
    el.nm.oninput = () => { d.name = el.nm.value; save(); };
    el.lv.oninput = () => { d.lv = el.lv.value; save(); };
    el.nk.oninput = () => { d.nk = el.nk.value; save(); };
    el.nk.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); el.nk.blur(); } };

    const close = UI.modal(el, () => { flush(); App.render(); });
    const box = el.closest('.modal'); box.classList.add('psheet'); box.parentNode.classList.add('sheet-bd');
    el.querySelectorAll('.lang .segb').forEach(b => b.onclick = () => {
      if (b.dataset.l === d.lang) return;
      d.lang = b.dataset.l; save(true); close(true); playerModal(p, d);
    });
    const del = el.querySelector('[data-del]');
    if (del) del.onclick = () => { flush(); close(true); deleteModal(p); };
    el.onsubmit = e => {
      e.preventDefault();
      if (p) { save(true); close(true); App.render(); }
      else { const np = Progress.addPlayer(d.name, d.av, d.ps, d.lang, d.gender, levelOf(), d.sh, d.bf, d.mk); if (d.nk.trim()) Progress.updatePlayer(np.id, { nicks: d.nk }); close(true); App.go('home'); }
    };
    el.nm.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); el.nm.blur(); } };   // Enter on a phone keyboard: just hide it
    if (!p) setTimeout(() => el.nm.focus(), 60);
  }

  /** Deleting a player: shows what will be lost and asks to type the name first,
      so a child can't wipe a profile by tapping around. */
  function deleteModal(p) {
    App.applyLang();   // the grown-up's current language, not the one being previewed
    const el = h(`<form autocomplete="off"><h2></h2><p class="delwarn"></p>
      <label class="field"><span></span><input name="nm" autocomplete="off" spellcheck="false"></label>
      <div class="row2"><button type="button" class="btn ghost" data-no>${esc(T.t('cancel'))}</button><button type="submit" class="btn danger" disabled>${esc(T.t('delYes'))}</button></div></form>`);
    el.querySelector('h2').textContent = T.t('delTitle', p.name);
    el.querySelector('.delwarn').textContent = T.t('delWarn', p.rating, p.played);
    el.querySelector('.field span').textContent = T.t('delType', p.name);
    const norm = x => String(x || '').trim().toLocaleLowerCase();
    const yes = el.querySelector('[type=submit]');
    el.nm.oninput = () => { yes.disabled = norm(el.nm.value) !== norm(p.name); };
    const close = UI.modal(el, () => App.render());
    el.querySelector('[data-no]').onclick = () => close();
    el.onsubmit = e => {
      e.preventDefault(); if (yes.disabled) return;
      Progress.removePlayer(p.id); close(true);
      App.show('players');
    };
    setTimeout(() => el.nm.focus(), 40);
  }

  App.screen('players', playersScreen);
})();
