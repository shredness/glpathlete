import { dose, expect, protocol, sample, sane, seed, start, tab, test } from './help';

test('a dose log from another app turns into a peptide with its history, and can be taken back', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-20T10:00:00') });
  await start(page);
  await tab(page, 'You');
  await page.getByRole('button', { name: /^Import workouts/ }).click();
  const csv = ['Date,Medication,Dose', '08/03/2026,Zepbound,2.5 mg', '08/10/2026,Zepbound,2.5 mg', '08/17/2026,Zepbound,2.5 mg', '08/24/2026,Zepbound,5 mg', '08/31/2026,Zepbound,5 mg', '09/07/2026,Zepbound,ten units'].join('\n');
  await page.locator('input[type=file]').setInputFiles({ name: 'doses.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByText('2.5 mg, then 5 mg, once a week')).toBeVisible();
  await expect(page.getByText('1 row left out')).toBeVisible();
  await sane(page);
  await page.getByRole('button', { name: 'Import 5 doses' }).click();
  await tab(page, 'Peptides');
  await expect(page.getByRole('heading', { name: 'Stopped' })).toBeVisible();
  await expect(page.getByText('Tirzepatide').first()).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Nothing in your plan yet')).toBeVisible();
});

test('a spot that reacted is noted after the dose and counted by place', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { protocols: [protocol([['2026-12-11', 2.5]])], doses: [dose('2026-12-11T08:00', 2.5, { site: 'thigh-l' }), dose('2026-12-18T08:00', 2.5, { site: 'thigh-l' })] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: /18 Dec/ }).first().click();
  await page.getByRole('switch', { name: 'The spot reacted' }).check();
  await expect(page.getByText('Get emergency help right away')).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('A spot reacted after 1 of 2 shots')).toBeVisible();
  await expect(page.getByText('Left thigh: 1 of 2')).toBeVisible();
  await sane(page);
});

test('a side effect named once is there to tap from then on, beside pulse and simple tests', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { body: [{ id: '2026-12-01', updatedAt: 1, chair: 12, effects: { 'own:Cold hands': 1 } }] });
  await page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first().click();
  await page.getByRole('button', { name: 'Cold hands: None' }).click();
  await page.getByRole('button', { name: 'Something else' }).click();
  await page.getByLabel('What was it?').fill('nausea'); await page.getByRole('button', { name: 'Add it' }).click();
  await expect(page.getByRole('button', { name: 'Nausea: Mild' })).toBeVisible();
  await page.getByText('Waist, scan, pulse').click();
  await page.getByLabel('Chair stands in 30 seconds').fill('15'); await page.getByLabel('Resting pulse').fill('61');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByText('Side effects today')).toContainText('cold hands');
  await tab(page, 'Progress');
  await expect(page.locator('.tn', { hasText: 'Chair stands' })).toContainText('12');
  await expect(page.locator('.tn', { hasText: 'Chair stands' })).toContainText('15');
  await sane(page);
});

test('an open workout waits in a bar on every other screen', async ({ page }) => {
  await sample(page);
  await tab(page, 'Train'); await page.getByRole('button', { name: /^Start (Upper|Lower|Push|Pull|Full)/ }).first().click();
  await tab(page, 'Progress');
  await page.getByRole('button', { name: /Continue$/ }).click();
  await expect(page.getByRole('button', { name: 'Finish workout' })).toBeVisible();
});

test('the lift that dropped says when, and the report leads with where things stand', async ({ page }) => {
  await sample(page);
  await page.getByRole('button', { name: /^One to look at/ }).click();
  await expect(page.getByRole('heading', { name: 'When it changed' })).toBeVisible();
  await page.goto('/#report'); 
  await page.getByLabel('Questions you want to ask').fill('Is this pace fine?\nBloods?');
  await expect(page.locator('.lede')).toContainText('Tirzepatide 7.5 mg');
  await expect(page.locator('article li', { hasText: 'Bloods?' })).toBeVisible();
  await sane(page);
});

test('stopping asks for the last day and starts from the last logged dose', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { protocols: [protocol([['2026-12-04', 2.5]])], doses: [dose('2026-12-04T08:00', 2.5), dose('2026-12-11T08:00', 2.5), dose('2026-12-18T08:00', 2.5)] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: 'Stop taking it' }).click();
  await expect(page.getByLabel('Last day on it')).toHaveValue('2026-12-18');
  await page.getByLabel('Last day on it').fill('2026-12-10');
  await expect(page.getByText('You logged a dose on')).toBeVisible();
  await page.getByLabel('Last day on it').fill('2026-12-18');
  await page.locator('.sheet-foot .btn').click();
  await expect(page.getByRole('button', { name: 'Restart' })).toBeVisible();
  await tab(page, 'Today');
  await expect(page.getByRole('button', { name: /Log this dose/ })).toHaveCount(0);
  await sane(page);
});

test('the rested spot can be logged in one tap, and the keyboard can take it back', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { protocols: [protocol([['2026-12-11', 2.5]])], doses: [dose('2026-12-11T08:00', 2.5, { site: 'thigh-l' }), dose('2026-12-18T08:00', 2.5, { site: 'thigh-l' })] });
  await page.getByRole('button', { name: /Log this dose/ }).click();
  await page.getByRole('button', { name: 'Log dose' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.duerow small').first()).not.toContainText('left thigh');
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('button', { name: /Log this dose/ })).toBeVisible();
  await expect(page.locator('main h1')).toBeFocused();
});

test('an empty dose is pointed at, not just refused', async ({ page }) => {
  await seed(page, '2026-12-25T10:00:00', { protocols: [protocol([['2026-12-25', 2.5]])] });
  await page.getByRole('button', { name: /Log this dose/ }).click();
  await page.getByLabel('Dose', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Log dose' }).click();
  await expect(page.getByLabel('Dose', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Dose', { exact: true })).toHaveAttribute('aria-invalid', 'true');
});
