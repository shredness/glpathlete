import { expect, test as base, type Page } from '@playwright/test';

/** Every test fails on a page error, a console error or a request to anywhere but this server. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const bad: string[] = [];
    page.on('pageerror', (e) => bad.push(`page error: ${e.message}`));
    // the browser notes every refusal, and the Garmin link and sync refuse on purpose
    page.on('console', (m) => { if (m.type() === 'error' && !/\/(garmin|sync|meet)\//.test(m.location().url)) bad.push(`console: ${m.text()}`); });
    page.on('request', (r) => { if (!/^(http:\/\/localhost:\d+|blob:|data:)/.test(r.url())) bad.push(`outside request: ${r.url()}`); });
    // A sheet stays up until its save has landed. Moving on before that is a test's hurry, not a person's: they cannot reach past it.
    const settled = () => page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 2000 }).catch(() => undefined);
    const goto = page.goto.bind(page), reload = page.reload.bind(page);
    page.goto = async (...a) => { if (page.url() !== 'about:blank') await settled(); return goto(...a); };
    page.reload = async (...a) => { await settled(); return reload(...a); };
    if (process.env.SLOW) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
    await use(page);
    expect(bad).toEqual([]);
  },
});
export { expect };

export async function sane(page: Page) {
  const r = await page.evaluate(() => {
    const t = document.body.innerText;
    const small = [...document.querySelectorAll<HTMLElement>('button, a.btn, select, summary')].filter((e) => e.offsetParent && !e.closest('p, .hint') && e.getBoundingClientRect().height < 31).map((e) => e.innerText || e.getAttribute('aria-label'));
    const noName = [...document.querySelectorAll<HTMLElement>('button, input, select, textarea')].filter((e) => !(e.textContent?.trim() || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || (e as HTMLInputElement).labels?.length)).map((e) => e.outerHTML.slice(0, 120));
    return { wide: document.documentElement.scrollWidth - innerWidth, junk: t.match(/.{0,30}\b(NaN|Opening your log|undefined|null|Infinity|Invalid Date|\[object)\b.{0,20}/)?.[0] ?? null, small, noName };
  });
  expect(r).toEqual({ wide: expect.any(Number), junk: null, small: [], noName: [] });
  expect(r.wide).toBeLessThanOrEqual(0);
}
/** Through the welcome page, for someone who logs workouts here as they train unless it says otherwise. */
export const begin = async (page: Page, where = 'Here, while I train') => { await page.getByRole('button', { name: 'Start my log' }).click(); await page.getByRole('dialog').getByRole('button', { name: where }).click(); };
export const start = async (page: Page) => { await page.goto('/'); await begin(page); };
export const sample = async (page: Page) => { await page.goto('/'); await page.getByRole('button', { name: 'Look around with sample data' }).click(); await expect(page.getByRole('heading', { level: 1 })).toContainText('Strength'); };
export const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();

/** What is on the disk for one record. A tap shows at once and is stored a moment later, so a test waits for this before it reloads. */
export const stored = (page: Page, store: string, id: string) => page.evaluate(([s, i]) => new Promise<any>((ok, no) => { const q = indexedDB.open('glpathlete'); q.onerror = () => no(q.error); q.onsuccess = () => { const r = q.result.transaction(s).objectStore(s).get(i); r.onerror = () => no(r.error); r.onsuccess = () => { q.result.close(); ok(r.result ?? null); }; }; }), [store, id]);

/** Opens the app at a given moment with this data in it, through the same door a real backup uses. */
export async function seed(page: Page, at: string, data: Record<string, unknown[]>, settings: Record<string, unknown> = {}) {
  await page.clock.install({ time: new Date(at) });
  await page.goto('/');
  await page.getByRole('button', { name: 'I have a backup file' }).click();
  const full = { settings: { id: 'settings', updatedAt: 1, weightUnit: 'lb', onboarded: true, ...settings }, protocols: [], doses: [], vials: [], workouts: [], exercises: [], routines: [], body: [], ...data };
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'glpathlete', format: 1, exportedAt: at, data: full })) });
  await expect(page.getByRole('navigation')).toBeVisible();
}
const every = (n: number, times = ['08:00']) => ({ every: 'days', n, days: [], times });
export const protocol = (steps: [string, number][], x: Record<string, unknown> = {}) => ({ id: 'p', updatedAt: 1, name: 'Tirzepatide', compoundId: 'tirzepatide', route: 'injection', unit: 'mg', color: 1, endDate: null, steps: steps.map(([from, amount]) => ({ id: from, from, amount, schedule: every(7) })), ...x });
export const vial = (id: string, x: Record<string, unknown> = {}) => ({ id, updatedAt: 1, protocolId: 'p', amount: 10, unit: 'mg', waterMl: 2, mixedOn: '2026-12-14', useWithinDays: 28, lost: 0, addedOn: '2026-12-14', ...x });
export const dose = (at: string, amount: number, x: Record<string, unknown> = {}) => ({ id: at, updatedAt: 1, protocolId: 'p', at, slot: at.replace('T', '#'), amount, unit: 'mg', status: 'taken', ...x });
export const daily = every;
/** a day this long ago, as the page counts days */
export const back = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv'); };
/** On a phone the cards under "Worth knowing" wait behind one line. */
export const openCards = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'Worth knowing' }) }).getByRole('button').first().click();
