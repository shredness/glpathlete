import { openCards, dose, expect, protocol, sample, sane, seed, start, tab, test, vial } from './help';

const set = (kg: number, reps: number, x = {}) => ({ kg, reps, done: true, ...x });
const bench = (d: string, name: string, kg: number, reps: number) => ({ id: d + name, updatedAt: 1, name, start: `${d}T10:00`, entries: [{ exerciseId: 'bench', sets: [set(kg, reps), set(kg, reps), set(kg, reps)] }] });
const plan = (id: string, name: string, order: number, reps: number) => ({ id, updatedAt: 1, name, order, items: [{ exerciseId: 'bench', sets: 3, reps }] });

test('a heavy Monday carries on from the last heavy Monday, and one missed Friday does not shift the week', async ({ page }) => {
  const ws = [bench('2026-11-30', 'Heavy', 80, 5), bench('2026-12-04', 'Light', 60, 8), bench('2026-12-07', 'Heavy', 82.5, 5), bench('2026-12-11', 'Light', 60, 8), bench('2026-12-14', 'Heavy', 82.5, 5)];
  await seed(page, '2026-12-21T10:00:00', { workouts: ws, routines: [plan('h', 'Heavy', 0, 5), plan('l', 'Light', 1, 8)] }, { weightUnit: 'kg' });
  await page.getByRole('button', { name: 'Start Heavy' }).click();
  await expect(page.getByLabel('Bench press set 1 weight')).toHaveValue('82.5');
  await page.getByLabel('Bench press set 1 weight').fill('70'); await page.getByLabel('Bench press set 1 reps').press('Enter');
  // the keyboard goes on from the tick, not from the top of the page
  await expect(page.getByLabel('Bench press set 1 done')).toBeFocused();
  for (const n of [2, 3]) await page.getByLabel(`Bench press set ${n} done`).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('dialog')).toContainText('Last time 82.5 kg × 5');
  await expect(page.getByRole('dialog')).not.toContainText('60 kg × 8');
  await sane(page);
});

test('a light day says it carries on from this workout when another came later', async ({ page }) => {
  await seed(page, '2026-12-18T10:00:00', { workouts: [bench('2026-12-11', 'Light', 60, 8), bench('2026-12-14', 'Heavy', 82.5, 5)], routines: [plan('h', 'Heavy', 0, 5), plan('l', 'Light', 1, 8)] }, { weightUnit: 'kg' });
  await tab(page, 'Train'); await page.getByRole('button', { name: 'Start Light' }).click();
  await expect(page.getByText(/in this workout: 60 × 8/)).toBeVisible();
  await expect(page.getByLabel('Bench press set 3 reps')).toHaveValue('8');
});

test('moving the injection day replaces the dose planned just before it, or says how close the two are', async ({ page }) => {
  await seed(page, '2026-11-29T10:00:00', { protocols: [protocol([['2026-11-02', 5]])], doses: ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'].map((d) => dose(`${d}T08:00`, 5)) });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: /Change dose/ }).first().click();
  await page.getByRole('dialog').getByLabel('From', { exact: true }).fill('2026-12-02');
  const box = page.getByRole('dialog'), next = box.locator('.note', { hasText: 'Next doses' });
  await expect(box.getByRole('switch', { name: /Skip the one on/ })).toBeChecked();
  await expect(next).not.toContainText('30 Nov'); await expect(next).toContainText('2 Dec');
  await box.getByRole('switch', { name: /Skip the one on/ }).click();
  await expect(next).toContainText('30 Nov');
  await expect(box.getByText('48 hours apart. The label says to leave at least 72')).toBeVisible();
  await box.getByRole('switch', { name: /Skip the one on/ }).click();
  await sane(page);
  await page.getByRole('button', { name: 'Add to plan' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await tab(page, 'Today');
  await expect(page.getByText(/Next: Tirzepatide, 5 mg, Wednesday/)).toBeVisible();
});

test('a vial past its date is not what a dose is drawn from while a sealed one waits', async ({ page }) => {
  await seed(page, '2027-01-18T10:00:00', { protocols: [protocol([['2026-12-14', 2]])], doses: ['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'].map((d) => dose(`${d}T08:00`, 2)), vials: [vial('a', { amount: 30 }), vial('b', { amount: 10, mixedOn: null, waterMl: null })] });
  await page.getByRole('button', { name: /Tirzepatide/ }).first().click();
  const box = page.getByRole('dialog');
  await expect(box.getByText('The open one is past its date.')).toBeVisible();
  await box.getByRole('button', { name: /^Mix the next vial/ }).click();
  // the last vial was another size, so its water says nothing about this one
  await expect(page.getByLabel('Water added')).toHaveValue('');
});

test('a short protein week opens the check-in, and a rough day is met with kindness', async ({ page }) => {
  const days = Array.from({ length: 7 }, (_, i) => ({ id: `2026-12-${18 + i}`, updatedAt: 1, kg: 90, proteinG: 60, ...(i === 6 ? { effects: { nausea: 3 } } : {}) }));
  await seed(page, '2026-12-25T10:00:00', { body: days, workouts: [bench('2026-12-14', 'Push', 80, 5), bench('2026-12-21', 'Push', 80, 5)], routines: [plan('p', 'Push', 0, 5)] }, { proteinGoal: 150, weightUnit: 'kg' });
  await openCards(page);
  await page.getByRole('button', { name: 'Log protein' }).click();
  await expect(page.getByRole('dialog', { name: 'Check in' })).toBeVisible();
  await page.getByRole('button', { name: 'Something else' }).click();
  await expect(page.getByLabel('What was it?')).toBeFocused();
  await page.getByRole('button', { name: 'Close' }).click();
  if (await page.getByRole('button', { name: 'Leave without saving' }).isVisible()) await page.getByRole('button', { name: 'Leave without saving' }).click();
  await tab(page, 'Train'); await page.getByRole('button', { name: 'Start Push' }).click();
  await page.getByLabel('Bench press set 1 weight').fill('74'); await page.getByLabel('Bench press set 1 done').click();
  for (const n of [2, 3]) await page.getByLabel(`Bench press set ${n} done`).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('dialog')).toContainText('You logged nausea yesterday');
  await page.getByRole('button', { name: 'Mark it easy' }).click();
  await expect(page.getByRole('dialog').getByRole('switch', { name: /Easy session/ })).toBeChecked();
  await sane(page);
});

test('a first lift: a corrected first set takes back what it filled in, and an attempt that failed can be saved', async ({ page }) => {
  await start(page); await tab(page, 'Train');
  await page.getByRole('button', { name: 'Start an empty workout' }).click();
  await page.getByRole('button', { name: /^Add/ }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: /^Bench press/ }).first().click();
  const f = (n: number, k: string) => page.getByLabel(`Bench press set ${n} ${k}`, { exact: true });
  await f(1, 'weight').fill('135'); await f(1, 'reps').fill('8'); await f(1, 'done').click();
  await expect(f(3, 'reps')).toHaveValue('8');
  await f(1, 'done').click();
  await expect(f(3, 'reps')).toHaveValue('');
  await f(1, 'weight').fill('115'); await f(1, 'reps').fill('5'); await f(1, 'done').click();
  await expect(f(2, 'weight')).toHaveValue('115'); await expect(f(3, 'reps')).toHaveValue('5');
  await f(1, 'done').click(); await f(1, 'reps').fill('');
  await page.getByLabel('Bench press set 1, change kind or remove').click();
  await page.getByRole('radio', { name: 'Missed' }).click(); await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('heading', { name: 'Tried, and in your log' })).toBeVisible();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('where buttons do not take focus, as in Safari, a tap in a sheet stays put and closing goes back to the row', async ({ page }) => {
  await page.addInitScript(() => addEventListener('mousedown', (e) => { if ((e.target as Element).closest('button')) { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); } }, true));
  await sample(page);
  const row = page.locator('.duerow').first();
  await row.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.evaluate(() => { (window as any).jumps = 0; document.querySelector('dialog h2')!.addEventListener('focus', () => (window as any).jumps++); });
  await page.locator('dialog .site').nth(1).click(); await page.locator('dialog .site').nth(2).click();
  expect(await page.evaluate(() => (window as any).jumps)).toBe(0);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(row).toBeFocused();
});

test('a sheet is lifted over an on-screen keyboard', async ({ page }) => {
  await sample(page);
  await page.locator('.tiles').click();
  await page.evaluate(() => { const v = visualViewport!; Object.defineProperty(v, 'height', { value: innerHeight - 300, configurable: true }); v.dispatchEvent(new Event('resize')); });
  const h = page.viewportSize()!.height, foot = async () => { const b = await page.getByRole('button', { name: 'Save check-in' }).boundingBox(); return b!.y + b!.height; };
  await expect.poll(foot).toBeLessThanOrEqual(h - 300);
  expect(await page.evaluate(() => document.querySelector('dialog')!.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0);
});

test('storage lost in the background is not blamed on a full phone', async ({ page }) => {
  await page.addInitScript(() => {
    const real = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...a: any[]) { if ((window as any).gone && a[1] === 'readwrite') throw new DOMException('Connection to Indexed Database server lost', 'UnknownError'); return (real as any).apply(this, a); } as any;
  });
  page.removeAllListeners('console');
  await sample(page);
  await page.evaluate(() => { (window as any).gone = true; });
  await tab(page, 'You');
  await page.getByRole('radio', { name: 'Kilos' }).click();
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
  await expect(page.getByText('out of space')).toHaveCount(0);
});
