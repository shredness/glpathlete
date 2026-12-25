import { daysBetween } from '../core/dates';
import { data, day, promised, setSettings, settings } from '../store';
import { Icon } from './bits';
import { go } from './route';

const ua = navigator.userAgent;
const apple = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrom/.test(ua));
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** Nothing to worry about once it is on the home screen, or the browser has promised to keep the log. */
const atRisk = () => !settings.value.sample && !installed() && (apple || promised.value === false) && ['doses', 'workouts', 'body'].some((c) => data.value[c as 'doses'].length > 0);
const text = apple
  ? 'Safari clears a website’s data after seven days of use without a visit. Apps on the Home Screen are left alone. The installed app starts empty, so make a backup here first and restore it there: tap Share, then Add to Home Screen.'
  : 'This browser has not promised to keep your log if the device runs short of space. Install the app from the browser menu, and make a backup now and then.';
export const KeepNote = () => (atRisk() ? <p class="note">{text}</p> : null);
/** An iPhone clears an unvisited site by rule, so that stays until it is dealt with. Elsewhere it is said in the first weeks, and the backup card takes over. */
export const keepShown = () => atRisk() && !settings.value.dismissed.keep && (apple || !settings.value.firstUse || daysBetween(settings.value.firstUse, day.value) < 14);
export const KeepCard = () => (keepShown() ? (
  <div class="notice todo" role="note"><Icon n="alert" /><div><h3>{apple ? 'Put this on your Home Screen' : 'Keep your log safe'}</h3><p>{text}</p>
    <div class="acts"><button type="button" class="link" onClick={() => go('you')}>Back up</button><button type="button" class="link quiet" onClick={() => setSettings({ dismissed: { ...settings.value.dismissed, keep: day.value } })}>Dismiss</button></div></div></div>) : null);
