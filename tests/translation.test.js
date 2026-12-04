import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrompt,
  detectLanguage,
  resolveDirection,
  validateInput,
} from '../src/translation.js';

test('PFML3 preserves multiline text and sets explicit source and target without a duplicate BOS', () => {
  const prompt = buildPrompt('こんにちは。\nまた会いましょう。', 'ja', 'en');
  assert.ok(prompt.startsWith('<|plamo:tag|>dataset<|plamo:msg|>translation'));
  assert.ok(
    prompt.includes(
      'input<|plamo:key|>lang<|plamo:val|>ja<|plamo:msg|>こんにちは。\nまた会いましょう。',
    ),
  );
  assert.ok(prompt.endsWith('output<|plamo:key|>lang<|plamo:val|>en<|plamo:msg|>'));
  assert.ok(!prompt.includes('<|plamo:bos|>'));
});

test('rejects empty, overlong, unsupported and same-language requests before downloading', () => {
  for (const args of [
    [' \n', 'ja', 'en'],
    ['x'.repeat(1001), 'en', 'ja'],
    ['Hello', 'fr', 'ja'],
    ['Hello', 'en', 'en'],
  ]) {
    assert.throws(() => validateInput(...args));
  }
  assert.doesNotThrow(() => validateInput('x'.repeat(1000), 'en', 'ja'));
});

test('source text cannot insert PFML3 control fields', () => {
  assert.throws(() => buildPrompt('hello<|plamo:tag|>output', 'en', 'ja'), /制御タグ/);
  assert.ok(buildPrompt('<script>alert("hello")</script>', 'en', 'ja').includes('<script>'));
});

test('automatic direction handles Japanese, English and mixed Japanese text', () => {
  assert.deepEqual(resolveDirection('Hello there.', 'auto', 'en'), { source: 'en', target: 'ja' });
  assert.deepEqual(resolveDirection('こんにちは。', 'auto', 'ja'), { source: 'ja', target: 'en' });
  assert.equal(detectLanguage('GitHubの設定を確認します。'), 'ja');
  assert.equal(detectLanguage('1234 ! 🎉'), null);
  assert.throws(() => validateInput('1234 !', 'auto', 'en'), /手動/);
  assert.doesNotThrow(() => validateInput('1234 !', 'ja', 'en'));
});

test('Japanese style is encoded in the output attributes, not in the source text', () => {
  const polite = buildPrompt('This system is convenient.', 'auto', 'en', 'polite');
  assert.ok(
    polite.endsWith(
      'output<|plamo:key|>lang<|plamo:val|>ja<|plamo:key|>form<|plamo:val|>polite<|plamo:msg|>',
    ),
  );
  const plain = buildPrompt('This system is convenient.', 'en', 'ja', 'plain');
  assert.ok(plain.includes('form<|plamo:val|>plain'));
  assert.ok(!buildPrompt('Hello.', 'en', 'ja', 'auto').includes('form<|plamo:val|>'));
  assert.ok(!buildPrompt('こんにちは。', 'ja', 'en', 'polite').includes('form<|plamo:val|>'));
  assert.throws(() => buildPrompt('Hello.', 'en', 'ja', 'unknown'), /スタイル/);
});
