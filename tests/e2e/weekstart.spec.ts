import { daily, expect, protocol, sane, seed, tab, test } from './help';

const did = (day: string) => ({ id: day, updatedAt: 1, name: 'Upper', start: `${day}T18:00`, entries: [{ exerciseId: 'bench', sets: [{ kg: 100, reps: 5, done: true }, { kg: 100, reps: 5, done: true }] }] });
// six days on and Friday off; today is a Saturday, the first day of a new round
const days = ['12', '13', '14', '15', '16', '17', '19', '20', '21', '22', '23', '24', '26'].map((d) => `2026-12-${d}`);

test('the training week starts on the day you pick, and doses stay on theirs', async ({ page }) => {
  const plan = { ...protocol([['2026-12-01', 1]], { id: 'p', name: 'Monday shot', compoundId: null, route: 'injection' }), steps: [{ id: 's', from: '2026-12-01', amount: 1, schedule: { ...daily(1), every: 'weekdays', days: [1] } }] };
  await seed(page, '2026-12-26T20:00:00', { workouts: days.map(did), protocols: [plan] });
  const now = page.locator('#sets .wk li').filter({ hasText: 'Chest' }).locator('.n > b');
  await tab(page, 'Peptides');
  const due = await page.locator('.shelf li').first().innerText();
  await tab(page, 'Train');
  await expect(now).toHaveText('10');
  await tab(page, 'You');
  await expect(page.getByLabel('Week starts on')).toHaveValue('1');
  await page.getByLabel('Week starts on').selectOption({ label: 'Saturday' });
  await sane(page);
  if (process.env.SHOT) { await page.getByLabel('Week starts on').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}-you-${test.info().project.name}.png` }); }
  await tab(page, 'Train');
  await expect(now).toHaveText('2');
  await expect(page.locator('.week h3').first()).toHaveText('This week 1 workout');
  await expect(page.locator('.week h3').nth(1)).toHaveText('Last week 6 workouts');
  await page.locator('#sets').getByText('What counts').click();
  await expect(page.locator('#sets')).toContainText('since Saturday');
  await page.getByRole('radio', { name: 'Month' }).check({ force: true });
  await expect(page.locator('.month small').first()).toHaveText('Sa');
  // the 1st of December 2026 is a Tuesday: three days come before it
  await expect(page.locator('.month > span')).toHaveCount(3 + 1);
  await sane(page);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-train-${test.info().project.name}.png`, fullPage: true });
  await tab(page, 'Progress');
  await expect(page.getByRole('heading', { name: /^Last week, from 19 Dec/ })).toBeVisible();
  await tab(page, 'Peptides');
  expect(await page.locator('.shelf li').first().innerText()).toBe(due);
  await page.reload();
  await tab(page, 'You');
  await expect(page.getByLabel('Week starts on')).toHaveValue('6');
});
