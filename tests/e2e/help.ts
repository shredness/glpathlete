import { expect, test as base, type Page } from '@playwright/test';

/** Every test fails on a page error, a console error or a request to anywhere but this server. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const bad: string[] = [];
    page.on('pageerror', (e) => bad.push(`page error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') bad.push(`console: ${m.text()}`); });
    page.on('request', (r) => { if (!/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url())) bad.push(`outside request: ${r.url()}`); });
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
    return { wide: document.documentElement.scrollWidth - innerWidth, junk: t.match(/.{0,30}\b(NaN|undefined|null|Infinity|Invalid Date|\[object)\b.{0,20}/)?.[0] ?? null, small, noName };
  });
  expect(r).toEqual({ wide: expect.any(Number), junk: null, small: [], noName: [] });
  expect(r.wide).toBeLessThanOrEqual(0);
}
export const start = async (page: Page) => { await page.goto('/'); await page.getByRole('button', { name: 'Start my log' }).click(); };
export const sample = async (page: Page) => { await page.goto('/'); await page.getByRole('button', { name: 'Look around with sample data' }).click(); await expect(page.getByRole('heading', { level: 1 })).toContainText('Strength'); };
export const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
