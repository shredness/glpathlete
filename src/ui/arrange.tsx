import { movePart, readParts, writeParts, type Part, type Placed } from '../core/layout';
import { setSettings, settings } from '../store';
import { Icon, Sheet, toast } from './bits';

const NAMES: Record<Part, string> = { chart: 'Strength and weight', doses: 'Doses', training: 'Training', checkin: 'Check-in' };
/** What Today shows and in what order. Each tap is stored, so there is nothing to save. */
export function ArrangeSheet({ onClose }: { onClose: () => void }) {
  const ps = readParts(settings.value.today);
  const set = (next: Placed[]) => void setSettings({ today: writeParts(next) });
  return (
    <Sheet live title="Arrange Today" onClose={onClose} foot={<button type="button" class="btn" onClick={onClose}>Done</button>}>
      <ol class="rows parts">{ps.map((p, i) => <li key={p.id} class={p.on ? 'line' : 'line hid'}>
        <span class="grow"><b>{NAMES[p.id]}</b>{!p.on && <small>Hidden</small>}</span>
        {p.id !== 'chart' && <button type="button" class="link" aria-label={`${p.on ? 'Hide' : 'Show'} ${NAMES[p.id]}`} onClick={() => set(ps.map((x) => (x.id === p.id ? { ...x, on: !x.on } : x)))}>{p.on ? 'Hide' : 'Show'}</button>}
        <button type="button" class="icon up" aria-label={`Move ${NAMES[p.id]} up`} aria-disabled={i === 0} onClick={() => set(movePart(ps, p.id, -1))}><Icon n="next" size={20} /></button>
        <button type="button" class="icon down" aria-label={`Move ${NAMES[p.id]} down`} aria-disabled={i === ps.length - 1} onClick={() => set(movePart(ps, p.id, 1))}><Icon n="next" size={20} /></button>
      </li>)}</ol>
      <p class="sr" role="status">{ps.filter((p) => p.on).map((p) => NAMES[p.id]).join(', ')}</p>
      <p class="hint">Warnings always show, wherever they belong. Doses and workouts are also under Peptides and Train. The check-in is only here.</p>
      {settings.value.today && <button type="button" class="link" onClick={() => { const was = settings.value.today; void setSettings({ today: null }); toast('Back to the usual order', () => setSettings({ today: was })); }}>Back to the usual order</button>}
    </Sheet>
  );
}
