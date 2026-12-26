// お知らせ: 新しいものが上。投稿・編集・削除は幹部だけ
// 「新着」は端末ごと: お知らせ一覧を最後に開いたあとに投稿・更新されたもの
const NOTICES_SEEN_KEY = 'marine-notices-seen';

function sortedNotices(data) {
  return [...data.お知らせ].sort((a, b) => compareDate(b.投稿日時, a.投稿日時));
}

function noticeTime(n) {
  return String(n.更新日時 || n.投稿日時 || '');
}

function isUnread(n) {
  return noticeTime(n) > (localStorage.getItem(NOTICES_SEEN_KEY) || '');
}

function unreadNotices(data) {
  return data.お知らせ.filter(isUnread);
}

function noticesScreen(data) {
  const officer = currentRole() === '幹部';
  const newIds = unreadNotices(data).map(n => n.ID); // 開いた時点で新着だったもの（この画面では印を付ける）
  return {
    title: 'お知らせ',
    html: (officer ? addButton('notice-add', '＋ お知らせを投稿') : '') + list(sortedNotices(data), n => `
      <div class="row"><span class="name">${newIds.includes(n.ID) ? '<span class="newbadge">新着</span> ' : ''}${esc(n.タイトル)}</span>${officer ? actionButton('notice-edit', '編集', { id: n.ID }) : ''}</div>
      <p class="pre">${esc(n.本文)}</p>
      <p class="sub">${esc(shortDate(n.投稿日時))} ${esc(n.投稿者)}${
        officer && isTrue(n.バナー表示) ? `　ホームに表示${n.掲載終了日 ? `（${esc(shortDate(n.掲載終了日))}まで）` : ''}` : ''}</p>`,
      'お知らせはまだありません。'),
    // 一覧を開いたら、ここまでのお知らせは見たことにする
    mount() {
      const latest = data.お知らせ.map(noticeTime).sort().pop();
      if (latest && latest > (localStorage.getItem(NOTICES_SEEN_KEY) || '')) localStorage.setItem(NOTICES_SEEN_KEY, latest);
    },
  };
}

function noticeForm(data, notice) {
  openForm({
    title: notice.ID ? 'お知らせを編集' : 'お知らせを投稿',
    submitLabel: notice.ID ? '保存' : '投稿する',
    values: notice,
    fields: [
      { name: 'タイトル', required: true },
      { name: '本文', type: 'textarea', rows: 5 },
      { name: '投稿者', suggest: memberNames(data), value: myName() || '幹部' },
      { name: 'バナー表示', label: 'ホームの上部に表示する', type: 'checkbox', value: true },
      { name: '掲載終了日', type: 'date', help: 'この日までホームに表示します。空欄ならずっと表示' },
    ],
    onSubmit: values => saveRecord('お知らせ', { ...values, ID: notice.ID }),
    onDelete: notice.ID && (() => removeRecord('お知らせ', notice.ID)),
    deleteMessage: `お知らせ「${notice.タイトル}」を削除しますか？`,
  });
}

ACTIONS['notice-add'] = (d, data) => noticeForm(data, {});
ACTIONS['notice-edit'] = (d, data) => noticeForm(data, data.お知らせ.find(n => n.ID === d.id) || {});
