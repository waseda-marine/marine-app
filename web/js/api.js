// データの取得口と書き込み口。画面側は必ずここを通す。
//
// API_URL が空のあいだは「仮データ」で動く（ブラウザの中だけで読み書きし、再読み込みで元に戻る）。
// Apps Script をデプロイしたら、そのURL（https://script.google.com/macros/s/…/exec）をここに入れる。
// このURLは公開されても問題ない（パスワードがないとデータは返らない）。
const API_URL = 'https://script.google.com/macros/s/AKfycbyLq2DphX4noF_ck622KVMM0zfLN1O8DQhiPVlq76JhJHQN8qTdgneMMdvhx5v1a7Sd/exec';

const TOKEN_KEY = 'marine-token';
const ROLE_KEY = 'marine-role';

let cachedData = null;
let cachedAt = 0;

function isSampleMode() {
  return !API_URL;
}

function isLoggedIn() {
  return isSampleMode() || Boolean(localStorage.getItem(TOKEN_KEY));
}

// 今の権限（'一般' または '幹部'）
function currentRole() {
  if (isSampleMode()) return document.getElementById('role').value;
  return localStorage.getItem(ROLE_KEY) || '一般';
}

function logout() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(ROLE_KEY);
  localStorage.removeItem(DATA_KEY);
  cachedData = null;
}

class ApiError extends Error {}

// 通信中は画面の上に細い帯を出す（押せたのか待っているのか分かるように）
let callsInFlight = 0;
function setBusy(diff) {
  callsInFlight += diff;
  document.body.classList.toggle('busy', callsInFlight > 0);
}

async function callApi(action, params = {}) {
  setBusy(1);
  try {
    return await callApiOnce(action, params);
  } finally {
    setBusy(-1);
  }
}

async function callApiOnce(action, params) {
  let response;
  try {
    response = await fetch(API_URL, {
      method: 'POST',
      // text/plain にすると、ブラウザの事前確認（CORS）なしで Apps Script に届く
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token: localStorage.getItem(TOKEN_KEY), ...params }),
    });
  } catch {
    throw new ApiError('通信できませんでした。電波のよいところで、もう一度試してください。');
  }
  const json = await response.json().catch(() => ({ ok: false, error: 'サーバーの返事を読めませんでした。' }));
  if (!json.ok) {
    if (json.error === 'unauthorized') {
      logout();
      throw new ApiError('ログインし直してください（パスワードが変わった可能性があります）。');
    }
    throw new ApiError(json.error);
  }
  return json;
}

async function login(passcode) {
  if (isSampleMode()) return;
  const result = await callApi('login', { passcode });
  localStorage.removeItem(DATA_KEY);
  cachedData = null;
  localStorage.setItem(TOKEN_KEY, result.token);
  localStorage.setItem(ROLE_KEY, result.role);
}

// ---- 全データ ----
// 速く開くために、最後に読んだデータを端末に保存しておき、まずそれで画面を出す。
// 30秒より古ければ、裏で最新を読み、変わっていたら onFreshData を呼ぶ（app.js が画面を描き直す）。
// 書き込んだときは、サーバーが返事に最新の全データを入れてくるので、読み直しはいらない。
const DATA_KEY = 'marine-data';
const FRESH_MS = 30 * 1000;
let refreshing = null;
let onFreshData = () => {};

function restoreData() {
  if (cachedData) return;
  try {
    const saved = JSON.parse(localStorage.getItem(DATA_KEY) || 'null');
    if (saved && saved.role === localStorage.getItem(ROLE_KEY)) {
      cachedData = saved.data;
      cachedAt = saved.at;
    }
  } catch {
    localStorage.removeItem(DATA_KEY);
  }
}

function storeData(data, role) {
  if (role) localStorage.setItem(ROLE_KEY, role);
  cachedData = data;
  cachedAt = Date.now();
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify({ role: currentRole(), at: cachedAt, data }));
  } catch {
    // 端末の保存場所が足りないときは、保存せずに続ける
  }
}

async function fetchAll() {
  const result = await callApi('getAll');
  const changed = JSON.stringify(result.data) !== JSON.stringify(cachedData);
  storeData(result.data, result.role);
  return changed;
}

async function loadData({ force = false } = {}) {
  if (isSampleMode()) return sampleView();
  restoreData();
  if (force || !cachedData) {
    await fetchAll();
    return cachedData;
  }
  if (Date.now() - cachedAt > FRESH_MS && !refreshing) {
    refreshing = fetchAll()
      .then(changed => { if (changed) onFreshData(); })
      // 電波が悪いときなどは、保存してあるデータのまま。ログインが切れたときはログイン画面にする
      .catch(() => { if (!isLoggedIn()) onFreshData(); })
      .finally(() => { refreshing = null; });
  }
  return cachedData;
}

// ---- 書き込み。どれも { warning } を返す（ログブックを直せなかったときなどの注意） ----

function afterWrite(result) {
  if (result && result.data) storeData(result.data);
  else cachedData = null;
  return result;
}

async function saveRecord(sheet, record) {
  if (isSampleMode()) return sampleSave(sheet, record);
  return afterWrite(await callApi('save', { sheet, record }));
}

async function removeRecord(sheet, id) {
  if (isSampleMode()) return sampleRemove(sheet, id);
  return afterWrite(await callApi('remove', { sheet, id }));
}

async function answerAttendance(record) {
  if (isSampleMode()) return sampleAnswer(record);
  return afterWrite(await callApi('answer', { record }));
}

async function uploadPhoto(file) {
  if (isSampleMode()) return { url: '' };
  return callApi('uploadPhoto', { file });
}

// 資料のファイルをDriveに保存し、{ url, type（PDF・写真など） } を返す。place は 'docs' か 'handover'
async function uploadFile(file, place) {
  if (isSampleMode()) {
    if (place === 'handover' && currentRole() !== '幹部') throw new ApiError('幹部だけが追加できます。');
    return { url: 'https://drive.google.com/', type: fileTypeOf(file.mimeType) };
  }
  return callApi('uploadFile', { file, place });
}

// 仮データ用。サーバーの決め方（Drive.js の fileTypeOf）と同じ
function fileTypeOf(mimeType) {
  if (mimeType === 'application/pdf') return 'PDF';
  if (/^image\//.test(mimeType)) return '写真';
  if (/word|document/.test(mimeType)) return 'ドキュメント';
  if (/sheet|excel/.test(mimeType)) return 'シート';
  if (/presentation|powerpoint/.test(mimeType)) return 'スライド';
  return 'その他';
}

// ---- 仮データでの動き（サーバーと同じ決まりをまねる） ----

const sampleStore = JSON.parse(JSON.stringify({ ...SAMPLE_DATA, ...SAMPLE_OFFICER_DATA }));
const OFFICER_ONLY = ['お知らせ', '引継ぎフォルダ', '引継ぎ資料', '備品の削除した選択肢'];

function sampleView() {
  if (currentRole() === '幹部') return sampleStore;
  const { 引継ぎフォルダ, 引継ぎ資料, ...rest } = sampleStore;
  return rest;
}

function sampleCheck(sheet) {
  if (OFFICER_ONLY.includes(sheet) && currentRole() !== '幹部') throw new ApiError('幹部だけが編集できます。');
  if (!sampleStore[sheet]) throw new ApiError('知らないシートです: ' + sheet);
}

function sampleSave(sheet, record) {
  sampleCheck(sheet);
  const rows = sampleStore[sheet];
  const old = record.ID ? rows.find(r => r.ID === record.ID) : null;
  if (record.ID && !old) throw new ApiError('対象の行が見つかりません。');
  const row = { ...(old || {}), ...record };
  const today = toYmd(new Date());
  const now = `${today} ${new Date().toTimeString().slice(0, 5)}`;
  if (!old) row.ID = 'X' + Date.now().toString(36);
  if (sheet === '整備') {
    row.更新日 = today;
    row.状態 ||= 'Do';
    if (!old && !row.発見日) row.発見日 = today;
    row.完了日 = row.状態 === 'Done' ? (old && old.状態 === 'Done' && row.完了日 ? row.完了日 : today) : '';
  }
  if (['メンバー', '艇', 'セール'].includes(sheet)) row.更新日 = today;
  if (sheet === '備品の削除した選択肢' && !old) row.削除日 = today;
  if (sheet === '練習ログ' || sheet === 'お知らせ') {
    if (old) row.更新日時 = now;
    else row[sheet === '練習ログ' ? '記録日時' : '投稿日時'] = now;
  }
  if (old) Object.assign(old, row);
  else rows.push(row);
  return { record: row, warning: null };
}

function sampleRemove(sheet, id) {
  sampleCheck(sheet);
  const rows = sampleStore[sheet];
  const index = rows.findIndex(r => r.ID === id);
  if (index < 0) throw new ApiError('対象の行が見つかりません。');
  const children = { 資料フォルダ: '資料', 引継ぎフォルダ: '引継ぎ資料' }[sheet];
  if (children && (rows.some(f => f.親フォルダID === id) || sampleStore[children].some(d => d.フォルダID === id))) {
    throw new ApiError('中にフォルダやファイルがあるフォルダは削除できません。');
  }
  rows.splice(index, 1);
  return { warning: null };
}

function sampleAnswer(record) {
  const rows = sampleStore.出欠;
  const existing = rows.find(a => a.予定ID === record.予定ID && a.名前 === record.名前);
  const row = { ...(existing || { ID: 'X' + Date.now().toString(36), 予定ID: record.予定ID, 名前: record.名前 }),
    回答: record.回答 || '', メモ: record.メモ || '', 更新日時: toYmd(new Date()) };
  if (existing) Object.assign(existing, row);
  else rows.push(row);
  return { record: row, warning: null };
}
