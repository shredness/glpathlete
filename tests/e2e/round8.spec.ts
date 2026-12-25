import { dose, expect, protocol, sample, sane, seed, start, tab, test, vial } from './help';

test('a scan goes in beside the check-in and is only set against one made the same way', async ({ page }) => {
  const b = (id: string, x: Record<string, unknown>) => ({ id, updatedAt: 1, kg: 90, ...x });
  await seed(page, '2026-12-25T10:00:00', { body: [b('2026-10-01', { fatPct: 34, scan: 'scale' }), b('2026-10-05', { fatPct: 38, leanKg: 60, scan: 'dexa', waistCm: 101.6 })] });
  await page.getByRole('button', { name: /^(Check in|Weigh in)/ }).first().click();
  await page.getByText('Waist, scan, pulse').click();
  await page.getByLabel('Lean mass').fill('900');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByText('Check that number.')).toBeVisible();
  await page.getByLabel('Lean mass').fill('130'); await page.getByLabel('Body fat').fill('33');
  await expect(page.getByLabel('Measured with')).toHaveValue('dexa');
  await sane(page);
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/#progress');
  const box = page.locator('.block', { hasText: 'Body measurements' });
  await expect(box.locator('li', { hasText: 'Body fat' })).toContainText(/38%.*33%/);
  await expect(box.locator('li', { hasText: 'Lean mass' })).toContainText('130 lb');
  await expect(box).toContainText('not a measure of muscle');
  await sane(page);
  await page.goto('/#report');
  await expect(page.getByRole('article')).toContainText('Lean mass (DEXA scan): 132.3 lb');
});

test('the screen stays on for the rest and no longer, and a rest missed in a pocket says how long ago', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).held = 0;
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { (window as any).held++; return { release: async () => { (window as any).held--; } }; } } });
  });
  await page.clock.install();
  await sample(page);
  await tab(page, 'Train'); await page.getByRole('button', { name: /^Start Lower/ }).click();
  const held = () => page.evaluate(() => (window as any).held);
  await expect.poll(held).toBe(0);
  await page.getByLabel('Back squat set 1 done').click();
  await expect(page.getByRole('timer')).toContainText('Rest ');
  await expect.poll(held).toBe(1);
  await page.clock.fastForward('06:00');
  await expect(page.getByRole('timer')).toContainText(/Rest ended \d:\d\d ago/);
  await expect.poll(held).toBe(0);
  await sane(page);
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);
});

test('an open vial past its date can be thrown away from the shelf', async ({ page }) => {
  await seed(page, '2027-01-20T09:00:00', { protocols: [protocol([['2026-12-14', 2]])], doses: [dose('2026-12-14T08:00', 2, { vialId: 'a' })], vials: [vial('a')] });
  await page.goto('/#protocol/p');
  await page.getByRole('button', { name: 'Throw away' }).click();
  await expect(page.getByRole('button', { name: 'Throw away' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Throw away' })).toBeVisible();
});

test('semaglutide asks whether it is the shot or the tablet', async ({ page }) => {
  await start(page);
  await tab(page, 'Peptides'); await page.getByRole('button', { name: /^Add/ }).first().click();
  await page.getByLabel('Search peptides').fill('semag');
  await page.getByRole('button', { name: /^Semaglutide/ }).first().click();
  await page.getByRole('radio', { name: 'The daily tablet' }).check();
  await expect(page.getByRole('heading', { name: 'Semaglutide, oral' })).toBeVisible();
  await sane(page);
});
