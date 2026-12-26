import { expect, sample, sane, tab, test } from './help';

test('Today can be put in another order, hidden in part, and put back', async ({ page }) => {
  await sample(page);
  await page.getByRole('button', { name: 'Arrange this page' }).click();
  const s = page.getByRole('dialog');
  await s.getByRole('button', { name: 'Move Check-in up' }).click(); await s.getByRole('button', { name: 'Move Check-in up' }).click(); await s.getByRole('button', { name: 'Move Check-in up' }).click();
  await expect(s.getByRole('button', { name: 'Move Check-in up' })).toBeFocused();
  await s.getByRole('button', { name: 'Hide Training' }).click();
  await sane(page);
  await s.getByRole('button', { name: 'Done' }).click();
  const top = (name: string) => page.getByRole('heading', { name }).evaluate((e) => e.getBoundingClientRect().top + scrollY);
  const order = async () => (await top('Check-in')) < (await page.getByRole('heading', { level: 1 }).evaluate((e) => e.getBoundingClientRect().top + scrollY));
  expect(await order()).toBe(true);
  await expect(page.getByRole('heading', { name: 'Training' })).toHaveCount(0);
  await sane(page);
  await page.reload(); await expect(page.getByRole('heading', { name: 'Check-in' })).toBeVisible(); expect(await order()).toBe(true);
  await tab(page, 'You'); await page.getByRole('button', { name: 'Arrange the Today screen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Back to the usual order' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await tab(page, 'Today'); await expect(page.getByRole('heading', { name: 'Training' })).toBeVisible(); expect(await order()).toBe(false);
});
