/* account-config.js — settings for signing in with Google or Telegram (game/account.js). Only what any browser
   sees anyway: the Firebase web-app keys are not secrets (protection comes from the list
   of allowed domains and from firestore.rules). Secrets (service-account keys) never go here.
   While `firebase` is null the sign-in button honestly says "coming soon".

   Firebase console (console.firebase.google.com) → the project → Project settings → General →
   Your apps → Web app (</>) → "Use a script tag" → copy firebaseConfig here.
   Authentication → Sign-in method: Google on. Authentication → Settings → Authorized domains:
   add the site's domain (e.g. cz-agrichik.github.io). tools/rules/deploy.js reads projectId
   from this file. */
const ACCOUNT_CONFIG = {
  firebase: {   // project wisecatchess (console.firebase.google.com)
    apiKey: 'AIzaSyCWEthpxug1LTu2wtE3sEs5yl-ORov_eqg',
    authDomain: 'wisecatchess.firebaseapp.com',
    projectId: 'wisecatchess',
    storageBucket: 'wisecatchess.firebasestorage.app',
    messagingSenderId: '993598717242',
    appId: '1:993598717242:web:a5065b473ba66a8315a403',
    // measurementId (Google Analytics) left out on purpose: no analytics (privacy.html)
  },

  // Signing in with Telegram ("Log In With Telegram", OpenID Connect): @BotFather → the bot → Bot Settings →
  // Login Widget → Allowed URLs: the site's origin with https:// (and the same with / at the end).
  // clientId — the bot's numeric id (the digits of its token before the colon; never put the token itself here).
  // Firebase → Authentication → Sign-in method: Anonymous on (the Telegram sign-in gets its database session that way).
  telegram: { clientId: 9109979110 },   // the bot's numeric id (Login Widget → Allowed URLs: https://wisecatchess.com)

  // where the sign-in libraries come from (only on "Sign in" and for those signed in)
  firebaseSdk: 'https://www.gstatic.com/firebasejs/10.12.2/',
  telegramSdk: 'https://oauth.telegram.org/js/telegram-login.js?3',
};
