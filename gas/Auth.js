// ログインとトークン。
// トークンは「権限.有効期限.署名」。署名には今のパスワードも混ぜるので、
// パスワードを変えると、その権限の古いトークンは使えなくなる（全員が再入力になる）。

const ROLES = {
  general: { name: '一般', passcodeKey: 'GENERAL_PASSCODE' },
  officer: { name: '幹部', passcodeKey: 'OFFICER_PASSCODE' },
};

function login(passcode) {
  const cache = CacheService.getScriptCache();
  const failures = Number(cache.get('loginFailures') || 0);
  if (failures >= 20) {
    return { ok: false, error: '間違いが続いたため、ログインを一時的に止めています。10分ほど待ってから入力してください。' };
  }

  const code = String(passcode || '');
  // 幹部用を先に確かめる（同じ文字を設定した場合は幹部になる）
  const roleKey = ['officer', 'general'].find(key => code && code === prop(ROLES[key].passcodeKey));
  if (!roleKey) {
    cache.put('loginFailures', String(failures + 1), 600);
    Utilities.sleep(1000);
    return { ok: false, error: 'パスワードが違います。' };
  }

  const expires = Date.now() + TOKEN_DAYS * 24 * 60 * 60 * 1000;
  return { ok: true, role: ROLES[roleKey].name, token: [roleKey, expires, sign(roleKey, expires)].join('.') };
}

// 正しいトークンなら { role: '一般' | '幹部' }、だめなら null
function verifyToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [roleKey, expires, signature] = parts;
  if (!ROLES[roleKey] || !(Number(expires) > Date.now())) return null;
  let expected;
  try {
    expected = sign(roleKey, expires);
  } catch (error) {
    return null;
  }
  return signature === expected ? { role: ROLES[roleKey].name } : null;
}

function sign(roleKey, expires) {
  const secret = prop('TOKEN_SECRET');
  const passcode = prop(ROLES[roleKey].passcodeKey);
  if (!secret || !passcode) throw new Error('サーバーの準備が終わっていません（スクリプトプロパティ）。');
  const bytes = Utilities.computeHmacSha256Signature(
    roleKey + '|' + expires + '|' + passcode, secret, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}
