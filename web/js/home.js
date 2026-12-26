// ホーム: ヘッダーの下にお知らせの通知、その下にメニューのタイル

function homeScreen(data) {
  const today = toYmd(new Date());
  // 「ホームの上部に表示する」にチェックがあり、掲載終了日を過ぎていないお知らせ。新しいものが上
  const banners = sortedNotices(data)
    .filter(n => isTrue(n.バナー表示) && (!n.掲載終了日 || n.掲載終了日 >= today));

  // [アドレス, 名前]
  const tiles = [
    ['members', 'メンバー'],
    ['maintenance', '整備'],
    ['equipment', '備品'],
    ['calendar', '予定表'],
    ['boats', '船管理'],
    ['docs', '資料'],
  ];
  if (currentRole() === '幹部' && data.引継ぎ資料) tiles.push(['handover', '引継ぎ']);
  tiles.push(['notices', 'お知らせ']); // 0件でも出す。バナーからも同じ一覧へ行ける

  return {
    title: '早稲田マリン',
    html: `
      ${banners.length ? `<div class="banners">${banners.map(n => `<a class="banner" href="#/notices">
        <span class="banner-head"><span>お知らせ</span><span>${esc(shortDate(n.投稿日時))}</span></span>
        <span class="banner-title">${esc(n.タイトル)}</span>
        ${n.本文 ? `<span class="banner-body">${esc(n.本文)}</span>` : ''}</a>`).join('')}</div>` : ''}
      <nav class="tiles" aria-label="メニュー">${tiles.map(([id, name]) =>
        `<a href="#/${id}">${name}</a>`).join('')}</nav>`,
  };
}
