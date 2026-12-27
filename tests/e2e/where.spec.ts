import { expect, sane, seed, tab, test } from './help';

const did = (day: string) => ({ id: day, updatedAt: 1, name: 'Upper', start: `${day}T18:00`, entries: [
  { exerciseId: 'bench', sets: [{ kg: 60, reps: 5, done: true, warm: true }, { kg: 100, reps: 5, done: true }, { kg: 100, reps: 5, done: true }] },
  { exerciseId: 'row', sets: [{ kg: 80, reps: 8, done: true }] }] });
const plan = { id: 'r', updatedAt: 1, name: 'Upper', order: 0, items: [{ exerciseId: 'bench', sets: 2, reps: 5 }, { exerciseId: 'row', sets: 1, reps: 8 }] };
const log = { workouts: [did('2026-12-22')], routines: [plan] };

test('someone with another app is asked for their file first, and can come back to it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start my log' }).click();
  await expect(page.getByRole('dialog', { name: 'Where do you log workouts?' })).toBeVisible();
  await sane(page);
  await page.getByRole('dialog').getByRole('button', { name: 'In another app' }).click();
  await expect(page.getByRole('dialog', { name: /^Import/ })).toBeVisible();
  // no file at hand: the log begins all the same
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Import your workouts' })).toBeVisible();
  await sane(page);
  await page.reload();
  await expect(page.getByRole('navigation')).toBeVisible();
  await tab(page, 'You');
  await expect(page.getByLabel('Where you log workouts')).toHaveValue('app');
});
test('with another app, Today offers logging here first, then importing', async ({ page }) => {
  await seed(page, '2026-12-26T10:00:00', log, { logging: 'app' });
  await expect(page.locator('main button.wide')).toHaveText(['Log a workout', 'Import workouts']);
  await page.getByRole('button', { name: 'Import workouts' }).click();
  await expect(page.getByRole('dialog', { name: /^Import/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await sane(page);
  await page.getByRole('button', { name: 'Log a workout' }).click();
  await expect(page.getByRole('button', { name: 'Import workouts' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start Upper' })).toBeVisible();
  await sane(page);
});
test('a workout written down afterwards takes one tap for the sets that went as before, and no timer', async ({ page }) => {
  await seed(page, '2026-12-26T21:00:00', log, { logging: 'after' });
  await page.getByRole('main').getByRole('button', { name: 'Log Upper' }).click();
  await expect(page.getByText('Today, 0 of 4 sets done')).toBeVisible();
  await sane(page);
  const weight = page.getByLabel('Bench press set 1 weight', { exact: true });
  await weight.fill('225');
  await page.getByRole('button', { name: 'I did all 3 sets' }).click();
  await expect(page.locator('.set.done')).toHaveCount(3);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.set.done')).toHaveCount(0);
  await expect(weight).toHaveValue('225');
  await page.getByRole('button', { name: 'I did all 3 sets' }).click();
  // one that was not done after all
  await page.getByLabel('Bench press set 2 done', { exact: true }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByText('Workout saved')).toBeVisible();
  await expect(page.getByRole('main').getByText('225 × 5')).toBeVisible();
  await expect(page.locator('.pagehead')).not.toContainText('min');
});
test('a day that was missed starts from one of your own workouts', async ({ page }) => {
  await seed(page, '2026-12-26T10:00:00', log, { logging: 'after' });
  await tab(page, 'Train');
  await page.getByRole('button', { name: 'Add a past workout' }).click();
  await page.getByLabel('When').fill('2026-12-24T18:00');
  await page.getByLabel('Which workout').selectOption('Upper');
  await sane(page);
  await page.getByRole('button', { name: 'Fill in the sets' }).click();
  await expect(page.getByRole('button', { name: 'I did all 3 sets' })).toBeVisible();
});
test('a log from before the question was asked works as it did', async ({ page }) => {
  await seed(page, '2026-12-26T10:00:00', log);
  await expect(page.getByRole('main').getByRole('button', { name: 'Start Upper' })).toBeVisible();
  await tab(page, 'You');
  await page.getByLabel('Where you log workouts').selectOption('Here, afterwards');
  await tab(page, 'Today');
  await expect(page.getByRole('main').getByRole('button', { name: 'Log Upper' })).toBeVisible();
});
