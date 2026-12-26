import { expect, sane, seed, tab, test } from './help';

test('volume stands beside strength on Progress and on the page of a lift', async ({ page }) => {
  const kg = (lb: number) => lb * 0.45359237, day = (i: number) => { const d = new Date(Date.UTC(2026, 7, 3 + i * 7)); return d.toISOString().slice(0, 10); };
  const sets = (exerciseId: string, n: number, lb: number, reps: number) => ({ exerciseId, sets: Array.from({ length: n }, () => ({ kg: kg(lb), reps, done: true })) });
  // one session a week from a month before the start: a bench with more sets, a squat with more weight, a row with fewer sets
  await seed(page, '2026-12-23T12:00:00', { workouts: Array.from({ length: 20 }, (_, i) => ({ id: `w${i}`, updatedAt: 1, name: 'Full body', start: `${day(i)}T10:00`, end: `${day(i)}T11:00`, entries: [sets('bench', i > 9 ? 5 + (i % 3 ? 0 : 1) : 4, 185, 5), sets('squat', 3, 225 + Math.floor(i / 5) * 5, 5), sets('row', i > 9 ? 2 : 3, 135, 8)] })) }, { startDay: '2026-08-31' });
  await tab(page, 'Progress');
  await expect(page.locator('#vol')).toHaveText('Volume a week: up on 1, level on 1, down on 1. It is beside your strength, not part of it.');
  const row = (name: string) => page.locator('#lifts li').filter({ hasText: name });
  await expect(row('Bench press')).toContainText(/0%HoldingVolume \+\d\d%/);
  await expect(row('Back squat').locator('.vol')).toHaveText('Volume level');
  await expect(row('row').locator('.vol')).toHaveText('Volume −33%');
  await sane(page);
  const shot = async (n: string) => { if (process.env.SHOT) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT}-${n}-${test.info().project.name}.png` }); } };
  await page.locator('#lifts').evaluate((e) => e.scrollIntoView()); await shot('progress');
  await row('Bench press').getByRole('button').click();
  await expect(page.locator('#volume')).toContainText('Strength held, on more work.');
  await sane(page);
  await page.locator('#volume').evaluate((e) => e.scrollIntoView()); await shot('lift');
  await page.locator('#volume summary').click();
  await expect(page.locator('#volume')).toContainText('never counted in it');
});
