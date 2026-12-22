/* app/volume.js — one book's page: all its puzzles as a grid of results, «solve this book» (its puzzles only)
   and how the book goes into the main Solve: as usual / ⭐ more often / 🚫 off (Progress.setBookMode,
   PuzzleSource.pickLesson; the shelf marks the book). */
(function () {
  const { h, esc } = UI;
  const T = Texts;

  function volumeScreen(volId) {
    const pl = Progress.current(), vol = PuzzleSource.getVolume(volId);
    if (!vol) { App.show('home'); return null; }
    const st = Progress.volumeStats(pl, vol);
    const el = h(`<section class="page">
      <button class="backlink" data-shelf><span aria-hidden="true">←</span> ${esc(T.t('shelf'))}</button>
      <div class="packhead"><div class="cover" style="--c:${App.bookColor(vol)}"><span>${vol.index + 1}</span></div>
        <div><h1></h1><p class="muted"></p></div></div>
      <button class="btn wide" data-start></button>
      <div class="card bmode"><b class="bm-q"></b>
        <div class="seg bm" role="radiogroup">${['', 'p', 'off'].map(m => `<button type="button" class="segb" data-m="${m}" role="radio"></button>`).join('')}</div>
        <p class="muted bm-hint"></p></div>
      <div class="card vcard">
        <div class="vgrid"></div>
        <div class="legend"><span><i class="vc c2">★★</i> ${esc(T.t('legClean'))}</span><span><i class="vc c1">★</i> ${esc(T.t('legMistakes'))}</span><span><i class="vc c0">🌱</i> ${esc(T.t('legGuided'))}</span><span><i class="vc"></i> ${esc(T.t('legNone'))}</span></div>
      </div>
    </section>`);
    el.querySelector('h1').textContent = T.bookTitle(vol);
    el.querySelector('.packhead .muted').textContent = T.t('volStats', st.solved, st.n, st.clean);
    const grid = el.querySelector('.vgrid');
    vol.puzzles.forEach((z, i) => {
      const b = pl.best[z.id];
      const m = b === undefined ? ['', ''] : App.resultMark(b);
      const c = h(`<span class="vc ${m[0]}">${m[1]}</span>`);
      c.title = T.t('puzzleN', i + 1);
      grid.append(c);
    });
    el.querySelector('[data-shelf]').onclick = () => App.go('shelf');
    const sb = el.querySelector('[data-start]');
    sb.textContent = T.t('solveBook');
    sb.onclick = () => { UI.sound.unlock(); App.play.start(vol); };
    // in lessons: as usual / more often / off
    el.querySelector('.bm-q').textContent = T.t('bookModeQ');
    const names = T.t('bookModes'), seg = el.querySelector('.seg.bm');
    seg.setAttribute('aria-label', T.t('bookModeQ'));
    const showMode = () => {
      const m = Progress.bookMode(pl, vol.id);
      seg.querySelectorAll('.segb').forEach((b, i) => { b.textContent = names[i]; const on = b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      el.querySelector('.bm-hint').textContent = T.t('bookModeHint', m, Math.round(PuzzleSource.moreShare(pl) * 100));
    };
    seg.onclick = e => { const b = e.target.closest('.segb'); if (!b) return; Progress.setBookMode(pl, vol.id, b.dataset.m); showMode(); };
    showMode();
    return el;
  }

  App.screen('volume', volumeScreen);
})();
