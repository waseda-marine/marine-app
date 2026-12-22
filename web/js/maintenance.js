// 整備: 状態で色分けした一覧。船の破損・修理もここで管理する
// 一覧は項目・メモ・対象・状態だけ。押すと詳細（担当・更新日・ボタン）が開く
const TASK_COLORS = { Do: 'red', Doing: 'blue', Done: 'green' };
const TASK_STATES = ['Do', 'Doing', 'Done'];
const TASK_TARGETS = ['1110', '1051', '1152', 'うみなり', '備品', 'その他'];
const TASK_ORDER = ['Doing', 'Do', 'Done']; // 一覧での並び順

function sortTasks(rows) {
  return [...rows].sort((a, b) =>
    TASK_ORDER.indexOf(a.状態) - TASK_ORDER.indexOf(b.状態) || compareDate(b.更新日, a.更新日));
}

// アドレスは #/maintenance/状態/対象
function maintenanceScreen(data, [selected, target = '']) {
  const names = ['すべて', ...TASK_STATES];
  const current = names.includes(selected) ? selected : 'すべて';
  const targets = [...new Set([...TASK_TARGETS, ...uniqueValues(data.整備, '対象').map(String)])];
  const rows = sortTasks(data.整備.filter(s =>
    (current === 'すべて' || s.状態 === current) && (!target || String(s.対象) === target)));

  return {
    title: '整備',
    html: tabs(names.map(n => [n, link('maintenance', n, target)]), current) + `
      <div class="filters"><label class="wide">対象
        <select id="task-target"><option value="">すべて</option>${targets.map(t =>
          `<option ${t === target ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>
      ${addButton('task-add', '＋ 整備項目を追加', { target })}
      ${list(rows, taskItem, 'この条件の項目はありません。')}`,
    mount() {
      document.getElementById('task-target').onchange = e => {
        location.hash = link('maintenance', current, e.target.value);
      };
    },
  };
}

// 一覧の1項目。押すと詳細へ。詳細の「戻る」で今の画面に戻れるよう、今のアドレスを渡す
function taskItem(s) {
  return `<a class="rowlink" href="${link('task', s.ID, location.hash || '#/maintenance')}">
    <span class="row"><span class="name">${esc(s.項目)}</span>${badge(s.状態, TASK_COLORS[s.状態])}</span>
    ${s.メモ ? `<span class="pre clamp">${esc(s.メモ)}</span>` : ''}
    ${s.対象 ? `<span class="tags">${badge(s.対象)}</span>` : ''}</a>`;
}

// 整備項目の詳細。アドレスは #/task/ID/戻り先
function taskScreen(data, [id, from = '']) {
  const back = /^#\/(maintenance|boats)/.test(from) ? from : '#/maintenance';
  const s = data.整備.find(t => t.ID === id);
  if (!s) return { title: '整備項目', back, html: '<p class="empty">この項目は見つかりません。削除された可能性があります。</p>' };
  const next = TASK_STATES[TASK_STATES.indexOf(s.状態) + 1];
  const item = (label, value) => value ? `<dt>${label}</dt><dd>${esc(value)}</dd>` : '';
  return {
    title: '整備項目',
    back,
    html: `<div class="card">
      <div class="row"><span class="name big">${esc(s.項目)}</span>${badge(s.状態, TASK_COLORS[s.状態])}</div>
      <dl class="detail">
        ${item('対象', s.対象)}
        ${item('メモ', s.メモ)}
        <dt>担当</dt><dd>${esc(s.担当 || '未定')}</dd>
        ${item('報告者', s.報告者)}
        ${item('発見日', s.発見日 && shortDate(s.発見日))}
        ${item('完了日', s.完了日 && shortDate(s.完了日))}
        <dt>更新</dt><dd>${esc(shortDate(s.更新日) || '—')}</dd>
      </dl>
      ${s.写真URL ? `<p>${outLink(s.写真URL, '写真を見る')}</p>` : ''}
      <div class="actions">${actionButton('task-edit', '編集', { id: s.ID, back })}${next
        ? actionButton('task-advance', `${next} にする`, { id: s.ID, next }) : ''}</div></div>`,
  };
}

// task は編集する行。新しく作るときは初期値（対象、起票元など）だけを入れて渡す
function taskForm(data, task, back = '') {
  const targets = [...new Set([...TASK_TARGETS, ...uniqueValues(data.整備, '対象').map(String)])];
  openForm({
    title: task.ID ? '整備項目を編集' : '整備項目を追加',
    values: task,
    fields: [
      { name: '項目', required: true },
      { name: '対象', type: 'select', options: targets, required: true, value: 'その他' },
      { name: '状態', type: 'radio', options: TASK_STATES, value: 'Do' },
      { name: '担当', suggest: memberNames(data) },
      { name: 'メモ', type: 'textarea' },
      { name: '写真URL', label: '写真', type: 'photo' },
    ],
    onSubmit: values => saveRecord('整備', { ...values, ID: task.ID, 起票元: task.起票元 || '' }),
    // 詳細画面から削除したら、一覧に戻る
    onDelete: task.ID && (async () => {
      const result = await removeRecord('整備', task.ID);
      if (back) location.hash = back;
      return result;
    }),
    deleteMessage: `「${task.項目}」を削除しますか？`,
  });
}

ACTIONS['task-add'] = (d, data) => taskForm(data, { 対象: d.target || 'その他' });
ACTIONS['task-edit'] = (d, data) => taskForm(data, data.整備.find(s => s.ID === d.id) || {}, d.back);
ACTIONS['task-advance'] = d => saveNow(() => saveRecord('整備', { ID: d.id, 状態: d.next }), `${d.next} にしました`);
