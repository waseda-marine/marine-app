// メンバー: 1つのシートを、期ごとのタブとOBのタブに分けて表示する

const RANK_COLORS = {
  '未認定': '',
  '仮クルー': 'orange',
  '認定クルー': 'blue',
  '認定スキッパー': 'green',
  'インストラクター': 'purple',
};
const RANKS = Object.keys(RANK_COLORS);

// OBかどうか。期が「OB」、60期以前、または現役終了年の翌年1月1日を過ぎた人
function isOB(member, data) {
  const term = String(member.期 ?? '').trim();
  if (term === 'OB') return true;
  const number = parseInt(term, 10);
  if (number <= 60) return true;
  const row = data.期.find(k => k.期 === term);
  return Boolean(row && row.現役終了年 && new Date().getFullYear() > Number(row.現役終了年));
}

function activeMembers(data) {
  return data.メンバー.filter(m => !isOB(m, data));
}

// 期の並び。数字の期は古い順、「OB」は最後
function termOrder(a, b) {
  return (parseInt(a, 10) || 9999) - (parseInt(b, 10) || 9999);
}

function membersScreen(data, [selected]) {
  const terms = uniqueValues(activeMembers(data), '期').sort(termOrder);
  const names = [...terms, 'OB'];
  const current = names.includes(selected) ? selected : names[0];

  let body;
  if (current === 'OB') {
    const obs = data.メンバー.filter(m => isOB(m, data));
    // 期の値ごとに見出しを付ける。新しい期から順に（「59期」の次に「59期以前」）。数字のない値は最後
    body = uniqueValues(obs, '期').map(String).sort(obTermOrder).map(t => `<h2>${esc(t)}</h2>`
      + memberList(obs.filter(m => String(m.期) === t))).join('')
      || '<p class="empty">OBはまだ登録されていません。</p>';
  } else {
    body = memberList(data.メンバー.filter(m => m.期 === current && !isOB(m, data)));
  }
  return {
    title: 'メンバー',
    html: tabs(names.map(n => [n, link('members', n)]), current)
      + body + addButton('member-add', '＋ メンバーを追加', { term: current }),
  };
}

function obTermOrder(a, b) {
  const na = parseInt(a, 10);
  const nb = parseInt(b, 10);
  if (isNaN(na) || isNaN(nb)) return isNaN(na) - isNaN(nb) || a.localeCompare(b, 'ja');
  return nb - na || a.length - b.length;
}

// 認定の高い順。同じ認定の中は名前の50音順（シートに「よみ」列があれば、それで並べる）
const nameCollator = new Intl.Collator('ja', { numeric: true });
function sortMembers(rows) {
  const level = m => RANKS.indexOf(m.認定 || '未認定');
  return [...rows].sort((a, b) => level(b) - level(a)
    || nameCollator.compare(String(a.よみ || a.名前 || ''), String(b.よみ || b.名前 || '')));
}

function memberList(rows) {
  return list(sortMembers(rows), m => `
    <div class="row member"><span class="who"><span class="name">${esc(m.名前)}</span>${m.役職 ? `<span class="sub">${esc(m.役職)}</span>` : ''}</span>
      <span class="right">${badge(m.認定 || '未認定', RANK_COLORS[m.認定] || '')}${actionButton('member-edit', '編集', { id: m.ID })}</span></div>
    ${m.備考 ? `<p class="sub pre">${esc(m.備考)}</p>` : ''}`, 'メンバーはまだ登録されていません。');
}

function memberForm(data, member) {
  const terms = [...uniqueValues(data.メンバー, '期'), ...data.期.map(k => k.期), 'OB'];
  openForm({
    title: member.ID ? `${member.名前}さんを編集` : 'メンバーを追加',
    values: member,
    fields: [
      { name: '名前', required: true },
      { name: '期', required: true, suggest: terms },
      { name: '認定', type: 'select', options: RANKS, required: true, value: '未認定' },
      { name: '役職' },
      { name: '備考', type: 'textarea' },
    ],
    onSubmit: values => saveRecord('メンバー', { ...values, ID: member.ID }),
    onDelete: member.ID && (() => removeRecord('メンバー', member.ID)),
    deleteMessage: `${member.名前}さんをメンバーから削除しますか？`,
  });
}

ACTIONS['member-add'] = (d, data) => memberForm(data, { 期: d.term === 'OB' ? 'OB' : d.term });
ACTIONS['member-edit'] = (d, data) => memberForm(data, data.メンバー.find(m => m.ID === d.id) || {});
