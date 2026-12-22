// 検索: アプリ内のデータをまとめて探す

// 1行 = [種類の名前, シート名, 見出しにする列, 補足にする列, 押したときの行き先]
const SEARCH_TARGETS = [
  ['メンバー', 'メンバー', '名前', '役職', (r, data) => link('members', isOB(r, data) ? 'OB' : r.期)],
  ['整備', '整備', '項目', '対象', r => link('task', r.ID, link('maintenance', r.状態))],
  ['備品', '備品', '品名', '保管場所', () => link('equipment')],
  ['予定', '予定', r => eventName(r), '日付', r => link('calendar', String(r.日付).slice(0, 7), r.日付)],
  ['練習ログ', '練習ログ', '活動日', '活動内容', r => link('calendar', String(r.活動日).slice(0, 7), r.活動日)],
  ['艇', '艇', '艇名', '種別', r => isTrue(r.船管理) ? link('boats', r.艇名) : link('search', String(r.艇名))],
  ['セール', 'セール', '種類', '状態', r => link('boats', r.艇)],
  ['資料フォルダ', '資料フォルダ', 'フォルダ名', '', r => link('docs', r.ID)],
  ['資料', '資料', 'タイトル', '備考', r => link('docs', r.フォルダID)],
  ['お知らせ', 'お知らせ', 'タイトル', '本文', () => link('notices')],
  ['引継ぎ', '引継ぎ資料', 'タイトル', '備考', r => link('handover', r.フォルダID)],
];

// IDとURLの列は検索の対象にしない
const SEARCH_SKIP = /(ID|URL)$/;

function searchScreen(data, [query = '']) {
  return {
    title: '検索',
    html: `<div class="filters"><label class="wide">キーワードを入力<input id="q" type="search" value="${esc(query)}"></label></div>
      <div id="results" aria-live="polite"></div>`,
    mount() {
      const input = document.getElementById('q');
      const show = () => {
        const q = input.value.trim();
        // 結果から戻ってきたときのために、言葉をアドレスに残す
        history.replaceState(null, '', q ? link('search', q) : '#/search');
        document.getElementById('results').innerHTML = q ? searchResults(data, q)
          : '';
      };
      input.oninput = show;
      show();
    },
  };
}

function searchResults(data, q) {
  const groups = SEARCH_TARGETS.map(([label, sheet, head, sub, href]) => {
    const hits = (data[sheet] || []).filter(r =>
      matches(Object.keys(r).filter(c => !SEARCH_SKIP.test(c)).map(c => r[c]).join(' '), q));
    if (!hits.length) return '';
    return `<h2>${label}（${hits.length}件）</h2>` + list(hits, r => `<a class="rowlink" href="${href(r, data)}">
      <span class="name">${esc(typeof head === 'function' ? head(r) : r[head])}</span>${sub && r[sub] ? `<br><span class="sub">${esc(r[sub])}</span>` : ''}</a>`);
  }).join('');
  return groups || `<p class="empty">「${esc(q)}」は見つかりませんでした。</p>`;
}
