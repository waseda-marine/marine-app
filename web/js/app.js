// アプリの入口。アドレスの # より後ろを見て、表示する画面を決める。
// 画面を増やすときは、js/ にファイルを作り、ここと index.html に1行ずつ足す。
const SCREENS = {
  '': homeScreen,
  members: membersScreen,
  maintenance: maintenanceScreen,
  task: taskScreen,
  equipment: equipmentScreen,
  calendar: calendarScreen,
  boats: boatsScreen,
  docs: docsScreen,
  handover: handoverScreen,
  notices: noticesScreen,
  search: searchScreen,
};

const roleSelect = document.getElementById('role');
let lastScreen = null;
let currentData = null; // 今表示しているデータ。ボタンが押されたときに使う

// "#/boats/1110" → ['boats', '1110']
function currentRoute() {
  try {
    return location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  } catch {
    return [''];
  }
}

// showLogout: 右上の「ログアウト」を出すか（ホーム画面だけ）
function setHeader(title, showBack, backHref = '#/', showLogout = false) {
  document.getElementById('title').textContent = title;
  const back = document.getElementById('back');
  back.hidden = !showBack;
  back.href = backHref;
  document.getElementById('logout').hidden = !showLogout || isSampleMode();
}

function loginScreen(message = '') {
  setHeader('早稲田マリン', false);
  document.querySelector('.tabbar').hidden = true;
  const main = document.getElementById('main');
  main.innerHTML = `
    <form id="login" class="card">
      <h2>ログイン</h2>
      <p class="sub">部員用のパスコードを入力してください。一度入れると、この端末では次回から自動で入れます。</p>
      <label>パスコード<input id="passcode" type="password" autocomplete="current-password" required></label>
      <p id="login-error" class="error" role="alert">${esc(message)}</p>
      <button class="button" type="submit">ログイン</button>
    </form>`;
  document.getElementById('login').onsubmit = async event => {
    event.preventDefault();
    const button = event.target.querySelector('button');
    button.disabled = true;
    try {
      await login(document.getElementById('passcode').value);
      render();
    } catch (error) {
      document.getElementById('login-error').textContent = error.message;
      button.disabled = false;
    }
  };
}

// options.keepPosition が true なら、スクロール位置を動かさない（保存したあとなど）
async function render(options = {}) {
  const main = document.getElementById('main');
  document.querySelector('.samplebar').hidden = !isSampleMode();
  if (!isLoggedIn()) return loginScreen();
  document.querySelector('.tabbar').hidden = false;

  try {
    if (!main.innerHTML) main.innerHTML = '<p class="empty">読み込み中…</p>';
    const data = await loadData({ force: options.force === true });
    currentData = data;
    const [name, ...args] = currentRoute();
    const id = Object.keys(SCREENS).includes(name) ? name : '';
    const screen = SCREENS[id](data, args);

    setHeader(screen.title, Boolean(id), screen.back || '#/', id === '');
    document.title = id ? `${screen.title}｜早稲田マリン` : '早稲田マリン';
    document.querySelectorAll('.tabbar a').forEach(a => {
      if (a.dataset.tab === (id || 'home')) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    main.innerHTML = screen.html;
    if (screen.mount) screen.mount();
    // カレンダーの中で日付を押したときは、見ている位置を動かさない
    const samePlace = (screen.keepScroll || options.keepPosition === true) && lastScreen === id;
    if (!samePlace) scrollTo(0, 0);
    lastScreen = id;
  } catch (error) {
    console.error(error);
    if (!isLoggedIn()) return loginScreen(error.message);
    main.innerHTML = `<p class="empty">${esc(error instanceof ApiError ? error.message : 'データを表示できませんでした。')}</p>
      <button class="button" type="button" onclick="render({ force: true })">もう一度読み込む</button>`;
  }
}

// 裏で読んだ最新データが届いたら描き直す。フォームを開いている・入力中のときは邪魔をしない（次に画面を開いたときに反映）
onFreshData = () => {
  const active = document.activeElement;
  const typing = active && active.closest('#main') && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName);
  if (!document.getElementById('sheet').open && !typing) render({ keepPosition: true });
};
document.getElementById('logout').onclick = () => {
  if (confirm('ログアウトしますか？')) {
    logout();
    render();
  }
};
roleSelect.onchange = () => render();
addEventListener('hashchange', () => render());

// 画面の中のボタン（data-action を持つもの）が押されたら、ACTIONS の処理を呼ぶ
document.getElementById('main').addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (!target || !ACTIONS[target.dataset.action] || !currentData) return;
  event.preventDefault();
  ACTIONS[target.dataset.action](target.dataset, currentData);
});
// アプリに戻ってきたときに、古いデータなら読み直す
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') render({ keepPosition: true });
});
render();

// ホーム画面に置いたときに使う仕組み（sw.js）を登録する。https で開いたときだけ動く
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
