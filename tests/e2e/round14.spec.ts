import { daily, dose, expect, protocol, sane, seed, start, tab, test } from './help';

const sema = (x = {}) => protocol([['2026-10-01', 0.5]], { name: 'Semaglutide', compoundId: 'semaglutide', ...x });

test('doses missed in a row are said before the next one is logged', async ({ page }) => {
  await seed(page, '2026-12-24T09:00', { protocols: [sema()], doses: ['2026-11-19', '2026-11-26', '2026-12-03'].map((d) => dose(`${d}T08:00`, 0.5)) });
  await page.getByRole('main').getByRole('button', { name: /Semaglutide.*0.5 mg/ }).first().click();
  await expect(page.getByRole('dialog').locator('.check.care').filter({ hasText: 'The 2 planned doses before this one have no entry. If you missed them, the label mentions starting again lower' })).toBeVisible();
  await sane(page);
});

test('a dose logged for tomorrow is not passed over', async ({ page }) => {
  await seed(page, '2026-12-24T09:00', { protocols: [{ ...sema({ name: 'Liraglutide', compoundId: 'liraglutide' }), steps: [{ id: 's', from: '2026-12-01', amount: 1.2, schedule: daily(1) }] }], doses: [dose('2026-12-23T08:00', 1.2), dose('2026-12-25T08:00', 1.2)] });
  await page.getByRole('main').getByRole('button', { name: /Liraglutide.*1.2 mg/ }).first().click();
  await expect(page.getByRole('dialog').locator('.check.care').filter({ hasText: 'which has not come yet' })).toBeVisible();
});

test('a dose told in units becomes an amount', async ({ page }) => {
  await start(page); await tab(page, 'Peptides');
  await page.getByRole('main').getByRole('button', { name: /Add/ }).first().click();
  const s = page.getByRole('dialog');
  await s.getByLabel(/Search|What do you take|Peptide/i).first().fill('semaglutide');
  await s.getByRole('button', { name: /^Semaglutide/ }).first().click();
  await s.getByText('I was told units, not mg').click();
  await s.getByLabel('Units', { exact: true }).fill('10'); await s.getByLabel('mg in each mL').fill('2.5');
  await sane(page);
  await s.getByRole('button', { name: 'Use 0.25 mg' }).click();
  await expect(s.getByLabel('Dose each time')).toHaveValue('0.25');
});

test('nought chair stands is a start like any other', async ({ page }) => {
  await seed(page, '2026-12-24T09:00', { body: [{ id: '2026-12-01', updatedAt: 1, chair: 0, kg: 80 }] });
  await page.getByRole('button', { name: /Check in|Weigh in/ }).first().click();
  const s = page.getByRole('dialog'); await s.getByText('Waist, scan, pulse, sleep, simple tests, note').click();
  await s.getByLabel('Chair stands in 30 seconds').fill('0'); await s.getByRole('button', { name: /^Save/ }).click();
  await expect(s).toHaveCount(0);
  await tab(page, 'Progress'); await expect(page.getByRole('heading', { name: 'Simple tests' })).toBeVisible();
});

test('after a switch the report keeps the drug that came first, and Today keeps the way to all of them', async ({ page }) => {
  const kgs = Array.from({ length: 38 }, (_, i) => ({ id: new Date(Date.UTC(2026, 2, 25 + i * 7)).toISOString().slice(0, 10), updatedAt: 1, kg: 100 - i * 0.45 }));
  await seed(page, '2026-12-25T09:00', { body: kgs, protocols: [protocol([['2026-03-25', 5], ['2026-06-24', 10]], { endDate: '2026-09-23' }), sema({ id: 'q', steps: [{ id: 'q0', from: '2026-11-18', amount: 0.25, schedule: daily(7) }] })], doses: [dose('2026-03-25T08:00', 5), dose('2026-06-24T08:00', 10), { ...dose('2026-11-18T08:00', 0.25), protocolId: 'q' }] });
  await expect(page.getByText(/Tirzepatide from 25 Mar, then Semaglutide from 18 Nov/)).toBeVisible();
  await tab(page, 'Progress'); await page.getByRole('button', { name: 'Report for your clinician' }).click();
  await expect(page.getByRole('heading', { name: 'By dose of Tirzepatide' })).toBeVisible();
  await expect(page.getByText(/Stopped 23 Sep/)).toBeVisible();
  await sane(page);
});

test('a backup made during a workout says what is not in it', async ({ page }) => {
  await seed(page, '2026-12-24T09:00', { workouts: [{ id: 'w', updatedAt: 1, name: 'Legs', start: '2026-12-20T10:00', entries: [{ exerciseId: 'squat', sets: [{ kg: 100, reps: 5, done: true }] }] }] });
  await page.getByRole('button', { name: /^Repeat/ }).first().click();
  await page.getByRole('button', { name: 'Back' }).first().click();
  await tab(page, 'You'); await page.getByRole('button', { name: /^Back up/ }).first().click();
  await expect(page.getByRole('dialog')).toContainText('You have a workout open');
});
