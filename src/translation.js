export const MAX_CHARACTERS = 1000;
export const LANGUAGES = { ja: '日本語', en: '英語' };
export const STYLES = {
  auto: 'おまかせ',
  polite: '丁寧（です・ます）',
  plain: '常体（だ・である）',
};
export const SAMPLES = {
  ja: '言葉が違っても、気持ちはきっと伝わる。今日はどんな一日でしたか？',
  en: 'A different language can open a new world. What would you like to explore today?',
};

// This intentionally detects only the supported Japanese/English pair. For mixed
// text, Japanese script takes precedence over Latin words such as product names.
export function detectLanguage(text) {
  if (/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(text)) return 'ja';
  if (/\p{Script=Latin}/u.test(text)) return 'en';
  return null;
}

export function resolveDirection(text, source, target) {
  if (!Object.hasOwn(LANGUAGES, target)) {
    throw new Error('日本語または英語を選択してください。');
  }
  if (source === 'auto') {
    const detected = detectLanguage(text);
    if (!detected) throw new Error('言語を判定できません。翻訳する言語を手動で選択してください。');
    return { source: detected, target: detected === 'ja' ? 'en' : 'ja' };
  }
  if (!Object.hasOwn(LANGUAGES, source)) throw new Error('日本語または英語を選択してください。');
  if (source === target) throw new Error('翻訳前と翻訳後で異なる言語を選択してください。');
  return { source, target };
}

export function validateInput(text, source, target, style = 'auto') {
  if (!text.trim()) throw new Error('翻訳したい文章を入力してください。');
  if (text.length > MAX_CHARACTERS) throw new Error('文章は1,000文字以内で入力してください。');
  if (!Object.hasOwn(STYLES, style)) throw new Error('対応する翻訳スタイルを選択してください。');
  if (/<\|plamo:[^|]*\|>/.test(text)) {
    throw new Error('モデルの制御タグ（<|plamo:…|>）を含む文章は翻訳できません。');
  }
  return resolveDirection(text, source, target);
}

// Official PFML3 format. llama.cpp adds BOS; do not insert it a second time.
export function buildPrompt(text, source, target, style = 'auto') {
  const direction = validateInput(text, source, target, style);
  const form =
    direction.target === 'ja' && style !== 'auto' ? `<|plamo:key|>form<|plamo:val|>${style}` : '';
  return (
    '<|plamo:tag|>dataset<|plamo:msg|>translation' +
    `<|plamo:tag|>input<|plamo:key|>lang<|plamo:val|>${direction.source}<|plamo:msg|>${text.trim()}` +
    `<|plamo:tag|>output<|plamo:key|>lang<|plamo:val|>${direction.target}${form}<|plamo:msg|>`
  );
}
