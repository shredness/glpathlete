import { daily, expect, protocol, sane, seed, tab, test } from './help';

/** One run is over, a year of pause was planned, and the next run was given the wrong year. */
const cycle = (from: string) => ({ ...daily(1), cycle: { on: 28, off: 28, from } });
const plan = protocol([], {
  name: 'Testpeptide', compoundId: null, pauses: [{ from: '2026-04-01', to: '2027-04-09' }],
  steps: [{ id: 'one', from: '2026-03-01', amount: 2, schedule: cycle('2026-03-01') }, { id: 'two', from: '2027-04-10', amount: 3, schedule: cycle('2027-04-10') }],
});
const shot = async (page: import('@playwright/test').Page, name: string) => { if (!process.env.SHOT) return; await page.clock.runFor(1000); await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOT}-${name}.png` }); };

test('a wrong start date is corrected from Edit, and the doses follow', async ({ page }) => {
  await seed(page, '2026-04-08T07:00:00', { protocols: [plan] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await shot(page, 'edit');
  await sane(page);
  await page.getByRole('button', { name: /Starts 10 Apr 2027/ }).click();
  await page.getByLabel('From').fill('2026-04-10');
  await page.getByRole('dialog', { name: 'Edit this step' }).getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: /Starts 10 Apr/ })).not.toContainText('2027');
  await page.getByRole('dialog', { name: 'Edit details' }).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText(/Next dose Friday/)).toBeVisible();
});

test('changing the dose on a day that is taken leads to the step that has it', async ({ page }) => {
  await seed(page, '2026-04-08T07:00:00', { protocols: [plan] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: 'Change dose' }).click();
  await expect(page.getByText('3 mg is already in your plan from this day.')).toBeVisible();
  await shot(page, 'clash');
  await page.getByRole('button', { name: 'Change that one, or its date' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit this step' })).toBeVisible();
  await page.getByLabel('From').fill('2026-04-10');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(/Next dose Friday/)).toBeVisible();
});

test('a run added inside a planned break is the next dose, on its page and in the list', async ({ page }) => {
  const mid = { id: 'mid', from: '2026-07-10', amount: 2, schedule: cycle('2026-07-10') };
  await seed(page, '2026-04-08T07:00:00', { protocols: [{ ...plan, steps: [plan.steps[0], mid, plan.steps[1]] }] });
  await page.goto('/#protocol/p');
  await expect(page.getByText(/Next dose 10 Jul/)).toBeVisible();
  await expect(page.locator('.steps')).not.toContainText('0 days');
  await tab(page, 'Peptides');
  await expect(page.getByRole('main')).toContainText('Resumes 10 Jul');
});
