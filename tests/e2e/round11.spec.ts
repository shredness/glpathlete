import { expect, protocol, sane, seed, tab, test } from './help';

const set = (kg: number, reps: number) => ({ kg, reps, done: true });
const wo = (d: string, kg: number) => ({ id: d, updatedAt: 1, name: 'Full', start: `${d}T10:00`, entries: ['bench', 'squat'].map((exerciseId) => ({ exerciseId, sets: [set(kg, 5), set(kg, 5)] })) });
const days = ['2026-11-02', '2026-11-05', '2026-11-09', '2026-11-12', '2026-11-16', '2026-11-19', '2026-11-23', '2026-11-26', '2026-11-30', '2026-12-03'];

test('a trip is put in, shows its doses, quiets Today, and ends in one tap', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { workouts: days.map((d) => wo(d, 80)), protocols: [protocol([['2026-11-02', 5]])] });
  await tab(page, 'Train');
  await page.getByRole('button', { name: 'Add time off' }).click();
  const s = page.getByRole('dialog');
  await s.getByLabel('First day').fill('2026-12-05');
  await s.getByLabel('I know the last day').check();
  await s.getByLabel('Last day', { exact: true }).fill('2026-12-01');
  await expect(s.getByText('This is before the first day.')).toBeVisible();
  await expect(s.getByRole('button', { name: 'Save' })).toBeDisabled();
  await s.getByLabel('Last day', { exact: true }).fill('2026-12-22');
  await expect(s.getByText('Tirzepatide, 5 mg: 14 Dec, 21 Dec')).toBeVisible();
  await s.getByLabel('I know the last day').uncheck();
  await s.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('On a trip, since 5 Dec')).toBeVisible();
  await sane(page);
  await tab(page, 'Today');
  await expect(page.getByRole('button', { name: 'Train anyway' })).toBeVisible();
  await page.getByRole('button', { name: 'I am back' }).click();
  await expect(page.getByText('You were off for 9 days.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Train anyway' })).toHaveCount(0);
  await sane(page);
  await page.reload();
  await expect(page.getByText('You were off for 9 days.')).toBeVisible();
  // the same days twice would count twice
  await tab(page, 'Train');
  await page.locator('#away').getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('dialog').getByLabel('First day').fill('2026-12-08');
  await expect(page.getByRole('dialog').getByText(/You already have time off/)).toBeVisible();
});

test('one hurt lift is set aside, and what is lifted in time off is marked so', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { workouts: [...days.map((d) => wo(d, 80)), wo('2026-12-12', 40)], breaks: [{ id: 'b', updatedAt: 1, from: '2026-12-11', to: '2026-12-13', why: 'ill' }] });
  await tab(page, 'Train');
  await page.locator('#away').getByRole('button', { name: 'Add', exact: true }).click();
  const s = page.getByRole('dialog');
  await s.getByRole('radio', { name: 'Hurt' }).click();
  await s.getByLabel('Only some lifts').check();
  await expect(s.getByRole('button', { name: 'Save' })).toBeDisabled();
  await s.getByRole('button', { name: 'Bench press' }).click();
  await s.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Bench press set aside, injured, since 14 Dec')).toBeVisible();
  await tab(page, 'Today');
  // the rest of training goes on
  await expect(page.getByRole('button', { name: 'Train anyway' })).toHaveCount(0);
  await tab(page, 'Progress');
  await expect(page.getByText('Set aside since 14 Dec')).toBeVisible();
  await tab(page, 'Train');
  await page.getByRole('button', { name: /12 Dec/ }).first().click();
  await expect(page.getByText('Done during time off (ill)')).toBeVisible();
});
