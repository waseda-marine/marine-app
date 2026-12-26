// 追加・編集フォームの共通部品。
//
// 画面のボタンは actionButton('名前', '表示', { id: … }) で作り、押されたときの処理は
// ACTIONS['名前'] = (dataset, data) => { … } に書く（各画面のファイルで登録する）。
// フォームは openForm({ title, fields, values, onSubmit, onDelete }) で開く。

const ACTIONS = {};
const MY_NAME_KEY = 'marine-my-name';

// 画面に置くボタン。data の中身は押されたときに dataset で受け取れる
function actionButton(action, label, data = {}, className = 'mini') {
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `<button type="button" class="${className}" data-action="${action}"${attrs}>${esc(label)}</button>`;
}

function addButton(action, label, data = {}) {
  return actionButton(action, label, data, 'add');
}

// この端末に登録した自分の名前（マイページで選ぶ。出欠や記入者の初期値に使う）
function myName() {
  return localStorage.getItem(MY_NAME_KEY) || '';
}

function rememberMyName(name) {
  if (name) localStorage.setItem(MY_NAME_KEY, name);
  else localStorage.removeItem(MY_NAME_KEY);
}

function todayYmd() {
  return toYmd(new Date());
}

// ---- フォーム ----
// fields の1つ = { name: 列名, label, type, options, required, help, suggest }
// type: text（省略時）/ textarea / number / date / time / url / select / radio / checkbox / multi / photo

function openForm({ title, fields, values = {}, submitLabel = '保存', onSubmit, onDelete, deleteMessage, onMount }) {
  const dialog = document.getElementById('sheet');
  dialog.innerHTML = `
    <form class="form" novalidate>
      <div class="formhead">
        <h2 tabindex="-1" autofocus>${esc(title)}</h2>
        <button type="button" class="close" data-close aria-label="閉じる">×</button>
      </div>
      ${fields.map((f, i) => fieldHtml(f, values[f.name] ?? f.value ?? '', i)).join('')}
      <p class="error" role="alert"></p>
      <div class="formfoot">
        ${onDelete ? '<button type="button" class="danger" data-delete>削除</button>' : '<span></span>'}
        <button type="submit" class="button">${esc(submitLabel)}</button>
      </div>
    </form>`;
  const form = dialog.querySelector('form');
  const error = form.querySelector('.error');
  const buttons = () => form.querySelectorAll('button');

  const run = async (task, message) => {
    error.textContent = '';
    buttons().forEach(b => { b.disabled = true; });
    // 押したボタンに「保存中…」などを出す（待っていることが分かるように）
    const submitButton = form.querySelector(message === '削除しました' ? '[data-delete]' : 'button[type=submit]');
    const label = submitButton.textContent;
    submitButton.textContent = message === '削除しました' ? '削除中…' : '保存中…';
    try {
      const result = await task();
      dialog.close();
      showToast(result && result.warning ? result.warning : message, Boolean(result && result.warning));
      render({ keepPosition: true });
    } catch (e) {
      error.textContent = e.message;
      buttons().forEach(b => { b.disabled = false; });
      submitButton.textContent = label;
    }
  };

  form.onsubmit = event => {
    event.preventDefault();
    if (form.dataset.uploading) {
      error.textContent = '写真のアップロードが終わるまで待ってください。';
      return;
    }
    const missing = fields.filter(f => f.required && !String(collectField(form, f)).trim()).map(f => f.label || f.name);
    if (missing.length) {
      error.textContent = `${missing.join('・')} を入力してください。`;
      return;
    }
    const result = {};
    fields.forEach(f => { result[f.name] = collectField(form, f); });
    run(() => onSubmit(result), '保存しました');
  };
  form.querySelector('[data-close]').onclick = () => dialog.close();
  const del = form.querySelector('[data-delete]');
  if (del) del.onclick = () => {
    if (confirm(deleteMessage || 'この項目を削除しますか？')) run(onDelete, '削除しました');
  };
  form.querySelectorAll('.photo input[type=file]').forEach(input => { input.onchange = () => handlePhoto(form, input); });
  form.querySelectorAll('[data-photo-remove]').forEach(button => {
    button.onclick = () => setPhoto(button.closest('.photo'), '');
  });
  form.querySelectorAll('.multi').forEach(setupMulti);
  form.querySelectorAll('select[data-choice]').forEach(select => {
    select.onchange = () => {
      const input = select.parentElement.querySelector('input');
      input.hidden = select.value !== '__other';
      if (!input.hidden) input.focus();
    };
  });
  if (onMount) onMount(form);
  dialog.showModal();
}

function fieldHtml(f, value, index) {
  const id = `f${index}`;
  const label = `<span class="label">${esc(f.label || f.name)}</span>`;
  const help = f.help ? `<span class="help">${esc(f.help)}</span>` : '';
  const name = `name="${esc(f.name)}"`;
  const req = f.required ? 'required' : '';
  const list = f.suggest ? `list="${id}-list"` : '';
  const datalist = f.suggest ? `<datalist id="${id}-list">${[...new Set(f.suggest)].map(s => `<option value="${esc(s)}">`).join('')}</datalist>` : '';

  switch (f.type) {
    case 'textarea':
      return `<label class="field">${label}${help}<textarea ${name} rows="${f.rows || 3}" ${req}>${esc(value)}</textarea></label>`;
    case 'select': {
      const options = [...new Set([...(f.required ? [] : ['']), ...f.options, ...(value !== '' && !f.options.includes(value) ? [value] : [])])];
      return `<label class="field">${label}${help}<select ${name} ${req}>${options.map(o =>
        `<option value="${esc(o)}" ${String(o) === String(value) ? 'selected' : ''}>${esc(o === '' ? '（選ばない）' : o)}</option>`).join('')}</select></label>`;
    }
    case 'radio':
      return `<fieldset class="field"><legend>${label}</legend>${help}<div class="segments">${f.options.map(o =>
        `<label><input type="radio" ${name} value="${esc(o)}" ${String(o) === String(value) ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div></fieldset>`;
    case 'checkbox':
      return `<label class="field check"><input type="checkbox" ${name} ${isTrue(value) ? 'checked' : ''}> ${label}</label>${help}`;
    case 'multi': {
      // 選択肢は押して切り替えるチップ。groups = [[見出し, [選択肢…]], …] で見出しごとに分けられる。
      // collapse なら選択肢は折りたたみ、上に選んだものだけを並べる（押すと外せる）
      const chosen = splitList(value);
      const others = chosen.filter(v => !f.options.includes(v));
      const groups = f.groups || [['', f.options]];
      const chips = groups.map(([head, items]) => `<div class="chipgroup">${head ? `<span class="grouphead">${esc(head)}</span>` : ''}
        <div class="chips">${items.map(o => `<label class="chip"><input type="checkbox" ${name} value="${esc(o)}" ${chosen.includes(o) ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div></div>`).join('');
      return `<fieldset class="field multi"><legend>${label} <span class="count"></span></legend>${help}
        ${f.collapse ? `<div class="chosen chips" aria-live="polite"></div>
          <details><summary>${esc(f.pickLabel || '選ぶ')}</summary>${chips}</details>` : chips}
        <label class="other">その他（「、」で区切る）<input name="${esc(f.name)}__other" value="${esc(others.join('、'))}"></label></fieldset>`;
    }
    case 'choice': {
      // プルダウンから選ぶ。新しい値は「その他（自由入力）」を選ぶと入力欄が出る（表記ゆれを防ぐため）
      const options = [...new Set(f.options.map(String).filter(Boolean))].sort(nameCollator.compare);
      const isOther = value !== '' && !options.includes(String(value));
      return `<label class="field choice">${label}${help}<select data-choice="${esc(f.name)}">
        <option value="">（選ばない）</option>${options.map(o => `<option ${String(o) === String(value) ? 'selected' : ''}>${esc(o)}</option>`).join('')}
        <option value="__other" ${isOther ? 'selected' : ''}>その他（自由入力）</option></select>
        <input ${name} value="${esc(isOther ? value : '')}" placeholder="新しい${esc(f.label || f.name)}を入力" ${isOther ? '' : 'hidden'}></label>`;
    }
    case 'file':
      return `<label class="field">${label}${help}<input type="file" ${name} ${f.accept ? `accept="${esc(f.accept)}"` : ''}></label>`;
    case 'photo':
      // 写真は任意。選ぶ・差し替える・外すができる（外してもDriveのファイル自体は消さない）
      return `<div class="field photo">${label}${help}
        <input type="hidden" ${name} value="${esc(value)}">
        <div class="photo-now">${photoView(value) || '<span class="sub">写真なし</span>'}</div>
        <div class="photo-actions">
          <label class="mini photo-pick"><input type="file" accept="image/*"><span>${value ? '写真を差し替える' : '写真を選ぶ'}</span></label>
          <button type="button" class="mini" data-photo-remove ${value ? '' : 'hidden'}>写真を外す</button>
        </div></div>`;
    default: {
      const type = ['number', 'date', 'time', 'url'].includes(f.type) ? f.type : 'text';
      const extra = type === 'number' ? 'inputmode="numeric"' : '';
      return `<label class="field">${label}${help}<input type="${type}" ${name} value="${esc(value)}" ${req} ${list} ${extra}>${datalist}</label>`;
    }
  }
}

// 複数選択の欄: 選んだ数と、選んだものの一覧（押すと外れる）をいつも最新にする
function setupMulti(box) {
  const inputs = [...box.querySelectorAll('.chipgroup input')];
  const chosen = box.querySelector('.chosen');
  const update = () => {
    const checked = inputs.filter(i => i.checked);
    box.querySelector('.count').textContent = checked.length ? `（${checked.length}）` : '';
    if (!chosen) return;
    chosen.innerHTML = checked.map(i => `<button type="button" class="chip on" data-value="${esc(i.value)}"
      aria-label="${esc(i.value)}を外す">${esc(i.value)} ×</button>`).join('');
  };
  inputs.forEach(i => { i.onchange = update; });
  if (chosen) chosen.onclick = event => {
    const button = event.target.closest('button[data-value]');
    const input = button && inputs.find(i => i.value === button.dataset.value);
    if (input) { input.checked = false; update(); }
  };
  update();
}

// "A、B, C" → ['A', 'B', 'C']（昔の手書きはカンマ区切りもある）
function splitList(value) {
  return String(value ?? '').split(/[、,，]/).map(s => s.trim()).filter(Boolean);
}

function collectField(form, f) {
  const els = [...form.querySelectorAll(`[name="${CSS.escape(f.name)}"]`)];
  switch (f.type) {
    case 'checkbox':
      return els[0].checked;
    case 'file':
      return els[0].files[0] || '';
    case 'choice': {
      const picked = form.querySelector(`[data-choice="${CSS.escape(f.name)}"]`).value;
      return picked === '__other' ? els[0].value.trim() : picked;
    }
    case 'radio':
      return (els.find(e => e.checked) || {}).value || '';
    case 'multi': {
      const other = form.querySelector(`[name="${CSS.escape(f.name + '__other')}"]`).value;
      return [...new Set([...els.filter(e => e.checked).map(e => e.value), ...splitList(other)])].join('、');
    }
    case 'textarea':
      return els[0].value.replace(/\s+$/, '');
    default:
      return els[0].value.trim();
  }
}

// 写真を選んだら、長い辺を1600pxまで縮めてからアップロードし、URLをフォームに入れる
async function handlePhoto(form, input) {
  const file = input.files[0];
  if (!file) return;
  const box = input.closest('.photo');
  const now = box.querySelector('.photo-now');
  form.dataset.uploading = '1';
  now.innerHTML = '<span class="sub">アップロード中…</span>';
  try {
    const result = await uploadPhoto(await shrinkPhoto(file));
    if (!result.url) {
      now.innerHTML = '<span class="sub">仮データのあいだは写真は保存されません</span>';
    } else {
      setPhoto(box, result.url);
    }
  } catch (e) {
    now.innerHTML = `<span class="error">${esc(e.message)}</span>`;
  } finally {
    delete form.dataset.uploading;
    input.value = '';
  }
}

// 写真欄の中身を入れ替える（url が空なら写真なし）
function setPhoto(box, url) {
  box.querySelector('input[type=hidden]').value = url;
  box.querySelector('.photo-now').innerHTML = photoView(url) || '<span class="sub">写真なし</span>';
  box.querySelector('.photo-pick span').textContent = url ? '写真を差し替える' : '写真を選ぶ';
  box.querySelector('[data-photo-remove]').hidden = !url;
}

async function shrinkPhoto(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return {
    name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
    mimeType: 'image/jpeg',
    base64: canvas.toDataURL('image/jpeg', 0.85).split(',')[1],
  };
}

// ---- 知らせ ----

let toastTimer = null;
function showToast(message, isWarning = false) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = isWarning ? 'show warning' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.className = ''; }, isWarning ? 8000 : 2500);
}

// フォームを開かずにすぐ保存するボタン用（状態を進める、返却するなど）
async function saveNow(task, message = '保存しました') {
  try {
    const result = await task();
    showToast(result && result.warning ? result.warning : message, Boolean(result && result.warning));
    render({ keepPosition: true });
  } catch (e) {
    showToast(e.message, true);
  }
}

// フォームの選択肢によく使う一覧
function memberNames(data, { includeOB = false } = {}) {
  const active = activeMembers(data).map(m => m.名前);
  if (!includeOB) return active;
  return [...active, ...data.メンバー.filter(m => isOB(m, data)).map(m => m.名前)];
}

// 練習ログの参加者用: 期ごとに分けたメンバー（現役は期の古い順、最後にOB）
function memberGroups(data) {
  const active = activeMembers(data);
  const groups = uniqueValues(active, '期').sort(termOrder)
    .map(term => [term, sortMembers(active.filter(m => m.期 === term)).map(m => m.名前)]);
  const obs = sortMembers(data.メンバー.filter(m => isOB(m, data))).map(m => m.名前);
  if (obs.length) groups.push(['OB', obs]);
  return groups;
}
