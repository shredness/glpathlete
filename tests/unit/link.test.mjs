import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';

/** The nginx part that deploy/garmin.sh writes for these settings, or null when it stays off. */
const conf = (env) => { const f = `${mkdtempSync(`${tmpdir()}/link-`)}/garmin.conf`; execFileSync('sh', ['deploy/garmin.sh'], { env: { PATH: process.env.PATH, GARMIN_CONF: f, ...env }, stdio: 'pipe' }); return existsSync(f) ? readFileSync(f, 'utf8') : null; };
const GARMIN_CODE = 'a-long-enough-code';
it('the Garmin link is off until there is a code, and a bad setting leaves it off', () => {
  expect(conf({})).toBeNull();
  for (const x of [{ GARMIN_CODE: 'short' }, { GARMIN_CODE: 'has "quotes" and more in it' }, { GARMIN_CODE, INFLUX_URL: '10.0.0.5:8086' }, { GARMIN_CODE, INFLUX_URL: 'http://x; return 200' }]) expect(conf(x)).toBeNull();
});
it('every address asks for the code, and InfluxDB only ever gets the one question', () => {
  const c = conf({ GARMIN_CODE, INFLUX_URL: "http://10.0.0.5:8086/" }), places = c.split(/^location /m).slice(1).filter((x) => !x.startsWith('@'));
  expect(places).toHaveLength(4);
  for (const p of places) expect(p).toContain(`if ($http_x_code != "${GARMIN_CODE}") { return 403; }`);
  const influx = places.find((p) => p.includes("/query?"));
  expect(influx).toContain('set $influx http://10.0.0.5:8086;'); expect(influx).not.toContain('$args');
  expect(conf({ GARMIN_CODE })).not.toContain('/garmin/influx');
});
