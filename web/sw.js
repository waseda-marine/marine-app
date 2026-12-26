// オフラインでも画面の骨組みだけは開けるようにするための仕組み（サービスワーカー）。
// いつもネットから最新のファイルを取るので、画面を直したときに番号を変える必要はない。js などのファイルを増やしたら、下の FILES にも足す。
// データ（Apps Script）は保存しない。毎回ネットから取る。
const CACHE = 'marine-v1';
const FILES = [
  './', 'index.html', 'manifest.json', 'css/style.css',
  'js/util.js', 'js/sample-data.js', 'js/api.js', 'js/forms.js', 'js/home.js',
  'js/members.js', 'js/maintenance.js', 'js/equipment.js', 'js/calendar.js',
  'js/boats.js', 'js/docs.js', 'js/notices.js', 'js/search.js', 'js/mypage.js', 'js/app.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// まずネットから取り（いつも最新の画面）、つながらないときだけ保存しておいたものを使う
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    fetch(request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true })
        .then(hit => hit || (request.mode === 'navigate' ? caches.match('index.html') : undefined)))
  );
});
