export const MAX_CHARACTERS = 1000;
export const LANGUAGES = { ja: '日本語', en: '英語' };
export const SAMPLES = {
  ja: '言葉が違っても、気持ちはきっと伝わる。今日はどんな一日でしたか？',
  en: 'A different language can open a new world. What would you like to explore today?',
};

export function validateInput(text, source, target) {
  if (!Object.hasOwn(LANGUAGES, source) || !Object.hasOwn(LANGUAGES, target)) {
    throw new Error('日本語または英語を選択してください。');
  }
  if (source === target) throw new Error('翻訳前と翻訳後で異なる言語を選択してください。');
  if (!text.trim()) throw new Error('翻訳したい文章を入力してください。');
  if (text.length > MAX_CHARACTERS) throw new Error('文章は1,000文字以内で入力してください。');
  if (/<\|plamo:[^|]*\|>/.test(text)) {
    throw new Error('モデルの制御タグ（<|plamo:…|>）を含む文章は翻訳できません。');
  }
}

// Official PFML3 format. llama.cpp adds BOS; do not insert it a second time.
export function buildPrompt(text, source, target) {
  validateInput(text, source, target);
  return (
    '<|plamo:tag|>dataset<|plamo:msg|>translation' +
    `<|plamo:tag|>input<|plamo:key|>lang<|plamo:val|>${source}<|plamo:msg|>${text.trim()}` +
    `<|plamo:tag|>output<|plamo:key|>lang<|plamo:val|>${target}<|plamo:msg|>`
  );
}
