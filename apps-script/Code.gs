/**
 * 十牛圖編輯協作台 — 後端存取控制
 *
 * 用法：把這段貼到你現有的 Apps Script 專案最上方，
 * 然後把你「原本的」doGet / doPost 各改名為 doGet_ / doPost_（結尾加底線）。
 * 底線結尾的函式不會被 Apps Script 當成網頁進入點，只會被下面的守衛呼叫。
 * 你原本的儲存邏輯完全不用動。
 *
 * 部署設定（重要）：
 *   執行身分 Execute as      : 我 (Me)
 *   具有存取權的使用者 Access : 任何人 (Anyone)
 *   —— 保持 Anyone，驗證改由下面的 token 負責。
 *   改成「僅限 Google 帳號」會讓瀏覽器 fetch 被導向登入頁而觸發 CORS 失敗，
 *   這就是原本程式碼要寫 redirect:'follow' 的原因。
 *
 * token 不寫在程式碼裡：指令碼屬性 TENOX_TOKEN 只存「sha256:雜湊」，
 *   不存 token 本身（2026-12-29 起）。存的不是這個格式就一律拒絕。
 */

var TOKEN_PROP = 'TENOX_TOKEN';

function sha256hex_(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  return b.map(function (x) { return ('0' + ((x + 256) % 256).toString(16)).slice(-2); }).join('');
}

/** 常數時間比對，避免以回應時間逐字元試探 */
function tokenOk_(given) {
  var want = PropertiesService.getScriptProperties().getProperty(TOKEN_PROP);
  if (!want) return false;              // 未設定 token 一律拒絕，不要退回放行
  if (want.indexOf('sha256:') !== 0) return false;   // 只認雜湊；舊的明文 token 一律不放行
  if (typeof given !== 'string' || !given) return false;
  var h = 'sha256:' + sha256hex_(given);
  if (h.length !== want.length) return false;
  var diff = 0;
  for (var i = 0; i < want.length; i++) {
    diff |= h.charCodeAt(i) ^ want.charCodeAt(i);
  }
  return diff === 0;
}

function deny_() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: false, error: 'unauthorized' }))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * GET 一律拒絕。
 * 讀取改走 POST，token 放在請求主體裡，才不會被寫進 Google 的存取紀錄、
 * 瀏覽器歷史、或是 Referer 標頭。
 */
function doGet(e) {
  return deny_();
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return deny_();
  }

  if (!body || typeof body !== 'object' || !tokenOk_(body.token)) return deny_();

  // 不要把 token 往下傳給你原本的處理函式
  delete body.token;
  e.postData.contents = JSON.stringify(body);
  e.parameter = e.parameter || {};
  e.parameter.action = body.action;

  // 讀取（list）本來就是 doGet_ 的工作。前端改走 POST 之後要在這裡轉接，
  // 否則會掉進只認得 set／del 的 doPost_，回 bad request。
  if (body.action === 'list') return doGet_(e);

  return doPost_(e);
}

/** 十牛圖修行指南　編輯協作台　後端
 *  資料存在同一份試算表的「裁示」分頁。只存 id／判定／註記／決定者／時間，
 *  以及架構審核的「新章標題 t」「搬到第幾冊 mv」（2026-12-31 加；之前這兩項只存在本機）。不存內文。 */
const SHEET = '裁示';
const HEAD = ['id', 'v', 'note', 'who', 'at', 't', 'mv'];

function sheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) { sh = ss.insertSheet(SHEET); sh.appendRow(HEAD); }
  if (sh.getLastRow() === 0) sh.appendRow(HEAD);
  // 舊表頭只有 5 欄：補上新欄名，既有資料不動
  else if (sh.getLastColumn() < HEAD.length) sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]);
  return sh;
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** 文字一律當文字存：開頭是 = + - @ 的會被試算表當成公式，前面補一個 ' 讓它保持原字 */
function txt_(x) {
  x = String(x == null ? '' : x);
  return /^[=+\-@]/.test(x) ? "'" + x : x;
}
/** 讀回時把上面補的 ' 拿掉（試算表有時會把 ' 當成字的一部分存起來） */
function untxt_(x) {
  x = String(x == null ? '' : x);
  return /^'[=+\-@]/.test(x) ? x.slice(1) : x;
}
/** 時間轉成毫秒：試算表可能把 ISO 字串自動變成日期，兩種都要認 */
function ms_(a) {
  if (a instanceof Date) return a.getTime();
  const t = Date.parse(String(a || ''));
  return isNaN(t) ? 0 : t;
}
/** 文字欄（id／判定／註記／裁示人／新標題）設成純文字，「1/2」才不會被變成日期 */
const TEXTCOLS = [1, 2, 3, 4, 6];

function doGet_(e) {
  const sh = sheet_();
  const n = sh.getLastRow();
  const data = {};
  if (n > 1) {
    sh.getRange(2, 1, n - 1, HEAD.length).getValues().forEach(function (r) {
      if (!r[0]) return;
      data[r[0]] = { v: r[1], note: untxt_(r[2]), who: untxt_(r[3]), at: r[4], t: untxt_(r[5]), mv: Number(r[6]) || 0 };
    });
  }
  return out_({ ok: true, data: data, count: Object.keys(data).length, now: Date.now() });
}

/** 後端驗欄位：不合格式一律不寫 */
// ac＝架構審核、dz＝先決定的事、其餘（p1-20、k29、f0、g32…）是舊 212 項裁示的編號，畫面已藏起來但資料保留
const ID_RE = /^(ac([1-9]|10)-([1-9]\d?)|dz([1-9]|10)|p([1-9]|10)-\d{1,3}|[tgakf]\d{1,3})$/;
function clean_(x, max) { return String(x == null ? '' : x).replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').trim().slice(0, max); }
function check_(b) {
  if (typeof b.id !== 'string' || !ID_RE.test(b.id)) return 'bad id';
  if (b.action === 'del') return '';
  const v = String(b.v || '');
  if (/^ac/.test(b.id) && ['ok', 'bad', 'hold', 'x'].indexOf(v) < 0) return 'bad v';
  if (/^dz/.test(b.id) && !/^(yes|no|v([1-9]|10)|hold|x)$/.test(v)) return 'bad v';
  if (v.length > 200 || /^[=+\-@]/.test(v)) return 'bad v';
  if (b.at && (typeof b.at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(b.at) || !ms_(b.at))) return 'bad at';
  if (b.mv && !(Number.isInteger(Number(b.mv)) && b.mv >= 1 && b.mv <= 10)) return 'bad mv';
  if (String(b.note || '').length > 20000 || String(b.t || '').length > 200) return 'too long';
  b.who = clean_(b.who, 30);
  if (/^(ac|dz)/.test(b.id) && !b.who) return 'no name';
  return '';
}

function doPost_(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    if (!b.id || (b.action !== 'set' && b.action !== 'del'))
      return out_({ ok: false, err: 'bad request' });
    const why = check_(b);
    if (why) return out_({ ok: false, err: why });
    const now = Date.now();
    if (b.at && ms_(b.at) > now + 120000) b.at = new Date(now).toISOString();   // 未來時間改用伺服器時間
    if (b.action === 'set' && !b.at) b.at = new Date(now).toISOString();
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const sh = sheet_();
      const n = sh.getLastRow();
      const rec = [b.id, b.v || '', txt_(b.note), txt_(b.who) || '未具名', b.at,
                   txt_(b.t), Number(b.mv) || ''];
      let row = 0, oldAt = 0, oldV = '', oldWho = '', old = null;
      if (n > 1) {
        const ids = sh.getRange(2, 1, n - 1, HEAD.length).getValues();
        // 名字比對前兩邊都去掉零寬字元、前後空白（b.who 在 check_ 已清過）
        for (let i = 0; i < ids.length; i++) if (ids[i][0] === b.id) { row = i + 2; old = ids[i]; oldAt = ms_(old[4]); oldV = old[1]; oldWho = clean_(untxt_(old[3]), 30); break; }
      }
      // 擋下時把雲端現在那一筆一起回給前端：就算讀取（list）壞了，前端也知道現在是誰的裁示，再按一次就寫得進
      const cur = function () {
        return old ? { v: old[1], note: untxt_(old[2]), who: untxt_(old[3]), at: ms_(old[4]) ? new Date(ms_(old[4])).toISOString() : '',
                       t: untxt_(old[5]), mv: Number(old[6]) || 0 } : null;
      };
      if (b.action === 'del') { if (row) sh.deleteRow(row); }
      else {
        // 比雲端現有的還舊的裁示不寫（例如另一台離線時按的、晚到的請求），回 stale 讓前端重新讀取
        if (oldAt > now + 120000) oldAt = 0;   // 以前寫進去的未來時間不算數
        // 整冊通過：別人已裁示的不覆蓋
        if (b.bulk && row && oldV && oldV !== 'x') return out_({ ok: true, conflict: true, cur: cur(), now: now });
        // 別人在我看到之後改過（b.base＝我畫面上那筆的時間）：先不寫，請我看過再按
        if (row && oldAt && b.base !== undefined && oldWho !== b.who && oldAt > ms_(b.base)) return out_({ ok: true, conflict: true, cur: cur(), now: now });
        if (row && oldAt && ms_(rec[4]) && ms_(rec[4]) < oldAt) return out_({ ok: true, stale: true, cur: cur(), now: now });
        const r = row || n + 1;
        TEXTCOLS.forEach(function (c) { sh.getRange(r, c).setNumberFormat('@'); });
        sh.getRange(r, 1, 1, HEAD.length).setValues([rec]);
      }
      SpreadsheetApp.flush();   // 放鎖之前確定寫進去，下一個請求才讀得到
    } finally { lock.releaseLock(); }
    // 回傳實際存進去的時間（未來時間會被改成伺服器時間），前端拿它當「雲端確認過的時間」
    return out_({ ok: true, at: b.action === 'del' ? '' : b.at, now: Date.now() });   // 伺服器時間，前端拿來校正時鐘
  } catch (err) {
    return out_({ ok: false, err: String(err) });
  }
}
