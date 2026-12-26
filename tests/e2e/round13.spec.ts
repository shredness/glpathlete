import { expect, protocol, sample, sane, seed, tab, test } from './help';

const set = (kg: number, reps: number, x = {}) => ({ kg, reps, done: true, ...x });
const days = ['2026-11-16', '2026-11-19', '2026-11-23', '2026-11-26', '2026-11-30', '2026-12-03', '2026-12-07', '2026-12-10'];
const squat = { id: 'squat', updatedAt: 1, name: 'Back squat', area: 'Legs', kind: 'weight', rule: { lo: 5, hi: 8, stepKg: 5 } };

test('a miss last time is said, and holds the rule back', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { exercises: [squat], workouts: days.map((d, i) => ({ id: d, updatedAt: 1, name: 'Legs', start: `${d}T10:00`, entries: [{ exerciseId: 'squat', sets: [set(100, 8), set(100, 8), ...(i === 7 ? [set(100, 0, { missed: true })] : [])] }] })) }, { weightUnit: 'kg' });
  await page.getByRole('button', { name: /^Repeat/ }).first().click();
  await expect(page.getByText(/100 × 8, 100 × 8 kg, 1 missed/)).toBeVisible();
  await expect(page.getByText(/Your rule: 2 of 3 sets reached 8 reps/)).toBeVisible();
});

test('the rule moves the top sets, leaves back-off sets and warm-ups alone, and is not a fall at the end', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { exercises: [squat], workouts: days.map((d) => ({ id: d, updatedAt: 1, name: 'Legs', start: `${d}T10:00`, entries: [{ exerciseId: 'squat', sets: [set(60, 5, { warm: true }), set(100, 8), set(100, 8), set(80, 12)] }] })) }, { weightUnit: 'kg' });
  await page.getByRole('button', { name: /^Repeat/ }).first().click();
  await page.getByRole('button', { name: /^Use 105 kg/ }).click();
  for (const [n, v] of [[1, '105'], [2, '105'], [3, '80']] as const) { await expect(page.getByLabel(`Back squat set ${n} weight`)).toHaveValue(v); await page.getByRole('button', { name: `Back squat set ${n} done` }).click(); }
  await page.getByRole('button', { name: /^Finish/ }).first().click();
  const s = page.getByRole('dialog');
  await expect(s.getByText(/Heaviest yet|More weight/)).toBeVisible();
  await expect(s).not.toContainText('nder last time');
  await expect(s).not.toContainText('not ticked');
  await s.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('button', { name: 'Do this again' })).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText('lower than last time');
});

test('every step of a plan is as wide as its list', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { protocols: [protocol([['2026-09-01', 2.5], ['2026-10-01', 5], ['2026-11-01', 7.5]])] });
  await tab(page, 'Peptides'); await page.getByRole('button', { name: /^Tirzepatide/ }).first().click();
  const w = await page.locator('.steps').evaluate((el) => [el.clientWidth, ...[...el.children].map((x) => (x as HTMLElement).offsetWidth)]);
  expect(w).toHaveLength(4); for (const x of w.slice(1)) expect(x).toBe(w[0]);
});

test('Progress leads with what moved and folds the rest', async ({ page }) => {
  await sample(page); await tab(page, 'Progress');
  await page.getByRole('button', { name: /^\d+ holding$/ }).click();
  await expect(page.getByRole('button', { name: 'Show only what moved' })).toBeVisible();
  await page.getByRole('button', { name: 'See the week' }).click();
  await sane(page);
});

test('protein that cannot be right is stopped', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { body: [{ id: '2026-12-14', updatedAt: 1, proteinG: 595, kg: 90 }] });
  await page.getByRole('button', { name: /Check in\.|Check in/ }).first().click();
  await page.getByRole('button', { name: '+10 g of protein' }).click();
  await expect(page.getByText('Over 600 g. Check that number.')).toBeVisible();
});
