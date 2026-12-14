/* app/level-card.js — the player's level by the puzzle rating (game/levels.js), on the home screen and in the
   history: a badge (the level's piece with a Roman numeral — silver for the junior ranks, gold for the adult
   ones; the adult 1st is the gold numeral alone), its words ("Опытный Конь III", "до Слона II ещё 🏅 20"),
   and the Lichess rapid of players who solve at this level ("≈ 1200", ±100…200 in small print). The rank it
   stands for is only in the badge's hint. */
const LevelCard = (function () {
  const { h, esc } = UI;
  const T = Texts;

  const nameOf = l => `${T.t('lvName')[l.id]}${l.num ? ' ' + l.num : ''}`;
  const toNameOf = l => `${T.t('lvTo')[l.id]}${l.num ? ' ' + l.num : ''}`;

  /** The badge: the piece and its numeral (the pawn — the piece alone; the top level — the numeral alone). */
  function badge(l) {
    return `<span class="lvbadge ${l.metal || ''} ${l.piece ? '' : 'solo'}">${l.piece ? `<span class="lvpiece">${UI.piece(l.piece.toUpperCase())}</span>` : ''}`
      + `${l.num ? `<b class="lvnum">${l.num}</b>` : ''}</span>`;
  }

  /** The words for a rating: { title, sub } (sub — how far to the next level, or ''). */
  function words(rating) {
    const o = Levels.of(rating), l = o.level, to = o.next ? T.t('lvToNext', toNameOf(o.next), o.toNext) : '';
    if (o.phase === 'novice') return { title: nameOf(l), sub: to };
    if (o.phase === 'begin') return { title: `${T.t('lvBegin')[l.id]} ${nameOf(l)}`, sub: '' };
    if (o.phase === 'mid') return { title: nameOf(l), sub: to };
    return { title: `${T.t('lvExp')[l.id]} ${nameOf(l)}`, sub: to };
  }

  /** The card for a player's rating. */
  function el(rating) {
    const o = Levels.of(rating), w = words(rating), r = Levels.rapidOf(rating);
    const hint = o.level.rank ? T.t('lvRankHint', T.t('lvRank')[o.level.id]) : T.t('lvRankNone');
    const card = h(`<div class="lvcard card">
      <span class="lvleft" title="${esc(hint)}">${badge(o.level)}</span>
      <span class="lvtxt"><b></b><small></small></span>
      <span class="lvrapid"><small></small><b></b><i></i></span></div>`);
    card.querySelector('.lvtxt b').textContent = w.title;
    card.querySelector('.lvtxt small').textContent = w.sub;
    card.querySelector('.lvrapid small').textContent = T.t('lvRapid');
    card.querySelector('.lvrapid b').textContent = r ? `≈ ${r}` : T.t('lvRapidLow');
    card.querySelector('.lvrapid i').textContent = T.t('lvRapidNote');
    return card;
  }

  return { el, words, badge };
})();
