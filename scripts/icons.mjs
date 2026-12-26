// Draws every installed icon from art/emblem.png, the glpathlete runners in the app's own colours, and the store pictures from the sample data.
// Usage: npm run build && node scripts/icons.mjs
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const runners = `data:image/png;base64,${readFileSync('art/emblem.png').toString('base64')}`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}</svg>`;
/** the runners, `w` wide. Launchers cut an icon to a circle of 80%, so the maskable ones keep inside that */
const art = (w, more = '') => `<image href="${runners}" x="${256 - w / 2}" y="${256 - (w * 0.878) / 2}" width="${w}" height="${w * 0.878}" ${more}/>`;
const tile = svg(`<rect width="512" height="512" rx="112" fill="#0B3C49"/>${art(436)}`), full = svg(`<rect width="512" height="512" fill="#0B3C49"/>${art(364)}`);
const mono = svg(`<filter id="w"><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0"/></filter>${art(364, 'filter="url(#w)"')}`);
/** the shortcuts: a glyph of the in-app set in the same tile, round, as Android draws them */
const go = (d, fill) => svg(`<circle cx="256" cy="256" r="256" fill="#0B3C49"/><g transform="translate(112 112) scale(12)" stroke-linecap="round" stroke-linejoin="round"><path d="${fill}" fill="#8FC1C9" opacity=".35"/><path d="${d}" fill="none" stroke="#FFC61A" stroke-width="2"/></g>`);
const files = [
  ...[192, 512].map((n) => [`icon-${n}.png`, tile, n]), ['icon-180.png', svg(`<rect width="512" height="512" fill="#0B3C49"/>${art(436)}`), 180],
  ...[192, 512].map((n) => [`icon-${n}-maskable.png`, full, n]), ['icon-512-mono.png', mono, 512],
  ['go-dose.png', go('M8 3h8M9 3v4.5L7.5 10v9A2 2 0 0 0 9.5 21h5a2 2 0 0 0 2-2v-9L15 7.5V3M7.5 14h9', 'M7.5 14h9v5a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2Z'), 96],
  ['go-train.png', go('M3 9.5v5M6 7v10M18 7v10M21 9.5v5M6 12h12', ''), 96],
  ['go-check.png', go('M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4ZM8 10.5a5.5 5.5 0 0 1 8 0l-2 2.5h-4ZM12 11l1-2.2', 'M8 10.5a5.500 5.500 0 0 1 8 0l-2 2.500h-4Z'), 96],
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, art, n] of files) {
  await page.setViewportSize({ width: n, height: n });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${art}`);
  await page.screenshot({ path: `public/${name}`, omitBackground: true });
}
const server = spawn('node_modules/.bin/vite', ['preview', '--port', '4179'], { stdio: 'ignore' });
try {
  const phone = await browser.newPage({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  for (let i = 0; ; i++) try { await phone.goto('http://localhost:4179/'); break; } catch (e) { if (i > 20) throw e; await new Promise((ok) => setTimeout(ok, 500)); }
  await phone.getByRole('button', { name: 'Look around with sample data' }).click();
  await phone.addStyleTag({ content: '.strip{display:none}' });
  for (const [name, tab] of [['today', 'Today'], ['peptides', 'Peptides'], ['progress', 'Progress']]) {
    await phone.getByRole('navigation').getByRole('button', { name: tab, exact: true }).click();
    await phone.waitForTimeout(500);
    await phone.screenshot({ path: `public/shot-${name}.png` });
  }
} finally { server.kill(); await browser.close(); }
