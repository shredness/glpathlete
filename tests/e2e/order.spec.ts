import { daily, expect, protocol, sane, seed, tab, test, vial } from './help';

test('peptides are listed by what is running, then what is upcoming, then what is over', async ({ page }) => {
  const plan = (id: string, name: string, from: string, schedule: object, x = {}) => ({ ...protocol([], { id, name, compoundId: null, color: Number(id), ...x }), steps: [{ id: `s${id}`, from, amount: 2, schedule }] });
  await seed(page, '2026-12-26T07:00:00', {
    protocols: [
      plan('0', 'Stopped one', '2026-01-01', daily(1), { endDate: '2026-11-30' }), plan('1', 'Starts in February', '2027-02-01', daily(1)),
      plan('2', 'In its weeks off', '2026-12-01', { ...daily(1), cycle: { on: 20, off: 28 } }), plan('3', 'Weekly shot', '2026-12-24', daily(7)), plan('4', 'Every day', '2026-12-01', daily(1)),
    ],
    vials: ['2', '3', '4'].map((x) => vial(`v${x}`, { protocolId: x, lost: Number(x) })),
  });
  await tab(page, 'Peptides');
  const under = (name: string) => page.locator('section', { has: page.getByRole('heading', { name, exact: true }) }).locator('li');
  await expect(under('Running')).toHaveText([/Every day.*Due today/, /Weekly shot.*Next Thursday/]);
  await expect(under('Upcoming')).toHaveText([/In its weeks off.*Resumes 18 Jan 2027/, /Starts in February.*Starts 1 Feb 2027/]);
  await expect(under('Stopped')).toHaveText([/Stopped one.*Ended 30 Nov/]);
  await sane(page);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${test.info().project.name}.png` });
});
