import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { wire } from '../../src/core/code';

/** The nginx part that deploy/garmin.sh writes for these settings, or null when it stays off. */
const conf = (env) => { const f = `${mkdtempSync(`${tmpdir()}/link-`)}/garmin.conf`; execFileSync('sh', ['deploy/garmin.sh'], { env: { PATH: process.env.PATH, GARMIN_CONF: f, ...env }, stdio: 'pipe' }); return existsSync(f) ? readFileSync(f, 'utf8') : null; };
const GARMIN_CODE = 'a-long-enough-code';
/** refused: every address answers with the reason, and nothing else is there */
const refused = (c, path, why) => { expect(c.split(/^location /m).slice(1)).toHaveLength(1); expect(c).toContain(`location /${path}/ {`); expect(c).toContain(`return 409 '{"why":"${why}"}'`); };
const AWKWARD = ` a"b\\c$d;e}f'g#h.i é${'!'}{ `;
it('the Garmin link is off until there is a code, and a bad setting leaves it off and says why', () => {
  expect(conf({})).toBeNull();
  refused(conf({ GARMIN_CODE: 'short' }), 'garmin', 'short');
  for (const x of [{ GARMIN_CODE, INFLUX_URL: '10.0.0.5:8086' }, { GARMIN_CODE, INFLUX_URL: 'http://x; return 200' }]) refused(conf(x), 'garmin', 'influx');
});
it('nothing a proxy or a browser added goes on to Garmin, only the key or the token', () => {
  const garmin = conf({ GARMIN_CODE, INFLUX_URL: 'http://10.0.0.5:8086' }).split(/^location /m).filter((p) => p.includes('proxy_pass '));
  expect(garmin).toHaveLength(3);
  for (const p of garmin) { expect(p).toContain('proxy_pass_request_headers off;'); expect(p).not.toMatch(/X-Forwarded-\w+ |X-Real-IP/); }
  expect(garmin.filter((p) => p.includes('proxy_set_header Authorization $http_authorization;'))).toHaveLength(2);
  // what the phone sends InfluxDB is not passed on either
  expect(garmin.find((p) => p.includes('/query?'))).not.toContain('$http_authorization');
});
it('a code with symbols becomes what the app sends, with none of them left for nginx to read', () => {
  for (const c of [conf({ GARMIN_CODE: AWKWARD }), sync({ SYNC_CODE: AWKWARD })]) expect(c).toContain(`if ($http_x_code != "${wire(AWKWARD)}")`);
  expect(wire(AWKWARD)).toMatch(/^x-[0-9a-f]+$/); expect(wire(wire(AWKWARD))).toBe(wire(AWKWARD)); expect(wire(` ${GARMIN_CODE} `)).toBe(GARMIN_CODE);
});
it('every address asks for the code, and InfluxDB only ever gets the one question', () => {
  const c = conf({ GARMIN_CODE, INFLUX_URL: "http://10.0.0.5:8086/" }), places = c.split(/^location /m).slice(1).filter((x) => !x.startsWith('@'));
  expect(places).toHaveLength(4);
  for (const p of places) expect(p).toContain(`if ($http_x_code != "${GARMIN_CODE}") { return 403; }`);
  // each says for itself what a wrong code gets, so sync on the same server keeps its own answer
  expect(c.split(/^location /m)[0]).not.toContain('error_page');
  for (const p of places) expect(p).toContain('error_page 403 = @garmin_code;');
  const influx = places.find((p) => p.includes("/query?"));
  expect(influx).toContain('set $influx http://10.0.0.5:8086;'); expect(influx).not.toContain('$args');
  expect(conf({ GARMIN_CODE })).not.toContain('/garmin/influx');
});

const sync = (env) => { const d = mkdtempSync(`${tmpdir()}/sync-`), f = `${d}/sync.conf`; execFileSync('sh', ['deploy/sync.sh'], { env: { PATH: process.env.PATH, SYNC_CONF: f, SYNC_DIR: d, ...env }, stdio: 'pipe' }); return existsSync(f) ? readFileSync(f, 'utf8') : null; };
it('sync stores nothing until there is a code and a folder to write to', () => {
  expect(sync({})).toBeNull();
  refused(sync({ SYNC_CODE: 'short' }), 'sync', 'short');
  for (const x of [{ SYNC_CODE: GARMIN_CODE, SYNC_DIR: 'data' }, { SYNC_CODE: GARMIN_CODE, SYNC_DIR: '/dev/null' }]) refused(sync(x), 'sync', 'folder');
});
it('every sync address asks for the code, and only a file can be written or deleted', () => {
  const places = sync({ SYNC_CODE: GARMIN_CODE }).split(/^location /m).slice(1);
  expect(places).toHaveLength(3);
  for (const p of places) expect(p).toContain(`if ($http_x_code != "${GARMIN_CODE}") { return 403; }`);
  expect(places.filter((p) => p.includes('dav_methods'))).toHaveLength(1);
});
it('a note between two devices is left once, read once, and never anything but a small locked one', async () => {
  const { default: meet } = await import('../../deploy/meet.js'), box = new Map(), at = `/meet/${'a'.repeat(64)}.offer`;
  globalThis.ngx = { shared: { meet: { add: (k, v) => !box.has(k) && !!box.set(k, v), pop: (k) => { const v = box.get(k); box.delete(k); return v; } } } };
  const ask = (method, requestText) => { let out; meet.pass({ method, uri: at, requestText, headersOut: {}, return: (...a) => { out = a; } }); return out; };
  expect(ask('GET')).toEqual([204]);
  expect(ask('POST', 'beef')).toEqual([201]); expect(ask('POST', 'dead')).toEqual([409]);
  expect(ask('GET')).toEqual([200, 'beef']); expect(ask('GET')).toEqual([204]);
  for (const x of ['', undefined, '{"a":1}', 'a'.repeat(12001)]) expect(ask('POST', x)).toEqual([400]);
  expect(ask('DELETE')).toEqual([405]); expect(box.size).toBe(0);
  delete globalThis.ngx;
});
it('every file of deploy/ that the image copies is let through to its build', () => {
  const let_in = readFileSync('.dockerignore', 'utf8').split('\n'), copied = [...readFileSync('Dockerfile', 'utf8').matchAll(/^COPY (?:--\S+ )*(deploy\/\S+)/gm)].map((m) => m[1]);
  expect(copied.length).toBeGreaterThan(3);
  for (const f of copied) expect(let_in).toContain(`!${f}`);
});
