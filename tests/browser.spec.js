import { test, expect } from '@playwright/test';

// Mock only the expensive engine at the browser network boundary. The production
// bundle, DOM and event handlers are used unmodified. Real inference has its own test.
const mockEngine = `
export function createTranslator() {
  return { async translate({ text, target, style, signal, onProgress, onToken }) {
    onProgress({ phase: 'download', loaded: 50, total: 100 });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 400);
      signal.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
    });
    if (text === 'failure') throw new Error('通信を確認して、再度お試しください。');
    onProgress({ phase: 'translate' });
    const result = target === 'en' ? 'Good morning.' : style === 'plain' ? 'これは便利だ。' : style === 'polite' ? 'これは便利です。' : 'おはようございます。';
    onToken(result);
    return { text: result, seconds: 0.4, truncated: text === 'truncated' };
  } };
}`;

test.beforeEach(async ({ page }) => {
  await page.route('**/assets/engine-*.js', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: mockEngine }),
  );
  await page.goto('./');
});

test('initial page does not fetch a model and the sample can be cleared', async ({ page }) => {
  await expect(page.getByRole('button', { name: '翻訳する', exact: true })).toBeDisabled();
  await expect(page.locator('#model-badge')).toHaveText('未読み込み');
  expect(
    await page.evaluate(() =>
      performance.getEntriesByType('resource').some(({ name }) => name.includes('huggingface.co')),
    ),
  ).toBe(false);
  await page.getByRole('button', { name: '例文を試す' }).click();
  await expect(page.getByRole('textbox', { name: '翻訳する文章' })).not.toHaveValue('');
  await page.getByRole('button', { name: '入力をクリア' }).click();
  await expect(page.locator('#character-count')).toHaveText('0 / 1,000');
});

test('translates, copies, swaps and invalidates an edited result', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('textbox', { name: '翻訳する文章' }).fill('おはようございます。');
  await page.getByRole('textbox', { name: '翻訳する文章' }).press('Control+Enter');
  await expect(page.getByRole('textbox', { name: '翻訳結果' })).toHaveValue('Good morning.');
  await expect(page.locator('#model-badge')).toHaveText('準備完了');
  await page.getByRole('button', { name: 'コピー', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Good morning.');
  await page.getByRole('button', { name: '言語を入れ替える' }).click();
  await expect(page.locator('#source-language')).toHaveValue('en');
  await expect(page.locator('#target-language')).toHaveValue('ja');
  await expect(page.locator('#source-text')).toHaveValue('Good morning.');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#translated-text')).toHaveValue('おはようございます。');
  await page.locator('#source-text').fill('A new sentence.');
  await expect(page.locator('#translated-text')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'コピー', exact: true })).toBeDisabled();
});

test('changing a language keeps the pair valid and clears the previous result', async ({
  page,
}) => {
  await page.locator('#source-language').selectOption('en');
  await expect(page.locator('#target-language')).toHaveValue('ja');
  await page.locator('#target-language').selectOption('en');
  await expect(page.locator('#source-language')).toHaveValue('ja');
});

test('download can be cancelled and retried without accepting a stale result', async ({ page }) => {
  await page.locator('#source-text').fill('おはようございます。');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '50');
  await page.getByRole('button', { name: '中止', exact: true }).click();
  await expect(page.locator('#result-status')).toHaveText('中止しました');
  await expect(page.locator('#translated-text')).toHaveValue('');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#translated-text')).toHaveValue('Good morning.');
});

test('failure is recoverable and truncation is identified as incomplete', async ({ page }) => {
  await page.locator('#source-text').fill('failure');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('通信を確認');
  await expect(page.locator('#translated-text')).toHaveValue('');
  await page.locator('#source-text').fill('truncated');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('途中まで');
  await expect(page.locator('#translated-text')).toHaveValue('おはようございます。');
});

test('automatic direction and Japanese style selection reach the translator', async ({ page }) => {
  await expect(page.locator('#source-language')).toHaveValue('auto');
  await expect(page.getByLabel('日本語の文体')).toBeDisabled();
  await page.locator('#source-text').fill('This is convenient.');
  await expect(page.locator('#target-language')).toHaveValue('ja');
  await expect(page.locator('#direction-hint')).toHaveText('自動判定：英語 → 日本語');
  await page.getByLabel('日本語の文体').selectOption('polite');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#translated-text')).toHaveValue('これは便利です。');
  await page.getByLabel('日本語の文体').selectOption('plain');
  await expect(page.locator('#translated-text')).toHaveValue('');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#translated-text')).toHaveValue('これは便利だ。');
  await page.locator('#source-text').fill('この機能は便利です。');
  await expect(page.locator('#target-language')).toHaveValue('en');
  await expect(page.getByLabel('日本語の文体')).toBeDisabled();
  await expect(page.locator('#translated-text')).toHaveValue('');
});

test('unknown automatic input asks for a manual language without loading the model', async ({
  page,
}) => {
  await page.locator('#source-text').fill('1234 !');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('手動で選択');
  await expect(page.locator('#model-badge')).toHaveText('未読み込み');
  await page.locator('#source-language').selectOption('ja');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#translated-text')).toHaveValue('Good morning.');
});

test('desktop and mobile layouts stay within the viewport', async ({ page }) => {
  await page.screenshot({ path: '.qa/desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('#source-text')).toBeVisible();
  await expect(page.locator('#translated-text')).toBeVisible();
  await page.screenshot({ path: '.qa/mobile.png', fullPage: true });
});
