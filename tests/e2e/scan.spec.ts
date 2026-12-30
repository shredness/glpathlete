import type { Browser, BrowserContext, Page } from '@playwright/test';
import { back, daily, expect, sane, seed, tab, test } from './help';

/** Stands in for deploy/meet.js: a note is left once and read once. With SYNC_URL the same tests run against a real one. */
const REAL = process.env.SYNC_URL;
const server = () => {
  const notes = new Map<string, string>(), all: string[] = [];
  return { notes, all, async on(c: BrowserContext) {
    await c.route(/\/meet\//, async (r) => {
      if (REAL) return r.fallback();
      const at = r.request().url().split('/meet/')[1], headers = { 'X-Link': 'meet' };
      if (r.request().method() === 'POST') { const had = notes.has(at); if (!had) { notes.set(at, r.request().postData()!); all.push(r.request().postData()!); } return r.fulfill({ status: had ? 409 : 201, headers }); }
      const note = notes.get(at); notes.delete(at);
      return r.fulfill(note ? { status: 200, body: note, headers } : { status: 204, headers });
    });
  } };
};
const AT = `${back(0)}T09:00:00`;
const plan = { id: 'p', updatedAt: 1, name: 'Ipamorelin', compoundId: null, route: 'injection', unit: 'mcg', color: 1, endDate: null, steps: [{ id: 's', from: back(3), amount: 200, schedule: daily(1) }] };
const upper = { id: 'r', updatedAt: 1, name: 'Upper', order: 0, items: [{ exerciseId: 'bench', sets: 3, reps: 5 }] };
const lifts = (id: string, day: string) => ({ id, updatedAt: 1, name: 'Upper', start: `${day}T18:00`, mins: 40, entries: [{ exerciseId: 'bench', sets: [0, 1, 2].map(() => ({ kg: 80, reps: 5, done: true })) }] });

async function two(phone: Page, browser: Browser, own = true) {
  const s = server(), wide = await browser.newContext({ baseURL: REAL ?? 'http://localhost:4173', viewport: { width: 1360, height: 860 }, isMobile: false, hasTouch: false, timezoneId: 'America/New_York', locale: 'en-US' });
  await s.on(phone.context()); await s.on(wide);
  const desk = await wide.newPage();
  await watch(desk); await watch(phone);
  await seed(desk, AT, { protocols: [plan], routines: [upper], workouts: [lifts('w1', back(4))] }, { logging: 'after' });
  if (own) await seed(phone, AT, {}, { logging: 'after' });
  return { s, desk };
}
const show = async (p: Page) => { await tab(p, 'You'); await p.getByRole('button', { name: /Sync my devices/ }).click(); await p.getByRole('button', { name: 'Show a code' }).click(); await expect(p.getByRole('img', { name: /Code to scan/ })).toBeVisible(); return (await p.locator('.paircode').innerText()).replace(/ /g, ''); };
const MATCHED = 'Both devices match now.';
/** Keeps what the connection did, so that a run that fails far from here says why. */
const watch = async (p: Page) => {
  const seen: string[] = []; saw.set(p, seen);
  p.on('console', (m) => { if (m.type() !== 'log') seen.push(m.text()); }); p.on('pageerror', (e) => seen.push(String(e)));
  await p.addInitScript(() => {
    const at = (globalThis as any).__met = [] as string[], note = (s: string) => at.push(`${Math.round(performance.now())} ${s}`), Real = RTCPeerConnection;
    const line = (c: RTCDataChannel) => { note(`line ${c.readyState}`); for (const e of ['open', 'close', 'error']) c.addEventListener(e, () => note(`line ${e}`)); c.addEventListener('message', (e) => note(typeof e.data === 'string' ? `heard ${e.data.slice(0, 12)}` : `took ${e.data.byteLength}`)); };
    globalThis.RTCPeerConnection = class extends Real {
      constructor(...a: any[]) {
        super(...a); note('made');
        this.addEventListener('connectionstatechange', () => note(this.connectionState)); this.addEventListener('iceconnectionstatechange', () => note(`ice ${this.iceConnectionState}`)); this.addEventListener('icegatheringstatechange', () => note(`gathering ${this.iceGatheringState}`));
        this.addEventListener('icecandidate', (e) => { if (e.candidate) note(`reached at ${e.candidate.candidate.split(' ').slice(2, 8).join(' ')}`); }); this.addEventListener('datachannel', (e) => line(e.channel));
      }
      createDataChannel(...a: [string]) { const c = super.createDataChannel(...a); line(c); return c; }
    };
  });
};
const saw = new WeakMap<Page, string[]>();
async function matched(...both: Page[]) {
  try { for (const p of both) await expect(p.getByText(MATCHED)).toBeVisible({ timeout: 15_000 }); } catch (e) {
    const told = await Promise.all(both.map(async (p, i) => `Device ${i + 1}: ${(await p.getByRole('dialog').innerText().catch(() => 'no sheet')).replace(/\s+/g, ' ').slice(0, 300)}\n  ${[...await p.evaluate(() => [...(globalThis as any).__met ?? [], `${Math.round(performance.now())} now`]).catch(() => []), ...saw.get(p) ?? []].join('\n  ')}`));
    throw new Error(`${(e as Error).message}\n${told.join('\n')}`);
  }
}
/** The desktop shows a code, the phone scans it, and both say so. */
async function scan(desk: Page, phone: Page) {
  const code = await show(desk);
  await phone.goto(`/#meet=${code}`);
  await phone.getByRole('button', { name: 'Match up', exact: true }).click();
  await matched(desk, phone);
  for (const p of [desk, phone]) await p.getByRole('button', { name: 'Done', exact: true }).click();
  return code;
}
const take = async (p: Page) => { await tab(p, 'Today'); await p.getByRole('main').getByRole('button', { name: /Ipamorelin/ }).first().click(); await p.getByRole('button', { name: 'Log dose', exact: true }).click(); await expect(p.getByRole('button', { name: 'Log dose', exact: true })).toHaveCount(0); };
const log = (p: Page) => p.evaluate(() => new Promise<{ doses: number; workouts: number }>((ok) => { const q = indexedDB.open('glpathlete'); q.onsuccess = async () => { const n = (s: string) => new Promise<number>((y) => { const r = q.result.transaction(s).objectStore(s).getAll(); r.onsuccess = () => y(r.result.filter((x: any) => !x.deleted).length); }); const out = { doses: await n('doses'), workouts: await n('workouts') }; q.result.close(); ok(out); }; }));

test('doses at the desk, a workout at the gym, and two scans leave the whole day on both', async ({ page: phone, browser }) => {
  const { s, desk } = await two(phone, browser);
  await take(desk);
  await scan(desk, phone);
  await expect.poll(() => log(phone)).toEqual({ doses: 1, workouts: 1 });
  // at the gym, with nothing to connect to
  await phone.context().setOffline(true);
  await tab(phone, 'Train');
  await phone.getByRole('main').getByRole('button', { name: 'Log Upper' }).click();
  await phone.getByRole('button', { name: 'I did all 3 sets' }).click();
  await phone.getByRole('button', { name: 'Finish workout' }).click();
  await phone.getByRole('dialog').getByRole('button', { name: 'Save workout' }).click();
  await expect.poll(() => log(phone)).toEqual({ doses: 1, workouts: 2 });
  await phone.context().setOffline(false);
  expect(await log(desk)).toEqual({ doses: 1, workouts: 1 });
  await scan(desk, phone);
  await expect.poll(() => log(desk)).toEqual({ doses: 1, workouts: 2 });
  expect(await log(phone)).toEqual({ doses: 1, workouts: 2 });
  await tab(desk, 'You');
  await expect(desk.getByRole('button', { name: /Sync my devices/ })).toContainText('Matched with');
  // two notes a scan, and nothing readable in them
  if (!REAL) { expect(s.all).toHaveLength(4); for (const n of s.all) expect(n).toMatch(/^[0-9a-f]+$/); expect(s.notes.size).toBe(0); }
  await desk.context().close();
});
test('the same planned dose ticked on both counts once, and a deleted one stays deleted', async ({ page: phone, browser }) => {
  const { desk } = await two(phone, browser);
  await scan(desk, phone);
  await take(desk); await take(phone);
  await scan(desk, phone);
  await expect.poll(() => log(phone)).toMatchObject({ doses: 1 }); await expect.poll(() => log(desk)).toMatchObject({ doses: 1 });
  await tab(phone, 'Peptides');
  await phone.getByRole('main').getByRole('button', { name: /Ipamorelin/ }).first().click();
  await phone.locator('section', { has: phone.getByRole('heading', { name: 'Dose log' }) }).locator('li button').first().click();
  await phone.getByRole('dialog').getByRole('button', { name: /Delete/ }).click();
  await expect.poll(() => log(phone)).toMatchObject({ doses: 0 });
  await scan(desk, phone);
  await expect.poll(() => log(desk)).toMatchObject({ doses: 0 });
  await desk.context().close();
});
test('a phone with nothing on it yet takes over the log and its settings', async ({ page: phone, browser }) => {
  const { desk } = await two(phone, browser, false);
  const code = await show(desk);
  await phone.goto(`/#meet=${code}`);
  await expect(phone.getByText('This browser has no log yet')).toBeVisible();
  expect(phone.url()).not.toContain('meet');
  await sane(phone);
  await phone.getByRole('button', { name: 'Match up', exact: true }).click();
  await expect(phone.getByText(MATCHED)).toBeVisible({ timeout: 15_000 });
  await phone.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(phone.getByRole('navigation')).toBeVisible();
  await expect(desk.getByText(MATCHED)).toBeVisible();
  expect(await log(phone)).toEqual({ doses: 0, workouts: 1 }); expect(await log(desk)).toEqual({ doses: 0, workouts: 1 });
  await desk.context().close();
});
test('the camera inside the app reads the code', async ({ page: phone, browser }) => {
  const { desk } = await two(phone, browser);
  const code = await show(desk), box = desk.getByRole('img', { name: /Code to scan/ }), [d, size] = [await box.locator('path').getAttribute('d'), Number((await box.getAttribute('viewBox'))!.split(' ')[2])];
  expect(code).toHaveLength(26);
  // a camera that is pointed at the desktop's screen
  await phone.evaluate(([path, n]) => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 800; c.height = 600;
    const draw = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#ddd'; g.fillRect(0, 0, 800, 600); g.setTransform(9, .6, -.6, 9, 240, 120); g.fillStyle = '#fff'; g.fillRect(0, 0, Number(n), Number(n)); g.fillStyle = '#000'; g.fill(new Path2D(String(path))); };
    draw(); setInterval(draw, 100);
    navigator.mediaDevices.getUserMedia = async () => c.captureStream(10);
  }, [d, size]);
  await tab(phone, 'You');
  await phone.getByRole('button', { name: /Sync my devices/ }).click();
  await sane(phone);
  await phone.getByRole('button', { name: 'Scan a code', exact: true }).click();
  await matched(desk, phone);
  await desk.context().close();
});
test('a line that loses what is said too early still matches both', async ({ page: phone, browser }) => {
  const { desk } = await two(phone, browser);
  // Chrome does this now and then on the device that scanned: the line says it is open, and what is sent goes nowhere
  await phone.addInitScript(() => {
    const heard = new WeakSet<RTCDataChannel>(), send = RTCDataChannel.prototype.send;
    const Real = RTCPeerConnection;
    globalThis.RTCPeerConnection = class extends Real { constructor(...a: any[]) { super(...a); this.addEventListener('datachannel', (e) => e.channel.addEventListener('message', () => heard.add(e.channel))); } };
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, x: any) { if (heard.has(this)) send.call(this, x); };
  });
  await phone.reload();
  await scan(desk, phone);
  await expect.poll(() => log(phone)).toEqual({ doses: 0, workouts: 1 });
  await desk.context().close();
});
test('a code is good once, a wrong one says so, and with no camera it can be typed', async ({ page: phone, browser }) => {
  const { desk } = await two(phone, browser);
  const code = await scan(desk, phone);
  await phone.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('', 'NotFoundError'); }; });
  await tab(phone, 'You');
  await phone.getByRole('button', { name: /Sync my devices/ }).click();
  await phone.getByRole('button', { name: 'Scan a code', exact: true }).click();
  await expect(phone.getByRole('alert')).toContainText('no camera');
  const box = phone.getByLabel('Code from the other device'), go = phone.getByRole('button', { name: 'Match up', exact: true });
  await box.fill('abc'); await go.click();
  await expect(phone.getByRole('alert')).toContainText('not a whole code');
  await sane(phone);
  await box.fill(code.toLowerCase()); await go.click();
  await expect(phone.getByRole('alert')).toContainText('used already');
  await desk.context().close();
});
test('a copy that cannot introduce devices says what to do instead', async ({ page }) => {
  test.skip(!!REAL);
  await seed(page, AT, { protocols: [plan] });
  await tab(page, 'You');
  await page.getByRole('button', { name: /Sync my devices/ }).click();
  await page.getByRole('button', { name: 'Show a code' }).click();
  await expect(page.getByRole('alert')).toContainText('A backup file still moves the log');
});
