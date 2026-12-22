// Driveまわり: 練習動画の日付フォルダ、備品の写真、資料のファイル

// 予定の日付の動画フォルダを用意する（「練習動画2026」の中の「12.15」）。すでにあれば何もしない
function ensureVideoFolder(ymd, category) {
  if (VIDEO_CATEGORIES.indexOf(category) < 0) return null;
  const m = String(ymd).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  if (readSheet('動画フォルダ').some(v => v.日付 === ymd)) return null;

  const rootId = prop('VIDEO_ROOT_FOLDER_ID');
  if (!rootId) return '動画フォルダの置き場所（VIDEO_ROOT_FOLDER_ID）が設定されていません。';
  const yearFolder = findOrCreateFolder(DriveApp.getFolderById(rootId), '練習動画' + m[1]);
  const dayFolder = findOrCreateFolder(yearFolder, m[2] + '.' + m[3]);
  shareByLink(dayFolder);

  const def = SHEETS['動画フォルダ'];
  const sheet = sheetFor('動画フォルダ');
  writeRow(sheet, headerOf(sheet), def, sheet.getLastRow() + 1,
    { ID: newId(def.prefix), 日付: ymd, フォルダURL: dayFolder.getUrl() });
  return null;
}

function findOrCreateFolder(parent, name) {
  const found = parent.getFoldersByName(name);
  return found.hasNext() ? found.next() : parent.createFolder(name);
}

// 毎日早朝に動かす処理。シートに直接書かれた予定にも動画フォルダを用意する
function dailyJob() {
  withLock(() => {
    readSheet('予定').forEach(event => {
      const warning = safely(() => ensureVideoFolder(event.日付, event.カテゴリ), '動画フォルダを作れませんでした');
      if (warning) console.warn(event.日付 + ': ' + warning);
    });
  });
  clearDataCache();
}

// 備品の写真を「マリン備品写真」フォルダに保存して、URLを返す
function uploadPhoto(file) {
  const folderId = prop('PHOTO_FOLDER_ID');
  if (!folderId) throw new Error('写真の保存先（PHOTO_FOLDER_ID）が設定されていません。');
  if (!/^image\//.test(String(file.mimeType || ''))) throw new Error('写真（画像）だけを送れます。');
  const bytes = Utilities.base64Decode(String(file.base64 || ''));
  if (bytes.length > 10 * 1024 * 1024) throw new Error('写真が大きすぎます（10MBまで）。');
  const name = String(file.name || '写真').replace(/[\\/:*?"<>|]/g, '_').slice(0, 100);
  const saved = DriveApp.getFolderById(folderId)
    .createFile(Utilities.newBlob(bytes, file.mimeType, formatNow('yyyyMMdd-HHmmss') + '_' + name));
  shareByLink(saved);
  return { ok: true, url: saved.getUrl() };
}

// 資料のファイルをDriveに保存して、URLと種類を返す。
// 資料は「資料」フォルダ、引継ぎは「引継ぎ資料」フォルダ（幹部だけ）。フォルダがなければマイドライブに作る。
// 別の場所を使うときは、スクリプトプロパティ DOCS_FOLDER_ID / HANDOVER_FOLDER_ID にフォルダのIDを入れる
const UPLOAD_PLACES = {
  docs: { key: 'DOCS_FOLDER_ID', folder: '資料' },
  handover: { key: 'HANDOVER_FOLDER_ID', folder: '引継ぎ資料', officer: true },
};

function uploadFile(file, place, role) {
  const target = UPLOAD_PLACES[place];
  if (!target) throw new Error('保存先が正しくありません。');
  if (target.officer && role !== '幹部') throw new Error('幹部だけが追加できます。');
  const bytes = Utilities.base64Decode(String(file.base64 || ''));
  if (!bytes.length) throw new Error('ファイルが空です。');
  if (bytes.length > 20 * 1024 * 1024) throw new Error('ファイルが大きすぎます（20MBまで）。');
  const mimeType = String(file.mimeType || 'application/octet-stream');
  const name = String(file.name || 'ファイル').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
  const folder = withLock(() => uploadFolder(target));
  const saved = folder.createFile(Utilities.newBlob(bytes, mimeType, name));
  // 資料はアプリから開けるよう「リンクを知っている全員が閲覧可」にする。引継ぎ（幹部専用）はしない
  if (!target.officer) shareByLink(saved);
  return { ok: true, url: saved.getUrl(), type: fileTypeOf(mimeType) };
}

function uploadFolder(target) {
  const id = prop(target.key);
  if (id) return DriveApp.getFolderById(id);
  const folder = findOrCreateFolder(DriveApp.getRootFolder(), target.folder);
  PropertiesService.getScriptProperties().setProperty(target.key, folder.getId());
  return folder;
}

// 画面側（api.js の fileTypeOf）と同じ決め方
function fileTypeOf(mimeType) {
  if (mimeType === 'application/pdf') return 'PDF';
  if (/^image\//.test(mimeType)) return '写真';
  if (/word|document/.test(mimeType)) return 'ドキュメント';
  if (/sheet|excel/.test(mimeType)) return 'シート';
  if (/presentation|powerpoint/.test(mimeType)) return 'スライド';
  return 'その他';
}

// ---- 共有設定 ----
// アプリから開くDriveのファイル・フォルダは「リンクを知っている全員が閲覧可」にする。
// そうしないと、部のアカウントで共有されていない人は「権限が必要です」になる。
// 引継ぎ（幹部専用）のファイルにはこれを使わない。

function shareByLink(item) {
  try {
    if (item.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) {
      item.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    }
    return true;
  } catch (error) {
    console.warn('共有設定を変えられませんでした: ' + item.getName() + '（' + error.message + '）');
    return false;
  }
}

// Driveのアドレスから、ファイルかフォルダを取り出す。Drive以外のアドレスなら null
function driveItemFromUrl(url) {
  const m = String(url || '').match(/\/(?:d|folders)\/([\w-]{20,})/) || String(url || '').match(/[?&]id=([\w-]{20,})/);
  if (!m) return null;
  try { return DriveApp.getFileById(m[1]); } catch (e) { /* フォルダかもしれない */ }
  try { return DriveApp.getFolderById(m[1]); } catch (e) { return null; }
}

// すでに登録されているファイル・フォルダの共有設定を一度に直す（Apps Script のエディタで1回実行する）。
// 対象: 資料、備品と整備の写真、練習動画の日付フォルダ。引継ぎ資料は対象にしない
function fixSharing() {
  const targets = [];
  readSheet('資料').forEach(r => targets.push(['資料', r.タイトル, r.URL]));
  readSheet('備品').forEach(r => r.写真URL && targets.push(['備品の写真', r.品名, r.写真URL]));
  readSheet('整備').forEach(r => r.写真URL && targets.push(['整備の写真', r.項目, r.写真URL]));
  readSheet('動画フォルダ').forEach(r => targets.push(['動画フォルダ', r.日付, r.フォルダURL]));
  let changed = 0;
  const failed = [];
  targets.forEach(([kind, name, url]) => {
    const item = driveItemFromUrl(url);
    if (!item) return; // Drive以外のリンクや、開けないもの
    if (shareByLink(item)) changed++;
    else failed.push(kind + '「' + name + '」');
  });
  console.log('共有設定を確認・変更しました: ' + changed + '件');
  if (failed.length) console.log('★変えられなかったもの（持ち主が別のアカウントなど。Driveで持ち主が共有設定を変えてください）:\n' + failed.join('\n'));
}
