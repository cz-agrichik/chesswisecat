# Google Play: The Wise Chess Cat (edition `play`, angr.wisecatchess.play)

- `listing.json` — the store texts (title ≤30, short ≤80, full ≤4000) for en-US (default), ru-RU, el-GR, kk, es-419 (Spanish, Latin America), id (Indonesian) — es-419 and id go to
  Play Console together with the first release that has those languages (0.3).
  `uz` is kept for reference only: Play has no Uzbek store listing, Uzbek users see the default (en-US).
- `feature-1024x500.png` — the feature graphic. The icon is `assets/icon-512.png`.
- Screenshots: phone, 9:16, at least 1080 px each side, 4–8 of them — from the `play` build.

These files sit in the repo so that Play Console can take them from https://wisecatchess.com/android/play-store/
(nothing on the site links to them).

`listing-adult.json` — the same for the grown-up app «Chess with the Wise Cat» (edition `adult`, angr.wisecatchess.adult;
Play Console app 4974057787588776529): en-US (default), ru-RU, el-GR, kk, es-419, id — all of them in the console from the first release.

`whatsnew.txt` — the release notes («What's new») of the last release, in Play Console's format (a `<en-US>…</en-US>` block per language, ≤500 characters each): paste it whole into the release notes field.
`whatsnew-adult.txt` — the same for the grown-up app (en-US, ru-RU, el-GR, kk, es-419, id; on «вы»).
