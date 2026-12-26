// 予定表: 月カレンダーと、押した日の予定・出欠・練習ログ

// カテゴリごとの [色, カレンダーのマスに出す短い名前]
const EVENT_TYPES = {
  '練習': ['blue', '練習'],
  'レース': ['red', 'レース'],
  '整備': ['orange', '整備'],
  '合宿': ['green', '合宿'],
  '座学': ['purple', '座学'], // 練習ではないので、動画フォルダは作らない（gas/Config.js の VIDEO_CATEGORIES に入れていない）
};
// 以前のカテゴリ名。表示や編集では「練習」として扱う
const OLD_CATEGORIES = { '全体練習': '練習', 'レース練習': '練習' };
const ANSWERS = ['○', '△', '×'];
const ANSWER_COLORS = { '○': 'green', '△': 'orange', '×': 'red' };
// 練習ログの項目。ログブックと同じ名前・順番
const LOG_FIELDS = ['活動日', '活動種別', '記入者', '参加者', '使用艇', '活動内容', 'トラブルの有無', '認定制度', '報告事項', '一言'];
const ACTIVITY_TYPES = ['通常練習', 'レース', '合宿', '整備'];
// 予定のカテゴリ → 練習ログの活動種別の初期値
const ACTIVITY_FROM_EVENT = { '練習': '通常練習', 'レース': 'レース', '合宿': '合宿', '整備': '整備' };

function eventCategory(category) {
  return OLD_CATEGORIES[category] || String(category ?? '');
}

// 予定の名前はカテゴリそのもの
function eventName(event) {
  return eventCategory(event.カテゴリ);
}

function eventType(category) {
  const name = eventCategory(category);
  return EVENT_TYPES[name] || ['', name];
}

function calendarScreen(data, [month, day]) {
  const today = toYmd(new Date());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) {
    month = today.slice(0, 7);
    day = today;
  }
  const [y, m] = month.split('-').map(Number);
  const otherMonth = diff => toYmd(new Date(y, m - 1 + diff, 1)).slice(0, 7);

  const cells = [...'日月火水木金土'].map(d => `<div class="dow">${d}</div>`);
  const firstDow = new Date(y, m - 1, 1).getDay();
  const days = new Date(y, m, 0).getDate();
  for (let i = 0; i < firstDow; i++) cells.push('<div></div>');
  for (let d = 1; d <= days; d++) {
    const ymd = `${month}-${String(d).padStart(2, '0')}`;
    const marks = data.予定.filter(e => e.日付 === ymd).map(e => {
      const [color, short] = eventType(e.カテゴリ);
      return `<span class="ev ${color}">${esc(short)}</span>`;
    }).join('');
    cells.push(`<a href="${link('calendar', month, ymd)}" class="${ymd === today ? 'today' : ''}"
      ${ymd === day ? 'aria-current="date"' : ''}><span class="num">${d}</span>${marks}</a>`);
  }
  while (cells.length % 7) cells.push('<div></div>');

  return {
    title: '予定表',
    keepScroll: true,
    html: `
      <div class="monthnav">
        <a href="${link('calendar', otherMonth(-1))}">‹ 前の月</a>
        <h2>${y}年${m}月</h2>
        <a href="${link('calendar', otherMonth(1))}">次の月 ›</a>
      </div>
      <div class="cal">${cells.join('')}</div>
      ${day ? dayDetail(data, day) : '<p class="empty">日付を押すと、その日の予定・出欠・練習ログが出ます。</p>'}`,
  };
}

function dayDetail(data, day) {
  const events = data.予定.filter(e => e.日付 === day);
  const logs = data.練習ログ.filter(l => l.活動日 === day);
  const video = data.動画フォルダ.find(v => v.日付 === day);
  return `
    <section class="day">
    <h2 class="dayhead">${esc(shortDate(day))}</h2>
    ${list(events, e => `
      <div class="row event-head"><span class="event-name ${eventType(e.カテゴリ)[0]}">${esc(eventName(e))}</span>
        ${actionButton('event-edit', '編集', { id: e.ID })}</div>
      ${e.メモ ? `<p class="pre event-memo">${esc(e.メモ)}</p>` : ''}
      ${attendance(data, e)}`, 'この日の予定はありません。')}
    ${events.length ? '' : addButton('event-add', '＋ 予定を追加', { day })}
    ${video ? `<a class="video-button" href="${esc(video.フォルダURL)}" target="_blank" rel="noopener">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="2" y="5" width="14" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 10l6-3v10l-6-3z" fill="currentColor"/></svg>
      この日の動画フォルダを開く</a>` : ''}
    <h2 class="section-head">練習ログ</h2>
    ${logs.map(l => `<div class="card log">
      <div class="row"><span class="name">${esc(l.活動種別)}</span>${actionButton('log-edit', '編集', { id: l.ID })}</div>
      <p class="sub">記入者 ${esc(l.記入者)} ・ ${splitList(l.参加者).length}人参加 ・ ${esc(splitList(l.使用艇).join('、'))}</p>
      <details><summary>くわしく見る</summary><dl>
        ${LOG_FIELDS.map(c => `<dt>${c}</dt><dd>${esc(c === '活動日' ? shortDate(l[c]) : l[c]) || '—'}</dd>`).join('')}
      </dl></details></div>`).join('')}
    ${addButton('log-add', '＋ 練習ログを書く', { day })}
    </section>`;
}

// 出欠: 現役メンバー全員を回答ごとに分け、名前をチップで横に並べる。未回答の人も分かる。
// 名前を押すと、その人の回答を直せる
function attendance(data, event) {
  const answers = data.出欠.filter(a => a.予定ID === event.ID);
  const rows = sortMembers(activeMembers(data)).map(m => ({ member: m, answer: answers.find(a => a.名前 === m.名前) }));
  const groups = [...ANSWERS.map(mark => [mark, ANSWER_COLORS[mark], rows.filter(r => r.answer && r.answer.回答 === mark)]),
    ['未回答', '', rows.filter(r => !r.answer || !r.answer.回答)]];
  return `<div class="attendance">
    <div class="tally-grid">${groups.map(([mark, color, people]) => `<div class="tally-cell ${color}">
      <span class="tally-mark">${esc(mark)}</span><span class="tally-count">${people.length}<small>人</small></span></div>`).join('')}</div>
    ${actionButton('answer', '出欠を回答する', { id: event.ID, name: myName() }, 'button wide')}
    <details class="attend-list"><summary>出欠を見る（名前を押すとその人の回答を直せます）</summary><dl class="attend">${groups.filter(g => g[2].length).map(([mark, color, people]) => `
      <dt>${badge(mark, color)} ${people.length}人</dt>
      <dd class="chips">${people.map(({ member, answer }) => `<button type="button" class="chip" data-action="answer"
        data-id="${esc(event.ID)}" data-name="${esc(member.名前)}">${esc(member.名前)}${answer && answer.メモ
          ? `<small>${esc(answer.メモ)}</small>` : ''}</button>`).join('')}</dd>`).join('')}</dl></details></div>`;
}

// 予定の名前はカテゴリなので、タイトル列にもカテゴリと同じ値を入れておく
function eventForm(data, event) {
  openForm({
    title: event.ID ? '予定を編集' : '予定を追加',
    values: { ...event, カテゴリ: event.ID ? eventCategory(event.カテゴリ) : undefined },
    fields: [
      { name: '日付', type: 'date', required: true },
      { name: 'カテゴリ', type: 'select', options: Object.keys(EVENT_TYPES), required: true, value: '練習' },
      { name: 'メモ', type: 'textarea' },
    ],
    onSubmit: values => saveRecord('予定', { ...values, タイトル: values.カテゴリ, ID: event.ID }),
    onDelete: event.ID && (() => removeRecord('予定', event.ID)),
    deleteMessage: `${shortDate(event.日付)}の「${eventName(event)}」を削除しますか？`,
  });
}

function answerForm(data, event, name) {
  const answers = data.出欠.filter(a => a.予定ID === event.ID);
  const find = n => answers.find(a => a.名前 === n) || {};
  openForm({
    title: `${shortDate(event.日付)} ${eventName(event)} の出欠`,
    submitLabel: '回答する',
    values: { 名前: name, 回答: find(name).回答 || '', メモ: find(name).メモ || '' },
    fields: [
      { name: '名前', type: 'select', options: memberNames(data), required: true },
      { name: '回答', type: 'radio', options: ANSWERS, required: true },
      { name: 'メモ', type: 'textarea', rows: 2 },
    ],
    // 名前を選び直したら、その人の今の回答を表示する
    onMount(form) {
      form.elements.名前.onchange = () => {
        const current = find(form.elements.名前.value);
        form.querySelectorAll('[name="回答"]').forEach(r => { r.checked = r.value === current.回答; });
        form.elements.メモ.value = current.メモ || '';
      };
    },
    onSubmit: values => {
      return answerAttendance({ ...values, 予定ID: event.ID });
    },
  });
}

function logForm(data, log) {
  openForm({
    title: log.ID ? '練習ログを編集' : '練習ログを書く',
    values: log,
    fields: [
      { name: '活動日', type: 'date', required: true },
      { name: '活動種別', type: 'radio', options: ACTIVITY_TYPES, required: true },
      { name: '記入者', type: 'select', options: memberNames(data), required: true, value: myName() },
      { name: '参加者', type: 'multi', options: memberNames(data, { includeOB: true }), groups: memberGroups(data), collapse: true, pickLabel: 'メンバーから選ぶ' },
      { name: '使用艇', type: 'multi', options: fleetBoats(data), help: '他大学の艇や借りた艇は「その他」に' },
      { name: '活動内容', type: 'textarea' },
      { name: 'トラブルの有無', type: 'textarea', rows: 2 },
      { name: '認定制度', type: 'textarea', rows: 2 },
      { name: '報告事項', type: 'textarea', rows: 2 },
      { name: '一言', type: 'textarea', rows: 4 },
    ],
    onSubmit: values => saveRecord('練習ログ', { ...values, ID: log.ID }),
    onDelete: log.ID && (() => removeRecord('練習ログ', log.ID)),
    deleteMessage: `${shortDate(log.活動日)}の練習ログ（記入者 ${log.記入者}）を削除しますか？ログブックからも消えます。`,
  });
}

// 予定を追加するボタンは、予定が1つもない日にだけ出す
ACTIONS['event-add'] = (d, data) => eventForm(data, { 日付: d.day });
ACTIONS['event-edit'] = (d, data) => eventForm(data, data.予定.find(e => e.ID === d.id) || {});
ACTIONS['answer'] = (d, data) => answerForm(data, data.予定.find(e => e.ID === d.id) || {}, d.name || myName());
ACTIONS['log-add'] = (d, data) => {
  const event = data.予定.find(e => e.日付 === d.day);
  logForm(data, { 活動日: d.day, 活動種別: (event && ACTIVITY_FROM_EVENT[eventCategory(event.カテゴリ)]) || '通常練習' });
};
ACTIONS['log-edit'] = (d, data) => logForm(data, data.練習ログ.find(l => l.ID === d.id) || {});
