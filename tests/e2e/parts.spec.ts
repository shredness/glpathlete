import { expect, sane, seed, tab, test } from './help';

const ex = (id: string, name: string) => ({ id, updatedAt: 1, name, area: 'Other', kind: 'weight' });
const set = { kg: 24, reps: 8, done: true };
test('lifts under Other are named and can be filed, and what the name says needs no asking', async ({ page }) => {
  await seed(page, '2026-12-23T12:00:00', { exercises: [ex('a', 'KB Swings Heavy'), ex('b', 'Halo'), ex('c', 'Kettlebell Press')], workouts: [{ id: 'w', updatedAt: 1, name: 'KB', start: '2026-12-22T09:00', end: '2026-12-22T10:00', entries: ['a', 'b', 'c'].map((exerciseId) => ({ exerciseId, sets: [set, set] })) }] });
  await tab(page, 'Train');
  const row = (a: string) => page.locator('.wk li').filter({ hasText: a }).locator('.n b');
  await expect(row('Full body')).toHaveText('2'); await expect(row('Other')).toHaveText('4');
  await page.getByRole('button', { name: 'Sort out 2 lifts under Other' }).click();
  await sane(page);
  if (process.env.SHOT) { await page.waitForTimeout(300); await page.screenshot({ path: process.env.SHOT }); }
  await page.getByLabel('Halo').selectOption('Shoulders');
  await page.getByLabel('Kettlebell Press').selectOption('Other');
  await expect(page.getByLabel('Halo')).toHaveValue('Shoulders');
  await page.getByText('1 read from its name').click();
  await page.getByLabel('KB Swings Heavy').selectOption('Back');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(row('Shoulders')).toHaveText('2'); await expect(row('Back')).toHaveText('2'); await expect(row('Other')).toHaveText('2');
  await expect(page.getByRole('button', { name: /Sort out/ })).toHaveCount(0);
  await page.reload(); await tab(page, 'Train');
  await expect(row('Shoulders')).toHaveText('2');
});
