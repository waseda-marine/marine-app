// 全データの読み出しを速くするためのキャッシュ（CacheService）。
// 1回読んだ全データを権限ごとに5分間とっておき、次からはシートを読まずに返す。
// アプリから書き込んだとき、シートを直接編集したとき（installTriggers で入れるトリガー）、毎朝の処理のときに捨てる。
// パスコードの確認（verifyToken）は毎回これより前に行うので、キャッシュがあっても確認は弱くならない。

const CACHE_SECONDS = 300;
const CACHE_CHUNK = 30000; // 1つの値に入れる文字数（CacheService は1つ100KBまで）

function cachedReadAll(role) {
  const cache = CacheService.getScriptCache();
  const version = cache.get('data-version') || '0';
  const prefix = 'data:' + version + ':' + role;
  const count = Number(cache.get(prefix + ':n') || 0);
  if (count) {
    const keys = [];
    for (let i = 0; i < count; i++) keys.push(prefix + ':' + i);
    const parts = cache.getAll(keys);
    if (keys.every(k => parts[k] !== undefined)) return JSON.parse(keys.map(k => parts[k]).join(''));
  }

  const data = readAll(role);
  try {
    const text = JSON.stringify(data);
    const values = {};
    let n = 0;
    for (let i = 0; i < text.length; i += CACHE_CHUNK) values[prefix + ':' + n++] = text.slice(i, i + CACHE_CHUNK);
    values[prefix + ':n'] = String(n);
    cache.putAll(values, CACHE_SECONDS);
  } catch (error) {
    console.warn('キャッシュに入れられませんでした: ' + error.message); // 大きすぎるときなど。読み出し自体は成功している
  }
  return data;
}

// キャッシュを捨てる（番号を変えると、前の番号のキャッシュは使われなくなる）
function clearDataCache() {
  CacheService.getScriptCache().put('data-version', String(Date.now()), 21600);
}
