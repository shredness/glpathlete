import { dose, expect, protocol, sane, seed, test, vial } from './help';

test('single-use pens: one a dose, counted in pens, and never the wrong strength', async ({ page }) => {
  await seed(page, '2026-12-14T09:00:00', { protocols: [protocol([['2026-12-14', 2.5], ['2026-12-28', 5]])] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: /^Pens/ }).click();
  await expect(page.getByLabel('In each pen')).toHaveValue('2.5');
  await page.getByLabel('How many pens').fill('4');
  await sane(page);
  await page.getByRole('button', { name: 'Add pens', exact: true }).click();
  await expect(page.locator('.vial')).toContainText('2.5 mg pens');
  await expect(page.locator('.vial')).toContainText('4 of 4 pens left');
  await expect(page.getByText('Enough for 2 more doses')).toBeVisible();
  await page.goto('/#today');
  await expect(page.locator('.duerow')).toContainText('Use 1 pen');
  await page.locator('.duerow').click();
  await expect(page.getByRole('dialog').locator('.drawn')).toHaveText('Use 1 pen');
  await expect(page.getByRole('dialog').locator('.syringe')).toHaveCount(0);
  await sane(page);
  await page.getByRole('button', { name: 'Log dose' }).click();
  await page.clock.setFixedTime(new Date('2026-12-28T09:00:00'));
  await page.reload();
  await expect(page.locator('.duerow').last()).toContainText('No 5 mg pens in your stock');
});

test('a ready-made vial asks what the label means, says both ways back, and checks the pharmacy number', async ({ page }) => {
  await seed(page, '2026-12-14T09:00:00', { protocols: [protocol([['2026-12-14', 2.5]])] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: /^Ready-made liquid/ }).click();
  await page.getByRole('button', { name: 'Add and open one' }).click();
  await expect(page.getByText('Choose which one the label means')).toBeVisible();
  await page.getByRole('radio', { name: 'In the whole vial' }).check();
  await page.getByRole('spinbutton', { name: 'In the whole vial' }).or(page.getByRole('textbox', { name: 'In the whole vial' })).fill('5'); await page.getByLabel('Liquid in the vial').fill('2');
  await expect(page.getByText('5 mg in 2 mL, which is 2.5 mg in each mL.')).toBeVisible();
  await page.getByRole('radio', { name: 'In each mL' }).check();
  await expect(page.getByText('10 mg in 2 mL, which is 5 mg in each mL.')).toBeVisible();
  await page.getByLabel('Strength in 1 mL').fill('10');
  await page.getByLabel('Liquid in the vial').fill('2');
  await expect(page.getByText('20 mg in 2 mL, which is 10 mg in each mL.')).toBeVisible();
  await expect(page.getByText('One dose of 2.5 mg is 25 units')).toBeVisible();
  await page.getByLabel(/give a number of units/).fill('50');
  await expect(page.locator('.check.stop')).toContainText('They say 50 units and these numbers make 25');
  await sane(page);
  await page.getByLabel(/give a number of units/).fill('25');
  await expect(page.getByText('Same as here.')).toBeVisible();
  await page.getByRole('button', { name: 'Add and open one' }).click();
  await expect(page.locator('.vial')).toContainText('20 mg left, 8 doses');
  await page.goto('/#today');
  await expect(page.locator('.duerow')).toContainText('Draw 25 units (U\u2011100)');
});

test('a stop hides the draw until it is confirmed', async ({ page }) => {
  await seed(page, '2026-12-21T08:30:00', { protocols: [protocol([['2026-12-14', 2.5]])], doses: [dose('2026-12-14T08:00', 2.5, { vialId: 'v' })], vials: [vial('v', { amount: 100, waterMl: 2 })] });
  await page.locator('.duerow').click();
  await expect(page.locator('.drawbox')).toBeVisible();
  await page.getByLabel('Dose', { exact: true }).fill('25');
  await expect(page.locator('.check.stop').first()).toBeVisible();
  await expect(page.locator('.drawbox')).toHaveCount(0);
  await page.getByRole('checkbox', { name: /I have checked/ }).check();
  await expect(page.locator('.drawbox')).toBeVisible();
});

test('opening a dose that came from two vials and saving it changes nothing', async ({ page }) => {
  await seed(page, '2026-12-22T08:30:00', { protocols: [protocol([['2026-12-14', 4]])], doses: [dose('2026-12-21T08:00', 4, { vialId: 'a', split: { vialId: 'b', amount: 3 } })], vials: [vial('a', { amount: 1, waterMl: 0.5 }), vial('b')] });
  await page.goto('/#protocol/p');
  await page.locator('.rows .line', { hasText: '21 Dec' }).click();
  await expect(page.getByRole('switch', { name: /Take 3 mg of it from another vial/ })).toBeChecked();
  await expect(page.locator('.check.stop')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('.vial').first()).toContainText('0 mg left');
  await expect(page.locator('.vial').last()).toContainText('7 mg left');
});

test('a whole-number field refuses three and a half', async ({ page }) => {
  await seed(page, '2026-12-22T08:30:00', { protocols: [protocol([['2026-12-14', 4]])] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: 'Change dose' }).click();
  await page.getByLabel('How often').selectOption('n');
  await page.getByLabel('Days between doses').fill('3.5');
  await expect(page.getByText('Whole numbers only')).toBeVisible();
});

test('restarting two days after the last weekly dose offers the old day', async ({ page }) => {
  await seed(page, '2026-12-16T08:30:00', { protocols: [protocol([['2026-12-14', 4]], { endDate: '2026-12-15' })], doses: [dose('2026-12-14T08:00', 4)] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await page.getByRole('button', { name: /^Restart Mon 21 Dec/ }).click();
  await expect(page.getByText(/Next dose Monday/)).toBeVisible();
});
