import { dose, expect, protocol, sane, sample, seed, start, tab, test } from './help';

const file = (name: string, text: string, mimeType = 'application/octet-stream') => ({ name, mimeType, buffer: Buffer.from(text) });
const today = new Date(), back = (n: number) => { const d = new Date(today); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const agon = JSON.stringify({ format: 'agon-backup', version: 1, tables: {
  sessions: [{ date: back(3), bw: 200, notes: '', exercises: [{ name: 'Back Squat', tool: 'Bar', mult: 2, isBW: false, sets: [{ reps: 5, rawLoad: 100, trueLbs: 200 }] }] }],
  daily_metrics: [{ date: back(2), bw: 199 }], protocols: [{ id: 1, name: 'Tirzepatide', category: 'peptide', dose_amount: 2.5, dose_unit: 'mg', interval_days: 7, interval_anchor_date: back(15), start_date: back(15), end_date: null, time_of_day: 'PM' }],
  inventory_items: [{ id: 1, name: 'T', category: 'peptide', protocol_id: 1, item_type: 'vial', total_amount: 10, unit: 'mg', remaining: 5, bac_water_ml: 2, status: 'active', opened_date: back(15), created_at: 'x' }],
  dose_events: [15, 8, 1].map((n) => ({ protocol_id: 1, item_id: 1, taken_at: `${back(n)}T20:00:00`, amount: 2.5, unit: 'mg' })) } });
const phoenix = JSON.stringify({ version: 7, data: { workoutSessions: [0, 3, 6].map((m) => ({ id: `s${m}`, timestamp: new Date(`${back(2)}T18:0${m}:00`).getTime(), mode: 'Old School', weightPerCableKg: 20, workingReps: 8, totalReps: 8, warmupReps: 3, cableCount: 2, exerciseName: 'Cable Bench', routineName: 'Push' })) } });
const pick = (page: import('@playwright/test').Page, f: ReturnType<typeof file>) => page.locator('dialog input[type=file]').setInputFiles(f);

test('an Agon backup brings workouts, weight, doses, the plan and the vial, and can be taken back', async ({ page }) => {
  await start(page);
  await tab(page, 'You');
  await page.getByRole('button', { name: /Import workouts/ }).click();
  await sane(page);
  await pick(page, file('agon-backup.json', agon));
  const box = page.getByRole('dialog');
  await expect(box.getByText('From Agon.')).toBeVisible();
  await expect(box.getByText(/1 workout, 1 set,/)).toBeVisible();
  await expect(box.getByText(/3 doses/)).toBeVisible();
  await sane(page);
  await page.getByRole('button', { name: 'Import all of it' }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 workout, 2 weigh-ins, 3 doses and 1 vial imported' })).toBeVisible();
  await tab(page, 'Peptides');
  await expect(page.getByRole('button', { name: /Tirzepatide/ })).toContainText('once a week');
  await tab(page, 'You');
  await page.getByRole('button', { name: /Import workouts/ }).click();
  await pick(page, file('agon-backup.json', agon));
  await expect(page.getByRole('button', { name: 'Nothing new to import' })).toBeDisabled();
});
test('undo takes everything one file brought out again', async ({ page }) => {
  await start(page);
  await tab(page, 'You');
  await page.getByRole('button', { name: /Import workouts/ }).click();
  await pick(page, file('b.json', agon));
  await page.getByRole('button', { name: 'Import all of it' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await tab(page, 'Peptides');
  await expect(page.getByText('Nothing in your plan yet')).toBeVisible();
  await tab(page, 'Train');
  await expect(page.getByText(/Bring your history/)).toBeVisible();
});
test('a Phoenix backup becomes a workout, from the first screen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Import from another app' }).click();
  await pick(page, file('phoenix_backup.json', phoenix, 'application/json'));
  await expect(page.getByText(/Weights are both cables together/)).toBeVisible();
  await page.getByRole('button', { name: 'Import 1 workout' }).click();
  await tab(page, 'Train');
  await page.getByRole('button', { name: /Push/ }).first().click();
  await expect(page.getByRole('main')).toContainText('88');
});
test('a list with unknown columns is read once they are pointed out', async ({ page }) => {
  await start(page);
  await tab(page, 'You');
  await page.getByRole('button', { name: /Import workouts/ }).click();
  await pick(page, file('mystery.csv', `When it happened,Thing,How much\n${back(14)},Semaglutide,0.5\n${back(7)},Semaglutide,0.5\n${back(0)},Semaglutide,0.5\n`, 'application/vnd.ms-excel'));
  await expect(page.getByLabel('Peptide', { exact: true })).toHaveValue('1');
  await page.getByRole('radio', { name: 'mg', exact: true }).check({ force: true });
  await sane(page);
  await page.getByRole('button', { name: 'Read the list' }).click();
  await page.getByRole('button', { name: 'Import 3 doses' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Semaglutide');
});
test('a file that is not a list says what to do instead', async ({ page }) => {
  await start(page);
  await tab(page, 'You');
  await page.getByRole('button', { name: /Import workouts/ }).click();
  await pick(page, file('a.pdf', '%PDF-1.7 x'));
  await expect(page.getByRole('alert')).toContainText('Save it as CSV');
  await pick(page, file('b.json', '{"app":"glpathlete","format":1}'));
  await expect(page.getByRole('alert')).toContainText('Restore or merge');
});
test('another app can share its file straight in, and it never leaves the phone', async ({ page }) => {
  await start(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  const went = await page.evaluate(async (t) => { const f = new FormData(); f.append('file', new File([t], 'phoenix_backup.json', { type: 'application/json' })); const r = await fetch('./share', { method: 'POST', body: f, redirect: 'manual' }); return r.type; }, phoenix);
  expect(went).toBe('opaqueredirect');
  await page.goto('/?go=shared');
  await expect(page.getByText('From Project Phoenix.')).toBeVisible();
  expect(page.url()).not.toContain('go=');
  await page.getByRole('button', { name: 'Import 1 workout' }).click();
  await page.goto('/?go=shared');
  await expect(page.getByRole('navigation')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('a long press on the icon opens the dose that is due, the training page or the check-in', async ({ page }) => {
  await seed(page, '2026-12-22T09:00:00', { protocols: [protocol([['2026-12-01', 2.5]])], doses: [dose('2026-12-01T08:00', 2.5), dose('2026-12-08T08:00', 2.5), dose('2026-12-15T08:00', 2.5)] });
  await page.goto('/?go=dose');
  await expect(page.getByRole('dialog')).toContainText('Tirzepatide');
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/?go=check');
  await expect(page.getByRole('dialog')).toContainText('Check in');
  await page.goto('/?go=train');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Train');
});
test('the browser’s offer to install is a row under You, and goes once it is used', async ({ page }) => {
  await sample(page);
  await tab(page, 'You');
  await expect(page.getByRole('button', { name: /Install the app/ })).toHaveCount(0);
  await page.evaluate(() => { const e = new Event('beforeinstallprompt') as any; e.prompt = async () => { (window as any).asked = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e); });
  await page.getByRole('button', { name: /Install the app/ }).click();
  expect(await page.evaluate(() => (window as any).asked)).toBe(true);
  await expect(page.getByRole('button', { name: /Install the app/ })).toHaveCount(0);
});
test('Chrome finds nothing missing for an install, and every picture the manifest names is there', async ({ page, request }) => {
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  const c = await page.context().newCDPSession(page), { errors } = await c.send('Page.getAppManifest'), { installabilityErrors } = await c.send('Page.getInstallabilityErrors');
  expect(errors).toEqual([]);
  expect(installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([]);
  const m = await (await request.get('/manifest.webmanifest')).json();
  for (const i of [...m.icons, ...m.screenshots, ...m.shortcuts.flatMap((s: any) => s.icons)]) {
    const b = await (await request.get(`/${i.src}`)).body();
    expect(`${i.src} ${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`).toBe(`${i.src} ${i.sizes}`);
  }
});
test('a second Agon backup corrects the plan and the vials of the first, and undo puts them back', async ({ page }) => {
  const of = (remaining: number, weekdays: string) => JSON.stringify({ format: 'agon-backup', version: 1, tables: { sessions: [], daily_metrics: [],
    protocols: [{ id: 1, name: 'Glimmer 60mg', category: 'peptide', dose_amount: 3, dose_unit: 'mg', weekdays, start_date: back(9), end_date: null, time_of_day: 'AM' }],
    inventory_items: [{ id: 1, name: 'Glimmer', category: 'peptide', protocol_id: 1, item_type: 'vial', total_amount: 60, unit: 'mg', remaining, per_dose: 3, bac_water_ml: 3, status: 'active', opened_date: null, created_at: 'x' }],
    dose_events: [9, 8, 7].map((n) => ({ protocol_id: 1, item_id: 1, taken_at: `${back(n)}T08:00:00`, amount: 3, unit: 'mg', compound: 'Glimmer' })) } });
  const bring = async (text: string) => { await tab(page, 'You'); await page.getByRole('button', { name: /Import workouts/ }).click(); await pick(page, file('agon-backup.json', text)); };
  const vials = () => page.getByRole('main').getByRole('button', { name: /^60 mg/ });
  await start(page);
  await bring(of(51, ''));
  await page.getByRole('button', { name: /^Import (all|3)/ }).click();
  await expect(page.getByRole('main')).toContainText('Every day');
  await expect(vials()).toHaveCount(1);
  await bring(of(171, '1,3,5'));
  await expect(page.getByRole('dialog').getByText(/its plan|Corrected/)).toBeVisible();
  await sane(page);
  await page.getByRole('button', { name: /^Import/ }).last().click();
  await expect(page.getByRole('main')).not.toContainText('Every day');
  await expect(vials()).toHaveCount(3);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(vials()).toHaveCount(1);
  await expect(page.getByRole('main')).toContainText('Every day');
});
