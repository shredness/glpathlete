import { signal } from '@preact/signals';

/** What Chrome, Edge and Samsung Internet hand over when the app can be put on the home screen. No other browser does. */
interface Offer extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
export const offer = signal<Offer | null>(null);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer.value = e as Offer; });
addEventListener('appinstalled', () => { offer.value = null; });
export const android = /Android/.test(navigator.userAgent);
export const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** The browser shows its own box, and gives one offer: after a no, a fresh one comes later or not at all. */
export async function install() {
  const o = offer.value;
  if (!o) return;
  offer.value = null;
  await o.prompt();
}

/** What a long press on the icon asked for, or a file another app shared. Read once, and taken out of the address so a reload does not ask again. */
export const wanted = signal<'dose' | 'train' | 'check' | null>(null);
export const shared = signal<File | null>(null);
export async function readWanted() {
  const go = new URLSearchParams(location.search).get('go');
  if (!go) return;
  try { history.replaceState(history.state, '', location.pathname + location.hash); } catch { /* a sandboxed frame may refuse */ }
  if (go === 'dose' || go === 'train' || go === 'check') wanted.value = go;
  if (go !== 'shared') return;
  const box = await caches.open('shared-file'), got = await box.match('./shared');
  if (!got) return;
  shared.value = new File([await got.blob()], decodeURIComponent(got.headers.get('x-name') ?? 'shared'));
  await box.delete('./shared');
}
