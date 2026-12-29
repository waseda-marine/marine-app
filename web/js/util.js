// どの画面からも使う小さな道具

// 文字をHTMLとして安全に表示する。シートの値を画面に出すときは必ず通す
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// シートのチェックボックスは true、手入力は "TRUE" で届くので両方に対応する
function isTrue(value) {
  return String(value).toUpperCase() === 'TRUE';
}

// 日付を "2026-12-16" の形にする
function toYmd(date) {
  const two = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

// "2026-12-16" → "12/16（水）"
function shortDate(ymd) {
  const [y, m, d] = String(ymd ?? '').slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return String(ymd ?? '');
  return `${m}/${d}（${'日月火水木金土'[new Date(y, m - 1, d).getDay()]}）`;
}

// 日付の比較。空欄があっても止まらない
function compareDate(a, b) {
  return String(a ?? '').localeCompare(String(b ?? ''));
}

// 画面のアドレスを作る。link('boats', '1110') → "#/boats/1110"
function link(...parts) {
  return '#/' + parts.map(p => encodeURIComponent(p ?? '')).join('/');
}

function badge(text, color = '') {
  return `<span class="badge ${color}">${esc(text)}</span>`;
}

// 外部リンク。https以外のURLや空欄のときはリンクにしない
function outLink(url, text, className = '') {
  if (!/^https:\/\//.test(url || '')) return `<span class="sub">${esc(text)}（リンク未登録）</span>`;
  return `<a class="${className}" href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
}

// Excelのシート見出し風のタブ。items は [表示名, アドレス] の配列
function tabs(items, current) {
  return `<nav class="tabs" aria-label="切り替え">${items.map(([label, href]) =>
    `<a href="${href}" ${label === current ? 'aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>`;
}

// 一覧。0件のときは案内文を出す
function list(rows, toHtml, emptyText = '') {
  if (!rows.length) return `<p class="empty">${esc(emptyText)}</p>`;
  return `<ul class="list">${rows.map(r => `<li>${toHtml(r)}</li>`).join('')}</ul>`;
}

// 列の値を重複なしで取り出す（絞り込みの選択肢用）
function uniqueValues(rows, column) {
  return [...new Set(rows.map(r => r[column]).filter(Boolean))];
}

// 検索用に全角・半角、大文字・小文字の違いをなくす
function normalize(text) {
  return String(text ?? '').normalize('NFKC').toLowerCase();
}

// 空白で区切った言葉を全部ふくむか
function matches(text, query) {
  const target = normalize(text);
  return normalize(query).split(/\s+/).every(word => target.includes(word));
}

// Driveのアドレスから、ファイルのIDを取り出す。Drive以外なら ''
function driveFileId(url) {
  const m = String(url || '').match(/\/d\/([\w-]{20,})/) || String(url || '').match(/[?&]id=([\w-]{20,})/);
  return m ? m[1] : '';
}

// 写真の小さな見本と「写真を見る」。押すとDriveで写真が開く。
// 見本はDriveの縮小画像を使う（リンク共有の写真だけ出る。出ないときは見本を消して文字だけにする）
function photoView(url) {
  if (!/^https:\/\//.test(url || '')) return '';
  const id = driveFileId(url);
  return `<a class="photo-link" href="${esc(url)}" target="_blank" rel="noopener">${id
    ? `<img src="https://drive.google.com/thumbnail?id=${esc(id)}&amp;sz=w320" alt="" loading="lazy" onerror="this.remove()">` : ''}<span>写真を見る</span></a>`;
}

// カードのタイトルの下に出す説明（保管場所・メモ・備考など）。項目名は画面に出さず、タイトルとの間を区切り線で分ける（CSSの .kv）。
// label は何の値かを data-label に入れるだけ。値が空なら何も出さない（区切り線も出ない）。tag は <a> の中で使うときに 'span' にする
function kv(label, value, { tag = 'p', className = '' } = {}) {
  if (value === '' || value === null || value === undefined) return '';
  return `<${tag} class="kv ${className}" data-label="${esc(label)}">${esc(value)}</${tag}>`;
}
