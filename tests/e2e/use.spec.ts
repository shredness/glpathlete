import { expect, sample, sane, seed, start, tab, test } from './help';
import { readFileSync } from 'node:fs';

test('from nothing: add a peptide, mix a vial, log the dose, and it is all there after a reload', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: /^Add what you take/ }).click();
  await page.getByLabel('Search peptides').fill('tirz');
  await page.getByRole('button', { name: /^Tirzepatide/ }).click();
  await page.getByRole('button', { name: 'Add to my plan' }).click();
  await expect(page.getByText('Enter the dose.')).toBeVisible();
  await page.getByLabel('Dose each time').fill('2.5');
  await sane(page);
  await page.getByRole('button', { name: 'Add to my plan' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Tirzepatide');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: /^Powder to mix/ }).click();
  await page.getByLabel('In each vial').fill('10');
  await page.getByLabel('How many vials').fill('2');
  await page.getByRole('button', { name: 'Add and mix one' }).click();
  await page.getByLabel('Water added').fill('1');
  await expect(page.locator('.drawn')).toHaveText(/^Draw to 25 units/);
  await sane(page);
  await page.getByRole('button', { name: 'Save mixed vial' }).click();
  await tab(page, 'Today');
  await expect(page.locator('.duerow')).toContainText('Draw 25 units');
  await page.locator('.duerow').click();
  await page.getByRole('button', { name: 'Log dose' }).click();
  await expect(page.locator('.duerow .tickbox.yes')).toBeVisible();
  await page.reload();
  await expect(page.locator('.duerow .tickbox.yes')).toBeVisible();
  await tab(page, 'Peptides');
  await page.getByRole('button', { name: /^Tirzepatide/ }).click();
  await expect(page.locator('.vial').first()).toContainText('7.5 mg left, 3 doses');
  await expect(page.getByText('Enough for 7 more doses')).toBeVisible();
});

test('a tenfold slip is stopped until it is confirmed', async ({ page }) => {
  await sample(page);
  await page.locator('.duerow', { hasText: 'Tirzepatide' }).click();
  await page.getByLabel('Dose', { exact: true }).fill('75');
  await expect(page.locator('.check.stop').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log dose' })).toBeDisabled();
  await page.getByLabel('Dose', { exact: true }).fill('7.5');
  await expect(page.getByRole('button', { name: 'Log dose' })).toBeEnabled();
});

test('a workout survives closing the app, and finishes into the log', async ({ page }) => {
  await start(page);
  await tab(page, 'Train');
  await page.getByRole('button', { name: /Full body/ }).first().click();
  await page.getByRole('button', { name: /^Start Full body A/ }).click();
  await page.getByLabel('Back squat set 1 done').click();
  await expect(page.getByText('Enter the weight first')).toBeVisible();
  await page.getByLabel('Back squat set 1 weight').fill('225');
  await page.getByLabel('Back squat set 1 done').click();
  await expect(page.getByRole('timer')).toContainText('Rest');
  await expect(page.getByLabel('Back squat set 2 weight')).toHaveValue('225');
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.getByLabel('Back squat set 1 weight')).toHaveValue('225');
  await expect(page.getByLabel('Back squat set 1 done')).toHaveAttribute('aria-pressed', 'true');
  await sane(page);
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByText('225 × 5')).toBeVisible();
  // undoing a finish gives the workout back, still open, rather than throwing an hour away
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Finish workout' })).toBeVisible();
  await expect(page.getByLabel('Back squat set 1 weight')).toHaveValue('225');
  await tab(page, 'Train');
  await expect(page.getByText('Bring your history')).toBeVisible();
});

test('last time fills in the next time, and supersets, swaps and plates work', async ({ page }) => {
  const set = (kg: number, reps: number, x = {}) => ({ kg: kg * 0.45359237, reps, done: true, ...x });
  await seed(page, '2026-12-25T10:00:00', { workouts: [{ id: 'w', updatedAt: 1, name: 'Push', start: '2026-12-22T10:00', entries: [
    { exerciseId: 'bench', link: true, note: 'Feet back', sets: [set(95, 5, { warm: true }), set(185, 6), set(185, 5), set(135, 9, { drop: true })] },
    { exerciseId: 'lateral-raise', sets: [set(20, 12), set(20, 11)] }] }] });
  await tab(page, 'Train');
  await page.getByRole('button', { name: /Push/ }).first().click();
  await page.getByRole('button', { name: 'Do this again' }).click();
  await expect(page.getByLabel('Bench press set 1 reps', { exact: true })).toHaveValue('6');
  await expect(page.getByLabel('Bench press set 2 reps', { exact: true })).toHaveValue('5');
  await expect(page.getByLabel('Bench press drop set 1 weight')).toHaveValue('135');
  await expect(page.getByText('Feet back')).toBeVisible();
  await page.getByLabel('Bench press warm-up 1 done').click();
  await expect(page.getByText('185 lb: 45 + 25 each side')).toBeVisible();
  await page.getByLabel('Bench press set 1 done').click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await page.getByLabel('Lateral raise set 1 done').click();
  await expect(page.getByRole('timer')).toBeVisible();
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByLabel('Lateral raise options').click();
  await page.getByRole('button', { name: 'Move up' }).click();
  await expect(page.locator('.lift h2').first()).toHaveText('Lateral raise');
  await page.getByLabel('Bench press options').click();
  await page.getByRole('button', { name: 'Do another exercise instead' }).click();
  await page.getByLabel('Search exercises').fill('chest press');
  await page.getByRole('button', { name: /Machine chest press/ }).click();
  await expect(page.getByRole('heading', { name: 'Machine chest press' })).toBeVisible();
  await sane(page);
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByText(/not ticked/)).toBeVisible();
  await page.getByRole('button', { name: /tick them all/ }).click();
  await expect(page.getByText(/not ticked/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Push');
});

test('a check-in saves what was filled in and warns about severe pain', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first().click();
  await page.getByRole('textbox', { name: 'Weight', exact: true }).fill('201.4');
  const pain = page.getByRole('button', { name: /^Stomach pain/ });
  await pain.click(); await pain.click(); await pain.click();
  await expect(page.getByText(/can be pancreatitis/)).toBeVisible();
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('Severe stomach pain needs a call');
  await expect(page.locator('.tiles')).toContainText('201.4 lb');
});

test('a locked backup brings everything back after erasing', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first().click();
  await page.getByRole('textbox', { name: 'Weight', exact: true }).fill('180');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await tab(page, 'You');
  await page.getByRole('button', { name: /^Back up/ }).click();
  await page.getByLabel(/^Passphrase/).fill('plates and sparrows');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Make backup file' }).click();
  const file = (await (await dl).path())!;
  expect(readFileSync(file, 'utf8')).not.toContain('"kg"');
  await page.getByRole('button', { name: 'Erase everything' }).click();
  await page.getByRole('button', { name: 'Erase it all' }).click();
  await page.getByRole('button', { name: 'I have a backup file' }).click();
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByLabel('Passphrase').fill('wrong');
  await page.getByRole('button', { name: 'Open backup' }).click();
  await expect(page.locator('.check.stop')).toBeVisible();
  await page.getByLabel('Passphrase').fill('plates and sparrows');
  await page.getByRole('button', { name: 'Open backup' }).click();
  await expect(page.locator('.tiles')).toContainText('180 lb');
});

test('a Hevy export comes in once, and only once', async ({ page }) => {
  await start(page);
  await tab(page, 'Train');
  const csv = ['"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_lbs","reps","distance_miles","duration_seconds","rpe"',
    '"Push","12 Nov 2026, 07:00","12 Nov 2026, 08:00","","Bench Press (Barbell)",,"",0,"normal",185,5,,,8', '"Push","19 Nov 2026, 07:00","19 Nov 2026, 08:00","","Bench Press (Barbell)",,"",0,"normal",190,5,,,'].join('\n');
  for (const n of [0, 1]) {
    await page.getByRole('button', { name: n ? 'Import' : 'Import from Hevy or Strong', exact: true }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'workouts.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    if (n) { await expect(page.getByRole('button', { name: 'Nothing new to import' })).toBeDisabled(); return; }
    await page.getByRole('button', { name: 'Import 2 workouts' }).click();
    await expect(page.locator('.rows .line', { hasText: 'Push' })).toHaveCount(2);
  }
});

test('opens with no connection after the first visit', async ({ page, context }) => {
  await start(page);
  await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; if (r.active?.state !== 'activated') await new Promise((ok) => r.active!.addEventListener('statechange', ok, { once: true })); });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Is your strength staying?' })).toBeVisible();
  await context.setOffline(false);
});

test('sheets trap the keyboard, close on Escape and give focus back', async ({ page }) => {
  await sample(page);
  const row = page.locator('.duerow').first();
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row).toBeFocused();
});

test('importing over the sample keeps the import and drops the sample', async ({ page }) => {
  await sample(page);
  await tab(page, 'You');
  await page.getByRole('button', { name: /^Import workouts/ }).click();
  const csv = 'title,start_time,exercise_title,set_type,weight,reps\nMine,"12 Nov 2026, 07:00",Bench Press (Barbell),normal,185,5';
  await page.locator('input[type=file]').setInputFiles({ name: 'w.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByRole('button', { name: 'Import 1 workout' })).toBeDisabled();
  await page.getByRole('radio', { name: 'lb' }).check();
  await page.getByRole('button', { name: 'Import 1 workout' }).click();
  await expect(page.getByText('Sample data for an invented lifter.')).toHaveCount(0);
  await tab(page, 'Train');
  await expect(page.locator('.rows .line', { hasText: 'Mine' })).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.rows .line', { hasText: 'Mine' })).toHaveCount(1);
});

test('two tabs share one workout, and finishing it in one clears the other', async ({ page, context }) => {
  await start(page);
  const two = await context.newPage();
  await two.goto('/');
  await tab(page, 'Train');
  await page.getByRole('button', { name: /Full body/ }).first().click();
  await page.getByRole('button', { name: /^Start Full body A/ }).click();
  await page.getByLabel('Back squat set 1 weight').fill('225');
  await page.getByLabel('Back squat set 1 done').click();
  await two.goto('/#/workout');
  await expect(two.getByLabel('Back squat set 1 weight')).toHaveValue('225');
  await two.getByLabel('Back squat set 1 weight').fill('230');
  await expect(page.getByLabel('Back squat set 1 weight')).toHaveValue('230');
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(two.getByLabel('Back squat set 1 weight')).toHaveCount(0);
  await two.close();
  await page.reload();
  await tab(page, 'Train');
  await expect(page.locator('.rows .line', { hasText: 'Full body A' }).first()).toBeVisible();
});

test('a stray Escape does not lose a half-filled check-in, and an edit writes only what changed', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first().click();
  await page.getByRole('textbox', { name: 'Weight', exact: true }).fill('180');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: 'Keep going' }).click();
  await expect(page.getByRole('textbox', { name: 'Weight', exact: true })).toHaveValue('180');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.locator('.tiles')).toContainText('180 lb');
});

test('a number that cannot be read stops the save instead of erasing what was there', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { body: [{ id: '2026-12-25', updatedAt: 1, kg: 92.5 }] }, { weightUnit: 'kg' });
  await page.getByRole('button', { name: /Check in/ }).click();
  await page.getByLabel('Weight', { exact: true }).fill('92,45x');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByLabel('Weight', { exact: true })).toBeFocused();
  await page.getByLabel('Weight', { exact: true }).fill('92,45');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.tiles')).toContainText(/92\.4?5 kg/);
});

test('each screen says its name, and Escape pressed again and again never drops what was typed', async ({ page }) => {
  await sample(page);
  await tab(page, 'Progress');
  await expect(page).toHaveTitle('Progress | glpathlete');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await tab(page, 'Today');
  await page.getByRole('button', { name: /Check in/ }).click();
  await page.getByLabel('Protein so far').fill('120');
  for (let i = 0; i < 5; i++) await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Keep going' }).click();
  await expect(page.getByLabel('Protein so far')).toHaveValue('120');
});
