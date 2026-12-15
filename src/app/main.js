/* app/main.js — entry point: download the books and openings (core/content.js), then start.
   While they come: the Cat and a bar; no network — a word and "Try again". */
(function () {
  const app = document.getElementById('app');
  // the language before anything is loaded: the saved one, else the browser's
  let lang = 'en';
  try { const s = JSON.parse(localStorage.getItem(CONFIG.storageKey) || 'null'); if (s && Texts.isLang(s.lang)) lang = s.lang; } catch (e) { /* none */ }
  if (lang === 'en') { const n = (navigator.language || '').slice(0, 2); if (Texts.isLang(n)) lang = n; }
  Texts.setLang(lang);
  function screen() {
    app.innerHTML = `<div class="boot"><div class="boot-cat" aria-hidden="true">🐱</div><div class="boot-bar"><i></i></div><p class="boot-msg" hidden></p>
      <button class="btn" hidden></button></div>`;
    return { bar: app.querySelector('.boot-bar i'), msg: app.querySelector('.boot-msg'), btn: app.querySelector('.boot .btn') };
  }
  function start() {
    const el = screen();
    el.bar.parentNode.hidden = true;
    const slow = setTimeout(() => { el.bar.parentNode.hidden = false; }, 250);   // a fast load shows nothing
    // a fault while starting the game is not "no internet": boot() is outside the catch (its error goes to the console)
    Content.load(f => { el.bar.style.width = Math.round(f * 100) + '%'; })
      .then(() => { clearTimeout(slow); App.boot(); }, e => {
        clearTimeout(slow);
        console.warn('Content: not loaded —', e && e.message || e);
        el.bar.parentNode.hidden = true;
        el.msg.textContent = Texts.t('loadFailed'); el.msg.hidden = false;
        el.btn.textContent = Texts.t('tryAgain'); el.btn.hidden = false;
        el.btn.onclick = start;
      });
  }
  start();
})();
