import { computed, signal } from '@preact/signals';
const read = () => { const h = location.hash.replace(/^#\/?/, ''); try { return decodeURIComponent(h) || 'today'; } catch { return 'today'; } };
export const route = signal(read());
addEventListener('hashchange', () => { const n = read(); if (n !== route.value) { route.value = n; scrollTo(0, 0); } });
export const page = computed(() => route.value.split('/')[0]);
export const arg = computed(() => route.value.split('/').slice(1).join('/'));
export function go(to: string) {
  if (route.value === to) return;
  route.value = to;
  try { history.pushState(null, '', `#${to}`); } catch { /* a sandboxed preview may refuse */ }
  scrollTo(0, 0);
}
addEventListener('popstate', () => { const n = read(); if (n !== route.value) route.value = n; });
