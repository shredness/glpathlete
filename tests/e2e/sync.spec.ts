import type { Browser, BrowserContext, Page } from '@playwright/test';
import { back, daily, expect, sane, seed, tab, test } from './help';

/** Stands in for deploy/sync.sh. With SYNC_URL the same tests run against a real one (CODE is its SYNC_CODE). */
const CODE = 'a-code-for-the-tests', REAL = process.env.SYNC_URL;
const server = () => {
  const files = new Map<string, Buffer>();
  return { files, down: false, code: CODE, why: '', async on(c: BrowserContext) {
    await c.route(/\/sync\//, async (r) => {
      if (this.down) return r.abort();
      if (REAL) return r.fallback();
      const q = r.request(), [, room, name] = /\/sync\/(?:([0-9a-f]{64})\/(.*))?$/.exec(q.url()) ?? [], headers = { 'X-Link': 'sync' }, at = `${room}/${name}`;
      if (this.why) return r.fulfill({ status: 409, headers, json: { why: this.why } });
      if (q.headers()['x-code'] !== this.code) return r.fulfill({ status: 403, headers });
      if (!room) return r.fulfill({ json: { sync: true }, headers });
      if (q.method() === 'PUT') { files.set(at, q.postDataBuffer()!); return r.fulfill({ status: 201, headers }); }
      if (q.method() === 'DELETE') return r.fulfill({ status: files.delete(at) ? 204 : 404, headers });
      if (name) return files.has(at) ? r.fulfill({ body: files.get(at), headers }) : r.fulfill({ status: 404, headers });
      const own = [...files.keys()].filter((k) => k.startsWith(`${room}/`));
      return own.length ? r.fulfill({ json: own.map((k) => ({ name: k.split('/')[1], type: 'file' })), headers }) : r.fulfill({ status: 404, headers });
    });
  } };
};
const AT = `${back(0)}T09:00:00`;
const plan = { id: 'p', updatedAt: 1, name: 'Ipamorelin', compoundId: null, route: 'injection', unit: 'mcg', color: 1, endDate: null, steps: [{ id: 's', from: back(3), amount: 200, schedule: daily(1) }] };
/** A phone with a plan and sync turned on, and a computer that has joined it. */
async function pair(phone: Page, browser: Browser, theirs: Record<string, unknown[]> = {}) {
  const s = server(), wide = await browser.newContext({ baseURL: REAL ?? 'http://localhost:4173', viewport: { width: 1360, height: 860 }, isMobile: false, hasTouch: false });
  await s.on(phone.context()); await s.on(wide);
  await seed(phone, AT, { protocols: [plan], ...theirs });
  await tab(phone, 'You');
  await phone.getByRole('button', { name: /Sync my devices/ }).click();
  await phone.getByRole('button', { name: 'Sync through my own server' }).click();
  await phone.getByLabel('Code', { exact: true }).fill(CODE);
  await phone.getByRole('button', { name: 'Turn it on' }).click();
  await expect(phone.getByRole('img', { name: /Pairing code/ })).toBeVisible();
  await sane(phone);
  const code = await phone.locator('.paircode').innerText();
  await phone.keyboard.press('Escape');
  const desk = await wide.newPage();
  await desk.clock.install({ time: new Date(AT) });
  return { s, desk, code };
}
async function joined(desk: Page, code: string) {
  await desk.goto('/');
  await desk.getByRole('button', { name: 'Join my other device' }).click();
  await desk.getByRole('button', { name: 'Sync through my own server' }).click();
  await desk.getByLabel('Code', { exact: true }).fill(code);
  await desk.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(desk.getByText('Joined. This device has the whole log now')).toBeVisible();
}
const match = async (p: Page) => { await tab(p, 'You'); await p.getByRole('button', { name: /Sync my devices/ }).click(); await p.getByRole('button', { name: 'Match up now' }).click(); await expect(p.getByRole('button', { name: 'Match up now' })).toBeEnabled(); await p.keyboard.press('Escape'); };
const take = async (p: Page) => { await tab(p, 'Today'); await p.getByRole('main').getByRole('button', { name: /Ipamorelin/ }).first().click(); await p.getByRole('button', { name: 'Log dose', exact: true }).click(); await expect(p.getByRole('button', { name: 'Log dose', exact: true })).toHaveCount(0); };
const doses = async (p: Page) => { await tab(p, 'Peptides'); await p.getByRole('main').getByRole('button', { name: /Ipamorelin/ }).first().click(); return p.locator('section', { has: p.getByRole('heading', { name: 'Dose log' }) }).locator('li').count(); };

test('a computer joins by code, and what one logs the other has', async ({ page, browser }) => {
  const { desk, code } = await pair(page, browser);
  await joined(desk, code);
  await tab(desk, 'Peptides');
  await expect(desk.getByRole('main').getByRole('button', { name: /Ipamorelin/ }).first()).toBeVisible();
  await take(page);
  await match(page); await match(desk);
  expect(await doses(desk)).toBe(1);
  await desk.context().close();
});
test('the same dose ticked on both while apart counts once, and one deleted stays deleted', async ({ page, browser }) => {
  const { s, desk, code } = await pair(page, browser);
  await joined(desk, code);
  s.down = true;
  await take(page); await take(desk);
  expect([await doses(page), await doses(desk)]).toEqual([1, 1]);
  s.down = false;
  await match(page); await match(desk); await match(page);
  expect([await doses(page), await doses(desk)]).toEqual([1, 1]);
  await page.locator('section', { has: page.getByRole('heading', { name: 'Dose log' }) }).locator('li button').first().click();
  await page.getByRole('dialog').getByRole('button', { name: /Delete/ }).click();
  await expect.poll(() => doses(page)).toBe(0);
  await match(page); await match(desk); await match(page);
  expect([await doses(page), await doses(desk)]).toEqual([0, 0]);
  await page.getByRole('main').waitFor();
  await desk.context().close();
});
test('a scanned link opens the pairing, and a wrong code says so', async ({ page, browser }) => {
  const { desk, code } = await pair(page, browser);
  await desk.goto(`/#join=${code.replace(/ /g, '')}`);
  await expect(desk.getByLabel('Code', { exact: true })).toHaveValue(code);
  expect(desk.url()).not.toContain('join');
  await desk.getByLabel('Code', { exact: true }).fill(`${code.slice(0, -1)}${code.endsWith('A') ? 'B' : 'A'}`);
  await desk.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(desk.getByRole('alert')).toContainText('No log is waiting under this code');
  await desk.getByLabel('Code', { exact: true }).fill(code);
  await desk.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(desk.getByRole('navigation')).toBeVisible();
  await desk.context().close();
});
test('ending it everywhere clears the server and leaves each log where it is', async ({ page, browser }) => {
  const { s, desk, code } = await pair(page, browser);
  await joined(desk, code);
  await tab(page, 'You');
  await page.getByRole('button', { name: /Sync my devices/ }).click();
  await page.getByRole('button', { name: 'End it everywhere' }).click();
  await page.getByRole('button', { name: 'End it', exact: true }).click();
  await expect(page.getByText('Sync has ended')).toBeVisible();
  if (!REAL) expect([...s.files.keys()].map((k) => k.split('/')[1])).toEqual(['stop']);
  await tab(desk, 'You');
  await desk.getByRole('button', { name: /Sync my devices/ }).click();
  await desk.getByRole('button', { name: 'Match up now' }).click();
  await expect(desk.getByRole('button', { name: 'Show a code' })).toBeVisible();
  await desk.keyboard.press('Escape');
  expect([await doses(desk), await doses(page)]).toEqual([0, 0]);
  await desk.context().close();
});
test('a code full of symbols turns it on, and a refused one says why', async ({ page, browser }) => {
  const s = server(); s.code = 'x-7040247377307264236f662f73796d626f6c7321';
  await s.on(page.context());
  await seed(page, AT, { protocols: [plan] });
  await tab(page, 'You');
  await page.getByRole('button', { name: /Sync my devices/ }).click();
  await page.getByRole('button', { name: 'Sync through my own server' }).click();
  const box = page.getByLabel('Code', { exact: true }), on = page.getByRole('button', { name: 'Turn it on' });
  s.why = 'short'; await box.fill('p@$sw0rd#of/symbols!'); await on.click();
  await expect(page.getByRole('alert')).toContainText('too short');
  s.why = 'folder'; await on.click();
  await expect(page.getByRole('alert')).toContainText('no folder');
  s.why = ''; await box.fill('p@$sw0rd#of.symbols!'); await on.click();
  await expect(page.getByRole('alert')).toContainText('did not accept');
  await box.fill('p@$sw0rd#of/symbols!'); await on.click();
  await expect(page.getByRole('img', { name: /Pairing code/ })).toBeVisible();
  await sane(page);
  const code = await page.locator('.paircode').innerText(), wide = await browser.newContext({ baseURL: 'http://localhost:4173' });
  await s.on(wide);
  await joined(await wide.newPage(), code);
  await wide.close();
});
test('a copy with no sync says so, and nothing is turned on', async ({ page }) => {
  await seed(page, AT, { protocols: [plan] });
  await tab(page, 'You');
  await page.getByRole('button', { name: /Sync my devices/ }).click();
  await page.getByRole('button', { name: 'Sync through my own server' }).click();
  await page.getByLabel('Code', { exact: true }).fill('some-code-that-is-long');
  await page.getByRole('button', { name: 'Turn it on' }).click();
  await expect(page.getByRole('alert')).toContainText('has no sync');
});
