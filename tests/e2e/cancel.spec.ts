import { expect, sample, sane, tab, test } from './help';

test('a workout can be cancelled in plain sight, with nothing left behind, and undone', async ({ page }) => {
  await sample(page);
  await tab(page, 'Train');
  const main = page.getByRole('main'), logged = main.locator('.when'), before = await logged.count();
  await main.getByRole('button', { name: /^Start Lower/ }).click();
  await expect(main.getByRole('button', { name: 'Cancel this workout' })).toBeInViewport();
  // nothing ticked: no question, only the way back
  await main.getByRole('button', { name: 'Cancel this workout' }).click();
  await expect(page.getByText('Workout cancelled')).toBeVisible();
  await expect(main.getByRole('button', { name: /^Continue/ })).toHaveCount(0);
  await main.getByRole('button', { name: /^Start Lower/ }).click();
  const tick = page.getByRole('button', { name: 'Back squat set 1 done', exact: true });
  await tick.click();
  await sane(page);
  await main.getByRole('button', { name: 'Cancel this workout' }).click();
  await expect(page.getByRole('dialog')).toContainText('The set you ticked goes with it');
  await page.getByRole('button', { name: 'Keep going' }).click();
  await expect(tick).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('button', { name: 'Cancel workout', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel workout' }).click();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Train');
  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(tick).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('button', { name: 'Cancel this workout' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel workout' }).click();
  await expect(page.getByText('Workout cancelled')).toBeVisible();
  expect(await logged.count()).toBe(before);
  await page.waitForTimeout(300);
  await page.reload();
  await tab(page, 'Train');
  await expect(main.getByRole('button', { name: /^Start Lower/ })).toBeVisible();
  await expect(main.getByRole('button', { name: /^Continue/ })).toHaveCount(0);
  expect(await logged.count()).toBe(before);
});
test('cancelling an edit leaves the saved workout as it was', async ({ page }) => {
  await sample(page);
  await tab(page, 'Train');
  const main = page.getByRole('main'), first = main.locator('li', { has: page.locator('.when') }).first(), was = await first.innerText();
  await first.getByRole('button').click();
  await main.getByRole('button', { name: 'Edit', exact: false }).first().click();
  await main.locator('.set .num input').first().fill('999');
  await main.getByRole('button', { name: 'Cancel these changes' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Drop changes' }).click();
  await tab(page, 'Train');
  expect(await first.innerText()).toBe(was);
});
