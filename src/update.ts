import { signal } from '@preact/signals';

/** A newer version that is downloaded and waiting for the person to say yes. */
export const waiting = signal<ServiceWorker | null>(null);

export function watchForUpdates() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    if (reg.waiting && had) waiting.value = reg.waiting;
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) waiting.value = w; });
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => { /* no offline copy here, such as inside a preview frame; the app still works */ });
  // only the tab that asked reloads itself; another one may have a half-filled form open
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked) location.reload(); });
}
let asked = false;
export function applyUpdate() {
  if (asked || waiting.value?.state === 'activated') return location.reload();
  asked = true;
  waiting.value?.postMessage('update');
}
