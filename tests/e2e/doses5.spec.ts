import { daily, dose, expect, protocol, seed, tab, test, vial } from './help';

const bpc = (times: string[]) => ({ ...protocol([['2026-12-01', 250]], { id: 'b', name: 'BPC', compoundId: 'bpc-157', unit: 'mcg' }), steps: [{ id: 's', from: '2026-12-01', amount: 250, schedule: daily(1, times) }] });
const mcg = (at: string, x = {}) => dose(at, 250, { protocolId: 'b', unit: 'mcg', ...x });

test('a skipped dose changed to taken comes out of the open vial and shows the draw', async ({ page }) => {
  await seed(page, '2026-12-21T09:00:00', { protocols: [protocol([['2026-12-07', 2.5]])], doses: [dose('2026-12-14T08:00', 2.5, { vialId: 'a' }), dose('2026-12-21T08:00', 2.5, { status: 'skipped' })], vials: [vial('a')] });
  await page.getByRole('button', { name: /^Tirzepatide/ }).first().click();
  await page.getByRole('radio', { name: 'Taken' }).check();
  await expect(page.getByLabel('From')).toHaveValue('a');
  await expect(page.getByRole('dialog').getByText(/50 units/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await tab(page, 'Peptides'); await page.getByRole('button', { name: /^Tirzepatide/ }).click();
  await expect(page.getByText(/5 mg left/).first()).toBeVisible();
});

test('a bedtime dose is not called a repeat of the one taken after midnight', async ({ page }) => {
  await seed(page, '2026-12-21T22:00:00', { protocols: [bpc(['22:00'])], doses: [mcg('2026-12-21T00:20', { slot: '2026-12-20#22:00' })] });
  await page.getByRole('button', { name: /^BPC.*Log this dose/ }).click();
  await expect(page.getByRole('button', { name: 'Log dose' })).toBeEnabled();
  await expect(page.getByText(/You already logged/)).toHaveCount(0);
});

test('an evening dose logged from the peptide answers the evening, not the missed morning', async ({ page }) => {
  await seed(page, '2026-12-21T20:30:00', { protocols: [bpc(['08:00', '20:00'])], doses: [mcg('2026-12-20T20:00')] });
  await tab(page, 'Peptides'); await page.getByRole('button', { name: /^BPC/ }).click();
  await page.getByRole('button', { name: 'Log a dose' }).click();
  await page.getByRole('button', { name: 'Log dose' }).click();
  await tab(page, 'Today');
  await expect(page.getByRole('button', { name: /^BPC.*8:00\sAM.*Log this dose/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^BPC.*8:00\sPM.*Log this dose/ })).toHaveCount(0);
});
