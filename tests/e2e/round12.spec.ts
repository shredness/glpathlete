import { openCards, expect, sane, seed, tab, test } from './help';

const set = (kg: number, reps: number) => ({ kg, reps, done: true });
const wo = (d: string, kg: number, reps: number) => ({ id: d, updatedAt: 1, name: 'Full', start: `${d}T10:00`, entries: ['bench', 'squat'].map((exerciseId) => ({ exerciseId, sets: [set(kg, reps), set(kg, reps)] })) });
const days = ['2026-11-16', '2026-11-19', '2026-11-23', '2026-11-26', '2026-11-30', '2026-12-03', '2026-12-07', '2026-12-10'];

test('a rule written on a lift offers its next weight, and only its owner uses it', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { workouts: days.map((d) => wo(d, 80, 8)) }, { weightUnit: 'kg' });
  await page.getByRole('button', { name: /^Repeat/ }).first().click();
  await expect(page.getByText(/Your rule/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Bench press options' }).click();
  const s = page.getByRole('dialog');
  await s.getByRole('button', { name: 'Set your rule for adding weight' }).click();
  await s.getByLabel('From reps').fill('6'); await s.getByLabel('To reps').fill('8'); await s.getByLabel('Then add').fill('2.5');
  await sane(page);
  await page.keyboard.press('Escape');
  await expect(s).toHaveCount(0);
  await expect(page.getByText('Your rule: every set reached 8 reps, so 82.5 kg × 6 now.')).toBeVisible();
  await expect(page.getByLabel('Bench press set 1 weight')).toHaveValue('80');
  await page.getByRole('button', { name: /^Use 82.5 kg/ }).click();
  await expect(page.getByLabel('Bench press set 2 weight')).toHaveValue('82.5');
  await expect(page.getByLabel('Bench press set 2 reps')).toHaveValue('6');
  await expect(page.getByLabel('Back squat set 1 weight')).toHaveValue('80');
  await sane(page);
});

test('last week is there on Monday, and earlier ones are a tap away', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { workouts: days.map((d) => wo(d, d === '2026-12-10' ? 85 : 80, 5)), body: [{ id: '2026-12-06', updatedAt: 1, kg: 90 }, { id: '2026-12-13', updatedAt: 1, kg: 89, proteinG: 120 }] }, { weightUnit: 'kg' });
  await expect(page.getByText('Last week: 2 workouts, 2 personal bests')).toBeVisible();
  await openCards(page);
  await page.getByRole('button', { name: 'See the week' }).click();
  const w = page.locator('#week');
  await expect(w.getByRole('heading')).toHaveText('Last week, from 7 Dec');
  await expect(w).toContainText('120 g a day, logged on 1 day');
  await sane(page);
  await w.getByRole('button', { name: 'The week before' }).click();
  await expect(w.getByRole('heading')).toHaveText('Week of 30 Nov');
  await expect(w).toContainText('level with the month before');
});

test('protein is added as it is eaten', async ({ page }) => {
  await seed(page, '2026-12-14T09:00', { workouts: days.map((d) => wo(d, 80, 5)), body: [{ id: '2026-12-14', updatedAt: 1, proteinG: 45 }] });
  await page.getByRole('button', { name: /Check in\./ }).click();
  await page.getByRole('button', { name: '+30 g of protein' }).click();
  await page.getByRole('button', { name: '+10 g of protein' }).click();
  await expect(page.getByLabel('Protein so far')).toHaveValue('85');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByText('85 g')).toBeVisible();
  await tab(page, 'Progress'); await sane(page);
});

test('an Apple Health export adds what is ticked, keeps what was typed, and can be taken back', async ({ page }) => {
  const rec = (type: string, d: string, value: number, unit: string) => `<Record type="HKQuantityTypeIdentifier${type}" sourceName="Scale" unit="${unit}" creationDate="${d} 07:00:00 -0500" startDate="${d} 07:00:00 -0500" endDate="${d} 07:00:00 -0500" value="${value}"/>\n`;
  const xml = `<?xml version="1.0"?>\n<HealthData locale="en_US">\n${rec('BodyMass', '2026-12-01', 91, 'kg')}${rec('BodyMass', '2026-12-13', 95, 'kg')}${rec('DietaryProtein', '2026-12-01', 120, 'g')}${rec('DietaryProtein', '2026-12-02', 120, 'g')}</HealthData>`;
  await seed(page, '2026-12-14T09:00', { workouts: days.map((d) => wo(d, 80, 5)), body: [{ id: '2026-12-13', updatedAt: 1, kg: 89 }] }, { weightUnit: 'kg' });
  await tab(page, 'You');
  await page.getByRole('button', { name: /^Import/ }).click();
  const s = page.getByRole('dialog');
  await s.locator('input[type=file]').setInputFiles({ name: 'letter.xml', mimeType: 'text/xml', buffer: Buffer.from('<note/>') });
  await expect(s.getByText('This is not an Apple Health export.')).toBeVisible();
  await s.locator('input[type=file]').setInputFiles({ name: 'export.xml', mimeType: 'text/xml', buffer: Buffer.from(xml) });
  await s.getByLabel('Protein, 2 days').uncheck();
  await expect(s.getByLabel('Weight, 2 days')).toBeChecked();
  await sane(page);
  await s.getByRole('button', { name: /^Import 1/ }).click();
  await expect(page.getByText('1 day imported')).toBeVisible();
  const kg = () => page.evaluate(() => new Promise<unknown>((ok) => { const q = indexedDB.open('glpathlete'); q.onsuccess = () => { const r = q.result.transaction('body').objectStore('body').getAll(); r.onsuccess = () => ok(r.result.filter((x) => !x.deleted).map((x) => [x.id, x.kg, x.proteinG ?? null])); }; }));
  expect(await kg()).toEqual([['2026-12-01', 91, null], ['2026-12-13', 89, null]]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(kg).toEqual([['2026-12-13', 89, null]]);
});
