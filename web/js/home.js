// ホーム: ヘッダーの下にお知らせの通知、その下にメニューのタイル

function homeScreen(data) {
  const today = toYmd(new Date());
  // 「ホームの上部に表示する」にチェックがあり、掲載終了日を過ぎていないお知らせ。新しいものが上
  const banners = sortedNotices(data)
    .filter(n => isTrue(n.バナー表示) && (!n.掲載終了日 || n.掲載終了日 >= today));
  const unread = unreadNotices(data).length;

  // [アドレス, 名前, 追加のクラス, バッジ]
  const tiles = [
    ['members', 'メンバー'],
    ['maintenance', '整備'],
    ['equipment', '備品'],
    ['calendar', '予定表'],
    ['boats', '船管理'],
    ['docs', '資料'],
  ];
  if (currentRole() === '幹部' && data.引継ぎ資料) tiles.push(['handover', '引継ぎ']);
  // 0件でも出す。バナーからも同じ一覧へ行ける。まだ見ていないお知らせがあれば件数を出す
  tiles.push(['notices', 'お知らせ', 'notice-tile', unread ? `<span class="newbadge">新着 ${unread}</span>` : '']);

  return {
    title: '早稲田マリン',
    html: `
      ${banners.length ? `<div class="banners">${banners.map(n => `<a class="banner ${isUnread(n) ? 'unread' : ''}" href="#/notices">
        <span class="banner-head"><span>${isUnread(n) ? '<span class="newbadge">新着</span> ' : ''}お知らせ</span><span>${esc(shortDate(n.投稿日時))}</span></span>
        <span class="banner-title">${esc(n.タイトル)}</span>
        ${n.本文 ? `<span class="banner-body">${esc(n.本文)}</span>` : ''}</a>`).join('')}</div>` : ''}
      <nav class="tiles" aria-label="メニュー">${tiles.map(([id, name, className = '', extra = '']) =>
        `<a href="#/${id}" class="${className}">${name}${extra}</a>`).join('')}</nav>`,
  };
}
