// 準備用の関数。Apps Script のエディタで関数を選んで「実行」する。
// 手順は docs/setup.md を見ること。

// データ用・幹部専用のスプレッドシートとシートを作る。
// 何度実行しても、今あるデータは消さない（足りないシート・列・初期データだけを足す）
function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN_SECRET')) {
    props.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());
  }

  const main = openOrCreateBook('SPREADSHEET_ID', '早稲田マリン アプリデータ');
  const officer = openOrCreateBook('OFFICER_SPREADSHEET_ID', '早稲田マリン 幹部専用データ');

  Object.keys(SHEETS).forEach(name => {
    const def = SHEETS[name];
    const sheet = prepareSheet(def.officer ? officer : main, name, def);
    if (sheet.getLastRow() <= 1 && INITIAL_ROWS[name]) {
      const header = headerOf(sheet);
      INITIAL_ROWS[name]().forEach((row, i) => {
        if (def.prefix) row.ID = def.prefix + String(i + 1).padStart(3, '0');
        writeRow(sheet, header, def, i + 2, row);
      });
    }
  });
  [main, officer].forEach(removeDefaultSheet);

  console.log('データ用: ' + main.getUrl());
  console.log('幹部専用: ' + officer.getUrl());
}

// 自動処理を登録する。1回だけ実行すればよい（もう一度実行しても重複しない）
// ・毎日5時: 動画フォルダの補充
// ・スプレッドシートを直接編集したとき: アプリのキャッシュを捨てる（すぐアプリに反映されるように）
function installTriggers() {
  ScriptApp.getProjectTriggers()
    .filter(t => ['dailyJob', 'clearDataCache'].indexOf(t.getHandlerFunction()) >= 0)
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyJob').timeBased().everyDays(1).atHour(5).inTimezone(TIME_ZONE).create();
  ['SPREADSHEET_ID', 'OFFICER_SPREADSHEET_ID'].forEach(key => {
    if (!prop(key)) return;
    ScriptApp.newTrigger('clearDataCache').forSpreadsheet(prop(key)).onEdit().create();
    ScriptApp.newTrigger('clearDataCache').forSpreadsheet(prop(key)).onChange().create();
  });
  console.log('毎日5時の自動処理と、シートを直接編集したときの処理を登録しました。');
}

// 設定の確認。パスコードそのものは表示しない
function checkSettings() {
  ['GENERAL_PASSCODE', 'OFFICER_PASSCODE', 'TOKEN_SECRET', 'SPREADSHEET_ID', 'OFFICER_SPREADSHEET_ID',
    'LOGBOOK_DOC_ID', 'VIDEO_ROOT_FOLDER_ID', 'PHOTO_FOLDER_ID'].forEach(key => {
    console.log(key + ': ' + (prop(key) ? '設定済み' : '★未設定'));
  });
  if (prop('GENERAL_PASSCODE') && prop('GENERAL_PASSCODE') === prop('OFFICER_PASSCODE')) {
    console.log('★一般用と幹部用のパスコードが同じです。別のものにしてください。');
  }
  safely(() => console.log('ログブック: ' + DocumentApp.openById(prop('LOGBOOK_DOC_ID')).getName()), 'ログブックを開けません');
  safely(() => console.log('動画の置き場所: ' + DriveApp.getFolderById(prop('VIDEO_ROOT_FOLDER_ID')).getName()), '動画の置き場所を開けません');
  safely(() => console.log('写真の保存先: ' + DriveApp.getFolderById(prop('PHOTO_FOLDER_ID')).getName()), '写真の保存先を開けません');
  console.log('資料の保存先: ' + (prop('DOCS_FOLDER_ID') ? '設定済み' : '最初のアップロードでマイドライブに「資料」フォルダを作ります'));
}

function openOrCreateBook(key, title) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(key);
  if (id) return SpreadsheetApp.openById(id);
  const book = SpreadsheetApp.create(title);
  props.setProperty(key, book.getId());
  return book;
}

// シートがなければ作り、1行目に足りない列名を右端に足す。書式もそろえる
function prepareSheet(book, name, def) {
  const sheet = book.getSheetByName(name) || book.insertSheet(name);
  const lastCol = sheet.getLastColumn();
  const existing = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim()) : [];
  const missing = def.cols.filter(c => existing.indexOf(c) < 0);
  if (missing.length) sheet.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);

  const header = headerOf(sheet);
  sheet.getRange(1, 1, 1, header.length).setFontWeight('bold').setBackground('#e8eef4');
  sheet.setFrozenRows(1);
  // 文字の列は「書式なしテキスト」にする（日付や番号が勝手に変換されないように）
  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  header.forEach((h, i) => {
    if (!isNum(def, h) && !isBool(def, h)) sheet.getRange(2, i + 1, rows, 1).setNumberFormat('@');
  });
  return sheet;
}

function removeDefaultSheet(book) {
  ['シート1', 'Sheet1'].forEach(name => {
    const sheet = book.getSheetByName(name);
    if (sheet && book.getSheets().length > 1 && sheet.getLastRow() === 0) book.deleteSheet(sheet);
  });
}

// 最初に入れておくデータ（シートが空のときだけ入る）
const INITIAL_ROWS = {
  '期': () => [
    { 期: '61期', 現役終了年: 2027 },
    { 期: '62期', 現役終了年: 2028 },
  ],
  // マリン配艇 ver.2 より
  '艇': () => [
    ['1110', 'ヨット', true], ['1051', 'ヨット', true], ['1152', 'ヨット', true],
    ['1022', 'ヨット', false], ['1131', 'ヨット', false], ['1137', 'ヨット', false],
    ['1138', 'ヨット', false], ['1140', 'ヨット', false], ['1311', 'シーラーク', false],
    ['97', 'シード', false], ['129', 'シードスポーツ', false], ['うみなり', 'モーターボート', true],
  ].map(([name, type, managed]) => ({ 艇名: name, 種別: type, 船管理: managed, 配艇: true })),
  'セール': () => {
    const rows = [];
    ['1110', '1051', '1152'].forEach(boat => ['練習用', '試合用'].forEach(use =>
      ['メイン', 'ジブ', 'スピン'].forEach(kind => rows.push({ 艇: boat, 用途: use, 種類: kind }))));
    return rows;
  },
  '資料フォルダ': () => ['総会', '練習時のルール', '運営体制', '座学', '認定チェックリスト', '大会結果', '大会情報']
    .map((name, i) => ({ フォルダ名: name, 親フォルダID: '', 並び順: i + 1 })),
};
