import { createContext, type ComponentChildren, type JSX } from 'preact';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { storage } from '../store';
import { openSheet } from './route';
import { ambiguous, parseNum } from '../core/units';

import { Icon } from './icons';

export { Body, Icon } from './icons';

/** Moves a screen reader and the keyboard to the top of the screen that is now showing. */
export const focusHead = () => { const h = document.querySelector<HTMLElement>('main h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } };

let tapped: HTMLElement | null = null;
addEventListener('click', (e) => { tapped = (e.target as HTMLElement).closest?.<HTMLElement>('button, a, summary') ?? tapped; }, true);
export const LOST = 'The browser has lost touch with its storage. Reloading the app brings it back.';
/** An on-screen keyboard covers the bottom of the page without telling the layout, so a sheet is lifted clear of it here. */
const vv = window.visualViewport;
if (vv) {
  const fit = () => { const r = document.documentElement.style, under = vv.scale > 1.01 ? 0 : Math.max(0, innerHeight - vv.height - vv.offsetTop); if (under > 80) { r.setProperty('--kb', `${under}px`); r.setProperty('--seen', `${vv.height}px`); } else { r.removeProperty('--kb'); r.removeProperty('--seen'); } };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
}
export function Sheet({ title, onClose, children, foot, wide, pin, live }: { /** what is changed here is stored as it is changed, so there is nothing to lose by leaving */ live?: boolean; title: string; onClose: () => void; children: ComponentChildren; foot?: ComponentChildren; wide?: boolean; /** the answer, kept in sight over the button while the numbers above it change */ pin?: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const touched = useRef(false);
  const [leaving, setLeaving] = useState(false);
  /** a stray tap outside or Escape must not throw away what was typed */
  const leave = () => { if (touched.current && !live) setLeaving(true); else onClose(); };
  const back = useRef(leave);
  back.current = leave;
  useEffect(() => openSheet(() => back.current()), []);
  const gone = useRef(false), body = useRef<HTMLDivElement>(null), since = useRef(tid);
  // the same sheet can turn into another one: start that at its top
  useEffect(() => { if (body.current) body.current.scrollTop = 0; }, [title]);
  /** a value that cannot be read must stop a save, not quietly save as empty */
  const hold = (e: Event) => {
    const t = (e.target as HTMLElement).closest('.sheet-foot .btn:not(.ghost)'), bad = ref.current!.querySelector<HTMLInputElement>('.num.bad input');
    if (t && bad && !leaving) { e.preventDefault(); e.stopPropagation(); bad.focus(); }
  };
  const mark = (e: Event) => { const t = e.target as HTMLElement; if (e.type === 'input' ? (t as HTMLInputElement).type !== 'search' : t.closest('[aria-pressed], .chip')) touched.current = true; };
  useEffect(() => {
    const el = ref.current!;
    // Safari does not focus a button that is tapped, so the one that opened this is remembered
    const on = document.activeElement as HTMLElement | null, back = on && on !== document.body ? on : tapped;
    if (!el.open) el.showModal();
    clearToasts();
    return () => { gone.current = true; if (el.open) el.close(); if (back?.isConnected && back !== document.body) back.focus(); else focusHead(); };
  }, []);
  // when what is inside changes and takes the focused control with it, start again from the title
  const held = useRef<Element | null>(null);
  useEffect(() => { const el = ref.current!; if (el.open && !el.contains(document.activeElement) && (!held.current || !held.current.isConnected)) el.querySelector('h2')?.focus(); });
  // after a few refusals a browser closes the dialog on Escape by itself: put it back up if something was typed
  const closed = () => { if (gone.current) return; if (touched.current && !live) { ref.current!.showModal(); setLeaving(true); } else onClose(); };
  return (
    <dialog ref={ref} class={`sheet${wide ? ' wide' : ''}`} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); leave(); }} onClose={closed} onClickCapture={hold} onMouseDown={(e) => { if (e.target === ref.current) leave(); }} onInput={mark} onClick={mark} onFocusIn={(e) => { held.current = e.target as Element; }}>
      <div class="sheet-in">
        <header class="sheet-head"><h2 id={id} tabIndex={-1} autofocus>{title}</h2><button class="icon" type="button" aria-label="Close" onClick={leave}><Icon n="x" /></button></header>
        <div class="sheet-body" ref={body}>{children}</div>
        {pin && <div class="sheet-pin" aria-hidden="true">{pin}</div>}
        {(storage.value === 'full' || storage.value === 'lost') && <p class="check stop inset" role="alert">That was not saved. {storage.value === 'full' ? 'This device may be out of space. Free some, then try again.' : LOST}</p>}
        {leaving ? <div class="sheet-foot" role="alertdialog" aria-label="Leave without saving?"><button type="button" class="btn ghost" onClick={onClose}>Leave without saving</button><button type="button" class="btn" ref={(b) => b?.focus()} onClick={() => setLeaving(false)}>Keep going</button></div> : foot && <footer class="sheet-foot">{foot}</footer>}
      </div>
      <Toasts after={since.current} />
    </dialog>
  );
}

/** the field round it is showing an error */
const Wrong = createContext(false);
export function Field({ label, hint, error, children }: { label: string; hint?: ComponentChildren; error?: string | null; children: (id: string, describedBy?: string) => JSX.Element }) {
  const id = useId();
  const h = `${id}-h`;
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <Wrong.Provider value={!!error}>{children(id, hint || error ? h : undefined)}</Wrong.Provider>
      {(error || hint) && <p id={h} class={error ? 'err' : 'hint'} role={error ? 'alert' : undefined}>{error || hint}</p>}
    </div>
  );
}

/** Keeps what was typed as text, so "7." and "7,5" survive, and reports a number or null. */
export function Num({ value, onChange, id, label, unit, placeholder, describedBy, big, int, onBlur, keep, onEnter }: { onEnter?: () => void; /** saved as it is typed, so leave the last good number in place while the text cannot be read */ keep?: boolean; value: number | null | undefined; onChange: (n: number | null) => void; id?: string; label?: string; unit?: string; placeholder?: string; describedBy?: string; big?: boolean; int?: boolean; onBlur?: () => void }) {
  const show = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(Number(v.toFixed(4))));
  const [text, setText] = useState(show(value));
  const own = useRef<number | null | undefined>(value);
  // a parent that keeps 0 for "nothing yet" must not wipe what is half typed
  useLayoutEffect(() => { if (own.current === null && value === 0) return; if (value !== own.current) { own.current = value; setText(show(value)); } }, [value]);
  const either = !int && ambiguous(text);
  /** three and a half days is not four: a field that wants a whole number says so and waits */
  const read = (t: string) => { const n = !int && ambiguous(t) ? null : parseNum(t); return int && n !== null && !Number.isInteger(n) ? null : n; };
  const part = !!int && !/^\d*$/.test(text.trim()) && parseNum(text) !== null;
  const bad = text.trim() !== '' && read(text) === null;
  const uid = useId(), wrong = useContext(Wrong);
  return (
    <span class={`num${big ? ' big' : ''}${bad ? ' bad' : ''}`}>
      <input id={id} aria-label={label} aria-invalid={bad || wrong || undefined} aria-describedby={[unit && `${uid}-u`, describedBy, bad && `${uid}-e`].filter(Boolean).join(' ') || undefined} type="text" inputMode={int ? 'numeric' : 'decimal'} autocomplete="off" enterkeyhint="done" placeholder={placeholder} value={text}
        onFocus={(e) => e.currentTarget.select()} onBlur={onBlur} onKeyDown={(e) => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); e.currentTarget.blur(); if (!e.repeat) onEnter(); } }}
        onInput={(e) => { const t = e.currentTarget.value; setText(t); const n = read(t); if (keep && n === null && t.trim()) return; own.current = n; onChange(n); }} />
      {unit && <span class="unit" id={`${uid}-u`}>{unit}</span>}
      {bad && !either && <span class="err" id={`${uid}-e`} role="alert">{part ? 'Whole numbers only' : 'Not a number'}</span>}
      {either && <span class="err" id={`${uid}-e`} role="alert">{text.trim().replace(',', '.').replace(/0+$/, '')} or {text.trim().replace(',', '')}? Use a point for decimals and no comma.</span>}
    </span>
  );
}

export function Seg<T extends string>({ value, options, onChange, label, show }: { value: T; options: { v: T; l: string; i?: string }[]; onChange: (v: T) => void; label: string; /** print the label above, where the options alone do not explain themselves */ show?: boolean }) {
  const name = useId();
  return (<>
    {show && <p class="seglabel" aria-hidden="true">{label}</p>}
    <div class="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.v} class={o.v === value ? 'on' : ''}><input type="radio" name={name} checked={o.v === value} onChange={() => onChange(o.v)} />{o.i && <Icon n={o.i} size={20} />}<span>{o.l}</span></label>
      ))}
    </div>
  </>);
}
export const Switch = ({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) => (
  <label class="switch"><span><b>{label}</b>{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.currentTarget.checked)} /></label>
);

const narrow = matchMedia('(max-width: 639px), (max-height: 480px)');
/** A phone, upright or on its side: the same things are there, with fewer of them open at once. */
export const phone = signal(narrow.matches);
narrow.addEventListener('change', () => { phone.value = narrow.matches; });

interface ToastMsg { id: number; text: string; undo?: () => unknown; bad?: boolean }
export const toasts = signal<ToastMsg[]>([]);
let tid = 0;
/** When the device would not store, it would not erase either. */
export const KEPT = 'This device would not store the change, so nothing was erased. Free some space and try again';
export function toast(text: string, undo?: () => unknown, bad = false) {
  const id = ++tid;
  toasts.value = [{ id, text, undo, bad }];
  // one being read or reached for stays up
  const end = () => { if (document.querySelector('.toast:hover, .toast:focus-within')) setTimeout(end, 2000); else toasts.value = toasts.value.filter((t) => t.id !== id); };
  setTimeout(end, undo || bad ? 10_000 : 4000);
}
/** A plain confirmation has done its job once you move on. One with an Undo stays until its time is up. */
export const clearToasts = () => { toasts.value = toasts.value.filter((t) => t.undo || t.bad); };
/** Over a sheet, only what happened in that sheet: an Undo for something before it would sit on top of the fields. */
export const Toasts = ({ after = 0 }: { after?: number }) => (
  <div class="toasts" role="status" aria-live="polite">
    {toasts.value.filter((t) => t.id > after).map((t) => (
      <div key={t.id} class={`toast${t.bad ? ' bad' : ''}`}><span>{t.text}</span>{t.undo && <button type="button" aria-keyshortcuts="Control+Z Meta+Z" onClick={(e) => { t.undo!(); toasts.value = []; refocus(e.currentTarget); }}>Undo</button>}</div>
    ))}
  </div>
);

/** How tall the bar over the tabs is, for what has to sit above it. It grows with the person's text size. */
let watch: ResizeObserver | undefined;
export const barHeight = (el: HTMLElement | null) => {
  if (!el) return;
  watch?.disconnect();
  watch = new ResizeObserver(() => document.documentElement.style.setProperty('--bar', `${el.offsetHeight}px`));
  watch.observe(el);
};
/** The button that had the focus is gone with what it did: carry on from the title above it. */
export const refocus = (from: Element) => { const d = from.closest('dialog'); setTimeout(() => { if (document.activeElement && document.activeElement !== document.body) return; if (d?.isConnected) d.querySelector<HTMLElement>('h2')?.focus(); else focusHead(); }, 60); };
/** An Undo is far from where the keyboard is, and does not wait: the usual keys reach it from anywhere but a text field. */
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z' || (e.target as HTMLElement).closest?.('input, textarea')) return;
  const b = [...document.querySelectorAll<HTMLButtonElement>('.toast button')].at(-1);
  if (b) { e.preventDefault(); b.click(); }
});

export interface Ask { title: string; body: string; yes: string; no?: string; danger?: boolean; run: () => unknown; /** what the other button goes on to do */ back?: () => unknown }
export const asking = signal<Ask | null>(null);
export const ask = (a: Ask) => { asking.value = a; };
/** A sheet hands the focus back as it goes, so what moves it on waits until it has gone. */
const afterSheet = (run: () => unknown, tries = 60) => { if (tries && document.querySelector('dialog[open]')) requestAnimationFrame(() => afterSheet(run, tries - 1)); else setTimeout(run, 40); };
export const AskSheet = () => {
  const a = asking.value;
  if (!a) return null;
  const close = () => { asking.value = null; };
  return (
    <Sheet title={a.title} onClose={close} foot={<><button class="btn ghost" type="button" onClick={() => { close(); if (a.back) afterSheet(a.back); }}>{a.no ?? 'Cancel'}</button><button class={`btn ${a.danger ? 'danger' : ''}`} type="button" onClick={() => { close(); a.run(); }}>{a.yes}</button></>}>
      <p>{a.body}</p>
    </Sheet>
  );
};
export const Link = ({ href, children }: { href: string; children: ComponentChildren }) => <a class="ext" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
export const Cap = ({ c, size = 14 }: { c: number; size?: number }) => <i class="cap" style={{ background: `var(--cap${c % 7})`, width: `${size}px`, height: `${size}px` }} aria-hidden="true" />;
export function download(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}
