import './style.css';
import { renderIcons } from './icons.js';
import { LANGUAGES, MAX_CHARACTERS, SAMPLES, validateInput } from './translation.js';

renderIcons();

const $ = (id) => document.getElementById(id);
const source = $('source-text');
const output = $('translated-text');
const sourceLanguage = $('source-language');
const targetLanguage = $('target-language');
const submit = $('translate');
const cancel = $('cancel');
const copy = $('copy');
const notice = $('notice');
let busy = false;
let activeController;
let enginePromise;
let runId = 0;
let copyFeedbackTimer;

function resetCopyFeedback() {
  clearTimeout(copyFeedbackTimer);
  $('copy-label').textContent = 'コピー';
}

function showNotice(message) {
  notice.textContent = message;
  notice.hidden = !message;
}

function syncControls() {
  const length = source.value.length;
  const invalid = length > MAX_CHARACTERS;
  $('character-count').textContent = `${length.toLocaleString()} / 1,000`;
  source.setAttribute('aria-invalid', String(invalid));
  if (invalid) showNotice('入力は1,000文字までです。文章を短く分けて翻訳してください。');
  source.readOnly = busy;
  sourceLanguage.disabled = busy;
  targetLanguage.disabled = busy;
  $('swap').disabled = busy;
  $('clear').disabled = busy || !length;
  $('sample').disabled = busy;
  submit.disabled = busy || !source.value.trim() || invalid;
  cancel.hidden = !busy;
  cancel.disabled = false;
  copy.disabled = busy || !output.value;
  $('translate-label').textContent = busy ? '処理中…' : '翻訳する';
  $('output-panel').setAttribute('aria-busy', String(busy));
  output.lang = targetLanguage.value;
  source.lang = sourceLanguage.value;
}

function invalidateResult() {
  output.value = '';
  $('result-status').textContent = '';
  resetCopyFeedback();
  showNotice('');
  syncControls();
}

source.addEventListener('input', invalidateResult);
sourceLanguage.addEventListener('change', () => {
  if (sourceLanguage.value === targetLanguage.value) {
    targetLanguage.value = sourceLanguage.value === 'ja' ? 'en' : 'ja';
  }
  invalidateResult();
});
targetLanguage.addEventListener('change', () => {
  if (sourceLanguage.value === targetLanguage.value) {
    sourceLanguage.value = targetLanguage.value === 'ja' ? 'en' : 'ja';
  }
  invalidateResult();
});

$('swap').addEventListener('click', () => {
  [sourceLanguage.value, targetLanguage.value] = [targetLanguage.value, sourceLanguage.value];
  // Only put a completed translation back into the input. Never reuse a stale result.
  if (output.value) source.value = output.value;
  invalidateResult();
  source.focus();
});

$('sample').addEventListener('click', () => {
  source.value = SAMPLES[sourceLanguage.value];
  invalidateResult();
  source.focus();
});

$('clear').addEventListener('click', () => {
  source.value = '';
  invalidateResult();
  source.focus();
});

copy.addEventListener('click', async () => {
  const text = output.value;
  resetCopyFeedback();
  try {
    await navigator.clipboard.writeText(text);
    if (output.value !== text) return;
    $('copy-label').textContent = 'コピーしました';
    copyFeedbackTimer = setTimeout(resetCopyFeedback, 2200);
  } catch {
    output.focus();
    output.select();
    showNotice(
      'クリップボードにアクセスできませんでした。選択された翻訳結果を手動でコピーしてください。',
    );
  }
});

cancel.addEventListener('click', () => {
  cancel.disabled = true;
  $('result-status').textContent = '中止しています…';
  activeController?.abort();
});

source.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    if (!submit.disabled) $('translate-form').requestSubmit();
  }
});

function updateProgress(event) {
  const badge = $('model-badge');
  const status = $('model-status');
  const progressArea = $('progress-area');
  badge.classList.remove('ready');
  if (event.phase === 'download') {
    badge.textContent = 'ダウンロード中';
    status.textContent = 'モデルをダウンロードしています。初回は通信環境によって数分かかります。';
    progressArea.hidden = false;
    if (event.total > 0) {
      const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
      $('download-progress').value = percent;
      $('progress-label').textContent = `${percent}%`;
    } else {
      $('download-progress').removeAttribute('value');
      $('progress-label').textContent = '準備中';
    }
  } else if (event.phase === 'load') {
    badge.textContent = '読み込み中';
    status.textContent = 'モデルをメモリーに読み込んでいます。もう少しお待ちください。';
    progressArea.hidden = false;
    $('download-progress').removeAttribute('value');
    $('progress-label').textContent = '';
  } else if (event.phase === 'translate') {
    badge.textContent = '準備完了';
    badge.classList.add('ready');
    status.textContent = 'モデルを読み込みました。この端末の中だけで翻訳しています。';
    progressArea.hidden = true;
    $('result-status').textContent = '翻訳中…';
  }
}

$('translate-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  const text = source.value;
  const from = sourceLanguage.value;
  const to = targetLanguage.value;
  try {
    validateInput(text, from, to);
  } catch (error) {
    showNotice(error.message);
    return;
  }
  const thisRun = ++runId;
  const controller = new AbortController();
  activeController = controller;
  invalidateResult();
  busy = true;
  syncControls();
  $('result-status').textContent = '準備中…';
  updateProgress({ phase: 'load' });
  try {
    enginePromise ??= import('./engine.js').then(({ createTranslator }) => createTranslator());
    const engine = await enginePromise;
    controller.signal.throwIfAborted();
    const result = await engine.translate({
      text,
      source: from,
      target: to,
      signal: controller.signal,
      onProgress: (progress) => {
        if (thisRun === runId && !controller.signal.aborted) updateProgress(progress);
      },
      onToken: (text) => {
        if (thisRun === runId && !controller.signal.aborted) output.value = text;
      },
    });
    controller.signal.throwIfAborted();
    if (thisRun !== runId) return;
    output.value = result.text;
    $('result-status').textContent =
      `${LANGUAGES[from]} → ${LANGUAGES[to]} · ${result.seconds.toFixed(1)}秒`;
    $('model-status').textContent = 'モデルは準備できています。続けて翻訳できます。';
    if (result.truncated) {
      showNotice(
        '出力の長さの上限に達しました。表示されている翻訳は途中までです。文章を短く分けて、もう一度翻訳してください。',
      );
    }
  } catch (error) {
    if (thisRun !== runId) return;
    // A cancelled or failed translation must never look like a complete result.
    output.value = '';
    $('model-badge').classList.remove('ready');
    $('model-badge').textContent = '未読み込み';
    if (controller.signal.aborted || error.name === 'AbortError') {
      $('result-status').textContent = '中止しました';
      $('model-status').textContent =
        '処理を中止しました。「翻訳する」で再開できます。取得済みのモデルは再利用されます。';
    } else {
      $('result-status').textContent = '翻訳できませんでした';
      $('model-status').textContent =
        '読み込みに失敗しました。通信環境と空きメモリーを確認して、もう一度お試しください。';
      showNotice(error.message || '翻訳に失敗しました。ページを再読み込みしてお試しください。');
    }
    // Retry a failed dynamic import as well as failed model initialization.
    enginePromise = undefined;
  } finally {
    if (thisRun === runId) {
      busy = false;
      activeController = undefined;
      $('progress-area').hidden = true;
      syncControls();
    }
  }
});

syncControls();
