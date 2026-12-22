// Webアプリの入口。画面からは POST で { action, token, ... } のJSONが届く。

function doGet() {
  return toJson({ ok: true, message: '早稲田マリン アプリのAPIです。' });
}

function doPost(e) {
  let request;
  try {
    request = JSON.parse(e.postData.contents);
  } catch (error) {
    return toJson({ ok: false, error: 'リクエストの形が正しくありません。' });
  }

  try {
    if (request.action === 'login') return toJson(login(request.passcode));

    const session = verifyToken(request.token);
    if (!session) return toJson({ ok: false, error: 'unauthorized' });
    const role = session.role;

    switch (request.action) {
      case 'getAll':
        return toJson({ ok: true, role: role, data: cachedReadAll(role) });
      case 'save':
        return toJson(withFreshData(withLock(() => saveRecord(request.sheet, request.record || {}, role)), role));
      case 'remove':
        return toJson(withFreshData(withLock(() => removeRecord(request.sheet, request.id, role)), role));
      case 'answer':
        return toJson(withFreshData(withLock(() => saveAttendance(request.record || {})), role));
      case 'uploadPhoto':
        return toJson(uploadPhoto(request.file || {}));
      case 'uploadFile':
        return toJson(uploadFile(request.file || {}, request.place, role));
      default:
        return toJson({ ok: false, error: '知らない操作です: ' + request.action });
    }
  } catch (error) {
    console.error(error);
    return toJson({ ok: false, error: error.message || 'サーバーでエラーが起きました。' });
  }
}

function toJson(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

// 同時に書き込んで行が壊れないよう、1人ずつ順番に処理する
function withLock(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('混み合っています。少し待ってからもう一度保存してください。');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function prop(name) {
  return PropertiesService.getScriptProperties().getProperty(name);
}

function formatNow(pattern) {
  return Utilities.formatDate(new Date(), TIME_ZONE, pattern);
}

// 書き込んだあと、キャッシュを捨てて最新の全データを返事に入れる（画面が読み直しのためにもう1回呼ばなくてよい）
function withFreshData(result, role) {
  clearDataCache();
  result.data = cachedReadAll(role);
  return result;
}
