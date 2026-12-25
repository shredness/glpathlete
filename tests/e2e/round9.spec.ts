import { dose, expect, protocol, sample, sane, seed, start, tab, test, vial } from './help';

const set = (kg: number, reps: number) => ({ kg, reps, done: true });
const own = (d: string, kg = 100) => ({ id: d, updatedAt: 1, name: 'Mine', start: `${d}T10:00`, entries: [{ exerciseId: 'bench', sets: [set(kg, 5), set(kg, 5)] }, { exerciseId: 'row', sets: [set(60, 8)] }] });

test('a first lift starts with nothing made up, and the first set done fills in the rest', async ({ page }) => {
  await start(page);
  await tab(page, 'Train');
  await page.getByRole('button', { name: 'Start an empty workout' }).click();
  await page.getByRole('button', { name: /^Add/ }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: /^Bench press/ }).first().click();
  const reps = (n: number) => page.getByLabel(`Bench press set ${n} reps`), kg = (n: number) => page.getByLabel(`Bench press set ${n} weight`);
  await expect(reps(1)).toHaveValue('');
  await kg(1).fill('135'); await reps(1).fill('7');
  await page.getByLabel('Bench press set 1 done').click();
  await expect(reps(2)).toHaveValue('7'); await expect(kg(2)).toHaveValue('135');
  await sane(page);
});

test('a past workout is written down under its own day, without a rest timer', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { workouts: [own('2026-12-22')] });
  await tab(page, 'Train');
  await page.getByRole('button', { name: 'Add a past workout' }).click();
  await page.getByLabel('When').fill('2026-12-26T10:00');
  await expect(page.getByRole('button', { name: 'Choose the lifts' })).toBeDisabled();
  await page.getByLabel('When').fill('2026-12-20T17:30');
  await sane(page);
  await page.getByRole('button', { name: 'Choose the lifts' }).click();
  await page.getByRole('button', { name: /^Add/ }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: /^Bench press/ }).first().click();
  await page.getByLabel('Bench press set 1 weight').fill('200'); await page.getByLabel('Bench press set 1 reps').fill('5');
  await page.getByLabel('Bench press set 1 done').click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('dialog')).not.toContainText('Today');
  await sane(page);
});

test('someone without a saved plan repeats their last workout in one tap', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { workouts: [own('2026-12-22')] });
  await sane(page);
  await expect(page.getByRole('button', { name: /^Repeat Bench press/ })).toBeVisible();
  await tab(page, 'Train');
  await expect(page.getByRole('button', { name: /Home A/ })).toBeHidden();
  await page.getByRole('button', { name: /^Repeat last: Bench press/ }).click();
  await expect(page.getByLabel('Bench press set 2 reps')).toHaveValue('5');
  await sane(page);
});

test('a first weigh-in weeks after the first dose asks what the weight was then', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { protocols: [protocol([['2026-11-01', 2]])], doses: [dose('2026-11-01T08:00', 2)], body: [{ id: '2026-12-24', updatedAt: 1, kg: 90 }], workouts: [own('2026-11-02'), own('2026-12-22')] });
  await page.getByRole('button', { name: /^Add your weight on/ }).click();
  await expect(page.getByRole('dialog').locator('input[type=date]')).toHaveValue('2026-11-01');
  await page.getByLabel(/^Weight/).first().fill('214');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Add your weight on/ })).toHaveCount(0);
  await sane(page);
});

test('a full device keeps the open workout, says so, and stores it on a second try', async ({ page }) => {
  await page.addInitScript(() => {
    const real = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...a: any[]) { if ((window as any).full && a[1] === 'readwrite') throw new DOMException('no room', 'QuotaExceededError'); return (real as any).apply(this, a); } as any;
  });
  // refusing to store is meant to be on the console here
  page.removeAllListeners('console');
  await sample(page);
  await tab(page, 'Train');
  await page.getByRole('button', { name: /^Start Lower/ }).click();
  await page.evaluate(() => { (window as any).full = true; });
  await page.getByLabel('Back squat set 1 done').click();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await page.evaluate(() => { (window as any).full = false; });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await page.reload();
  await tab(page, 'Train');
  await page.getByRole('button', { name: 'Continue Lower' }).click();
  await expect(page.getByLabel(/Back squat set 1 done/)).toHaveAttribute('aria-pressed', 'true');
});

test('two windows can change the same dose without undoing each other, and a deleted one stays deleted', async ({ page, context }) => {
  await seed(page, '2026-12-25T10:00:00', { protocols: [protocol([['2026-12-14', 2]])], doses: [dose('2026-12-21T08:00', 2)] });
  const two = await context.newPage();
  await two.clock.install({ time: new Date('2026-12-25T10:00:00') });
  const open = async (p: typeof page) => { await p.goto('/#protocol/p'); await p.getByRole('button', { name: /21 Dec|Dec 21|Monday/ }).last().click(); await expect(p.getByRole('dialog')).toBeVisible(); };
  await open(page); await open(two);
  await two.getByLabel('Note').fill('left side'); await two.getByRole('button', { name: /^Save/ }).click(); await expect(two.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel(/^Dose/).first().fill('2.5'); await page.getByRole('button', { name: /^Save/ }).click(); await expect(page.getByRole('dialog')).toHaveCount(0);
  await open(two);
  await expect(two.getByLabel('Note')).toHaveValue('left side'); await expect(two.getByLabel(/^Dose/).first()).toHaveValue('2.5');
  await open(page);
  await two.getByRole('dialog').getByRole('button', { name: /^Delete/ }).click(); await expect(two.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel('Note').fill('again'); await page.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByText('This dose was deleted in another window')).toBeVisible();
  await two.close();
});

test('with text at twice the size every main screen still fits', async ({ page }) => {
  // the browser's own text setting, which media queries go by as well
  await (await page.context().newCDPSession(page)).send('Page.setFontSizes' as any, { fontSizes: { standard: 32, fixed: 26 } } as any);
  await page.goto('/');
  expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBe(32);
  await sample(page);
  for (const r of ['today', 'train', 'peptides', 'progress', 'you']) {
    await page.evaluate((h) => { location.hash = h; }, r);
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), r).toBeLessThanOrEqual(0);
    // words cut off by their own box
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main button, main .tiles > span, main .seg label, main b')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline').map((e) => `${e.className}: ${e.innerText.slice(0, 40)}`)), r).toEqual([]);
  }
});
