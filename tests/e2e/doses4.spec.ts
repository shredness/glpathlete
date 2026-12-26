import { daily, dose, expect, protocol, sane, seed, tab, test, vial } from './help';

const pens = (id: string, each: number, n: number, x = {}) => vial(id, { waterMl: null, pen: 'single', each, amount: each * n, useWithinDays: null, ...x });
const row = (page: import('@playwright/test').Page, name = 'Tirzepatide') => page.getByRole('button', { name: new RegExp(`^${name}.*Log this dose`) });

test('with only a sealed vial, the dose sheet offers to mix it and the quick log leaves it alone', async ({ page }) => {
  await seed(page, '2026-12-21T09:00:00', { protocols: [protocol([['2026-12-07', 2.5]]), { ...protocol([['2026-12-01', 250]], { id: 'b', name: 'BPC', compoundId: 'bpc-157', unit: 'mcg' }), steps: [{ id: 's', from: '2026-12-01', amount: 250, schedule: daily(1, ['07:00']) }] }], doses: [dose('2026-12-14T08:00', 2.5, { vialId: 'a' })], vials: [vial('a', { amount: 2.5 }), vial('b', { mixedOn: null, waterMl: null })] });
  await page.getByRole('button', { name: 'Log several as planned' }).click();
  await expect(page.getByText(/Mix a vial first\. Open this one on its own/)).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await row(page).click();
  await expect(page.getByText(/Nothing is open\./)).toBeVisible();
  await page.getByRole('button', { name: 'Mix the next vial' }).click();
  await expect(page.getByRole('heading', { name: /Mix/ })).toBeVisible();
  await sane(page);
});

test('typing the dose of a leftover pen takes it out of those pens', async ({ page }) => {
  await seed(page, '2026-12-21T09:00:00', { protocols: [protocol([['2026-11-30', 2.5], ['2026-12-21', 5]])], vials: [pens('a', 2.5, 3), pens('b', 5, 4)] });
  await row(page).click();
  await expect(page.getByRole('dialog').getByText('Use 1 pen')).toBeVisible();
  await page.getByLabel('Dose', { exact: true }).fill('2.5');
  await expect(page.getByLabel('From')).toHaveValue('a');
  await expect(page.getByRole('dialog').getByText('Use 1 pen')).toBeVisible();
  await page.getByRole('button', { name: 'Log dose' }).click();
  await tab(page, 'Peptides');
  await page.getByRole('button', { name: /^Tirzepatide/ }).click();
  await expect(page.getByText(/2 of 3 pens left/)).toBeVisible();
});

test('two mistakes at once are both shown, and each is confirmed on its own', async ({ page }) => {
  await seed(page, '2026-12-21T09:00:00', { protocols: [protocol([['2026-12-07', 2.5]])], doses: [dose('2026-12-20T08:00', 2.5, { slot: undefined })], vials: [vial('a')] });
  await tab(page, 'Peptides'); await page.getByRole('button', { name: /^Tirzepatide/ }).click();
  await page.getByRole('button', { name: 'Log a dose' }).click();
  await page.getByLabel('Dose', { exact: true }).fill('40');
  await expect(page.getByText(/The label says to leave at least 72 hours/)).toBeVisible();
  await page.getByLabel(/I have checked the vial/).check();
  await expect(page.getByRole('button', { name: 'Log dose' })).toBeDisabled();
  await page.getByLabel(/I know this is sooner/).check();
  await expect(page.getByRole('button', { name: 'Log dose' })).toBeEnabled();
});

test('a note can be added to an old dose from a finished vial without being stopped', async ({ page }) => {
  await seed(page, '2026-12-21T09:00:00', { protocols: [protocol([['2026-12-07', 2.5]])], doses: [dose('2026-12-14T08:00', 2.5, { vialId: 'a' })], vials: [vial('a', { finishedOn: '2026-12-15' })] });
  await tab(page, 'Peptides'); await page.getByRole('button', { name: /^Tirzepatide/ }).click();
  await page.getByRole('button', { name: /14 Dec/ }).first().click();
  await page.getByLabel('Note').fill('Left side sore');
  await expect(page.locator('.check.stop')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('correcting the count and what is left together adds up', async ({ page }) => {
  await seed(page, '2026-12-21T09:00:00', { protocols: [protocol([['2026-12-07', 2.5]])], doses: [dose('2026-12-14T08:00', 2.5, { vialId: 'a' })], vials: [pens('a', 2.5, 4)] });
  await tab(page, 'Peptides'); await page.getByRole('button', { name: /^Tirzepatide/ }).click();
  await page.getByRole('button', { name: /3 of 4 pens left/ }).click();
  await page.getByLabel('How many pens').fill('8');
  await expect(page.getByLabel('Pens left')).toHaveValue('7');
  await page.getByLabel('Pens left').fill('6');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/6 of 8 pens left/)).toBeVisible();
});

test('yesterday\'s daily doses can be settled in one go', async ({ page }) => {
  await seed(page, '2026-12-21T09:00:00', { protocols: [{ ...protocol([['2026-12-19', 250]], { id: 'b', name: 'BPC', compoundId: 'bpc-157', unit: 'mcg' }), steps: [{ id: 's', from: '2026-12-19', amount: 250, schedule: daily(1, ['08:00', '20:00']) }] }] });
  await expect(page.getByText('2 doses from yesterday were not logged.')).toBeVisible();
  await page.getByRole('button', { name: 'Fill in', exact: true }).click();
  await page.getByLabel(/8:00\sAM/).check();
  await page.getByRole('button', { name: 'Took 1' }).click();
  await expect(page.getByText('1 dose from yesterday was not logged.')).toBeVisible();
  await tab(page, 'Peptides'); await page.getByRole('button', { name: /^BPC/ }).click();
  await page.getByRole('button', { name: 'Fill in the gaps' }).click();
  await page.getByRole('button', { name: /Tick all/ }).click();
  await sane(page);
  await page.getByRole('button', { name: /^Skipped 3/ }).click();
  await expect(page.getByRole('button', { name: 'Fill in the gaps' })).toHaveCount(0);
});

test('someone who looks up the name on the box keeps that name', async ({ page }) => {
  await seed(page, '2026-12-21T09:00:00', { });
  await tab(page, 'Peptides');
  await page.getByRole('button', { name: /Add/ }).first().click();
  await page.getByLabel('Search peptides').fill('zepb');
  await page.getByRole('button', { name: /^Zepbound, tirzepatide/ }).click();
  await expect(page.getByLabel('Name')).toHaveValue('Zepbound');
});
