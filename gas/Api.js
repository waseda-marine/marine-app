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
        return toJson({ ok: true, role: role, data: readAll(role) });
      case 'save':
        return toJson(withLock(() => saveRecord(request.sheet, request.record || {}, role)));
      case 'remove':
        return toJson(withLock(() => removeRecord(request.sheet, request.id, role)));
      case 'answer':
        return toJson(withLock(() => saveAttendance(request.record || {})));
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
