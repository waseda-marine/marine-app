// シートの読み書き。列は1行目の列名で探すので、列の並べ替えや追加をしても動く。

const openedBooks = {};

function bookFor(def) {
  const key = def.officer ? 'OFFICER_SPREADSHEET_ID' : 'SPREADSHEET_ID';
  if (!openedBooks[key]) {
    const id = prop(key);
    if (!id) throw new Error('スプレッドシートがまだ作られていません。setup を実行してください。');
    openedBooks[key] = SpreadsheetApp.openById(id);
  }
  return openedBooks[key];
}

function sheetFor(name) {
  const def = SHEETS[name];
  if (!def) throw new Error('知らないシートです: ' + name);
  const sheet = bookFor(def).getSheetByName(name);
  // Config.js に足したばかりのシートがまだなければ、その場で作る（setup を実行し直さなくてよい）
  if (!sheet) return prepareSheet(bookFor(def), name, def);
  return sheet;
}

function headerOf(sheet) {
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
}

// ---- 読み出し ----

function readAll(role) {
  const data = {};
  Object.keys(SHEETS).forEach(name => {
    if (SHEETS[name].officer && role !== '幹部') return;
    data[name] = readSheet(name);
  });
  return data;
}

function readSheet(name) {
  const values = sheetFor(name).getDataRange().getValues();
  const header = values[0].map(h => String(h).trim());
  return values.slice(1)
    .filter(row => row.some(v => v !== '' && v !== null))
    .map(row => toRecord(header, row));
}

function toRecord(header, row) {
  const record = {};
  header.forEach((column, i) => {
    if (column) record[column] = cellOut(row[i], column);
  });
  return record;
}

// シートに日付として入ってしまった値も、決めた形の文字にそろえる
function cellOut(value, column) {
  if (!(value instanceof Date)) return value;
  if (/日時$/.test(column)) return Utilities.formatDate(value, TIME_ZONE, 'yyyy-MM-dd HH:mm');
  if (column === '開始' || column === '終了') return Utilities.formatDate(value, TIME_ZONE, 'HH:mm');
  return Utilities.formatDate(value, TIME_ZONE, 'yyyy-MM-dd');
}

// ---- 書き込み ----

function checkWritable(name, role) {
  const def = SHEETS[name];
  if (!def) throw new Error('知らないシートです: ' + name);
  if (def.writer === 'なし') throw new Error('このシートはスプレッドシートで直接編集してください。');
  if ((def.writer === '幹部' || def.officer) && role !== '幹部') throw new Error('幹部だけが編集できます。');
  return def;
}

function findRow(sheet, header, id) {
  const col = header.indexOf('ID');
  if (col < 0 || !id) return -1;
  const last = sheet.getLastRow();
  if (last < 2) return -1;
  const ids = sheet.getRange(2, col + 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }
  return -1;
}

function readRow(sheet, header, rowIndex) {
  return toRecord(header, sheet.getRange(rowIndex, 1, 1, header.length).getValues()[0]);
}

// 1行を書く。文字の列は「書式なしテキスト」にしてから書くので、日付や数式に化けない
function writeRow(sheet, header, def, rowIndex, record) {
  const range = sheet.getRange(rowIndex, 1, 1, header.length);
  range.setNumberFormats([header.map(h => (isNum(def, h) || isBool(def, h) ? 'General' : '@'))]);
  range.setValues([header.map(h => cellIn(record[h], h, def))]);
  header.forEach((h, i) => {
    if (isBool(def, h)) sheet.getRange(rowIndex, i + 1).insertCheckboxes();
  });
}

function isNum(def, column) { return (def.num || []).indexOf(column) >= 0; }
function isBool(def, column) { return (def.bool || []).indexOf(column) >= 0; }

function cellIn(value, column, def) {
  if (isBool(def, column)) return value === true || String(value).toUpperCase() === 'TRUE';
  if (isNum(def, column)) {
    if (value === '' || value === null || value === undefined) return '';
    const n = Number(value);
    return isNaN(n) ? String(value) : n;
  }
  let text = value === null || value === undefined ? '' : String(value);
  // = + - @ で始まる文字は数式として扱われるので、先頭に ' を付けて文字として保存する
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return text;
}

function newId(prefix) {
  return prefix + Utilities.formatDate(new Date(), TIME_ZONE, 'yyMMdd') + '-' + Utilities.getUuid().slice(0, 4);
}

// 1行を追加・更新する。record.ID があれば更新、なければ追加
function saveRecord(name, record, role) {
  const def = checkWritable(name, role);
  if (name === '出欠') return saveAttendance(record);

  const sheet = sheetFor(name);
  // Config.js に足した列がシートにまだなければ、右端に足してから書く（setup を実行し直さなくてよい）
  if (def.cols.some(c => headerOf(sheet).indexOf(c) < 0)) prepareSheet(bookFor(def), name, def);
  const header = headerOf(sheet);
  const rowIndex = record.ID ? findRow(sheet, header, record.ID) : -1;
  if (record.ID && rowIndex < 0) throw new Error('対象の行が見つかりません。ほかの人が削除した可能性があります。');
  const old = rowIndex > 0 ? readRow(sheet, header, rowIndex) : null;

  const merged = Object.assign({}, old || {});
  header.forEach(h => {
    if (h in record && h !== 'ID') merged[h] = record[h];
  });
  if (!old) merged.ID = newId(def.prefix);
  fillAutomaticColumns(name, merged, old);
  validate(name, merged);

  writeRow(sheet, header, def, old ? rowIndex : sheet.getLastRow() + 1, merged);

  // シートに書いたあとの連動（失敗してもシートの保存は取り消さず、注意として返す）
  let warning = null;
  if (name === '練習ログ') warning = syncLogbook(old, merged);
  if (name === '予定') warning = safely(() => ensureVideoFolder(merged.日付, merged.カテゴリ), '動画フォルダを作れませんでした');
  return { ok: true, record: merged, warning: warning };
}

function fillAutomaticColumns(name, row, old) {
  const today = formatNow('yyyy-MM-dd');
  const now = formatNow('yyyy-MM-dd HH:mm');
  switch (name) {
    case 'メンバー':
    case '艇':
    case 'セール':
      row.更新日 = today;
      break;
    case '整備':
      row.更新日 = today;
      if (!row.状態) row.状態 = 'Do';
      if (!old && !row.発見日) row.発見日 = today;
      // Doneにした日を完了日にする。Done以外に戻したら完了日を消す
      if (row.状態 === 'Done') {
        const justDone = !old || old.状態 !== 'Done';
        if (justDone || !row.完了日) row.完了日 = today;
      } else {
        row.完了日 = '';
      }
      break;
    case '練習ログ':
    case 'お知らせ':
      if (old) row.更新日時 = now;
      else row[name === '練習ログ' ? '記録日時' : '投稿日時'] = now;
      break;
    case '資料':
    case '引継ぎ資料':
      if (!old && !row.追加日) row.追加日 = today;
      break;
    case '備品の削除した選択肢':
      if (!old && !row.削除日) row.削除日 = today;
      break;
  }
}

function validate(name, row) {
  const required = {
    'メンバー': ['名前', '期'],
    '整備': ['項目'],
    '備品': ['品名'],
    '備品持出': ['備品ID', '持出者', '持出日'],
    '予定': ['日付', 'カテゴリ'],
    '練習ログ': ['活動日', '活動種別', '記入者'],
    '艇': ['艇名'],
    'セール': ['艇', '用途', '種類'],
    '資料フォルダ': ['フォルダ名'],
    '資料': ['タイトル', 'URL'],
    'お知らせ': ['タイトル'],
    '備品の削除した選択肢': ['項目', '値'],
    'リンク集': ['表示名', 'URL'],
    '引継ぎフォルダ': ['フォルダ名'],
    '引継ぎ資料': ['タイトル', 'URL'],
  }[name] || [];
  const missing = required.filter(c => String(row[c] === undefined ? '' : row[c]).trim() === '');
  if (missing.length) throw new Error(missing.join('・') + ' を入力してください。');
  if (name === '備品の削除した選択肢' && ['カテゴリ', '保管場所'].indexOf(String(row.項目)) < 0) throw new Error('項目は カテゴリ か 保管場所 です。');
  ['日付', '活動日', '持出日', '返却予定日', '返却日', '発見日', '完了日', '掲載終了日', '追加日', '削除日'].forEach(c => {
    if (row[c] && !/^\d{4}-\d{2}-\d{2}$/.test(String(row[c]))) throw new Error(c + ' は 2026-12-13 の形で入力してください。');
  });
}

function removeRecord(name, id, role) {
  checkWritable(name, role);
  const sheet = sheetFor(name);
  const header = headerOf(sheet);
  const rowIndex = findRow(sheet, header, id);
  if (rowIndex < 0) throw new Error('対象の行が見つかりません。ほかの人が先に削除した可能性があります。');

  if (FOLDER_SHEETS[name]) {
    const hasChild = readSheet(name).some(f => f.親フォルダID === id)
      || readSheet(FOLDER_SHEETS[name]).some(d => d.フォルダID === id);
    if (hasChild) throw new Error('中にフォルダやファイルがあるフォルダは削除できません。先に中身を移すか削除してください。');
  }

  const old = readRow(sheet, header, rowIndex);
  sheet.deleteRow(rowIndex);
  const warning = name === '練習ログ' ? removeFromLogbook(old) : null;
  return { ok: true, warning: warning };
}

// 出欠: 同じ予定IDと名前の行があれば上書き、なければ追加
function saveAttendance(record) {
  const answer = String(record.回答 || '');
  if (['○', '△', '×', ''].indexOf(answer) < 0) throw new Error('回答は ○・△・× から選んでください。');
  if (!record.予定ID || !record.名前) throw new Error('予定と名前を選んでください。');
  if (!readSheet('予定').some(y => y.ID === record.予定ID)) throw new Error('予定が見つかりません。削除された可能性があります。');

  const def = SHEETS['出欠'];
  const sheet = sheetFor('出欠');
  const header = headerOf(sheet);
  const rows = readSheet('出欠');
  const existing = rows.find(a => a.予定ID === record.予定ID && a.名前 === record.名前);
  const row = Object.assign({}, existing || { ID: newId(def.prefix), 予定ID: record.予定ID, 名前: record.名前 }, {
    回答: answer,
    メモ: record.メモ || '',
    更新日時: formatNow('yyyy-MM-dd HH:mm'),
  });
  const rowIndex = existing ? findRow(sheet, header, existing.ID) : sheet.getLastRow() + 1;
  writeRow(sheet, header, def, rowIndex, row);
  return { ok: true, record: row };
}

function safely(fn, message) {
  try {
    return fn() || null;
  } catch (error) {
    console.error(error);
    return message + '（' + error.message + '）';
  }
}
