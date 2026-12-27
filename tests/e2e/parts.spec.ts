import { expect, sane, seed, stored, tab, test } from './help';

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
test('a helping muscle gets half a set, beside the direct ones, and the person decides what helps', async ({ page }) => {
  const done = (n: number, kg: number) => Array.from({ length: n }, () => ({ kg, reps: 8, done: true })), at = (exerciseId: string, n: number, kg = 60) => ({ exerciseId, sets: done(n, kg) });
  const days = [0, 2, 7, 9, 14, 16, 21, 23].map((n) => new Date(Date.UTC(2026, 11, 22 - n)).toISOString().slice(0, 10));
  await seed(page, '2026-12-23T12:00:00', { workouts: days.map((d, i) => ({ id: `w${i}`, updatedAt: 1, name: 'Upper', start: `${d}T09:00`, end: `${d}T10:00`, entries: [at('bench', 4), at('row', 4), at('press', 3, 40), at('pushdown', 3, 25), at('squat', 3, 100)] })) });
  await tab(page, 'Train');
  const row = (a: string) => page.locator('.wk li').filter({ hasText: a }).locator('.n');
  await expect(row('Triceps')).toHaveText(/^3, usual 6, 6\.5 with help$/);
  await expect(row('Biceps')).toHaveText(/^0, 2 with help$/);
  await expect(row('Chest')).toHaveText(/^4, usual 8$/);
  await sane(page);
  await page.locator('#sets').scrollIntoViewIfNeeded();
  if (process.env.SHOT) await page.locator('#sets').screenshot({ path: `${process.env.SHOT}-sets-${test.info().project.name}.png` });
  await page.goto('#lift/bench'); 
  const chip = (n: string) => page.getByRole('group', { name: 'Also works' }).getByRole('button', { name: n });
  await expect(chip('Triceps')).toHaveAttribute('aria-pressed', 'true');
  await sane(page);
  if (process.env.SHOT) await page.getByRole('group', { name: 'Also works' }).screenshot({ path: `${process.env.SHOT}-lift-${test.info().project.name}.png` });
  await chip('Triceps').click();
  await expect(chip('Triceps')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await stored(page, 'exercises', 'bench'))?.helps).toEqual(['Shoulders']);
  await page.reload(); await expect(chip('Triceps')).toHaveAttribute('aria-pressed', 'false');
  await tab(page, 'Train');
  await expect(row('Triceps')).toHaveText(/4\.5 with help$/);
});
