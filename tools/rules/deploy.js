'use strict';
// ============================================================
//  Publishing firestore.rules to the Firebase project — no console and no firebase-tools, through the Firebase Rules API:
//  test the rules → create a ruleset → make it the one in force for Firestore (release cloud.firestore).
//  GitHub runs it: .github/workflows/firestore-rules.yml — on a push to main that changes firestore.rules
//  (and by hand: Actions → "Firestore rules" → Run workflow).
//  The key — the JSON key of a service account with the role Firebase Rules Admin, whole, in FIREBASE_RULES_KEY
//  (on GitHub — a repository secret). Never put the key in the repository.
//  By hand (bash):  FIREBASE_RULES_KEY="$(cat key.json)" node tools/rules/deploy.js
//  The project — projectId from src/account-config.js. Taken from «Λόγος» (grecheskiy.com) as is.
// ============================================================
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const API = 'https://firebaserules.googleapis.com/v1';
const SCOPE = 'https://www.googleapis.com/auth/cloud-platform';

/** projectId from src/account-config.js — one source for the site and the rules (comments skipped: there is an example in one). */
function projectId(root = ROOT) {
  const text = fs.readFileSync(path.join(root, 'src', 'account-config.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const m = text.match(/projectId:\s*'([^']+)'/);
  if (!m) throw new Error('no projectId in src/account-config.js (firebase is still null?)');
  return m[1];
}

const b64url = value => Buffer.from(value).toString('base64url');

/** Подписанный ключом запрос токена (OAuth 2.0 для сервисного аккаунта, RS256). */
function assertion(key, now = Math.floor(Date.now() / 1000)) {
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: key.client_email, scope: SCOPE, aud: key.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 600,
  }));
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${claims}`), key.private_key).toString('base64url');
  return `${head}.${claims}.${signature}`;
}

async function accessToken(key, fetch) {
  const r = await fetch(key.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: assertion(key) }).toString(),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`ключ не подошёл: ${r.status} ${j.error_description || j.error || ''}`.trim());
  return j.access_token;
}

/** Опубликовать правила. Возвращает имя нового набора правил. Ошибка в правилах — исключение, ничего не меняется. */
async function deploy({ key, source, project, fetch = globalThis.fetch, log = console.log }) {
  const token = await accessToken(key, fetch);
  const call = async (method, url, body) => {
    const r = await fetch(API + url, {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`${method} ${url}: ${r.status} ${(j.error && j.error.message) || ''}`.trim()), { status: r.status });
    return j;
  };
  const files = [{ name: 'firestore.rules', content: source }];

  const test = await call('POST', `/projects/${project}:test`, { source: { files } });
  const issues = test.issues || [];
  for (const i of issues) {
    const at = i.sourcePosition || {};
    log(`${i.severity} firestore.rules:${at.line}:${at.column} ${i.description}`);
  }
  if (issues.some(i => i.severity === 'ERROR')) throw new Error('в правилах ошибки — не публикую');

  const ruleset = await call('POST', `/projects/${project}/rulesets`, { source: { files } });
  const name = `projects/${project}/releases/cloud.firestore`;
  try {
    await call('PATCH', `/${name}`, { release: { name, rulesetName: ruleset.name } });
  } catch (error) {
    if (error.status !== 404) throw error;
    await call('POST', `/projects/${project}/releases`, { name, rulesetName: ruleset.name });   // правил ещё не было
  }
  return ruleset.name;
}

async function main() {
  const raw = process.env.FIREBASE_RULES_KEY;
  if (!raw) throw new Error('нет ключа: FIREBASE_RULES_KEY (в GitHub — Settings → Secrets and variables → Actions)');
  let key;
  try { key = JSON.parse(raw); } catch (error) { throw new Error('FIREBASE_RULES_KEY — не JSON: нужен весь файл ключа целиком'); }
  if (!key.client_email || !key.private_key) throw new Error('FIREBASE_RULES_KEY — не ключ сервисного аккаунта');
  const project = projectId();
  const source = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  const ruleset = await deploy({ key, source, project });
  console.log(`опубликовано: ${ruleset} → projects/${project}/releases/cloud.firestore`);
}

if (require.main === module) main().catch(error => { console.error(`правила Firestore: ${error.message}`); process.exit(1); });

module.exports = { deploy, assertion, projectId };
