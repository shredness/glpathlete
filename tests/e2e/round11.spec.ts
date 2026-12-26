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

test('a break nobody ended asks when training began again, and gives those weeks back', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { workouts: days.map((d) => wo(d, 80)).concat(['2026-12-07', '2026-12-10', '2026-12-13'].map((d) => wo(d, 70))), breaks: [{ id: 'b', updatedAt: 1, from: '2026-11-13', to: null, why: 'trip' }] });
  await page.getByRole('button', { name: 'I was back on 16 Nov' }).click();
  await expect(page.getByRole('dialog').getByLabel('Last day', { exact: true })).toHaveValue('2026-11-15');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /I was back/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: /I was back/ })).toHaveCount(0);
});

test('two open breaks from two phones both end', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { workouts: days.map((d) => wo(d, 80)), breaks: [{ id: 'a', updatedAt: 1, from: '2026-12-05', to: null, why: 'trip' }, { id: 'b', updatedAt: 1, from: '2026-12-07', to: null, why: 'ill' }] });
  await tab(page, 'Train');
  await page.getByRole('button', { name: /On a trip, since 5 Dec/ }).click();
  await page.getByRole('dialog').getByLabel('I know the last day').check();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Save' })).toBeEnabled();
  await page.getByRole('dialog').getByLabel('I know the last day').uncheck();
  await page.getByRole('dialog').getByRole('button', { name: 'I am back, count from today' }).click();
  await expect(page.locator('#away').getByText(/since/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#away').getByText(/since/)).toHaveCount(2);
});

test('a hurt lift carries on from what it could do last, and is not judged', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { workouts: [...days.map((d) => wo(d, 80)), wo('2026-12-11', 40)], routines: [{ id: 'r', updatedAt: 1, name: 'Full', order: 0, items: [{ exerciseId: 'bench', sets: 1, reps: 5 }] }], breaks: [{ id: 'b', updatedAt: 1, from: '2026-12-09', to: null, why: 'hurt', lifts: ['bench'] }] }, { weightUnit: 'kg' });
  await expect(page.getByText(/Bench press set aside, injured, since 9 Dec/)).toBeVisible();
  await page.getByRole('button', { name: 'Start Full' }).click();
  await expect(page.getByLabel('Bench press set 1 weight')).toHaveValue('40');
  await page.getByRole('button', { name: 'Bench press set 1 done' }).click();
  await page.getByRole('button', { name: /^Finish/ }).first().click();
  await expect(page.getByRole('dialog').getByText('Set aside')).toBeVisible();
  await expect(page.getByRole('dialog')).not.toContainText('under');
});

test('two years of lifting stay on the chart when the first dose is logged', async ({ page }) => {
  const d0 = Date.UTC(2026, 5, 1), at = (n: number) => new Date(d0 + n * 864e5).toISOString().slice(0, 10);
  await seed(page, '2026-12-14T09:00', { workouts: Array.from({ length: 65 }, (_, i) => wo(at(i * 3), 60 + i * 0.5)), protocols: [protocol([['2026-12-14', 2.5]])], doses: [{ id: 'd', updatedAt: 1, protocolId: 'p', at: '2026-12-14T08:00', slot: '2026-12-14#08:00', amount: 2.5, unit: 'mg', status: 'taken' }] });
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Is your strength staying?');
  await expect(page.getByRole('img', { name: /since you started on 14 Dec/ })).toBeVisible();
  await sane(page);
});

test('forgotten days are all counted, and can be left', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { protocols: [protocol([['2026-12-01', 1]], { name: 'BPC-157', compoundId: 'bpc-157', steps: [{ id: 's', from: '2026-12-01', amount: 1, schedule: { every: 'days', n: 1, days: [], times: ['08:00'] } }] })], doses: [{ id: 'd', updatedAt: 1, protocolId: 'p', at: '2026-12-04T08:00', slot: '2026-12-04#08:00', amount: 1, unit: 'mg', status: 'taken' }] });
  await expect(page.getByText('9 doses since 5 Dec were not logged.')).toBeVisible();
  await page.getByRole('button', { name: 'Leave them' }).click();
  await expect(page.getByText(/were not logged/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('9 doses since 5 Dec were not logged.')).toBeVisible();
});

test('a dose taken a little early can go in with the others, and Fix it goes to the weight', async ({ page }) => {
  const daily = (id: string, name: string) => protocol([], { id, name, compoundId: null, steps: [{ id: 's', from: '2026-12-14', amount: 1, schedule: { every: 'days', n: 1, days: [], times: ['09:30'] } }] });
  await seed(page, '2026-12-14T09:00', { workouts: days.map((d) => wo(d, 80)), protocols: [daily('p', 'One'), daily('q', 'Two')] }, { weightUnit: 'kg' });
  await page.getByRole('button', { name: 'Log several as planned' }).click();
  const s = page.getByRole('dialog');
  await expect(s.getByRole('button', { name: 'Tick what you took' })).toBeDisabled();
  for (const b of await s.getByRole('checkbox', { name: /mg/ }).all()) await b.check();
  await s.getByRole('button', { name: 'Log 2 as taken' }).click();
  await expect(page.getByText('2 doses logged')).toBeVisible();
  await page.getByRole('button', { name: /^Repeat/ }).click();
  await page.getByLabel('Bench press set 1 weight').fill('800');
  await page.getByRole('button', { name: 'Bench press set 1 done' }).click();
  await page.getByRole('button', { name: 'Fix it' }).click();
  await expect(page.getByLabel('Bench press set 1 weight')).toBeFocused();
});
