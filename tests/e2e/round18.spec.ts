import { dose, expect, protocol, sane, seed, tab, test } from './help';

test('the log by month shows what was done on a day and fills in one that was missed', async ({ page }) => {
  const wo = (d: string) => ({ id: d, updatedAt: 1, name: 'Legs', start: `${d}T10:00`, entries: [{ exerciseId: 'squat', sets: [{ kg: 100, reps: 5, done: true }] }] });
  await seed(page, '2027-01-05T18:00', { protocols: [protocol([['2026-12-01', 2.5]])], doses: [dose('2026-12-22T08:00', 2.5)], workouts: ['2026-12-20', '2026-12-22', '2027-01-04'].map(wo) });
  await tab(page, 'Train'); // on a slow machine the page can still be settling under the tap
  await expect(() => page.getByRole('radio', { name: 'Month' }).check({ force: true })).toPass();
  await expect(page.getByText('1 workout on 1 day')).toBeVisible();
  await expect(page.getByRole('button', { name: 'The month after' })).toBeDisabled();
  await page.getByRole('button', { name: 'The month before' }).click();
  await expect(page.getByText('December 2026 2 workouts on 2 days')).toBeVisible();
  await expect(page.getByRole('button', { name: 'The month before' })).toBeDisabled();
  await page.getByRole('button', { name: 'Tue 22 Dec 2026, 1 workout, 1 dose' }).click();
  await expect(page.getByRole('button', { name: /^Tirzepatide, 2.5 mg/ })).toBeVisible();
  await sane(page);
  await page.getByRole('button', { name: /^Check-in/ }).click();
  await page.getByRole('dialog').getByLabel('Weight').fill('201'); await page.getByRole('dialog').getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByRole('button', { name: /^Check-in 201 lb/ })).toBeVisible();
  await page.getByRole('button', { name: /^Legs/ }).click();
  await expect(page.getByRole('heading', { name: 'Legs' })).toBeVisible();
});
