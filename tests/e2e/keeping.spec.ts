import { readFileSync } from 'node:fs';
import { test as plain } from '@playwright/test';
import { begin, expect, sane, start, tab, test } from './help';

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

const weighed = async (page: import('@playwright/test').Page) => {
  await page.goto('/');
  await begin(page);
  await weigh(page, '180'); await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByText('That is your 100%')).toBeVisible();
};
const there = (page: import('@playwright/test').Page) => expect(page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first()).toContainText('180 lb');

plain('a log that cannot be read is never taken for an empty one, says why, and what can be read can be kept', async ({ page }) => {
  await weighed(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('ok')) return;
    const { get, getAll } = IDBObjectStore.prototype, bad = () => { throw new DOMException('the disk said no', 'UnknownError'); };
    IDBObjectStore.prototype.getAll = function (...a) { return this.name === 'body' ? bad() : getAll.apply(this, a); };
    IDBObjectStore.prototype.get = function (k) { return this.name === 'body' ? bad() : get.call(this, k); };
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your log did not open' })).toBeVisible();
  await expect(page.getByText(/1 entry could not be read. UnknownError: the disk said no/)).toBeVisible();
  await expect(page.getByRole('button', { name: /sample/ })).toHaveCount(0);
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save a copy' }).click();
  const kept = JSON.parse(readFileSync(await (await file).path(), 'utf8'));
  expect([kept.app, kept.data.settings.onboarded, kept.data.body.length]).toEqual(['glpathlete', true, 0]);
  await expect(page.getByText(/Saved, without 1 entry/)).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('ok', '1'));
  await page.getByRole('button', { name: 'Try again' }).click();
  await there(page);
});
plain('a log that will not come in one go is read entry by entry', async ({ page }) => {
  await weighed(page);
  await page.addInitScript(() => { IDBObjectStore.prototype.getAll = () => { throw new DOMException('broken'); }; });
  await page.reload();
  await there(page);
});
plain('a log another window is holding is waited for, and opens by itself', async ({ page, context }) => {
  await weighed(page);
  const other = await context.newPage(); await other.goto('/icon.svg');
  await other.evaluate(() => new Promise<void>((ok) => { const q = indexedDB.open('glpathlete'); q.onsuccess = () => { const s = q.result.transaction([...q.result.objectStoreNames], 'readwrite').objectStore('body'); const on = () => { if (!(window as any).free) s.count().onsuccess = on; }; on(); ok(); }; }));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Still opening your log' })).toBeVisible({ timeout: 9000 });
  await expect(page.getByText('nothing has been changed')).toBeVisible();
  await other.evaluate(() => { (window as any).free = true; });
  await there(page);
});
plain('a storage that never answers is no new start', async ({ page }) => {
  await weighed(page);
  await page.addInitScript(() => { IDBFactory.prototype.open = () => ({}) as IDBOpenDBRequest; });
  await page.reload();
  await expect(page.getByText(/What the browser said: No answer: Opening the storage took more than 10 seconds/)).toBeVisible({ timeout: 14_000 });
  await expect(page.getByRole('button', { name: /sample/ })).toHaveCount(0);
});
