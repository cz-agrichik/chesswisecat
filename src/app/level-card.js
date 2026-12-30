/* app/level-card.js — the player's level by the puzzle rating (game/levels.js), on the home screen and in the
   history: a badge (a colour level — a book spine of the shelf's colour; a piece level — the piece with a
   Roman numeral: bronze IV for the pawn, silver for the junior ranks, gold for the adult ones; the adult 1st
   is the gold numeral alone), its words ("Синий уровень, до фиолетового уровня ещё 🏅 40", "Опытный Конь
   III, до Слона II ещё 🏅 20"), and the Lichess rapid of players who solve at this level ("≈ 1200", how far
   off it may be in small print). The rank it stands for is only in the badge's hint.
   LevelCard.pill(level) — a small badge with the level's short name (the openings list: who a study is for).
   LevelCard.game(gameRating) — the same card for the game rating («Мои игры»): the level it stands for
   (Levels.ofGame; how far the next one is — in game rating points, no 🏅) and the rating itself where the rapid is. */
const LevelCard = (function () {
  const { h, esc } = UI;
  const T = Texts;

  const nameOf = l => (l.colour ? T.t('lvColor')[l.id] : `${T.t('lvName')[l.id]}${l.num ? ' ' + l.num : ''}`);
  const shortOf = l => (l.colour ? T.t('lvShort')[l.id] : nameOf(l));
  const toNameOf = l => `${T.t('lvTo')[l.id]}${l.num ? ' ' + l.num : ''}`;

  /** The badge: a colour level — a book spine of its colour; a piece level — the piece and its numeral (the top
      level — the numeral alone). */
  function badge(l, cls = '') {
    if (l.colour) return `<span class="lvbadge book ${cls}" style="--c:${l.colour}"><i></i><i></i></span>`;
    return `<span class="lvbadge ${l.metal || ''} ${l.piece ? '' : 'solo'} ${cls}">${l.piece ? `<span class="lvpiece">${UI.piece(l.piece.toUpperCase())}</span>` : ''}`
      + `${l.num ? `<b class="lvnum">${l.num}</b>` : ''}</span>`;
  }

  /** A small badge and the level's short name, with a hint (who an opening study is for). */
  function pill(l, hint) {
    const el = h(`<span class="lvpill" title="${esc(hint || '')}">${badge(l, 'mini')}<b class="lvpname"></b></span>`);
    el.querySelector('.lvpname').textContent = shortOf(l);
    return el;
  }

  /** The words for a rating: { title, sub } (sub — how far to the next level, or ''). */
  const words = rating => wordsOf(Levels.of(rating), 'lvToNext');
  /** The words for a level (Levels.of / ofGame): toKey — the words for how far the next one is. */
  function wordsOf(o, toKey) {
    const l = o.level, to = o.next ? T.t(toKey, toNameOf(o.next), o.toNext) : '';
    if (o.phase === 'colour') return { title: nameOf(l), sub: to };
    // «Beginner» / «Experienced» go before the name, or — a function of the name — where the language puts them
    const with_ = key => { const w = T.t(key)[l.id]; return typeof w === 'function' ? w(nameOf(l)) : `${w} ${nameOf(l)}`; };
    if (o.phase === 'begin') return { title: with_('lvBegin'), sub: '' };
    if (o.phase === 'mid') return { title: nameOf(l), sub: to };
    return { title: with_('lvExp'), sub: to };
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

  /** The game rating's card: the badge and the words of the level it stands for, the rating where the rapid is. */
  function game(rating) {
    const o = Levels.ofGame(rating), w = wordsOf(o, 'gamesToNext');
    const hint = o.level.rank ? T.t('lvRankHint', T.t('lvRank')[o.level.id]) : T.t('lvRankNone');
    const card = h(`<div class="lvcard grcard">
      <span class="lvleft" title="${esc(hint)}">${badge(o.level)}</span>
      <span class="lvtxt"><b></b><small></small></span>
      <span class="lvrapid"><small></small><b class="grating-n"></b></span></div>`);
    card.querySelector('.lvtxt b').textContent = w.title;
    card.querySelector('.lvtxt small').textContent = w.sub;
    card.querySelector('.lvrapid small').textContent = T.t('gamesRating');
    card.querySelector('.lvrapid b').textContent = rating;
    return card;
  }

  return { el, game, words, badge, pill };
})();
