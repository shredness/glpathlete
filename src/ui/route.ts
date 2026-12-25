import { computed, signal } from '@preact/signals';
const read = () => { const h = location.hash.replace(/^#\/?/, ''); try { return decodeURIComponent(h) || 'today'; } catch { return 'today'; } };
export const route = signal(read());
addEventListener('hashchange', () => { if (sheets.length) return; const n = read(); if (n !== route.value) { route.value = n; scrollTo(0, 0); } });
export const page = computed(() => route.value.split('/')[0]);
export const arg = computed(() => route.value.split('/').slice(1).join('/'));
export function go(to: string) {
  if (route.value === to) { scrollTo(0, 0); return; }
  route.value = to;
  try { history.pushState(null, '', `#${to}`); } catch { /* a sandboxed preview may refuse */ }
  scrollTo(0, 0);
}
/** Open sheets, the top one last. Going back closes that instead of leaving the page with what was typed. */
export const sheets: (() => void)[] = [];
const guard = () => { try { history.pushState({ sheet: true }, '', `#${route.value}`); } catch { /* as above */ } };
export function openSheet(leave: () => void) {
  if (!history.state?.sheet) guard();
  sheets.push(leave);
  return () => { sheets.splice(sheets.indexOf(leave), 1); };
}
addEventListener('popstate', () => { if (sheets.length) { guard(); sheets.at(-1)!(); return; } const n = read(); if (n !== route.value) route.value = n; });
