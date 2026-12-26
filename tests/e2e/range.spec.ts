import { daily, dose, expect, openCards, protocol, sane, seed, tab, test, vial } from './help';

test('progress in slices of time, each saying what it is compared with', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: /sample data/ }).click();
  const nav = (n: string) => page.getByRole('navigation').getByRole('button', { name: n, exact: true }).click();
  await nav('Progress');
  await expect(page.getByText(/^Since your start on/)).toBeVisible();
  for (const [name, said] of [['4 weeks', /lifts with your best in the four weeks around it/], ['3 months', /lifts with your best/], ['This dose', /lifts with your best/]] as const) {
    await page.getByRole('radio', { name }).check({ force: true });
    await expect(page.getByText(said).first()).toBeVisible();
    await sane(page);
  }
  await expect(page.locator('.doses > li')).toHaveCount(1);
  // a link to one lift speaks of the time since the start, so the page does too
  await nav('Today'); await page.getByRole('button', { name: /look at/ }).first().click(); await nav('Progress');
  await expect(page.getByRole('heading', { name: 'Your lifts' })).toBeVisible();
});
test('a phone opens with less, and nothing is out of reach', async ({ page, isMobile }) => {
  await page.goto('/'); await page.getByRole('button', { name: /sample data/ }).click();
  const why = page.getByText('Why am I seeing this?');
  if (!isMobile) { await expect(why.first()).toBeVisible(); return; }
  await expect(why).toHaveCount(0);
  await openCards(page);
  await expect(why.first()).toBeVisible();
  await page.getByText(/in more words/).click();
  await expect(page.getByText(/Pound for pound/)).toBeVisible();
  await sane(page);
});

test('an unopened vial is drawn full and says so, and what is done folds away on a phone', async ({ page, isMobile }) => {
  const shut = { mixedOn: null, waterMl: null, useWithinDays: null }, kinds: [string, string, Record<string, unknown>][] = [['a', 'Sealed powder', shut], ['b', 'Half used', { lost: 5 }], ['c', 'Sealed capsules', { ...shut, each: 1 }], ['d', 'Sealed spray', shut], ['e', 'Empty and a sealed one', { lost: 10 }], ['f', 'Sealed pen', { ...shut, pen: 'dial' }]];
  const plans = [...kinds.map(([id, name]) => [id, name]), ['g', 'No vials']].map(([id, name], i) => ({ ...protocol([['2026-12-01', 1]], { id, name, compoundId: null, color: i, route: id === 'c' ? 'oral' : id === 'd' ? 'nasal' : 'injection' }), steps: [{ id: `s${id}`, from: '2026-12-26', amount: 1, schedule: daily(1) }] }));
  await seed(page, '2026-12-26T12:00:00', { protocols: plans, vials: [...kinds.map(([id, , x]) => vial(id, { protocolId: id, ...x })), vial('e2', { protocolId: 'e', ...shut })], doses: ['a', 'b', 'c'].map((p) => ({ ...dose('2026-12-26T08:00', 1), id: `x${p}`, protocolId: p })) });
  if (isMobile) {
    await expect(page.locator('.duerow')).toHaveCount(4);
    await page.getByRole('button', { name: '3 done', exact: true }).click();
  }
  await expect(page.locator('.duerow')).toHaveCount(7);
  await tab(page, 'Peptides');
  const row = (name: string) => page.locator('.shelf li').filter({ hasText: name });
  for (const n of ['Sealed powder', 'Sealed capsules', 'Sealed spray', 'Empty and a sealed one', 'Sealed pen']) {
    await expect(row(n)).toContainText(/not opened yet/i);
    // from the top of what is in it to the bottom: capsules are drawn one by one
    const part = await row(n).locator('svg').first().evaluate((s) => { const r = [...s.querySelectorAll('.liq, .powder')].map((x) => x.getBoundingClientRect()); return (Math.max(...r.map((x) => x.bottom)) - Math.min(...r.map((x) => x.top))) / s.getBoundingClientRect().height; });
    expect(part, n).toBeGreaterThan(0.4);
  }
  // what is swallowed, sprayed or rubbed in is not drawn as a vial
  for (const [n, look] of [['Sealed powder', 'vial'], ['Sealed capsules', 'pills'], ['Sealed spray', 'spray'], ['Sealed pen', 'pen']]) await expect(row(n).locator(`svg.art-${look}`), n).toHaveCount(1);
  await expect(row('Half used')).not.toContainText(/not opened/);
  await expect(row('No vials').locator('.none')).toHaveCount(1);
  await sane(page);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});

test('a pill bottle empties capsule by capsule, and keeps one until the last is gone', async ({ page }) => {
  const kinds: [string, string, string, Record<string, unknown>][] = [['a', 'Full pills', 'oral', { each: 1, amount: 60 }], ['b', 'Half the pills', 'oral', { each: 1, amount: 60, lost: 30 }], ['c', 'One pill left', 'oral', { each: 1, amount: 60, lost: 59 }], ['d', 'Pills from an old import', 'injection', { each: 1, amount: 60, lost: 18 }], ['e', 'Half a spray', 'nasal', { lost: 5 }], ['f', 'Some cream', 'topical', { lost: 3 }], ['g', 'A vial', 'injection', { lost: 4 }]];
  await seed(page, '2026-12-26T12:00:00', { protocols: [...kinds, ['h', 'No pills', 'oral']].map(([id, name, route], i) => ({ ...protocol([['2026-12-01', 1]], { id, name, compoundId: null, color: i, route }), steps: [{ id: `s${id}`, from: '2026-12-26', amount: 1, schedule: daily(1) }] })), vials: kinds.map(([id, , , x]) => vial(id as string, { protocolId: id, ...x })), doses: [] });
  await tab(page, 'Peptides');
  const row = (name: string) => page.locator('.shelf li').filter({ hasText: name });
  for (const [name, n] of [['Full pills', 10], ['Half the pills', 5], ['One pill left', 1], ['Pills from an old import', 7], ['No pills', 0]] as const) await expect(row(name).locator('svg.art-pills .liq'), name).toHaveCount(n);
  await expect(row('Half a spray').locator('svg.art-spray .liq')).toHaveAttribute('height', '13');
  await expect(row('Some cream').locator('svg.art-jar .liq')).toHaveCount(1);
  await sane(page);
  if (process.env.SHOT2) { await page.setViewportSize({ width: page.viewportSize()!.width, height: 1100 }); for (const colorScheme of ['light', 'dark'] as const) { await page.emulateMedia({ colorScheme }); await page.screenshot({ path: `${process.env.SHOT2}-${test.info().project.name}-${colorScheme}.png` }); } }
});
