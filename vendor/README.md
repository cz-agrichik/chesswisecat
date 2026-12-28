# vendor/ — чужие программы для «Партии с Майей»

Движки партии (`src/game/engines.js`, `src/app/game.js`) загружаются только на экране партии; в первый раз
≈ 40 МБ, потом из кеша браузера (модель — в Cache Storage). Чужое не правим, обновляем целиком по версии.

**В репозитории** — только Stockfish (≈ 2 МБ): Web Worker должен приходить с самого сайта. Эту же папку как есть
кладёт в APK Android-приложение (android/app/build.gradle.kts → assets; app/Stockfish.kt) — оценки там те же, что на сайте.

| Папка | Что | Откуда (`npm pack …`) | Лицензия |
| --- | --- | --- | --- |
| `stockfish-19.0.2/` | Stockfish 19, облегчённый однопоточный (`bin/stockfish-19-lite-single.js` + `.wasm`): работает на любом хостинге без особых заголовков (GitHub Pages их ставить не умеет) | `stockfish@19.0.2` | GPL-3.0 (`Copying.txt`; исходники — [stockfish.js](https://github.com/nmrugg/stockfish.js), [Stockfish](https://github.com/official-stockfish/Stockfish)) |

**С CDN jsDelivr** (`https://cdn.jsdelivr.net/npm/<пакет>@<версия>/…` — файлы npm-пакетов как есть, точные версии
неизменны). Адреса — в `index.html` (importmap: голые импорты maia3-js) и в `src/game/engines.js`; для тестов те же
пакеты стоят в devDependencies (`npm install`), и `tests/helpers.js` отвечает на запросы к jsDelivr из node_modules.

| Пакет | Что | Лицензия |
| --- | --- | --- |
| `maia3-js@0.2.0` | Maia-3 — модель человеческой игры (CSSLab, University of Toronto): какой ход и как часто делают игроки данного рейтинга. JS — `dist/web/*.js`, модель — `models/maia3_5m.onnx` (5M параметров, ≈ 22 МБ); если jsDelivr не отдал модель — та же модель с Hugging Face (`cemoss17/maia3-onnx`) | обёртка — MIT; модель и исходный код Maia-3 — AGPL-3.0 ([CSSLab/maia3](https://github.com/CSSLab/maia3)) |
| `onnxruntime-web@1.31.1` | ONNX Runtime Web — на нём считается Maia (`dist/ort.wasm.min.mjs` + `ort-wasm-simd-threaded.mjs/.wasm`, ≈ 15 МБ) | MIT (Microsoft) |
| `chess.js@1.4.0` | chess.js (`dist/esm/chess.js`) — нужен maia3-js для истории ходов | BSD-2-Clause |

Stockfish на jsDelivr не взять: пакет `stockfish` (все сборки, > 150 МБ) больше лимита jsDelivr.
На экране партии внизу — ссылки на авторов (Maia-3 и Stockfish).
