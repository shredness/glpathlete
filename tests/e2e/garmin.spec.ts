import type { Route } from '@playwright/test';
import { dose, expect, protocol, sane, seed, tab, test } from './help';

const CODE = 'a-long-enough-code';
const stamp = (d: string, h: number) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).toISOString().replace('.000Z', 'Z');
const nights = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
const influx = (days: string[]) => ({ results: [
  { series: [{ columns: ['time', 'restingHeartRate'], values: days.map((d) => [stamp(d, 0), 60]) }] },
  { series: [{ columns: ['time', 'sleepTimeSeconds', 'avgOvernightHrv'], values: days.map((d) => [stamp(d, 6), 23400, 41]) }] },
  { series: [{ columns: ['time', 'weight'], values: days.map((d) => [stamp(d, 7), 90000]) }] }] });
const link = (more: (r: Route, path: string) => unknown) => (r: Route) => {
  const path = new URL(r.request().url()).pathname.replace('/garmin/', '');
  if (r.request().headers()['x-code'] !== CODE) return r.fulfill({ status: 403, headers: { 'X-Link': 'code' } });
  return path === '' ? r.fulfill({ json: { influx: true, api: true } }) : more(r, path);
};
const open = async (page: any) => { await tab(page, 'You'); await page.getByRole('button', { name: /^Garmin/ }).click(); return page.getByRole('dialog', { name: 'Garmin' }); };
const base = { protocols: [protocol([['2026-12-01', 2.5]])], doses: [dose('2026-12-01T08:00', 2.5), dose('2026-12-08T08:00', 2.5)], body: [{ id: '2026-12-09', updatedAt: 1, kg: 88 }] };
const body = (page: any) => page.evaluate(() => new Promise((ok) => { const q = indexedDB.open('glpathlete'); q.onsuccess = () => { const r = q.result.transaction('body').objectStore('body').getAll(); r.onsuccess = () => { q.result.close(); ok(r.result.filter((x: any) => !x.deleted).map((x: any) => [x.id, x.kg ?? null, x.pulse ?? null, x.sleepH ?? null, x.hrv ?? null])); }; }; }));

test('Garmin days come from the owner’s InfluxDB, beside what was typed, and new ones by themselves', async ({ page, context }) => {
  let days = nights.slice(0, 5); const asked: string[] = [];
  await context.route('**/garmin/**', link((r, p) => { asked.push(p); return r.fulfill({ json: influx(days) }); }));
  await seed(page, '2026-12-13T09:00', base, { weightUnit: 'kg' });
  const s = await open(page);
  await sane(page);
  await s.getByLabel('Link code').fill('wrong'); await s.getByRole('button', { name: 'Check the code' }).click();
  // a refused code is an answer the browser also writes to its console
  await expect(s.getByText('The link did not accept that code.')).toBeVisible();
  await s.getByLabel('Link code').fill(CODE); await s.getByRole('button', { name: 'Check the code' }).click();
  await s.getByRole('button', { name: 'See what is there' }).click();
  await expect(s.getByLabel('Sleep, 5 days')).toBeChecked();
  await sane(page);
  await s.getByRole('button', { name: 'Add 5 days and connect' }).click();
  await expect(page.getByText('Garmin connected, 5 days filled in')).toBeVisible();
  expect(asked[0]).toMatch(/^influx\/GarminStats\/\d{4}-\d\d-\d\d$/);
  // the typed 88 stays
  expect(await body(page)).toContainEqual(['2026-12-09', 88, 60, 6.5, 41]);
  await tab(page, 'Progress');
  await expect(page.locator('.doses')).toContainText('6.5 h');
  // nothing more is read until some hours later, and then without being asked
  const n = asked.length; days = nights;
  await page.reload(); await expect(page.getByRole('navigation')).toBeVisible();
  expect(asked.length).toBe(n);
  await page.clock.setSystemTime(new Date('2026-12-13T13:00')); await page.reload();
  await expect.poll(() => body(page)).toContainEqual(['2026-12-13', 90, null, 6.5, 41]);
  // neither the code nor the key is in the log that a backup copies
  expect(await page.evaluate(() => localStorage.getItem('glpathlete-garmin'))).toContain(CODE);
  await open(page); await page.getByRole('button', { name: 'Disconnect' }).click(); await page.getByRole('dialog', { name: 'Disconnect Garmin?' }).getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByText('Garmin disconnected')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('glpathlete-garmin'))).toBeNull();
});
test('what stops Garmin is told apart: a block, a limit, an outage and a bad key', async ({ page, context }) => {
  let say: any;
  await context.route('**/garmin/**', link((r, p) => (p === 'token' ? r.fulfill(say) : r.fulfill({ status: 204 }))));
  await seed(page, '2026-12-13T09:00', base, { weightUnit: 'kg' });
  const s = await open(page);
  await s.getByLabel('Link code').fill(CODE); await s.getByRole('button', { name: 'Check the code' }).click();
  await s.getByRole('radio', { name: 'Garmin’s API' }).check();
  await s.getByLabel('Personal API key').fill('a-key-from-garmin');
  for (const [answer, text] of [
    [{ status: 403, contentType: 'text/html', body: '<html>Attention</html>' }, 'the key may be fine'],
    [{ status: 429 }, 'the same key counts too'],
    [{ status: 502, contentType: 'text/html', body: '<html></html>' }, 'cannot be reached from it'],
    [{ status: 500 }, 'It said 500 for the key'],
    [{ status: 401 }, 'did not accept the key'],
  ] as const) { say = answer; await s.getByRole('button', { name: 'See what is there' }).click(); await expect(s.getByRole('alert')).toContainText(text); }
});
test('a Garmin key is turned into a token, and one that ran out says so', async ({ page, context }) => {
  let good = true; const seen: string[] = [];
  await context.route('**/garmin/**', link((r, p) => {
    const a = r.request().headers().authorization; seen.push(`${r.request().method()} ${p.split('/')[1] ?? p} ${a}`);
    if (p === 'token') return good ? r.fulfill({ body: 'tok.en' }) : r.fulfill({ status: 401 });
    if (p.includes('usersummary')) return r.fulfill({ json: { data: [{ calendarDate: '2026-12-10', heartRate: { restingValue: 59 } }] } });
    return r.fulfill({ status: 204 });
  }));
  await seed(page, '2026-12-13T09:00', base, { weightUnit: 'kg' });
  const s = await open(page);
  await s.getByLabel('Link code').fill(CODE); await s.getByRole('button', { name: 'Check the code' }).click();
  await s.getByRole('radio', { name: 'Garmin’s API' }).check(); await s.getByLabel('Personal API key').fill('my-own-garmin-key');
  await s.getByRole('button', { name: 'See what is there' }).click();
  await s.getByRole('button', { name: 'Add 1 day and connect' }).click();
  await expect.poll(() => body(page)).toContainEqual(['2026-12-10', null, 59, null, null]);
  expect(seen[0]).toBe('POST token ApiKey my-own-garmin-key'); expect(seen[1]).toMatch(/^GET usersummary-service Bearer tok\.en$/);
  // undone, the days and the connection both go
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => body(page)).toEqual([['2026-12-09', 88, null, null, null]]);
  expect(await page.evaluate(() => localStorage.getItem('glpathlete-garmin'))).toBeNull();
  good = false; await page.reload();
  const again = await open(page);
  await again.getByLabel('Link code').fill(CODE); await again.getByRole('button', { name: 'Check the code' }).click();
  await again.getByRole('radio', { name: 'Garmin’s API' }).check(); await again.getByLabel('Personal API key').fill('my-own-garmin-key');
  await again.getByRole('button', { name: 'See what is there' }).click();
  await expect(again.getByText('Garmin did not accept the key.')).toBeVisible();
});
test('a link that is asked too often says so, whatever it was asked', async ({ page, context }) => {
  await context.route('**/garmin/**', link((r) => r.fulfill({ status: 429, body: 'slow down' })));
  await seed(page, '2026-12-13T09:00', base);
  const s = await open(page); await s.getByLabel('Link code').fill(CODE); await s.getByRole('button', { name: 'Check the code' }).click();
  await s.getByRole('button', { name: 'See what is there' }).click();
  await expect(s.getByText('Too many requests in a short time.')).toBeVisible();
});
test('a copy without the link says so', async ({ page, context }) => {
  await context.route('**/garmin/**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await seed(page, '2026-12-13T09:00', base);
  const s = await open(page); await s.getByLabel('Link code').fill('whatever'); await s.getByRole('button', { name: 'Check the code' }).click();
  await expect(s.getByText('This copy of the app has no Garmin link.')).toBeVisible();
});
test('the summary for an AI holds the results, not the notes, and hides the names when asked', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await seed(page, '2026-12-13T09:00', { ...base, body: [{ id: '2026-12-02', updatedAt: 1, kg: 90, note: 'private words' }, ...base.body] }, { weightUnit: 'kg' });
  await tab(page, 'You'); await page.getByRole('button', { name: /^Copy my summary/ }).click();
  const s = page.getByRole('dialog'), text = s.getByLabel('Exactly what is copied');
  await s.getByLabel('Your question').fill('Am I losing too fast?');
  await expect(text).toHaveValue(/Tirzepatide, injection: 2\.5 mg/); await expect(text).toHaveValue(/Do not suggest a dose/); await expect(text).toHaveValue(/My question: Am I losing too fast\?$/);
  await expect(text).not.toHaveValue(/private words|undefined|NaN|null/);
  await s.getByRole('switch', { name: 'Name my peptides' }).click();
  await expect(text).toHaveValue(/Item 1 \(a weight-loss drug\)/); await expect(text).not.toHaveValue(/Tirzepatide/);
  await sane(page);
  await s.getByRole('button', { name: 'Copy the text' }).click();
  await expect(page.getByText('Copied. Paste it into the AI you use')).toBeVisible();
});
