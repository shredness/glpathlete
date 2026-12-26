import { test as plain } from '@playwright/test';
import { expect, sane, start, tab, test } from './help';

const weigh = async (page: import('@playwright/test').Page, kg: string) => { await page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first().click(); await page.getByLabel('Weight', { exact: true }).fill(kg); };

test('going back with a sheet open asks first and stays on the page', async ({ page }) => {
  await start(page);
  await tab(page, 'Train'); await tab(page, 'Today');
  await weigh(page, '180');
  await page.evaluate(() => history.back());
  await expect(page.getByRole('button', { name: 'Leave without saving' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep going' }).click();
  await page.evaluate(() => history.back());
  await page.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first()).toBeVisible();
  await sane(page);
});

test('a log cleared from under the open app is written back whole', async ({ page }) => {
  await start(page);
  await weigh(page, '180'); await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByText('That is your 100%')).toBeVisible();
  await page.evaluate(() => new Promise((ok, no) => { const r = indexedDB.deleteDatabase('glpathlete'); r.onsuccess = ok; r.onerror = no; }));
  await page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first().click();
  await page.getByLabel('Protein so far').fill('90'); await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first()).toContainText('180 lb');
  await expect(page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first()).toContainText('90 g');
});

plain('a log that cannot be read is never taken for an empty one', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start my log' }).click();
  await weigh(page, '180'); await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByText('That is your 100%')).toBeVisible();
  await page.addInitScript(() => { if (!sessionStorage.getItem('ok')) IDBObjectStore.prototype.getAll = () => { throw new DOMException('broken'); }; });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your log did not open' })).toBeVisible();
  await expect(page.getByRole('button', { name: /sample/ })).toHaveCount(0);
  await page.evaluate(() => sessionStorage.setItem('ok', '1'));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first()).toContainText('180 lb');
});
