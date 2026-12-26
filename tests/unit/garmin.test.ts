import { describe, expect, it } from 'vitest';
import { apiCalls, fromApi, fromInflux, influxPath } from '../../src/core/garmin';
import { checkData } from '../../src/core/backup';
import { empty } from '../../src/core/defaults';
import { importCsv } from '../../src/core/importers';
import { csvRows } from '../../src/core/tables';
import { toCsv } from '../../src/core/csv';

const at = (day: string, h = 7) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).toISOString().replace('.000Z', 'Z');
const res = (...xs: [string[], unknown[][]][]) => ({ results: xs.map(([columns, values], i) => (values.length ? { statement_id: i, series: [{ name: 'x', columns, values }] } : { statement_id: i })) });
describe('InfluxDB as garmin-grafana fills it', () => {
  it('reads four numbers a day, in the day it was here', () => {
    const got = fromInflux(res([['time', 'restingHeartRate'], [[at('2026-12-01', 0), 58], [at('2026-12-02', 0), 61]]], [['time', 'sleepTimeSeconds', 'avgOvernightHrv'], [[at('2026-12-01', 6), 25200, 44], [at('2026-12-01', 15), 3600, null]]], [['time', 'weight'], [[at('2026-12-01', 7), 90100], [at('2026-12-01', 20), 91500]]]), '2026-11-20', '2026-12-02');
    // the nap does not replace the night, the evening does not replace the morning, and today's pulse is not in yet
    expect(got).toEqual([{ id: '2026-12-01', updatedAt: 0, pulse: 58, sleepH: 7, hrv: 44, kg: 90.1 }]);
  });
  it('keeps a weight with no time of its own on its day', () => {
    expect(fromInflux(res([['time'], []], [['time'], []], [['time', 'weight'], [['2026-12-01T00:00:00Z', 90000]]]), '2026-11-20', '2026-12-05')[0].id).toBe('2026-12-01');
  });
  it('says so when the database name is wrong, though the answer looks like a success', () => {
    for (const error of ['database not found: Nope', 'not executed']) expect(() => fromInflux({ results: [{ statement_id: 0, error }] }, '2026-11-20', '2026-12-05')).toThrow('database');
    expect(() => fromInflux({}, '2026-11-20', '2026-12-05')).toThrow('answer');
  });
  it('passes over what no person has', () => {
    expect(fromInflux(res([['time', 'restingHeartRate'], [[at('2026-12-01'), 0]]], [['time', 'sleepTimeSeconds'], [[at('2026-12-01'), 0]]], [['time', 'weight'], [[at('2026-12-01'), 90]]]), '2026-11-20', '2026-12-05')).toEqual([]);
  });
  it('names a day and a database, and never a query', () => { expect(influxPath('GarminStats', '2026-12-01')).toBe('influx/GarminStats/2026-11-30'); });
});
describe('the Personal API', () => {
  it('asks for every day once, in stretches Garmin allows', () => {
    const c = apiCalls('2026-10-01', '2026-12-05').filter((x) => x.part === 'hrv').map((x) => x.path);
    expect(c).toEqual(['hrv-service/hrv/daily/2026-10-01/2026-10-31', 'hrv-service/hrv/daily/2026-11-01/2026-12-01', 'hrv-service/hrv/daily/2026-12-02/2026-12-05']);
    expect(apiCalls('2026-12-05', '2026-12-05')).toHaveLength(4);
  });
  it('ends in the same days as InfluxDB', () => {
    const got = fromApi([
      { part: 'day', body: { data: [{ calendarDate: '2026-12-01', heartRate: { restingValue: 58 } }] } },
      { part: 'sleep', body: [{ calendarDate: '2026-12-01', sleepTimeSeconds: 25200 }, { calendarDate: '2026-12-01', sleepTimeSeconds: 3600 }] },
      { part: 'hrv', body: { hrvSummaries: [{ calendarDate: '2026-12-01', lastNightAvg: 44 }] } },
      { part: 'weight', body: { dailyWeightSummaries: [{ summaryDate: '2026-12-01', latestWeight: { weight: 91500 }, allWeightMetrics: [{ timestampGMT: 2, weight: 91500 }, { timestampGMT: 1, weight: 90100 }] }] } },
      { part: 'weight', body: null },
    ], '2026-11-20', '2026-12-02');
    expect(got).toEqual([{ id: '2026-12-01', updatedAt: 0, pulse: 58, sleepH: 7, hrv: 44, kg: 90.1 }]);
  });
});
it('sleep and HRV go out in the spreadsheet and the backup, and come back', () => {
  const d = { ...empty(), body: [{ id: '2026-12-01', updatedAt: 1, kg: 90.1, sleepH: 7.25, hrv: 44 }] };
  expect(importCsv(toCsv(csvRows('body', d)), 'kg', d.exercises, 1).body[0]).toMatchObject({ kg: 90.1, sleepH: 7.25, hrv: 44 });
  expect(checkData(structuredClone(d)).body[0]).toMatchObject({ sleepH: 7.25, hrv: 44 });
  expect(() => checkData({ ...structuredClone(d), body: [{ id: '2026-12-01', updatedAt: 1, hrv: 'x' }] })).toThrow();
});
