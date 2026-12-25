import { expect, sane, seed, start, tab, test } from './help';

const set = (kg: number, reps: number, x = {}) => ({ kg: kg * 0.45359237, reps, done: true, ...x });
const push = (day: string, sets: object[], x = {}) => ({ id: day, updatedAt: 1, name: 'Push', start: `${day}T10:00`, end: `${day}T11:00`, entries: [{ exerciseId: 'bench', sets }], ...x });
const again = async (page: import('@playwright/test').Page) => { await tab(page, 'Train'); await page.getByRole('button', { name: /22 Dec.*Push/ }).click(); await page.getByRole('button', { name: 'Do this again' }).click(); };

test('a weight carries on only to the sets that had the same weight, and beating last time says so', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { workouts: [push('2026-12-22', [set(185, 5), set(185, 5), set(155, 8)])] });
  await again(page);
  await page.getByLabel('Bench press set 1 weight').fill('190');
  await page.getByLabel('Bench press set 1 reps', { exact: true }).press('Enter');
  await expect(page.getByLabel('Bench press set 1 done')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Bench press set 2 weight')).toHaveValue('190');
  await expect(page.getByLabel('Bench press set 3 weight')).toHaveValue('155');
  await page.getByLabel('Bench press set 2 done').click();
  await page.getByLabel('Bench press set 3 done').click();
  await expect(page.locator('.matched').first()).toHaveText('5 lb over 22 Dec');
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('heading', { name: '1 up' })).toBeVisible();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByText('Up on the time before')).toBeVisible();
  await sane(page);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('Done today: Bench press 190 × 5')).toBeVisible();
});

test('a slipped decimal point in a weight is asked about', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { workouts: [push('2026-12-22', [set(245, 5)])] });
  await again(page);
  await page.getByLabel('Bench press set 1 weight').fill('2450');
  await page.getByLabel('Bench press set 1 done').click();
  await expect(page.getByRole('heading', { name: '2450 lb? The most last time was 245 lb.' })).toBeVisible();
  await page.getByRole('button', { name: 'Fix it' }).click();
  await expect(page.getByLabel('Bench press set 1 done')).toHaveAttribute('aria-pressed', 'false');
});

test('training at home without a scale still logs, and says what a weigh-in would add', async ({ page }) => {
  await start(page);
  await tab(page, 'Train');
  await page.getByRole('button', { name: /At home, no equipment/ }).click();
  await page.getByRole('button', { name: /^Start Home A/ }).click();
  await page.getByLabel('Bodyweight squat set 1 done').click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('heading', { name: 'That is your starting point' })).toBeVisible();
  await expect(page.getByText('A weigh-in lets it count')).toBeVisible();
  await sane(page);
});

test('one main lift well under its start is in the headline', async ({ page }) => {
  const days = ['2026-09-01', '2026-09-05', '2026-12-15', '2026-12-20'];
  const w = (id: string, now: number) => days.map((d, i) => ({ id: d + id, updatedAt: 1, name: 'A', start: `${d}T10:00`, entries: [{ exerciseId: id, sets: [set(i < 2 ? 200 : 200 * now, 5)] }] }));
  await seed(page, '2026-12-25T10:00:00', { workouts: [...w('bench', 0.88), ...w('squat', 1), ...w('row', 1), ...w('deadlift', 1.02), ...w('press', 1)] }, { startDay: '2026-09-01' });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Holding overall, but bench press is down 12%');
});

test('a missed attempt is kept, last time\'s other sets are one tap, and a light day is asked about', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { workouts: [push('2026-12-22', [set(225, 5), set(225, 5), set(225, 5), set(185, 8), set(185, 8)])], routines: [{ id: 'r', updatedAt: 1, name: 'Push', order: 0, items: [{ exerciseId: 'bench', sets: 3, reps: 5 }] }] });
  await tab(page, 'Train');
  await page.getByRole('button', { name: 'Start Push' }).click();
  await page.getByRole('button', { name: /Add the 2 other sets from last time/ }).click();
  await expect(page.getByLabel('Bench press set 5 weight')).toHaveValue('185');
  await page.getByLabel('Bench press set 1 weight').fill('135');
  await page.getByLabel('Bench press set 1 done').click();
  await page.getByRole('button', { name: 'Bench press set 2, change kind or remove' }).click();
  await page.getByRole('radio', { name: 'Missed' }).check();
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page.getByRole('button', { name: 'It was planned, mark it easy' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByText(/, missed/)).toBeVisible();
  await expect(page.getByText('Easy session, left out of your strength line.')).toBeVisible();
  await sane(page);
});
