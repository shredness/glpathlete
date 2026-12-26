// Rules for words on screen and in docs that a type checker cannot see.
import { readdirSync, readFileSync } from 'node:fs';

const files = ['README.md', 'index.html', 'docs/method.md', ...readdirSync('src', { recursive: true }).filter((f) => /\.(ts|tsx|js)$/.test(f)).map((f) => `src/${f}`)];
const RULES = [
  [/\u2014/, 'em dash'],
  [/\b(we|you should) recommend\b/i, 'sounds like a recommendation'],
  [/\b(safe|recommended|optimal|ideal) dos(e|age)\b/i, 'says something about how much to take'],
  [/toISOString\(\)\.slice/, 'a UTC date used as a local day'],
  [/https?:\/\/(localhost|\d+\.\d+\.\d+\.\d+)/, 'a local address'],
];
let bad = 0;
for (const f of files) readFileSync(f, 'utf8').split('\n').forEach((l, i) => { for (const [re, why] of RULES) if (re.test(l) && !(f === 'README.md' && why === 'a local address')) { console.log(`${f}:${i + 1} ${why}: ${l.trim().slice(0, 120)}`); bad++; } });
if (bad) process.exit(1);
console.log(`copy ok, ${files.length} files`);
