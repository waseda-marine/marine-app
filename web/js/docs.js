// 資料と引継ぎ: フォルダをたどる画面。2つは同じ作りで、見るシートだけが違う
// ファイルは端末から選んでアップロードし、Driveの「資料」（引継ぎは「引継ぎ資料」）フォルダに保存する
const FOLDER_SETS = {
  docs: { name: '資料', folders: '資料フォルダ', files: '資料' },
  handover: { name: '引継ぎ', folders: '引継ぎフォルダ', files: '引継ぎ資料' },
};
const UPLOAD_LIMIT_MB = 20;

function docsScreen(data, [folderId]) {
  return folderScreen(data, 'docs', folderId);
}

function handoverScreen(data, [folderId]) {
  if (!data.引継ぎ資料) return { title: '引継ぎ', html: '<p class="empty">この画面は幹部だけが見られます。</p>' };
  return folderScreen(data, 'handover', folderId);
}

// 一番上からそのフォルダまでの道順。親の指定が輪になっていても止まるようにしている
function folderPath(folders, folder) {
  const path = [];
  for (let f = folder; f && !path.includes(f); f = folders.find(x => x.ID === f.親フォルダID)) path.unshift(f);
  return path;
}

// フォルダもファイルも名前の50音順
function byName(column) {
  return (a, b) => nameCollator.compare(String(a[column] ?? ''), String(b[column] ?? ''));
}

function folderScreen(data, route, folderId) {
  const set = FOLDER_SETS[route];
  const folders = data[set.folders];
  const files = data[set.files];
  const current = folders.find(f => f.ID === folderId);
  const here = current ? current.ID : '';
  const path = folderPath(folders, current);

  const children = folders.filter(f => (f.親フォルダID || '') === here).sort(byName('フォルダ名'));
  const inside = files.filter(d => (d.フォルダID || '') === here).sort(byName('タイトル'));
  const count = id => folders.filter(f => f.親フォルダID === id).length + files.filter(d => d.フォルダID === id).length;

  const crumbs = path.map(f => ' › ' + (f === current ? esc(f.フォルダ名)
    : `<a href="${link(route, f.ID)}">${esc(f.フォルダ名)}</a>`)).join('');
  const folderList = list(children, f => `<a class="rowlink row" href="${link(route, f.ID)}">
    <span class="name">${esc(f.フォルダ名)}</span><span class="sub">${count(f.ID)}件 ›</span></a>`);
  const fileList = list(inside, d => `
    <div class="row no-divider">${outLink(d.URL, d.タイトル, 'name')}<span class="right">${d.種類 ? badge(d.種類) : ''}${actionButton('file-edit', '編集', { route, id: d.ID })}</span></div>
    ${d.備考 ? `<p class="pre">${esc(d.備考)}</p>` : ''}
    ${d.追加日 ? `<p class="sub">追加日: ${esc(shortDate(d.追加日))}</p>` : ''}`);

  return {
    title: current ? current.フォルダ名 : set.name,
    back: current && (current.親フォルダID ? link(route, current.親フォルダID) : link(route)),
    html: `
      ${current ? `<p class="crumbs"><a href="${link(route)}">${set.name}</a>${crumbs}</p>` : ''}
      <div class="actions spaced">${iconButton('file-add', 'file', 'ファイルを追加', { route, folder: here })}${iconButton('folder-add', 'folder', 'フォルダを作る', { route, folder: here })}${
        current ? actionButton('folder-edit', 'このフォルダを編集', { route, id: here }) : ''}</div>
      ${children.length ? folderList : ''}
      ${inside.length ? '<h2>ファイル</h2>' + fileList : ''}
      ${!children.length && !inside.length ? '<p class="empty">このフォルダにはまだ何もありません。</p>' : ''}`,
  };
}

// 「ファイルを追加」「フォルダを作る」のボタン。絵と色で見分けられるようにする
const BUTTON_ICONS = {
  file: '<path d="M6 2h8l5 5v15H6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 2v5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  folder: '<path d="M3 6h7l2 2h9v11H3z" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
};
function iconButton(action, icon, label, data) {
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `<button type="button" class="iconbutton ${icon}" data-action="${action}"${attrs}>
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${BUTTON_ICONS[icon]}</svg>${esc(label)}</button>`;
}

// ファイルを追加: 端末から選ぶ → アップロード → 今開いているフォルダに登録
function fileAddForm(data, route, folderId) {
  const set = FOLDER_SETS[route];
  openForm({
    title: 'ファイルを追加',
    submitLabel: 'アップロード',
    fields: [
      { name: 'ファイル', type: 'file', required: true },
      { name: 'タイトル', required: true },
      { name: '備考', type: 'textarea', rows: 2 },
    ],
    // ファイルを選んだら、タイトルが空ならファイル名（拡張子なし）を入れる
    onMount(form) {
      const input = form.querySelector('input[type=file]');
      input.onchange = () => {
        const file = input.files[0];
        if (file && !form.elements.タイトル.value) form.elements.タイトル.value = file.name.replace(/\.[^.]+$/, '');
      };
    },
    onSubmit: async ({ ファイル, ...values }) => {
      if (ファイル.size > UPLOAD_LIMIT_MB * 1024 * 1024) throw new Error(`ファイルが大きすぎます（${UPLOAD_LIMIT_MB}MBまで）。`);
      const saved = await uploadFile(await readFileBase64(ファイル), route);
      return saveRecord(set.files, { ...values, URL: saved.url, 種類: saved.type, フォルダID: folderId });
    },
  });
}

function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, mimeType: file.type || 'application/octet-stream', base64: String(reader.result).split(',')[1] || '' });
    reader.onerror = () => reject(new Error('ファイルを読み込めませんでした。'));
    reader.readAsDataURL(file);
  });
}

function fileEditForm(data, route, file) {
  const set = FOLDER_SETS[route];
  openForm({
    title: 'ファイルを編集',
    values: file,
    fields: [
      { name: 'タイトル', required: true },
      { name: '備考', type: 'textarea', rows: 2 },
    ],
    onSubmit: values => saveRecord(set.files, { ...values, ID: file.ID }),
    onDelete: () => removeRecord(set.files, file.ID),
    deleteMessage: `「${file.タイトル}」をアプリの一覧から削除しますか？（Driveのファイル自体は消えません）`,
  });
}

// フォルダは今開いているフォルダの中に作る。編集では名前だけを変える
function folderForm(data, route, folder) {
  const set = FOLDER_SETS[route];
  openForm({
    title: folder.ID ? 'フォルダを編集' : 'フォルダを作る',
    values: folder,
    fields: [{ name: 'フォルダ名', required: true }],
    onSubmit: values => saveRecord(set.folders, { ...values, 親フォルダID: folder.親フォルダID || '', ID: folder.ID }),
    onDelete: folder.ID && (async () => {
      const result = await removeRecord(set.folders, folder.ID);
      location.hash = folder.親フォルダID ? link(route, folder.親フォルダID) : link(route);
      return result;
    }),
    deleteMessage: `フォルダ「${folder.フォルダ名}」を削除しますか？（中が空のときだけ削除できます）`,
  });
}

ACTIONS['file-add'] = (d, data) => fileAddForm(data, d.route, d.folder || '');
ACTIONS['file-edit'] = (d, data) => fileEditForm(data, d.route, data[FOLDER_SETS[d.route].files].find(f => f.ID === d.id) || {});
ACTIONS['folder-add'] = (d, data) => folderForm(data, d.route, { 親フォルダID: d.folder || '' });
ACTIONS['folder-edit'] = (d, data) => folderForm(data, d.route, data[FOLDER_SETS[d.route].folders].find(f => f.ID === d.id) || {});
