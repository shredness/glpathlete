import { dose, expect, protocol, sample, sane, seed, start, tab, test } from './help';

test('taking back a removed lift keeps the sets done since', async ({ page }) => {
  await sample(page);
  await tab(page, 'Train'); await page.getByRole('button', { name: /^Start Lower/ }).click();
  await page.getByRole('button', { name: 'Leg curl options' }).click();
  await page.getByRole('button', { name: 'Remove exercise' }).click();
  await page.getByLabel('Back squat set 1 weight').fill('250'); await page.getByLabel('Back squat set 1 done').click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { name: 'Leg curl' })).toBeVisible();
  await expect(page.getByLabel('Back squat set 1 weight')).toHaveValue('250');
  await expect(page.getByLabel('Back squat set 1 done')).toHaveAttribute('aria-pressed', 'true');
});

test('a finished workout opens on what it showed, and an undo does not lose it to the next one', async ({ page }) => {
  await sample(page);
  await tab(page, 'Train'); await page.getByRole('button', { name: /^Start Lower/ }).click();
  await page.getByLabel('Back squat set 1 weight').fill('300'); await page.getByLabel('Back squat set 1 done').click();
  await page.getByRole('button', { name: 'Finish workout' }).click(); await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.locator('.moment')).toContainText('300 lb × 5'); await expect(page.locator('.moment')).toContainText('a personal best');
  await sane(page);
  await tab(page, 'Train'); await page.getByRole('button', { name: /^Start (Upper|Lower|Pull|Push|Full)/ }).first().click();
  await page.keyboard.press('Control+z');
  await tab(page, 'Train');
  await expect(page.locator('.rows .line', { hasText: '300' }).first()).toBeVisible();
});

test('something deleted can be brought back after the undo is gone', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { protocols: [protocol([['2026-12-11', 2.5]])], doses: [dose('2026-12-11T08:00', 2.5), dose('2026-12-18T08:00', 2.5)] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: /^Delete / }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await tab(page, 'You'); await page.getByText('Recently deleted').click();
  await page.getByRole('button', { name: /^Restore Semaglutide|^Restore Tirzepatide/ }).first().click();
  await tab(page, 'Peptides');
  await page.locator('.shelf button').first().click();
  await expect(page.getByText('18 Dec').first()).toBeVisible();
});

test('someone already on it for weeks can say the dose changed on the way', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-09-05T10:00:00') });
  await start(page);
  await page.getByRole('button', { name: /^Add what you take/ }).click();
  await page.getByText('Semaglutide', { exact: true }).click();
  await page.getByLabel('Dose each time').fill('25');
  await expect(page.getByText('Were you told a number of units? Units on a syringe')).toBeVisible();
  await page.getByLabel('Dose each time').fill('0.5');
  await page.getByLabel('Starting').fill('2026-08-03');
  await page.getByRole('radio', { name: 'No, it changed' }).check();
  await page.getByLabel('It began at').fill('0.25'); await page.getByLabel('0.5 mg since').fill('2026-08-31');
  await page.getByRole('button', { name: 'Add to my plan' }).click();
  await expect(page.locator('.steps')).toContainText('0.25 mg'); await expect(page.locator('.steps')).toContainText('0.5 mg');
  await page.getByRole('button', { name: 'Show older' }).click();
  await expect(page.locator('.rows', { hasText: '3 Aug' }).last()).toContainText('0.25 mg');
  await sane(page);
});
