// お知らせ: 新しいものが上。投稿・編集・削除は幹部だけ
function sortedNotices(data) {
  return [...data.お知らせ].sort((a, b) => compareDate(b.投稿日時, a.投稿日時));
}

function noticesScreen(data) {
  const officer = currentRole() === '幹部';
  return {
    title: 'お知らせ',
    html: (officer ? addButton('notice-add', '＋ お知らせを投稿') : '') + list(sortedNotices(data), n => `
      <div class="row"><span class="name">${esc(n.タイトル)}</span>${officer ? actionButton('notice-edit', '編集', { id: n.ID }) : ''}</div>
      <p class="pre">${esc(n.本文)}</p>
      <p class="sub">${esc(shortDate(n.投稿日時))} ${esc(n.投稿者)}${
        officer && isTrue(n.バナー表示) ? `　ホームに表示${n.掲載終了日 ? `（${esc(shortDate(n.掲載終了日))}まで）` : ''}` : ''}</p>`,
      'お知らせはまだありません。'),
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
