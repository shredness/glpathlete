// Copies dist/ to a folder that can be shown inside another page's frame, where there is no service worker, no install and
// maybe no storage. The app itself is the same files. Usage: npm run build && node scripts/preview.mjs <folder>
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const out = process.argv[2];
if (!out) { console.error('Say which folder to write to.'); process.exit(1); }
cpSync('dist', out, { recursive: true });
for (const f of ['sw.js', 'manifest.webmanifest', ...readdirSync(out).filter((f) => /maskable|mono|^go-|^shot-/.test(f))]) rmSync(`${out}/${f}`, { force: true });

// A frame refuses file downloads, so a saved file goes through the page that holds the frame.
writeFileSync(`${out}/frame.js`, `const blobs = new Map(), make = URL.createObjectURL.bind(URL), click = HTMLAnchorElement.prototype.click;
URL.createObjectURL = (b) => { const u = make(b); blobs.set(u, b); return u; };
HTMLAnchorElement.prototype.click = function () {
  const b = this.download && blobs.get(this.href);
  if (!b || !window.claude) return click.call(this);
  window.claude.use('downloads').then((d) => d && d.save({ filename: this.download, data: b })).catch(() => {});
};
`);
const html = readFileSync(`${out}/index.html`, 'utf8')
  .replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
  .replace(/\s*<link rel="manifest"[^>]*>/, '')
  .replace('<title>glpathlete</title>', '<title>glpathlete</title>\n<meta name="claude:search" content="A tracker for people who lift and use peptides. Log doses, vials and sets, and see strength drawn against bodyweight. Opens on a welcome screen with sample data of an invented lifter. Phone first, petrol and yellow.">')
  .replace(/(\s*)(<script type="module")/, '$1<script src="./frame.js"></script>$1$2');
writeFileSync(`${out}/index.html`, html);
