// 備品: 検索と絞り込みができる一覧。持出・返却、整備への追加
const EQUIPMENT_CATEGORIES = ['セール', 'シート', '工具'];
const EQUIPMENT_PLACES = ['船具倉庫', '艇庫', '艇'];

function equipmentScreen(data) {
  const options = column => '<option value="">すべて</option>'
    + uniqueValues(data.備品, column).map(v => `<option>${esc(v)}</option>`).join('');
  return {
    title: '備品',
    html: `
      <div class="filters">
        <label class="wide">検索<input id="eq-text" type="search"></label>
        <label>カテゴリ<select id="eq-category">${options('カテゴリ')}</select></label>
        <label>保管場所<select id="eq-place">${options('保管場所')}</select></label>
      </div>
      <div id="eq-list" aria-live="polite"></div>
      ${addButton('equipment-add', '＋ 備品を追加')}
      ${currentRole() === '幹部' ? `<p class="manage">${actionButton('equipment-options', 'カテゴリ・保管場所の選択肢を整理')}</p>` : ''}`,
    // 画面を表示したあとに動く処理
    mount() {
      const text = document.getElementById('eq-text');
      const category = document.getElementById('eq-category');
      const place = document.getElementById('eq-place');
      const show = () => {
        const rows = data.備品.filter(b => matches([b.品名, b.カテゴリ, b.保管場所, b.備考].join(' '), text.value.trim())
          && (!category.value || String(b.カテゴリ) === category.value)
          && (!place.value || String(b.保管場所) === place.value));
        document.getElementById('eq-list').innerHTML =
          list(rows, b => equipmentItem(b, data), '条件に合う備品はありません。');
      };
      text.oninput = category.onchange = place.onchange = show;
      show();
    },
  };
}

// 名前の下は保管場所だけ。持出の記録はシートに残すが、画面には今持ち出し中のものだけ出す（返却ボタンのため）
function equipmentItem(b, data) {
  const out = data.備品持出.filter(k => k.備品ID === b.ID && !k.返却日);
  const hasCount = b.数量 !== '' && b.数量 !== null && b.数量 !== undefined;
  return `
    <div class="row"><span class="name">${esc(b.品名)}</span>${hasCount ? badge(`数量 ${b.数量}`) : ''}</div>
    ${b.保管場所 ? `<p class="sub">${esc(b.保管場所)}</p>` : ''}
    ${photoView(b.写真URL)}
    ${out.map(k => `<p class="row">${badge('持出中', 'orange')}<span class="grow">${esc(k.持出者)} ${esc(shortDate(k.持出日))}から${
      k.返却予定日 ? `（${esc(shortDate(k.返却予定日))}まで）` : ''}</span>${actionButton('equipment-return', '返却', { id: k.ID, name: b.品名 })}</p>`).join('')}
    <div class="actions">${actionButton('equipment-edit', '編集', { id: b.ID })}${actionButton('equipment-checkout', '持ち出す', { id: b.ID })}${actionButton('equipment-report', '整備に追加', { id: b.ID })}</div>`;
}

function equipmentForm(data, item) {
  openForm({
    title: item.ID ? `${item.品名}を編集` : '備品を追加',
    values: item,
    fields: [
      { name: '品名', required: true },
      { name: 'カテゴリ', type: 'choice', options: [...equipmentOptions(data, 'カテゴリ'), item.カテゴリ] },
      { name: '数量', type: 'number' },
      { name: '保管場所', type: 'choice', options: [...equipmentOptions(data, '保管場所'), item.保管場所] },
      { name: '状態' },
      { name: '備考', type: 'textarea' },
      { name: '写真URL', label: '写真', type: 'photo' },
    ],
    onSubmit: values => saveRecord('備品', { ...values, ID: item.ID }),
    onDelete: item.ID && (() => removeRecord('備品', item.ID)),
    deleteMessage: `「${item.品名}」を備品リストから削除しますか？`,
  });
}

function checkoutForm(data, item) {
  openForm({
    title: `${item.品名}を持ち出す`,
    submitLabel: '記録する',
    fields: [
      { name: '持出者', type: 'select', options: memberNames(data, { includeOB: true }), required: true, value: myName() },
      { name: '持出日', type: 'date', required: true, value: todayYmd() },
      { name: '返却予定日', type: 'date' },
      { name: 'メモ', type: 'textarea', rows: 2 },
    ],
    onSubmit: values => saveRecord('備品持出', { ...values, 備品ID: item.ID }),
  });
}

ACTIONS['equipment-add'] = (d, data) => equipmentForm(data, {});
ACTIONS['equipment-edit'] = (d, data) => equipmentForm(data, data.備品.find(b => b.ID === d.id) || {});
ACTIONS['equipment-checkout'] = (d, data) => checkoutForm(data, data.備品.find(b => b.ID === d.id) || {});
ACTIONS['equipment-return'] = d => {
  if (confirm(`「${d.name}」を返却済みにしますか？`)) {
    saveNow(() => saveRecord('備品持出', { ID: d.id, 返却日: todayYmd() }), '返却しました');
  }
};
// 壊れた備品を、その場で整備項目にする
ACTIONS['equipment-report'] = (d, data) => {
  const item = data.備品.find(b => b.ID === d.id) || {};
  taskForm(data, { 対象: '備品', 項目: `${item.品名 || ''}の修理`, 起票元: item.ID });
};

// ---- カテゴリ・保管場所の選択肢 ----
// 選択肢 = 最初から用意した値 ＋ 備品に使われている値 − 幹部が消した値（「備品の削除した選択肢」シート）
// 消しても備品の値はそのまま残る。その備品の編集画面では、今の値として選ばれたまま表示される
const REMOVED_OPTIONS = '備品の削除した選択肢';

function removedOptions(data, column) {
  return (data[REMOVED_OPTIONS] || []).filter(r => r.項目 === column);
}

function equipmentOptions(data, column) {
  const base = column === 'カテゴリ' ? EQUIPMENT_CATEGORIES : EQUIPMENT_PLACES;
  const removed = removedOptions(data, column).map(r => String(r.値));
  return [...new Set([...base, ...uniqueValues(data.備品, column)].map(String))]
    .filter(v => v && !removed.includes(v)).sort(nameCollator.compare);
}

// 幹部用: 選択肢の一覧と「削除」。どの備品で使われているかの件数も出す
function optionsDialog(data) {
  const dialog = document.getElementById('sheet');
  const used = (column, value) => data.備品.filter(b => String(b[column]) === value).length;
  const section = column => `<h3>${column}</h3><ul class="option-list">${equipmentOptions(data, column).map(v => `
    <li><span>${esc(v)} <span class="sub">${used(column, v) ? `${used(column, v)}件で使用中` : '未使用'}</span></span>
      <button type="button" class="mini danger-mini" data-remove-option="${esc(column)}" data-value="${esc(v)}">削除</button></li>`).join('')
    || '<li class="sub">選択肢はありません。</li>'}</ul>`;
  dialog.innerHTML = `<div class="form">
    <div class="formhead"><h2 tabindex="-1" autofocus>選択肢を整理</h2><button type="button" class="close" data-close aria-label="閉じる">×</button></div>
    ${section('カテゴリ')}${section('保管場所')}
    <p class="error" role="alert"></p></div>`;
  dialog.querySelector('[data-close]').onclick = () => { dialog.close(); render({ keepPosition: true }); };
  dialog.querySelectorAll('[data-remove-option]').forEach(button => {
    button.onclick = async () => {
      const column = button.dataset.removeOption;
      const value = button.dataset.value;
      const count = used(column, value);
      const message = `${column}の選択肢から「${value}」を削除しますか？`
        + (count ? `\n\nこの値を使っている備品が${count}件あります。その備品の${column}は「${value}」のまま残りますが、ほかの備品ではこの値を選べなくなります。` : '');
      if (!confirm(message)) return;
      dialog.querySelectorAll('button').forEach(b => { b.disabled = true; });
      try {
        await saveRecord(REMOVED_OPTIONS, { 項目: column, 値: value });
        showToast(`「${value}」を選択肢から削除しました`);
        optionsDialog(await loadData());
      } catch (e) {
        dialog.querySelector('.error').textContent = e.message;
        dialog.querySelectorAll('button').forEach(b => { b.disabled = false; });
      }
    };
  });
  if (!dialog.open) dialog.showModal();
}

ACTIONS['equipment-options'] = (d, data) => optionsDialog(data);
