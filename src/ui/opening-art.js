/* ui/opening-art.js — the openings' pictures: round stickers drawn like the pieces and the Cat (a dark
   outline, flat colours), so they read on a light card and on a dark one. The catalog's "art" names one
   (docs/DATA.md); none, or a name this code doesn't know yet → the emoji "icon" (the Android app shows the
   emoji for now). Several openings may share a picture (the grown-up chapters of one family).
   OpeningArt.html(meta, cls) — the picture as inline SVG (or the emoji in a span); OpeningArt.names — every
   picture. No game logic. */
const OpeningArt = (function () {
  const L = '#23264A';
  const ol = (w = 2.4) => `stroke="${L}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const disc = bg => `<circle cx="32" cy="32" r="29" fill="${bg}" ${ol(2.6)}/>`;
  // the site's pieces (ui/visuals.js), for pictures that need one
  const KNIGHT = 'M33 80 Q35 66 46 58 L31 64 Q20 66 16 57 Q13 48 21 42 L36 27 L41 11 L50 21 Q66 23 73 40 Q80 58 72 80 Z';
  const QUEEN = 'M28 74 L18 34 L35 52 L36 28 L46 50 L50 22 L54 50 L64 28 L65 52 L82 34 L72 74 Z';
  const piece = (d, x, y, k, fill, extra = '') => `<g transform="translate(${x} ${y}) scale(${k})"><path d="${d}" fill="${fill}" ${ol(2.4 / k)}/>${extra}</g>`;
  /** The site's pawn (ui/visuals.js) at (x, y), scale k. */
  const pawn = (x, y, k, fill, w = 2.4) => `<g transform="translate(${x} ${y}) scale(${k})" fill="${fill}" ${ol(w / k)}>`
    + '<path d="M27 84 Q28 64 41 55 L59 55 Q72 64 73 84 Z"/><rect x="36" y="49" width="28" height="9" rx="4.5"/>'
    + '<circle cx="50" cy="34" r="14"/><rect x="22" y="78" width="56" height="12" rx="6"/></g>';

  const ART = {
    // the Italian: the fried liver attack — an egg in a frying pan
    pan: disc('#FFE6B8')
      + `<path d="M40 42 L50.5 49 Q53 51 51.5 53.5 Q49.5 55.5 47 53.5 L37 46.5 Z" fill="#8A552F" ${ol()}/>`
      + `<ellipse cx="28" cy="35" rx="19" ry="16.5" fill="#3E4370" ${ol()}/><ellipse cx="28" cy="35" rx="14.5" ry="12.3" fill="#575D97"/>`
      + `<path d="M17 34 Q16 26 23.5 25.5 Q28 21.5 33 25 Q39.5 25.5 39 32.5 Q41 39.5 33.5 41.5 Q27.5 45.5 21.5 41.5 Q15.5 40 17 34 Z" fill="#FFFFFF" ${ol(2)}/>`
      + `<circle cx="28" cy="33" r="6" fill="#FFC531" ${ol(2)}/><circle cx="26" cy="31" r="1.8" fill="#FFF3C4"/>`
      + `<path d="M23 15 q-3 -3 0 -6 M30 13 q-3 -3 0 -6 M37 15 q-3 -3 0 -6" fill="none" ${ol(2)} opacity=".45"/>`,
    // the Scandinavian: a Viking longship on the waves
    ship: disc('#CFEAFF')
      + `<path d="M5.6 44 Q12 40 18.5 44 T31.5 44 T44.5 44 T58.4 44 A29 29 0 0 1 5.6 44 Z" fill="#4FA3E0" ${ol(2.2)}/>`
      + `<path d="M32 40 L32 9" fill="none" ${ol(2.6)}/>`
      + `<path d="M20 13.5 Q32 10.5 44 13.5 L42.5 31.5 Q32 29.5 21.5 31.5 Z" fill="#E2563F"/>`
      + `<path d="M26.5 12.4 L30 12 L30 30 L26.7 30.4 Z M34 12 L37.5 12.4 L37.3 30.4 L34 30 Z" fill="#FFFFFF"/>`
      + `<path d="M20 13.5 Q32 10.5 44 13.5 L42.5 31.5 Q32 29.5 21.5 31.5 Z" fill="none" ${ol(2.2)}/>`
      + `<path d="M9 31 Q6 27 9 24 Q13 22 13.5 26 Q12 27 11 26.5 Q12 33 17 37 L47 37 Q52 33 53 26.5 Q52 27 50.5 26 Q51 22 55 24 Q58 27 55 31 Q54 40 46 43.5 Q32 47 18 43.5 Q10 40 9 31 Z" fill="#B86B3A" ${ol()}/>`
      + `<path d="M15 39.5 Q32 43 49 39.5" fill="none" stroke="#7E4422" stroke-width="1.6"/>`
      + [21, 28, 35, 42].map((x, i) => `<circle cx="${x + 0.5}" cy="37.5" r="3" fill="${i % 2 ? '#FFC531' : '#3E7CC9'}" ${ol(1.6)}/>`).join(''),
    // the Sicilian: Etna with lava and smoke
    volcano: disc('#FFE2CF')
      + `<path d="M21 19 Q16.5 19 17.5 14.5 Q18 10 23 11 Q25.5 5.5 32 6.5 Q38.5 5.5 40.5 11 Q46 11 45.5 16 Q45 19.5 40.5 19 Z" fill="#DADCEE" ${ol(2)}/>`
      + `<path d="M10 50 L25 25.5 Q32 22.5 39 25.5 L54 50 Q32 56 10 50 Z" fill="#9A6444" ${ol()}/>`
      + `<path d="M35 24.6 L39 25.5 L54 50 Q47 52.2 40 53 Q42 40 35 24.6 Z" fill="#7A4C33"/>`
      + `<path d="M10 50 L25 25.5 Q32 22.5 39 25.5 L54 50 Q32 56 10 50 Z" fill="none" ${ol()}/>`
      + `<path d="M26.5 25.5 Q25 31 27.5 34 Q30 36 30.5 32 Q30.5 28.5 32 26 Z M33.5 26 Q37 31 35.5 39 Q37.5 41.5 39.5 37.5 Q40.5 31 37.5 25.5 Z" fill="#FF6B3D" ${ol(1.6)}/>`
      + `<ellipse cx="32" cy="25" rx="7.5" ry="2.6" fill="#FFC531" ${ol(2)}/>`
      + `<path d="M15 49 Q19 46.5 22 49 M44 51 Q47 48.5 50 51" fill="none" stroke="#5E9F4E" stroke-width="2.4" stroke-linecap="round"/>`,
    // the Indian defences: a decorated elephant
    elephant: disc('#E4F3DC')
      + `<path d="M25 31 Q33 21.5 45 25.5 Q54 29 53.5 39 Q53.5 44 50.5 46 L50.5 52 Q50.5 54.5 48 54.5 L45.5 54.5 Q43 54.5 43 52 L43 47.5 L34.5 47.5 L34.5 52 Q34.5 54.5 32 54.5 L29.5 54.5 Q27 54.5 27 52 L27 45 Z" fill="#A3ABCF" ${ol()}/>`
      + `<path d="M53 37 Q57.5 39 56.5 44" fill="none" ${ol(2)}/>`
      + `<path d="M33 26 Q40 22.5 47 26.5 L46 37.5 Q39.5 40 34 37.5 Z" fill="#E2563F" ${ol(2)}/>`
      + `<path d="M34.5 35.5 Q39.5 37.5 45.5 35.5" fill="none" stroke="#FFC531" stroke-width="2"/>`
      + [36.5, 40, 43.5].map(x => `<circle cx="${x}" cy="31" r="1.3" fill="#FFC531"/>`).join('')
      + `<path d="M17 37 Q12 43 13 48 Q14 52.5 18 51 Q20.5 49.5 18.5 46.5 Q17 43 21 39.5" fill="none" stroke="${L}" stroke-width="7.6" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="M17 37 Q12 43 13 48 Q14 52.5 18 51 Q20.5 49.5 18.5 46.5 Q17 43 21 39.5" fill="none" stroke="#A3ABCF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="M15.5 36 Q13 25.5 22 23 Q31 21 33 29.5 Q34.5 38 27.5 41.5 Q22 43.5 18.5 41 Z" fill="#A3ABCF" ${ol()}/>`
      + `<path d="M23.5 26.5 Q33 23 35 31.5 Q36 40 27.5 39.5 Q23 36.5 23.5 26.5 Z" fill="#C3CAE8" ${ol(2)}/>`
      + `<path d="M19.5 41 Q18 45.5 22 46" fill="none" stroke="${L}" stroke-width="4.6" stroke-linecap="round"/><path d="M19.5 41 Q18 45.5 22 46" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>`
      + `<circle cx="18.5" cy="31" r="1.6" fill="${L}"/><path d="M17 27.5 Q19 26.3 21 27.3" fill="none" ${ol(1.4)}/>`,
    // the Center Game: the queen in the middle of the board
    center: disc('#ECE6FF')
      + `<path d="M14 17 L20 22 M50 17 L44 22 M32 8 L32 14 M8 31 L15 32 M56 31 L49 32" fill="none" ${ol(2)} opacity=".4"/>`
      + `<path d="M32 38 L42 42.5 L32 47 L22 42.5 Z M32 47 L42 51.5 L32 56 L22 51.5 Z" fill="#FFE9B0"/>`
      + `<path d="M42 42.5 L52 47 L42 51.5 L32 47 Z M22 42.5 L32 47 L22 51.5 L12 47 Z" fill="#B98A5A"/>`
      + `<path d="M32 38 L52 47 L32 56 L12 47 Z" fill="none" ${ol()}/>`
      + piece(QUEEN, 16.2, 17.5, 0.316, '#FFFFFF',
        `<path d="M27 70 h46 v10 a6 6 0 0 1 -6 6 h-34 a6 6 0 0 1 -6 -6 Z" fill="#FFFFFF" ${ol(2.4 / 0.316)}/>`
        + [[18, 31], [36, 25], [50, 18], [64, 25], [82, 31]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.5" fill="#FFC531" ${ol(2 / 0.316)}/>`).join('')),
    // the French: the Eiffel Tower
    eiffel: disc('#DDEBFF')
      + `<path d="M11 24 Q11 20 15 20 Q16 16 20 17 Q23 15 25 18 Q28 18 28 21 Q28 24 25 24 Z" fill="#FFFFFF" ${ol(1.8)}/>`
      + `<path d="M32 4.5 L32 8" fill="none" ${ol(2.2)}/>`
      + `<path d="M30.5 8 L33.5 8 L35.5 19 L37 27 L41.5 41 L48 54 L40 54 Q32 45 24 54 L16 54 L22.5 41 L27 27 L28.5 19 Z" fill="#3B4A8C" ${ol()}/>`
      + `<path d="M29.5 20 L34.5 20 M28.5 15 L35.5 15 M23.5 39 L40.5 39" fill="none" stroke="#8FA4EA" stroke-width="1.6"/>`
      + `<path d="M28.8 24 L35.2 33 M35.2 24 L28.8 33 M25.5 42 L31 50 M38.5 42 L33 50" fill="none" stroke="#8FA4EA" stroke-width="1.4"/>`
      + `<rect x="25" y="25.5" width="14" height="3.6" rx="1.5" fill="#3B4A8C" ${ol(2)}/><rect x="20" y="40.5" width="24" height="4" rx="1.8" fill="#3B4A8C" ${ol(2)}/>`
      + `<path d="M15 55 Q32 52.5 49 55" fill="none" stroke="#6BB36A" stroke-width="2.6" stroke-linecap="round"/>`,
    // the Caro-Kann: a solid shield with a pawn
    shield: disc('#E2F3E6')
      + `<path d="M32 8 Q42 13 51.5 12 Q53 36 32 56.5 Q11 36 12.5 12 Q22 13 32 8 Z" fill="#3E8E5E" ${ol(2.6)}/>`
      + `<path d="M32 12.5 Q40.5 16.5 47.8 16 Q48.5 34.5 32 51.5 Q15.5 34.5 16.2 16 Q23.5 16.5 32 12.5 Z" fill="none" stroke="#A8E0BC" stroke-width="1.6"/>`
      + pawn(18.5, 15.5, 0.27, '#FFFFFF'),
    // the Pirc: a hedgehog (g6, d6 — quills out) with an apple
    hedgehog: disc('#FFF0C4')
      + `<path d="M14 45 L10.5 38.5 L16 37 L13.5 30.5 L19.5 30.5 L19 23.5 L25 26 L26.5 19 L31.5 23.5 L35.5 17.5 L38.5 23.5 L44 19.5 L45 26.5 L51 25 L49.5 31.5 L55.5 33 L51.5 38 L56.5 42 L52 46 Q34 51 14 45 Z" fill="#7A5236" ${ol()}/>`
      + `<path d="M7.5 44 Q8 37 16 35.5 Q24 35 26.5 41.5 Q27.5 47.5 19.5 48.5 Q11 49 7.5 44 Z" fill="#F4D3A8" ${ol()}/>`
      + `<circle cx="7.6" cy="43.6" r="2.2" fill="${L}"/><circle cx="16" cy="40.5" r="1.6" fill="${L}"/>`
      + `<path d="M20 48 L20 52 M28 48.5 L28 52.5 M40 48.5 L40 52.5 M47 47 L47 51" fill="none" ${ol(2.6)}/>`
      + `<circle cx="36" cy="18" r="4.6" fill="#E2563F" ${ol(2)}/><path d="M36 13.4 Q38 9.5 41.5 10.5 Q40 14 36.5 13.6" fill="#5E9F4E" ${ol(1.6)}/>`,
    // Alekhine's: the knight that runs from the pawns
    knight: disc('#FFE4E4')
      + `<path d="M8 22 L17 22 M5.5 29.5 L14.5 29.5 M8 37 L15.5 37" fill="none" ${ol(2.4)} opacity=".5"/>`
      + `<g transform="rotate(-10 38 30)">${piece(KNIGHT, 20.5, 6, 0.42, '#FFFFFF',
        `<path d="M55 27 Q66 37 68 56" fill="none" stroke="${L}" stroke-width="${2 / 0.42}"/><circle cx="39" cy="36" r="4.2" fill="${L}"/>`
        + `<rect x="22" y="78" width="56" height="12" rx="6" fill="#FFFFFF" ${ol(2.4 / 0.42)}/>`)}</g>`
      + pawn(8.5, 39.5, 0.17, '#363A72', 2) + pawn(17, 43, 0.15, '#363A72', 2),
    // Philidor's: he was a composer too, and said that pawns are the soul of chess — notes and a pawn
    notes: disc('#F1E6FF')
      + `<path d="M8.5 22 Q20 18.5 32 22 T56 21.5" fill="none" stroke="#C7B3EA" stroke-width="1.6"/><path d="M7.5 28.5 Q20 25 32 28.5 T57 28" fill="none" stroke="#C7B3EA" stroke-width="1.6"/>`
      + `<path d="M39 42.5 L39 18 L52 14.5 L52 39" fill="none" ${ol(2.8)}/><path d="M39 18 L52 14.5 L52 20.5 L39 24 Z" fill="${L}" ${ol(2)}/>`
      + `<ellipse cx="34" cy="43.5" rx="5.6" ry="4.3" transform="rotate(-22 34 43.5)" fill="#7B3FA6" ${ol()}/>`
      + `<ellipse cx="47" cy="40" rx="5.6" ry="4.3" transform="rotate(-22 47 40)" fill="#7B3FA6" ${ol()}/>`
      + `<circle cx="32.2" cy="42.2" r="1.4" fill="#D9C2F2"/><circle cx="45.2" cy="38.7" r="1.4" fill="#D9C2F2"/>`
      + pawn(6.5, 27, 0.29, '#FFFFFF'),
    // the Russian Game: a matryoshka
    matryoshka: disc('#FFF0D9')
      + `<path d="M32 7.5 Q44.5 7.5 45 20.5 Q45.3 25 43 28.5 Q51.5 36.5 50 47.5 Q48.5 56.5 32 56.5 Q15.5 56.5 14 47.5 Q12.5 36.5 21 28.5 Q18.7 25 19 20.5 Q19.5 7.5 32 7.5 Z" fill="#E2563F" ${ol(2.6)}/>`
      + [[23.5, 13.5], [40.5, 13.5], [19.5, 36], [44.5, 36], [18.5, 46], [45.5, 46]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.5" fill="#FFD6CC"/>`).join('')
      + `<ellipse cx="32" cy="20.5" rx="8.6" ry="8" fill="#FFE7D1" ${ol(2)}/>`
      + `<path d="M23.6 19 Q25 13 32 13.2 Q39 13 40.4 19 Q35.5 16 32 18 Q28.5 16 23.6 19 Z" fill="#8A552F" ${ol(1.6)}/>`
      + `<circle cx="28.8" cy="21.6" r="1.2" fill="${L}"/><circle cx="35.2" cy="21.6" r="1.2" fill="${L}"/>`
      + `<circle cx="27" cy="24.6" r="1.7" fill="#FF9A8B"/><circle cx="37" cy="24.6" r="1.7" fill="#FF9A8B"/>`
      + `<path d="M30.3 25.4 Q32 26.8 33.7 25.4" fill="none" ${ol(1.4)}/>`
      + `<path d="M21 28.5 Q32 33.5 43 28.5" fill="none" stroke="#B83A28" stroke-width="2"/>`
      + `<ellipse cx="32" cy="44" rx="11" ry="10.2" fill="#FFF6E4" ${ol(2)}/>`
      + `<path d="M28 50.5 Q24.5 50 23.5 46.5 Q27.5 46.3 29.5 49 M36 50.5 Q39.5 50 40.5 46.5 Q36.5 46.3 34.5 49" fill="#5E9F4E" ${ol(1.4)}/>`
      + [0, 72, 144, 216, 288].map(a => `<circle cx="${(32 + 3.7 * Math.sin(a * Math.PI / 180)).toFixed(1)}" cy="${(42 - 3.7 * Math.cos(a * Math.PI / 180)).toFixed(1)}" r="2.7" fill="#FFC531" ${ol(1.4)}/>`).join('')
      + `<circle cx="32" cy="42" r="2.2" fill="#E2563F" ${ol(1.4)}/>`,
    // 1.e4 against the other defences: a compass — one first move, many roads
    compass: disc('#DFF3FF')
      + `<circle cx="32" cy="32" r="21" fill="#FFFFFF" ${ol(2.6)}/>`
      + [0, 90, 180, 270].map(a => `<path d="M32 13.5 L33.8 18 L30.2 18 Z" fill="${L}" transform="rotate(${a} 32 32)"/>`).join('')
      + [45, 135, 225, 315].map(a => `<circle cx="32" cy="15.5" r="1.2" fill="#9AA0D6" transform="rotate(${a} 32 32)"/>`).join('')
      + `<g transform="rotate(35 32 32)"><path d="M32 16.5 L37 32 L27 32 Z" fill="#E2563F" ${ol(1.8)}/><path d="M32 47.5 L37 32 L27 32 Z" fill="#363A72" ${ol(1.8)}/></g>`
      + `<circle cx="32" cy="32" r="3.2" fill="#FFC531" ${ol(1.6)}/>`,
  };

  /** The picture of an opening (its index entry or OpeningBook's game: { art, icon }), or its emoji. */
  function html(meta, cls = '') {
    const a = meta && ART[meta.art];
    return a ? `<svg class="opart ${cls}" viewBox="0 0 64 64" aria-hidden="true">${a}</svg>`
      : `<span class="${cls}" aria-hidden="true">${(meta && meta.icon) || '♞'}</span>`;
  }
  return { html, names: Object.keys(ART) };
})();
