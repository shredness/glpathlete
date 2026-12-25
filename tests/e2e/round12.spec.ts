import { expect, sane, seed, tab, test } from './help';

const set = (kg: number, reps: number) => ({ kg, reps, done: true });
const wo = (d: string, kg: number, reps: number) => ({ id: d, updatedAt: 1, name: 'Full', start: `${d}T10:00`, entries: ['bench', 'squat'].map((exerciseId) => ({ exerciseId, sets: [set(kg, reps), set(kg, reps)] })) });
const days = ['2026-11-16', '2026-11-19', '2026-11-23', '2026-11-26', '2026-11-30', '2026-12-03', '2026-12-07', '2026-12-10'];

test('a rule written on a lift offers its next weight, and only its owner uses it', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { workouts: days.map((d) => wo(d, 80, 8)) }, { weightUnit: 'kg' });
  await page.getByRole('button', { name: /^Repeat/ }).first().click();
  await expect(page.getByText(/Your rule/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Bench press options' }).click();
  const s = page.getByRole('dialog');
  await s.getByRole('button', { name: 'Set your rule for adding weight' }).click();
  await s.getByLabel('From reps').fill('6'); await s.getByLabel('To reps').fill('8'); await s.getByLabel('Then add').fill('2.5');
  await sane(page);
  await page.keyboard.press('Escape');
  await expect(s).toHaveCount(0);
  await expect(page.getByText('Your rule: every set reached 8 reps, so 82.5 kg × 6 now.')).toBeVisible();
  await expect(page.getByLabel('Bench press set 1 weight')).toHaveValue('80');
  await page.getByRole('button', { name: /^Use 82.5 kg/ }).click();
  await expect(page.getByLabel('Bench press set 2 weight')).toHaveValue('82.5');
  await expect(page.getByLabel('Bench press set 2 reps')).toHaveValue('6');
  await expect(page.getByLabel('Back squat set 1 weight')).toHaveValue('80');
  await sane(page);
});

test('last week is there on Monday, and earlier ones are a tap away', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { workouts: days.map((d) => wo(d, d === '2026-12-10' ? 85 : 80, 5)), body: [{ id: '2026-12-06', updatedAt: 1, kg: 90 }, { id: '2026-12-13', updatedAt: 1, kg: 89, proteinG: 120 }] }, { weightUnit: 'kg' });
  await expect(page.getByText('Last week: 2 workouts, 2 personal bests')).toBeVisible();
  await page.getByRole('button', { name: 'See the week' }).click();
  const w = page.locator('#week');
  await expect(w.getByRole('heading')).toHaveText('Last week, from 7 Dec');
  await expect(w).toContainText('120 g a day, logged on 1 day');
  await sane(page);
  await w.getByRole('button', { name: 'The week before' }).click();
  await expect(w.getByRole('heading')).toHaveText('Week of 30 Nov');
  await expect(w).toContainText('level with the month before');
});

test('protein is added as it is eaten', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { workouts: days.map((d) => wo(d, 80, 5)), body: [{ id: '2026-12-14', updatedAt: 1, proteinG: 45 }] });
  await page.getByRole('button', { name: /Check in\./ }).click();
  await page.getByRole('button', { name: '+30 g of protein' }).click();
  await page.getByRole('button', { name: '+10 g of protein' }).click();
  await expect(page.getByLabel('Protein so far')).toHaveValue('85');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByText('85 g')).toBeVisible();
  await tab(page, 'Progress'); await sane(page);
});
