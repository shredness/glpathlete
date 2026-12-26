import { daily, dose, expect, protocol, sane, seed, tab, test, vial } from './help';

test('units are worked out for a vial that can give the whole dose, and it is named', async ({ page }) => {
  await seed(page, '2027-01-04T08:30:00', {
    protocols: [protocol([['2026-12-14', 2.5], ['2027-01-04', 5]])],
    doses: [dose('2026-12-14T08:00', 2.5, { vialId: 'old' }), dose('2026-12-21T08:00', 2.5, { vialId: 'old' }), dose('2026-12-28T08:00', 2.5, { vialId: 'old' })],
    vials: [vial('old'), vial('new', { amount: 20, waterMl: 1, mixedOn: '2027-01-04' })],
  });
  const row = page.locator('.duerow');
  await expect(row).toContainText('Draw 25 units (U\u2011100) from the 20 mg vial, mixed today');
  await expect(row).toContainText('First at 5 mg. Last was 2.5 mg');
  await row.click();
  await expect(page.locator('.drawn')).toHaveText(/^25 units/);
  // the old one can still be used up, and then both draws are shown
  await page.getByLabel('From', { exact: true }).selectOption('old');
  await expect(page.locator('.drawn')).toHaveText([/^50 units/, /^Then 12.5 units/]);
  await sane(page);
});

test('a vial that falls short says so instead of giving units', async ({ page }) => {
  await seed(page, '2026-12-28T08:30:00', { protocols: [protocol([['2026-12-14', 4]])], doses: [dose('2026-12-14T08:00', 4, { vialId: 'a' }), dose('2026-12-21T08:00', 4, { vialId: 'a' })], vials: [vial('a'), vial('b', { mixedOn: null, waterMl: null })] });
  await expect(page.locator('.duerow')).toContainText('Only 2 mg left. Mix the next one');
  await page.locator('.duerow').click();
  await expect(page.getByRole('button', { name: 'Log dose' })).toBeDisabled();
  await page.getByRole('dialog').getByRole('button', { name: 'Mix the next vial' }).click();
  await page.getByLabel('Water added').fill('1');
  await page.getByRole('button', { name: 'Save mixed vial' }).click();
  await expect(page.locator('.drawn').first()).toHaveText(/^40 units/);
  await expect(page.getByRole('button', { name: 'Log dose' })).toBeEnabled();
});

test('a shot past the label limit opens as skipped, and one too soon says until when', async ({ page }) => {
  await seed(page, '2026-12-18T19:30:00', { protocols: [protocol([['2026-12-07', 2.5]])], doses: [dose('2026-12-07T08:00', 2.5)] });
  await expect(page.locator('.duerow')).toContainText("Monday's dose was not logged. Did you take it?");
  await page.locator('.duerow').click();
  await expect(page.getByText(/4 days 11 hours late, past the label's limit/)).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Skipped' })).toBeChecked();
  await page.getByRole('radio', { name: 'Taken' }).check();
  await page.getByRole('button', { name: 'Log dose' }).click();
  await page.clock.setFixedTime(new Date('2026-12-21T08:05:00'));
  await page.reload();
  await expect(page.locator('.duerow')).toContainText('Too soon until 7:30');
  await page.locator('.duerow').click();
  await expect(page.locator('.check.stop')).toContainText('60 hours before this one. The label says to leave at least 72 hours');
  await expect(page.getByText('I know this is sooner than it should be')).toBeVisible();
});

test('a planned increase that moves shot day says so before it is saved', async ({ page }) => {
  await seed(page, '2026-12-21T09:00:00', { protocols: [protocol([['2026-12-07', 2.5]])], doses: [dose('2026-12-21T08:00', 2.5)] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: 'Change dose' }).click();
  await page.getByLabel('New dose').fill('5');
  await page.getByLabel('From', { exact: true }).fill('2027-01-01');
  await expect(page.getByText(/Fri 1 Jan 2027 moves your dose day/)).toBeVisible();
  await page.getByRole('button', { name: 'Start Mon 4 Jan 2027 instead' }).click();
  await expect(page.getByText(/Mon 28 Dec, 2.5 mg. Mon 4 Jan 2027, 5 mg/)).toBeVisible();
  await sane(page);
});

test('several planned doses go in at once, and a risky one is held back', async ({ page }) => {
  const p2 = protocol([['2026-12-01', 250]], { id: 'q', name: 'BPC-157', compoundId: 'bpc-157', unit: 'mcg' }); p2.steps[0].schedule = daily(1, ['07:00', '20:00']);
  await seed(page, '2026-12-21T09:00:00', { protocols: [protocol([['2026-12-07', 2.5]]), p2], doses: [dose('2026-12-18T19:30', 2.5, { slot: '2026-12-14#08:00' })] });
  await page.getByRole('button', { name: 'Log several as planned' }).click();
  await expect(page.getByRole('checkbox', { name: /Tirzepatide/ })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: /BPC-157, 250 mcg/ }).first()).toBeChecked();
  await sane(page);
  await page.getByRole('button', { name: 'Log 1 as taken' }).click();
  await expect(page.locator('.duerow .tickbox.yes')).toHaveCount(1);
});

test('capsules are counted as capsules', async ({ page }) => {
  const p = protocol([['2026-12-01', 1]], { name: 'BPC capsules', compoundId: null, route: 'oral' }); p.steps[0].schedule = daily(1);
  await seed(page, '2026-12-21T09:00:00', { protocols: [p] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel(/^Capsules or tablets/).fill('60');
  await page.getByLabel('In each capsule').fill('0.5');
  await page.getByRole('button', { name: 'Add and open one' }).click();
  await expect(page.locator('.vial')).toContainText('60 of 60 capsules left, 30 doses');
  await tab(page, 'Today');
  await expect(page.locator('.duerow')).toContainText('2 capsules');
});

test('a restart keeps the planned changes and begins a new cycle', async ({ page }) => {
  await seed(page, '2027-04-05T09:00:00', { protocols: [protocol([['2027-02-01', 4], ['2027-02-22', 6]], { endDate: '2027-02-16' })], doses: [dose('2027-02-15T08:00', 4)] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(page.getByText('6 mg: 22 Feb becomes 12 Apr')).toBeVisible();
  await page.getByRole('button', { name: 'Restart today at 4 mg' }).click();
  await expect(page.locator('.steps li')).toHaveCount(3);
  await expect(page.locator('.steps')).toContainText('2 weeks');
});
