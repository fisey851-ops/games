/**
 * Low-Poly Highway 3D: accounts + leaderboard on Google (Google Sheets + Apps Script).
 * Paste this whole file into Extensions -> Apps Script of your Google Sheet and deploy it as a Web app
 * (see backend/GOOGLE-SETUP.md). The game talks to it through the Web app URL in js/config.js.
 *
 * Security model
 *  * The sheet itself is private to you. Players never get access to it; they only call the 5 functions below.
 *  * A login code is generated here (16 symbols, ~80 bits of randomness) and only its SHA-256 hash is stored.
 *  * The leaderboard only returns nickname, value and car, never codes or hashes.
 *  * Columns match the old Supabase "players" table, so a CSV export from Supabase can be pasted straight in.
 */

const SHEET = 'players';
const HEAD = ['id', 'nick', 'nick_key', 'code_hash', 'data', 'best_score', 'best_score_car', 'best_coins', 'best_coins_car', 'runs', 'created_at', 'last_seen'];
const C = {}; HEAD.forEach((h, i) => { C[h] = i; });
const CARS = ['car', 'taxi', 'pickup', 'sports', 'police'];
const NICK_RE = /^[A-Za-z0-9_. -]{3,16}$/;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // 32 symbols, no 0/O/1/I

// ---------------- web entry points ----------------
function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out({ ok: false, error: 'invalid' }); }
  return out(dispatch(String(body.fn || ''), body.args || {}));
}
function doGet(e) {   // quick check in a browser: <web app url>?fn=leaderboard
  const p = (e && e.parameter) || {};
  if (!p.fn) return out({ ok: true, service: 'Low-Poly Highway 3D', time: new Date().toISOString() });
  if (p.fn !== 'leaderboard') return out({ ok: false, error: 'invalid' });
  return out(dispatch('leaderboard', { p_kind: p.kind || 'score', p_limit: Number(p.limit) || 50 }));
}
function out(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function dispatch(fn, a) {
  try {
    switch (fn) {
      case 'create_account': return locked(() => createAccount(a.p_nick));
      case 'login': return login(a.p_code);
      case 'save_profile': return locked(() => saveProfile(a.p_code, a.p_data));
      case 'submit_run': return locked(() => submitRun(a.p_code, a.p_score, a.p_coins, a.p_car, a.p_secs));
      case 'leaderboard': return leaderboard(a.p_kind, a.p_limit);
      default: return { ok: false, error: 'invalid' };
    }
  } catch (err) {
    console.error(fn + ': ' + (err && err.stack || err));
    return { ok: false, error: 'server' };
  }
}
function locked(f) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'busy' };
  try { return f(); } finally { lock.releaseLock(); }
}

// ---------------- sheet helpers ----------------
function sheet() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
    // keep nicknames, hashes, JSON and car names as plain text so Sheets never turns them into numbers or dates
    ['nick', 'nick_key', 'code_hash', 'data', 'best_score_car', 'best_coins_car', 'created_at', 'last_seen'].forEach(h => sh.getRange(2, C[h] + 1, sh.getMaxRows() - 1, 1).setNumberFormat('@'));
  }
  return sh;
}
function rows(sh) { const n = sh.getLastRow() - 1; return n > 0 ? sh.getRange(2, 1, n, HEAD.length).getValues() : []; }
function findRow(sh, col, value) {        // -> sheet row number (2..) or 0
  if (!value || sh.getLastRow() < 2) return 0;
  const hit = sh.getRange(2, C[col] + 1, sh.getLastRow() - 1, 1).createTextFinder(String(value)).matchEntireCell(true).matchCase(true).findNext();
  return hit ? hit.getRow() : 0;
}
function hex(bytes) { return bytes.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join(''); }
function normCode(code) { return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function hashCode(code) { return hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, normCode(code), Utilities.Charset.UTF_8)); }
function now() { return new Date().toISOString(); }
function num(v) { const n = Number(v); return isFinite(n) ? n : 0; }
function bustBoard() { CacheService.getScriptCache().removeAll(['lb_score', 'lb_coins']); }

// ---------------- API ----------------
// create_account(nick) -> {ok, nick, code} | {ok:false, error:'invalid'|'taken'}
function createAccount(nick) {
  const n = String(nick == null ? '' : nick).trim();
  if (!NICK_RE.test(n) || /  /.test(n)) return { ok: false, error: 'invalid' };
  const sh = sheet();
  if (findRow(sh, 'nick_key', n.toLowerCase())) return { ok: false, error: 'taken' };
  const seed = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random());
  let raw = '';
  for (let i = 0; i < 16; i++) raw += ALPHABET[((seed[i] + 256) % 256) % 32];     // 256 % 32 = 0, so no bias
  const code = raw.match(/.{4}/g).join('-');
  const id = sh.getLastRow();                                                       // header is row 1, so this is the next id
  const row = HEAD.map(() => '');
  row[C.id] = id; row[C.nick] = n; row[C.nick_key] = n.toLowerCase(); row[C.code_hash] = hashCode(raw);
  row[C.best_score] = 0; row[C.best_coins] = 0; row[C.runs] = 0; row[C.created_at] = now(); row[C.last_seen] = now();
  sh.appendRow(row);
  return { ok: true, nick: n, code: code };
}

// login(code) -> {ok, nick, data, best_score, best_coins} | {ok:false, error:'badcode'}
function login(code) {
  const sh = sheet(), r = findRow(sh, 'code_hash', hashCode(code));
  if (!r) return { ok: false, error: 'badcode' };
  const v = sh.getRange(r, 1, 1, HEAD.length).getValues()[0];
  sh.getRange(r, C.last_seen + 1).setValue(now());
  let data = null; try { data = v[C.data] ? JSON.parse(v[C.data]) : null; } catch (err) { data = null; }
  return { ok: true, nick: String(v[C.nick]), data: data, best_score: num(v[C.best_score]), best_coins: num(v[C.best_coins]) };
}

// save_profile(code, data): cloud save of coins / cars / colours
function saveProfile(code, data) {
  if (data == null) return { ok: false, error: 'invalid' };
  const s = JSON.stringify(data);
  if (s.length > 4000) return { ok: false, error: 'invalid' };
  const sh = sheet(), r = findRow(sh, 'code_hash', hashCode(code));
  if (!r) return { ok: false, error: 'badcode' };
  sh.getRange(r, C.data + 1).setValue(s);
  sh.getRange(r, C.last_seen + 1).setValue(now());
  return { ok: true };
}

// submit_run(code, score, coins, car, seconds): keeps personal bests, returns ranks.
// The checks are only plausibility limits (the game runs in the browser, so a determined cheater can't be fully stopped).
function submitRun(code, score, coins, car, secs) {
  const sh = sheet(), r = findRow(sh, 'code_hash', hashCode(code));
  if (!r) return { ok: false, error: 'badcode' };
  score = Number(score); coins = Number(coins); secs = Number(secs);
  if (CARS.indexOf(car) < 0 || ![score, coins, secs].every(x => isFinite(x) && Math.floor(x) === x)
      || score < 0 || coins < 0 || secs < 1 || secs > 7200 || score > secs * 60 + 300 || coins > secs * 3 + 10) return { ok: false, error: 'implausible' };
  const v = sh.getRange(r, 1, 1, HEAD.length).getValues()[0];
  const ns = score > num(v[C.best_score]), nc = coins > num(v[C.best_coins]);
  if (ns) { v[C.best_score] = score; v[C.best_score_car] = car; }
  if (nc) { v[C.best_coins] = coins; v[C.best_coins_car] = car; }
  v[C.runs] = num(v[C.runs]) + 1; v[C.last_seen] = now();
  sh.getRange(r, 1, 1, HEAD.length).setValues([v]);
  if (ns || nc) bustBoard();
  const all = rows(sh), bs = num(v[C.best_score]), bc = num(v[C.best_coins]);
  let rs = 1, rc = 1; all.forEach(x => { if (num(x[C.best_score]) > bs) rs++; if (num(x[C.best_coins]) > bc) rc++; });
  return { ok: true, new_score: ns, new_coins: nc, best_score: bs, best_coins: bc, rank_score: rs, rank_coins: rc };
}

// leaderboard(kind, limit) -> {ok, rows:[{rank, nick, value, car}]}   kind: 'score' | 'coins'
function leaderboard(kind, limit) {
  const coins = kind === 'coins', lim = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const cache = CacheService.getScriptCache(), key = coins ? 'lb_coins' : 'lb_score';
  const hit = cache.get(key);
  let list = hit ? JSON.parse(hit) : null;
  if (!list) {
    const vc = coins ? C.best_coins : C.best_score, cc = coins ? C.best_coins_car : C.best_score_car, t = x => new Date(x[C.created_at]).getTime() || 0;
    list = rows(sheet()).filter(x => num(x[vc]) > 0).sort((a, b) => num(b[vc]) - num(a[vc]) || t(a) - t(b)).slice(0, 100)
      .map((x, i) => ({ rank: i + 1, nick: String(x[C.nick]), value: num(x[vc]), car: String(x[cc] || '') }));
    cache.put(key, JSON.stringify(list), 30);                                      // 30 s cache keeps the sheet fast with many players
  }
  return { ok: true, rows: list.slice(0, lim) };
}

// Run this once from the editor (select "setup" and press Run) to create the sheet and grant permissions.
function setup() { sheet(); Logger.log('Sheet "' + SHEET + '" is ready.'); }
