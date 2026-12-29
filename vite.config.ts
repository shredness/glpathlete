import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';

/** Writes sw.js with the exact files of this build, named by their contents, so a new build replaces the old one whole. */
const serviceWorker = (): Plugin => ({
  name: 'service-worker',
  apply: 'build',
  generateBundle(_, bundle) {
    const pub = readdirSync('public').filter((f) => !f.startsWith('.'));
    // the store pictures are only for the install box
    const kept = pub.filter((f) => !f.startsWith('shot-'));
    const files = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html'), ...kept];
    const h = createHash('sha256');
    for (const [k, v] of Object.entries(bundle)) h.update(k).update(v.type === 'asset' ? v.source : v.code);
    for (const f of pub) h.update(readFileSync(`public/${f}`));
    const src = readFileSync('src/sw.js', 'utf8').replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', h.digest('hex').slice(0, 12));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
  },
});

/** The browser itself enforces that nothing is sent anywhere. Only in the build: the dev server needs more room. */
const lockdown = (): Plugin => ({
  name: 'csp', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy', content: `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'${process.env.VITE_MEET ? ` ${new URL(process.env.VITE_MEET).origin}` : ''}; object-src 'none'; base-uri 'none'; form-action 'none'` } }],
});

export default defineConfig({
  base: './',
  plugins: [preact(), serviceWorker(), lockdown()],
  build: { target: 'es2022', assetsInlineLimit: 0 },
});
