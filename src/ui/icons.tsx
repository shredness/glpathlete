/**
 * One set, drawn for this app: a 24 grid, one line weight, round ends, and a pale fill for what is inside a thing.
 * The first path is the line and the second, where there is one, the fill.
 */
const PATHS: Record<string, string | [string, string]> = {
  today: 'M4 6.5h16M4 12h10M4 17.5h7M16 16.5l2 2 3.5-4',
  train: 'M3 9.5v5M6 7v10M18 7v10M21 9.5v5M6 12h12',
  vial: ['M8 3h8M9 3v4.5L7.5 10v9A2 2 0 0 0 9.5 21h5a2 2 0 0 0 2-2v-9L15 7.5V3M7.5 14h9', 'M7.5 14h9v5a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2Z'],
  progress: 'M4 5c5 0 7 1 16 0M4 5c5 3 8 8 16 13M20 5v13',
  you: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6',
  plus: 'M12 5v14M5 12h14', check: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7',
  more: 'M5 12h.01M12 12h.01M19 12h.01', alert: 'M12 8v5M12 16.5v.01M12 3l9.5 17h-19Z', star: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7l5.6-.7Z',
  clock: 'M12 7v5l3.5 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13', up: 'M12 19V5M6 11l6-6 6 6', edit: 'M4 20l1-4L16.5 4.5l3 3L8 19Z',
  // what comes in and goes out
  save: ['M12 3v10M8 9.5l4 4 4-4M4 14v4.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V14', 'M4 14h16v4.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5Z'],
  open: ['M12 14V4M8 7.5l4-4 4 4M4 14v4.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V14', 'M4 14h16v4.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5Z'],
  phone: ['M8 2.5h8A1.5 1.5 0 0 1 17.5 4v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5ZM11 18.5h2', 'M6.5 6h11v10h-11Z'],
  bring: ['M10 4h9v16h-9M3 12h11M10.5 8l4 4-4 4', 'M14 4h5v16h-5Z'],
  file: ['M6.5 3H14l4 4v14H6.5ZM14 3v4h4', 'M6.5 13H18v8H6.5Z'],
  table: ['M4 5h16v14H4ZM4 9.7h16M4 14.3h16M10 5v14', 'M4 5h16v4.7H4Z'],
  calendar: ['M4.5 6h15v14h-15ZM4.5 10.5h15M8.5 3.5V7M15.5 3.5V7M12 14v2.5h2', 'M4.5 6h15v4.5h-15Z'],
  book: ['M12 6.5C10 4.8 7 4.5 4 5v14c3-.5 6-.2 8 1.5 2-1.7 5-2 8-1.5V5c-3-.5-6-.2-8 1.5ZM12 6.5v14', 'M12 6.5c2-1.7 5-2 8-1.5v14c-3-.5-6-.2-8 1.5Z'],
  eye: ['M2.5 12C5 7.5 8.3 5.5 12 5.5s7 2 9.5 6.5c-2.5 4.5-5.8 6.5-9.5 6.5S5 16.5 2.5 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'],
  install: ['M9.5 2.5H8A1.5 1.5 0 0 0 6.5 4v16A1.5 1.5 0 0 0 8 21.5h8a1.5 1.5 0 0 0 1.5-1.5v-5M14.5 2.5V11M11 8l3.5 3.5L18 8', 'M6.5 15h11v5a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20Z'],
  order: ['M4 6h10M4 12h10M4 18h10M18 5v14M15.5 16.5 18 19l2.5-2.5', ''],
  watch: ['M8 7.5h8A1.5 1.5 0 0 1 17.5 9v6a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 15V9A1.5 1.5 0 0 1 8 7.5ZM8.5 7.5l.8-4.5h5.4l.8 4.5M8.5 16.5l.8 4.5h5.4l.8-4.5M12 10v2.2l1.5 1', 'M8 7.5h8A1.5 1.5 0 0 1 17.5 9v6a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 15V9A1.5 1.5 0 0 1 8 7.5Z'],
  copy: ['M8.5 8.5h11v12h-11ZM15.5 8.5v-5h-11v12h4M11.5 12.5h5M11.5 16.5h5', 'M8.5 8.5h11v12h-11Z'],
  sync: ['M4 10a8 8 0 0 1 14-3.5L20 9M20 4.5V9h-4.5M20 14a8 8 0 0 1-14 3.5L4 15M4 19.5V15h4.5', ''],
  // things this app keeps
  scale: ['M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4ZM8 10.5a5.5 5.5 0 0 1 8 0l-2 2.5h-4ZM12 11l1-2.2', 'M8 10.5a5.5 5.5 0 0 1 8 0l-2 2.5h-4Z'],
  heart: ['M12 20C6 15.8 3.5 12.6 3.5 9A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 20.5 9c0 3.6-2.5 6.8-8.5 11ZM4 11.5h4l1.5-2.5 3 5 1.5-2.5h6', ''],
  cable: ['M9 8.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM12 5.5c3 0 4.5 1.5 4.5 4.5v5M12.5 20.5l1.5-5h5l1.5 5ZM6 5.5V21', 'M12.5 20.5l1.5-5h5l1.5 5Z'],
  // how it is taken
  injection: ['M18 2.5l3.5 3.5M19.7 4.3l-3 3M13 5l6 6M17.5 9.5l-8 8H6.5v-3l8-8M6.5 17.5 2.5 21.5M10.5 10.5l1.8 1.8', 'M17.5 9.5l-8 8H6.5v-3l3-3h6Z'],
  nasal: ['M8 12h8v7.5A1.5 1.5 0 0 1 14.5 21h-5A1.5 1.5 0 0 1 8 19.5ZM9.5 12V9.5h5V12M12 9.5V7M8 4.5h.01M12 3h.01M16 4.5h.01', 'M8 15.5h8v4a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 8 19.5Z'],
  oral: ['M5 12.5 12.5 5a4.24 4.24 0 0 1 6 6L11 18.5a4.24 4.24 0 0 1-6-6ZM8.7 8.7l6 6', 'M5 12.5 8.7 8.7l6 6L11 18.5a4.24 4.24 0 0 1-6-6Z'],
  topical: ['M8 9h8l1.5 12h-11ZM9.5 9V5.5h5V9M7.3 15h9.4', 'M7.3 15h9.4l.8 6h-11Z'],
  pen: ['M14.5 3.5 20.5 9.5 9 21H3v-6ZM11 7l6 6', 'M11 7l6 6-8 8H3v-6Z'],
  powder: ['M8 3h8M9 3v4.5L7.5 10v9A2 2 0 0 0 9.5 21h5a2 2 0 0 0 2-2v-9L15 7.5V3M7.5 17.5c3-1.5 6-1.5 9 0', 'M7.5 17.5c3-1.5 6-1.5 9 0V19a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2Z'],
};
export const Icon = ({ n, size = 22 }: { n: string; size?: number }) => {
  const p = PATHS[n], [line, fill] = typeof p === 'string' ? [p, ''] : p;
  return <svg class="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={n === 'more' ? 3 : 1.9} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{fill && <path class="in" d={fill} />}<path d={line} /></svg>;
};

const ARMS = 'M9.2 11 7 19M22.8 11 25 19', UPPER = 'M9.2 11 8.1 15M22.8 11 23.9 15', LEGS = 'M13.8 21 13 29.5M18.2 21l.8 8.5', TORSO = 'M11.5 9h9l-1 10.5h-7Z';
const PARTS: Record<string, { line?: string; fill?: string }> = {
  Legs: { line: LEGS }, Biceps: { line: UPPER }, Triceps: { line: UPPER }, Forearms: { line: 'M8.1 15 7 19M23.9 15 25 19' }, Chest: { fill: 'M11.5 9h9l-.5 5c-1.5.9-3 .9-4 0-1 .9-2.5.9-4 0Z' }, Back: { fill: 'M11.5 9h9l-3 9h-3Z' }, Core: { fill: 'M12 14.2h8l-.5 5.3h-7Z' },
  Shoulders: { fill: 'M9.7 8a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4ZM22.3 8a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4Z' }, 'Full body': { line: `${ARMS}${LEGS}`, fill: TORSO },
};
/** The part of the body a lift trains, lit on a small figure. The name always stands beside it. */
export const Body = ({ area, size = 34 }: { area: string; size?: number }) => {
  const p = PARTS[area];
  return <svg class="bodyic" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="4.4" r="2.9" /><path d={TORSO} class="solid" /><path d={`${ARMS}${LEGS}`} />{p?.line && <path class="lit" d={p.line} />}{p?.fill && <path class="lit solid" d={p.fill} />}</svg>;
};
