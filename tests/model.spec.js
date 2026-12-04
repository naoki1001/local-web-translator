import { test, expect } from '@playwright/test';

test('real PLaMo translates in both directions, then works without a network', async ({
  page,
  context,
}, testInfo) => {
  test.skip(
    process.env.RUN_MODEL_TESTS !== '1',
    'Opt in: mise run test-model (about 573 MB download)',
  );
  test.setTimeout(600_000);
  const requests = [];
  const errors = [];
  page.on('request', (request) =>
    requests.push({ url: request.url(), method: request.method(), body: request.postData() }),
  );
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(false);
  await page.locator('#source-text').fill('おはようございます。');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#result-status')).toContainText('秒', { timeout: 480_000 });
  const english = await page.locator('#translated-text').inputValue();
  expect(english.toLowerCase()).toContain('morning');

  await page.locator('#source-language').selectOption('en');
  await page.locator('#source-text').fill('Thank you very much.');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#result-status')).toContainText('秒', { timeout: 120_000 });
  const japanese = await page.locator('#translated-text').inputValue();
  expect(japanese).toContain('ありがとう');

  await page.locator('#source-language').selectOption('auto');
  await page.locator('#source-text').fill('This system is convenient.');
  await expect(page.locator('#target-language')).toHaveValue('ja');
  await page.getByLabel('日本語の文体').selectOption('polite');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#result-status')).toContainText('秒', { timeout: 120_000 });
  const polite = await page.locator('#translated-text').inputValue();
  expect(polite).toMatch(/(?:です|ます)[。.!]?$/);
  await page.getByLabel('日本語の文体').selectOption('plain');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#result-status')).toContainText('秒', { timeout: 120_000 });
  const plain = await page.locator('#translated-text').inputValue();
  expect(plain).toMatch(/便利(?:だ|である)/);
  expect(plain).not.toBe(polite);
  await page.screenshot({ path: '.qa/styles-translation.png', fullPage: true });

  // A new document must reuse the persisted model, even with all remote hosts
  // blocked. Local static assets are still available from the preview server.
  await page.route('https://**/*', (route) => route.abort());
  await page.reload();
  await page.locator('#source-text').fill('おはようございます。');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#result-status')).toContainText('秒', { timeout: 120_000 });
  expect((await page.locator('#translated-text').inputValue()).toLowerCase()).toContain('morning');

  // Cancel real computation, not just a simulated progress bar, then recover.
  await page
    .locator('#source-text')
    .fill('今日はとても良い天気です。明日は友達と公園を散歩します。'.repeat(20));
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#result-status')).toHaveText('翻訳中…', { timeout: 30_000 });
  await page.getByRole('button', { name: '中止', exact: true }).click();
  await expect(page.locator('#result-status')).toHaveText('中止しました', { timeout: 15_000 });
  await expect(page.locator('#translated-text')).toHaveValue('');
  await page.locator('#source-language').selectOption('en');
  await page.locator('#source-text').fill('Thank you very much.');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#result-status')).toContainText('秒', { timeout: 120_000 });
  expect(await page.locator('#translated-text').inputValue()).toContain('ありがとう');

  await context.setOffline(true);
  await page.locator('#source-text').fill('Good night.');
  await page.getByRole('button', { name: '翻訳する', exact: true }).click();
  await expect(page.locator('#result-status')).toContainText('秒', { timeout: 120_000 });
  expect(await page.locator('#translated-text').inputValue()).toMatch(/おやすみ|お休み/);
  await context.setOffline(false);
  expect(errors).toEqual([]);
  expect(
    requests.every((request) => ['GET', 'HEAD'].includes(request.method) && !request.body),
  ).toBe(true);
  for (const { url } of requests) {
    expect(decodeURIComponent(url)).not.toMatch(/おはよう|Thank you|Good night/);
  }
  await testInfo.attach('real-translations', {
    body: JSON.stringify({
      english,
      japanese,
      polite,
      plain,
      requests: requests.length,
      crossOriginIsolated: false,
    }),
    contentType: 'application/json',
  });
  await page.screenshot({ path: '.qa/real-translation.png', fullPage: true });
});
