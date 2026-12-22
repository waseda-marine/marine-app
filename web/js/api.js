// データの取得口と書き込み口。画面側は必ずここを通す。
//
// API_URL が空のあいだは「仮データ」で動く（ブラウザの中だけで読み書きし、再読み込みで元に戻る）。
// Apps Script をデプロイしたら、そのURL（https://script.google.com/macros/s/…/exec）をここに入れる。
// このURLは公開されても問題ない（パスコードがないとデータは返らない）。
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
  cachedData = null;
}

class ApiError extends Error {}

async function callApi(action, params = {}) {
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
      throw new ApiError('ログインし直してください（パスコードが変わった可能性があります）。');
    }
    throw new ApiError(json.error);
  }
  return json;
}

async function login(passcode) {
  if (isSampleMode()) return;
  const result = await callApi('login', { passcode });
  localStorage.setItem(TOKEN_KEY, result.token);
  localStorage.setItem(ROLE_KEY, result.role);
}

// 全データ。1分以内に読んだものがあればそれを使う。書き込んだあとは読み直す
async function loadData({ force = false } = {}) {
  if (isSampleMode()) return sampleView();
  if (!force && cachedData && Date.now() - cachedAt < 60 * 1000) return cachedData;
  const result = await callApi('getAll');
  localStorage.setItem(ROLE_KEY, result.role);
  cachedData = result.data;
  cachedAt = Date.now();
  return cachedData;
}

// ---- 書き込み。どれも { warning } を返す（ログブックを直せなかったときなどの注意） ----

async function saveRecord(sheet, record) {
  const result = isSampleMode() ? sampleSave(sheet, record) : await callApi('save', { sheet, record });
  cachedData = null;
  return result;
}

async function removeRecord(sheet, id) {
  const result = isSampleMode() ? sampleRemove(sheet, id) : await callApi('remove', { sheet, id });
  cachedData = null;
  return result;
}

async function answerAttendance(record) {
  const result = isSampleMode() ? sampleAnswer(record) : await callApi('answer', { record });
  cachedData = null;
  return result;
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
const OFFICER_ONLY = ['お知らせ', '引継ぎフォルダ', '引継ぎ資料'];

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
