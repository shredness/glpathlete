import { sample, sane, start, test } from './help';

const ROUTES = ['today', 'train', 'peptides', 'progress', 'you', 'method', 'report', 'workout', 'lift/bench', 'lift/pullup', 'log/none', 'protocol/none', 'nowhere'];
for (const mode of ['light', 'dark'] as const) {
  test(`every screen holds up with twenty weeks of data, ${mode}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: mode });
    await sample(page);
    const ids = await page.evaluate(() => new Promise<string[]>((ok) => { const r = indexedDB.open('glpathlete'); r.onsuccess = () => { const t = r.result.transaction(['protocols', 'workouts']); const a = t.objectStore('protocols').getAllKeys(), b = t.objectStore('workouts').getAllKeys(); t.oncomplete = () => ok([...a.result.map((x) => `protocol/${x}`), `log/${b.result[0]}`]); }; }));
    for (const r of [...ROUTES, ...ids]) { await page.goto(`/#${r}`); await page.waitForTimeout(80); await sane(page); }
  });
}
test('every screen holds up with nothing in it', async ({ page }) => {
  await start(page);
  for (const r of ROUTES) { await page.goto(`/#${r}`); await page.waitForTimeout(80); await sane(page); }
});
