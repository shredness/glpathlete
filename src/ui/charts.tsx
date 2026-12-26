import { useEffect, useRef, useState } from 'preact/hooks';
import { addDays, daysBetween, fmtDay } from '../core/dates';
import type { Day } from '../core/types';
import { num } from '../core/units';

export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    const o = new ResizeObserver(() => setW(el.clientWidth));
    o.observe(el);
    setW(el.clientWidth);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}
type P = { day: Day; v: number };
const path = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

/** Month names, thinned to fit. */
export function monthTicks(from: Day, to: Day, width: number): Day[] {
  const out: Day[] = [];
  let [y, m] = from.split('-').map(Number);
  for (;;) {
    m++; if (m > 12) { m = 1; y++; }
    const d = `${y}-${String(m).padStart(2, '0')}-01`;
    if (d > to) break;
    out.push(d);
  }
  const fit = Math.ceil(out.length / Math.max(1, Math.floor(width / 52))), step = [1, 2, 3, 4, 6, 12].find((n) => n >= fit) ?? Math.ceil(fit / 12) * 12;
  // counted from January, so the tick that names the year is always one of them
  return out.filter((d) => (Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1) % step === 0);
}
/** A January says which year it opens. */
const tickText = (d: Day, first: boolean) => (d.slice(5, 7) === '01' || first ? d.slice(0, 4) : fmtDay(d).split(' ')[1]);
const at = (pts: P[], day: Day): number | null => {
  let hit: number | null = null;
  for (const p of pts) { if (p.day <= day) hit = p.v; else break; }
  return hit;
};

/**
 * The picture the app is built around. Both lines leave from 100% on the first day; the space that opens
 * between them is strength for your size.
 */
export function GapChart({ start: origin, end, weight: weightNow, strength: strengthNow, dots, steps, height = 220, before, from }: { /** a stretch of the log, when it does not run from the start */ from?: Day;  /** the weeks before the first day, on the same scale */ before?: { from: Day; strength: P[]; weight: P[] } | null; start: Day; end: Day; weight: P[]; strength: P[]; dots: P[]; steps?: { from: Day; to: Day; label: string }[]; height?: number }) {
  const [ref, w] = useWidth();
  const [pick, setPick] = useState<Day | null>(null);
  const [keys, setKeys] = useState(false);
  const start = before?.from ?? origin, strength = before ? [...before.strength.slice(0, strengthNow.length ? -1 : undefined), ...strengthNow] : strengthNow, weight = before ? [...before.weight.slice(0, weightNow.length ? -1 : undefined), ...weightNow] : weightNow;
  const span = Math.max(1, daysBetween(start, end));
  const padR = 76, padL = 6, padT = 14, padB = steps?.length ? 44 : 22;
  const vals = [1, ...weight.map((p) => p.v), ...strength.map((p) => p.v), ...dots.map((p) => p.v)];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max(0.012, (hi - lo) * 0.1);
  lo -= pad; hi += pad;
  const W = Math.max(0, w - padL - padR), H = height - padT - padB;
  const x = (d: Day) => padL + (daysBetween(start, d) / span) * W;
  const y = (v: number) => padT + ((hi - v) / (hi - lo)) * H;
  const S = strength.map((p) => [x(p.day), y(p.v)] as [number, number]);
  const B = weight.map((p) => [x(p.day), y(p.v)] as [number, number]);
  const sEnd = strength.at(-1), wEnd = weight.at(-1);
  let ys = sEnd ? y(sEnd.v) : 0, yw = wEnd ? y(wEnd.v) : 0;
  if (sEnd && wEnd && Math.abs(ys - yw) < 34) { const mid = (ys + yw) / 2; const up = ys <= yw ? -1 : 1; ys = mid + up * 17; yw = mid - up * 17; }
  // the space between them only means something from the first day on
  const S1 = strengthNow.map((p) => [x(p.day), y(p.v)] as [number, number]), B1 = weightNow.map((p) => [x(p.day), y(p.v)] as [number, number]);
  const gap = S1.length > 1 && B1.length > 1 ? path(S1) + path([...B1].reverse()).replace('M', 'L') + 'Z' : '';
  const move = (e: PointerEvent) => {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    const n = Math.round(((e.clientX - r.left - padL) / W) * span);
    setPick(addDays(start, Math.max(0, Math.min(span, n))));
  };
  const ps = pick ? at(strength, pick) : null, pw = pick ? at(weight, pick) : null;
  const sum = `${sEnd ? `Strength ${num(sEnd.v * 100, 0)}% of where it began. ` : ''}${wEnd ? `Bodyweight ${num(wEnd.v * 100, 0)}% of where it began.` : ''}`;
  return (
    <div ref={ref} class="chart gap" style={{ height }}>
      <p class="sr">{monthTicks(start, end, 9999).map((m) => { const a = at(strength, m), b = at(weight, m); return `${fmtDay(m)}: ${[a && `strength ${num(a * 100, 0)}%`, b && `bodyweight ${num(b * 100, 0)}%`].filter(Boolean).join(', ')}.`; }).join(' ')}</p>
      <p class="sr" role="status">{keys && pick ? `${fmtDay(pick)}: ${[ps !== null && `strength ${num(ps * 100, 0)}%`, pw !== null && `bodyweight ${num(pw * 100, 0)}%`].filter(Boolean).join(', ')}` : ''}</p>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={`Strength and bodyweight ${from ? `since ${fmtDay(from)}` : before ? `from ${fmtDay(start)}, and since you started on ${fmtDay(origin)}` : 'since you started'}. ${sum}`} onPointerDown={move} onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && move(e)} onPointerLeave={() => setPick(null)} tabIndex={0} onBlur={() => { setPick(null); setKeys(false); }} onKeyDown={(e) => { const by = { ArrowLeft: -7, ArrowRight: 7 }[e.key]; if (by) { e.preventDefault(); setKeys(true); setPick(addDays(start, Math.max(0, Math.min(span, daysBetween(start, pick ?? end) + by)))); } }}>
          <line class="base" x1={padL} x2={padL + W} y1={y(1)} y2={y(1)} />
          {monthTicks(start, end, W).filter((d) => x(d) < padL + W - 20).map((d) => <text key={d} class="tick" x={x(d)} y={padT + H + 15}>{tickText(d, false)}</text>)}
          {before && <g class="origin"><line x1={x(origin)} x2={x(origin)} y1={padT - 6} y2={padT + H} /><text class="tick" x={x(origin) + (x(origin) > padL + W - 40 ? -5 : 5)} y={padT} text-anchor={x(origin) > padL + W - 40 ? 'end' : 'start'}>Start</text></g>}
          {gap && <path class="fill" d={gap} />}
          {dots.map((p) => <circle key={p.day} class="dot" cx={x(p.day)} cy={y(p.v)} r="1.6" />)}
          {B.length > 1 && <path class="lw" d={path(B)} />}
          {S.length > 1 && <path class="ls" d={path(S)} />}
          {steps?.map((s, i) => {
            const a = x(s.from < start ? start : s.from), b = x(s.to > end ? end : s.to);
            return <g key={i}><rect class={`step s${i % 2}`} x={a + 0.5} y={height - 19} width={Math.max(2, b - a - 1)} height="19" rx="2" />{b - a > s.label.length * 7 + 4 && <text class="steptx" x={(a + b) / 2} y={height - 5.5}>{s.label}</text>}</g>;
          })}
          {!pick && sEnd && <g class="end s"><circle cx={x(sEnd.day)} cy={y(sEnd.v)} r="4" /><text x={padL + W + 10} y={ys - 2}><tspan class="v">{num(sEnd.v * 100, 0)}%</tspan><tspan x={padL + W + 10} dy="14">Strength</tspan></text></g>}
          {!pick && wEnd && <g class="end w"><circle cx={x(wEnd.day)} cy={y(wEnd.v)} r="4" /><text x={padL + W + 10} y={yw - 2}><tspan class="v">{num(wEnd.v * 100, 0)}%</tspan><tspan x={padL + W + 10} dy="14">Weight</tspan></text></g>}
          {pick && <g class="pick"><line x1={x(pick)} x2={x(pick)} y1={padT} y2={padT + H} />{ps !== null && <circle class="s" cx={x(pick)} cy={y(ps)} r="4" />}{pw !== null && <circle class="w" cx={x(pick)} cy={y(pw)} r="4" />}
            <text x={padL + W + 10} y={padT + 10}><tspan>{fmtDay(pick)}</tspan>{ps !== null && <tspan class="s" x={padL + W + 10} dy="20">{num(ps * 100, 0)}%</tspan>}{pw !== null && <tspan class="w" x={padL + W + 10} dy="20">{num(pw * 100, 0)}%</tspan>}</text></g>}
        </svg>
      )}
    </div>
  );
}

/** A plain line with optional dots. Used for one lift, bodyweight and the level estimate. */
export function LineChart({ pts, dots, height = 150, label, fmt, marks, area, from, to, zero, mark, bands, hold }: { pts: P[]; dots?: (P & { faint?: boolean })[]; height?: number; label: string; fmt: (v: number) => string; marks?: { day: Day; label?: string }[]; area?: boolean; from?: Day; to?: Day; zero?: boolean; mark?: { v: number; label: string }; bands?: { from: Day; to: Day; label: string }[]; /** half-width of the band round the mark that counts as no change */ hold?: number }) {
  const [ref, w] = useWidth();
  const all = [...pts, ...(dots ?? [])];
  if (!all.length) return <div ref={ref} />;
  const a = from ?? all.reduce((m, p) => (p.day < m ? p.day : m), all[0].day), b = to ?? all.reduce((m, p) => (p.day > m ? p.day : m), all[0].day);
  // points can carry an hour as "2026-01-01T06"
  const pos = (d: Day) => daysBetween(a, d) + (d.length > 10 ? Number(d.slice(11, 13)) / 24 : 0);
  const span = Math.max(1, pos(b));
  // easy days are on the chart but do not stretch it
  const vs = [...[...pts, ...(dots ?? []).filter((p) => !p.faint || !pts.length)].map((p) => p.v), ...(mark ? [mark.v] : [])];
  let lo = zero ? 0 : Math.min(...vs), hi = Math.max(...vs);
  if (hi === lo) { hi += Math.abs(hi) * 0.02 || 1; lo -= zero ? 0 : Math.abs(lo) * 0.02 || 1; }
  const padR = 52, padT = bands?.length ? 28 : 10, padB = 20, padL = 4;
  if (!zero) { const p = (hi - lo) * 0.12; lo -= p; } hi += (hi - lo) * 0.08;
  const W = Math.max(0, w - padL - padR), H = height - padT - padB;
  const x = (d: Day) => padL + (pos(d) / span) * W, y = (v: number) => padT + ((hi - Math.max(lo, v)) / (hi - lo)) * H;
  const L = pts.map((p) => [x(p.day), y(p.v)] as [number, number]);
  // what the line shows, for whoever cannot see it
  const run = pts.length ? pts : dots!, hiP = run.reduce((m, p) => (p.v > m.v ? p : m)), loP = run.reduce((m, p) => (p.v < m.v ? p : m)), on = (p: P) => `${fmt(p.v)} on ${fmtDay(p.day.slice(0, 10))}`;
  const said = run.length < 2 ? `${on(run[0])}.` : `From ${on(run[0])} to ${on(run.at(-1)!)}. Highest ${on(hiP)}, lowest ${on(loP)}.`;
  const top = Math.max(...vs), low = Math.min(...vs), end = pts.at(-1) ?? dots!.at(-1)!;
  return (
    <div ref={ref} class="chart line" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={`${label}. ${said}`}>
          {bands?.filter((s) => s.to > a && s.from < b).map((s, i) => { const l = x(s.from < a ? a : s.from), r = x(s.to > b ? b : s.to); return <g key={s.from}><rect class={`dband${i % 2 ? ' odd' : ''}`} x={l} y={padT - 18} width={Math.max(0, r - l)} height={H + 18} />{r - l > s.label.length * 7 + 4 && <text class="tick" x={l + 5} y={padT - 6}>{s.label}</text>}</g>; })}
          {mark && hold && <rect class="hold" x={padL} width={W} y={y(mark.v * (1 + hold))} height={Math.max(0, y(mark.v * (1 - hold)) - y(mark.v * (1 + hold)))} />}
          {[top, zero ? 0 : low].filter((v, i, s) => s.indexOf(v) === i).map((v) => <g key={v}><line class="grid" x1={padL} x2={padL + W} y1={y(v)} y2={y(v)} /><text class="axis" x={padL + W + 6} y={y(v) + 4}>{fmt(v)}</text></g>)}
          {mark && <g><line class="mark" x1={padL} x2={padL + W} y1={y(mark.v)} y2={y(mark.v)} />{[top, zero ? 0 : low].every((v) => Math.abs(y(v) - y(mark.v)) > 13) && <text class="axis" x={padL + W + 6} y={y(mark.v) + 4}>{mark.label}</text>}</g>}
          {(span < 45 ? [a, b.slice(0, 10)] : monthTicks(a, b.slice(0, 10), W)).map((d, i, s) => <text key={d + i} class="tick" x={x(d)} y={height - 4} text-anchor={span < 45 && i === s.length - 1 ? 'end' : 'start'}>{span < 45 ? fmtDay(d) : tickText(d, i === 0 && span > 300)}</text>)}
          {marks?.map((m, i) => <g key={i}><line class="shot" x1={x(m.day)} x2={x(m.day)} y1={padT} y2={padT + H} /></g>)}
          {area && L.length > 1 && <path class="area" d={`${path(L)}L${L.at(-1)![0]} ${y(lo)}L${L[0][0]} ${y(lo)}Z`} />}
          {dots?.map((p, i) => <circle key={i} class={p.faint ? 'pt faint' : 'pt'} cx={x(p.day)} cy={y(p.v)} r={dots.length > 60 ? 1.8 : 3} />)}
          {L.length > 1 && <path class="ln" d={path(L)} />}
          {end && Math.abs(y(end.v) - y(top)) > 13 && Math.abs(y(end.v) - y(zero ? 0 : low)) > 13 && <text class="axis now" x={padL + W + 6} y={y(end.v) + 4}>{fmt(end.v)}</text>}
        </svg>
      )}
    </div>
  );
}
