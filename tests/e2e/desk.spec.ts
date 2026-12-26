import { expect, sample, sane, start, tab, test } from './help';

test('a workout is logged from the keyboard alone, Enter by Enter', async ({ page }) => {
  await sample(page);
  await tab(page, 'Train');
  await page.getByRole('main').getByRole('button', { name: /^Start Lower/ }).first().click();
  const at = (name: string) => page.getByLabel(name, { exact: true });
  await expect(page.getByText('By keyboard:')).toBeVisible();
  await sane(page);
  const [one, two] = [await page.locator('.lift').nth(0).boundingBox(), await page.locator('.lift').nth(1).boundingBox()];
  expect(two!.y).toBe(one!.y);
  expect(two!.x).toBeGreaterThan(one!.x + one!.width - 1);
  await at('Back squat set 1 weight').focus();
  await page.keyboard.type('265');
  await page.keyboard.press('Enter');
  await expect(at('Back squat set 1 reps')).toBeFocused();
  await page.keyboard.type('6');
  await page.keyboard.press('Enter');
  await expect(at('Back squat set 1 done')).toHaveAttribute('aria-pressed', 'true');
  await expect(at('Back squat set 2 weight')).toBeFocused();
  await expect(at('Back squat set 2 weight')).toHaveValue('265');
  await page.keyboard.press('ArrowDown');
  await expect(at('Back squat set 3 weight')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  // to the end of the workout with nothing but Enter, then into the summary
  for (let n = 0; n < 60 && !(await page.locator('.finish').evaluate((x) => x === document.activeElement)); n++) { await page.keyboard.press('Enter'); await page.waitForTimeout(25); }
  await expect(page.locator('.finish')).toBeFocused();
  await expect(page.locator('.set:not(.warm):not(.done)')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: 'Save workout' }).press('Enter');
  await expect(page.getByText('Workout saved')).toBeVisible();
});
test('Enter on a set with no reps says what is missing and stays there', async ({ page }) => {
  await start(page);
  await tab(page, 'Train');
  await page.getByRole('button', { name: 'Start an empty workout' }).click();
  await page.getByRole('main').getByRole('button', { name: 'Add exercise' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Bench press/ }).first().click();
  const w = page.getByLabel('Bench press set 1 weight', { exact: true });
  await w.fill('100'); await w.press('Enter');
  const r = page.getByLabel('Bench press set 1 reps', { exact: true });
  await r.fill(''); await r.press('Enter');
  await expect(page.getByText('Enter the reps first', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Bench press set 1 done', { exact: true })).toHaveAttribute('aria-pressed', 'false');
});
