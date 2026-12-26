// マイページ: 自分の名前の登録、自分の出欠、自分用メモ、ログアウト。
// 名前とメモはこの端末にだけ保存する（シートには送らない）。名前は権限（一般・幹部）とは関係なく、
// 出欠などで毎回名前を選ばなくて済むようにするためのもの。
const MY_MEMO_KEY = 'marine-my-memo';
const MY_EVENTS_MAX = 20; // 自分の出欠に出す今後の予定の数

function myPageScreen(data) {
  const name = myName();
  const me = data.メンバー.find(m => m.名前 === name);
  const today = toYmd(new Date());
  const upcoming = data.予定.filter(e => e.日付 >= today)
    .sort((a, b) => compareDate(a.日付, b.日付)).slice(0, MY_EVENTS_MAX);

  // 名前の選択肢: 現役は期ごと、最後にOB
  const groups = memberGroups(data);
  const nameSelect = `<select id="my-name" aria-label="自分の名前">
    <option value="">（選ばない）</option>
    ${groups.map(([head, names]) => `<optgroup label="${esc(head)}">${names.map(n =>
      `<option ${n === name ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>`).join('')}
    ${name && !me ? `<option selected>${esc(name)}</option>` : ''}</select>`;

  const myAnswers = upcoming.map(e => {
    const answer = data.出欠.find(a => a.予定ID === e.ID && a.名前 === name) || {};
    const [color] = eventType(e.カテゴリ);
    return `<li class="my-event">
      <div class="row"><span><span class="name">${esc(shortDate(e.日付))}</span> ${badge(eventName(e), color)}</span>
        ${answer.回答 ? badge(answer.回答, ANSWER_COLORS[answer.回答]) : badge('未回答')}</div>
      ${answer.メモ ? `<p class="sub">${esc(answer.メモ)}</p>` : ''}
      <div class="quick">${ANSWERS.map(mark => `<button type="button" class="answer-button ${answer.回答 === mark ? 'on ' + ANSWER_COLORS[mark] : ''}"
        data-action="quick-answer" data-id="${esc(e.ID)}" data-mark="${mark}" aria-pressed="${answer.回答 === mark}">${mark}</button>`).join('')}
        ${actionButton('answer', 'メモ', { id: e.ID, name })}</div></li>`;
  }).join('');

  return {
    title: 'マイページ',
    html: `
      <h2>自分の名前</h2>
      <div class="card">
        <div class="row my-name"><span class="name big">${esc(name || '未登録')}</span>${me ? badge(me.認定 || '未認定', RANK_COLORS[me.認定] || '') : ''}</div>
        ${name && !me ? '<p class="error">この名前はメンバーにいません。選び直してください。</p>' : ''}
        <label class="field">名前を選ぶ${nameSelect}</label>
        <p class="sub">この端末に保存されます。出欠の回答などで、最初からこの名前が選ばれます。</p>
      </div>

      <h2>自分の出欠</h2>
      ${!name ? '<p class="empty">名前を選ぶと、今後の予定の自分の出欠がここに出ます。</p>'
        : upcoming.length ? `<ul class="list">${myAnswers}</ul>` : '<p class="empty">今後の予定はありません。</p>'}

      <h2>自分用メモ</h2>
      <div class="card">
        <textarea id="my-memo" rows="5" aria-label="自分用メモ">${esc(localStorage.getItem(MY_MEMO_KEY) || '')}</textarea>
        <p class="sub">この端末だけに保存され、ほかの人には見えません。</p>
      </div>

      ${isSampleMode() ? '' : '<button type="button" id="logout" class="danger wide">ログアウト</button>'}`,
    mount() {
      document.getElementById('my-name').onchange = event => {
        rememberMyName(event.target.value);
        showToast(event.target.value ? `${event.target.value}で登録しました` : '名前の登録を外しました');
        render({ keepPosition: true });
      };
      document.getElementById('my-memo').oninput = event => localStorage.setItem(MY_MEMO_KEY, event.target.value);
      const logoutButton = document.getElementById('logout');
      if (logoutButton) logoutButton.onclick = () => {
        if (confirm('ログアウトしますか？')) {
          logout();
          location.hash = '#/';
          render();
        }
      };
    },
  };
}

// マイページから、その場で ○△× を回答する（メモは今のものを残す）
ACTIONS['quick-answer'] = (d, data) => {
  const name = myName();
  const old = data.出欠.find(a => a.予定ID === d.id && a.名前 === name) || {};
  saveNow(() => answerAttendance({ 予定ID: d.id, 名前: name, 回答: d.mark, メモ: old.メモ || '' }), `${d.mark} で回答しました`);
};
