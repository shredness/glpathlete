import type { Route } from './types';

export type Approval = 'approved' | 'investigational' | 'unapproved';
export type Sport = 'prohibited' | 'monitored' | 'unapproved' | 'unlisted';
export interface Compound {
  id: string;
  name: string;
  aka: string[];
  what: string;
  approval: Approval;
  approvalNote: string;
  /** hours; null when nobody has measured it in people */
  halfLife: number | null;
  tmax?: number;
  halfLifeNote: string;
  source?: { label: string; url: string };
  sport: Sport;
  sportNote: string;
  /** what the US label says about a late dose */
  late?: { text: string; label: string; url: string; /** hours after the planned time it may still be taken */ within?: number; /** or hours that must be left before the next one */ before?: number; /** the label itself says to start lower after two missed in a row */ restarts?: boolean };
  route?: Route;
  /** mg; only for catching unit slips, never shown */
  farAbove?: number;
  /** the same for an injection, where the tablets of the same drug run far higher */
  farShot?: number;
  /** hours the US label wants between two doses */
  minGapH?: number;
  /** whose label says so, when it is not the one named as the source */
  gapSource?: { label: string; url: string };
  /** hours since the last dose after which the label says to start low again */
  restart?: { hours: number; text: string; label: string; url: string };
  /** days its label gives a mixed vial, where that is not the usual 28 */
  keepDays?: { days: number; note: string };
  /** other warnings on the US label that this app's data touches */
  warns?: string[];
  incretin?: boolean;
  /** where the same drug also comes as a tablet: what its label says about that instead */
  pill?: { late: NonNullable<Compound['late']>; warns: string[]; halfLifeNote: string; tmax: number };
  unit?: 'mg' | 'mcg' | 'IU';
}

/** When approval and sport status were last checked. Shown in the app: both change. */
export const CHECKED = '2026-12-25';
export const USADA = 'https://www.usada.org/spirit-of-sport/athlete-advisory-2027-prohibited-list/';
export const WADA = 'https://rm.coe.int/1680b2f847';
export const GLOBAL_DRO = 'https://www.globaldro.com';

const TEICHMAN = { label: 'Teichman 2006, phase 1', url: 'https://doi.org/10.1210/jc.2005-1536' };
const OZEMPIC = 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/209637s038lbl.pdf';
const GLEMWAY = 'https://www.novo-pi.com/glemway.pdf';
const FOUNDAYO = 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/220934s003lbl.pdf';
const WEGOVY = 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/215256s031lbl218316s003lbl.pdf';
const ZEPBOUND = 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/217806Orig1s050lbl.pdf';
const S0 = 'Not named itself, but the 2027 list names peptides in general under S0, the class for drugs with no approval for human use anywhere. Treat it as prohibited until you have checked.';
const NONE = 'No human half-life has been published that we could find, so no curve is drawn.';
const THYROID = 'Not for you if you or a close relative has had medullary thyroid cancer, or you have MEN 2, a rare inherited condition. This is the boxed warning, from thyroid tumours seen in animals.';
const barrier = (span: string) => `Birth control pills may work less well. The label says to use another method, or add a barrier, for ${span} after starting and after each dose increase.`;
export const PILLS = [barrier('4 weeks'), barrier('30 days')];
const [PILL, PILL30] = PILLS;
const NO_PAIR = 'Not recommended together with another GLP‑1 medicine.';

export const COMPOUNDS: Compound[] = [
  {
    id: 'semaglutide', name: 'Semaglutide', aka: ['Wegovy', 'Ozempic', 'Rybelsus', 'sema'], what: 'GLP‑1 agonist, a weekly shot or a daily tablet.',
    approval: 'approved', approvalNote: 'FDA approved (Wegovy, Ozempic, Rybelsus). Compounded versions are not.',
    farAbove: 60, farShot: 7.5, minGapH: 48, gapSource: { label: 'Ozempic label', url: OZEMPIC }, incretin: true, warns: [THYROID, NO_PAIR],
    halfLife: 168, tmax: 48, halfLifeNote: 'About a week, from the Wegovy label. Peak one to three days after a shot.', source: { label: 'Wegovy label', url: WEGOVY },
    pill: {
      late: { text: 'Skip the missed tablet and take the next one the following day.', before: 24, label: 'Wegovy label', url: WEGOVY }, tmax: 1,
      halfLifeNote: 'About a week, from the Wegovy label. Peak about an hour after a tablet.',
      warns: [THYROID, NO_PAIR, 'The tablet goes down whole, in the morning on an empty stomach, with up to 4 ounces of plain water. Then 30 minutes before food, other drinks or other medicines.'],
    },
    sport: 'monitored', sportNote: 'On the WADA monitoring programme. Not prohibited.',
    late: { text: 'If the next dose is more than 2 days away, take the missed one as soon as you can. If it is less than 2 days away, skip it. After two or more missed in a row, the label mentions restarting at a lower dose: ask your prescriber.', restarts: true, before: 48, label: 'Wegovy label', url: WEGOVY },
  },
  {
    id: 'tirzepatide', name: 'Tirzepatide', aka: ['Zepbound', 'Mounjaro', 'tirz'], what: 'GIP and GLP‑1 agonist, usually weekly.',
    approval: 'approved', approvalNote: 'FDA approved (Zepbound, Mounjaro). Compounded versions are not.',
    farAbove: 30, farShot: 15.5, minGapH: 72, incretin: true, warns: [THYROID, PILL, NO_PAIR],
    halfLife: 130, tmax: 24, halfLifeNote: 'About 5 to 6 days, from the Zepbound label. Peak about a day after a shot.', source: { label: 'Zepbound label', url: ZEPBOUND },
    sport: 'monitored', sportNote: 'On the WADA monitoring programme. Not prohibited.',
    late: { text: 'Take a missed dose within 4 days (96 hours). After that, skip it and take the next one on its usual day. Keep at least 3 days (72 hours) between doses.', within: 96, label: 'Zepbound label', url: ZEPBOUND },
  },
  {
    id: 'orforglipron', name: 'Orforglipron', aka: ['Foundayo', 'LY3502970'], what: 'GLP‑1 agonist taken as a daily tablet. Not a peptide, but it does the same job.',
    approval: 'approved', approvalNote: 'FDA approved in 2026 (Foundayo).',
    farAbove: 18, incretin: true, route: 'oral', warns: [THYROID, PILL30, NO_PAIR],
    restart: { hours: 180, text: 'After 7 or more missed in a row, the label starts low again. Ask your prescriber first.', label: 'Foundayo label', url: FOUNDAYO },
    halfLife: 39, tmax: 6, halfLifeNote: 'Between 29 and 49 hours, from the Foundayo label. Peak 4 to 8 hours after a tablet.', source: { label: 'Foundayo label', url: FOUNDAYO },
    sport: 'unlisted', sportNote: 'Not named by the sources we checked. Ask before you compete.',
    late: { text: 'Take a missed tablet as soon as you can, and do not double the next one. After 7 or more missed in a row, the label starts low again: ask your prescriber.', label: 'Foundayo label', url: FOUNDAYO },
  },
  {
    id: 'retatrutide', name: 'Retatrutide', aka: ['reta', 'LY3437943'], what: 'GIP, GLP‑1 and glucagon agonist in phase 3 trials, usually weekly.',
    approval: 'investigational', approvalNote: 'Not approved anywhere. Outside a trial there is no approved product to compare a vial with.',
    farAbove: 15, incretin: true,
    halfLife: 144, tmax: 30, halfLifeNote: 'About 6 days, from the phase 1b study. Peak half a day to two days after a shot.', source: { label: 'Urva 2022, phase 1b', url: 'https://www.thelancet.com/journals/lancet/article/PIIS0140-6736(22)02033-5/abstract' },
    sport: 'unapproved', sportNote: S0,
  },
  {
    id: 'cagrilintide', name: 'Cagrilintide', aka: ['cagri'], what: 'Long-acting amylin analogue, usually weekly.',
    approval: 'investigational', approvalNote: 'On its own, not approved. Combined with semaglutide it was approved by the FDA in December 2026.',
    farAbove: 15,
    halfLife: 177, tmax: 24, halfLifeNote: 'Between 159 and 195 hours in the first human study.', source: { label: 'Enebo 2021, phase 1b', url: 'https://pubmed.ncbi.nlm.nih.gov/33894838/' },
    sport: 'unapproved', sportNote: 'Not named. It is approved only together with semaglutide, so on its own the class for unapproved drugs (S0) may cover it. Treat it as prohibited until you have checked.',
  },
  {
    id: 'cagrisema', name: 'Cagrilintide + semaglutide', aka: ['Glemway', 'CagriSema'], what: 'An amylin analogue and a GLP‑1 agonist in one shot, usually weekly. Write the dose as the semaglutide half.',
    approval: 'approved', approvalNote: 'FDA approved in December 2026 (Glemway). Mixing the two yourself is not that product.',
    farAbove: 7.5, minGapH: 48, gapSource: { label: 'Glemway label', url: GLEMWAY }, incretin: true, warns: [THYROID, NO_PAIR],
    halfLife: null, halfLifeNote: 'Two drugs with half-lives of about a week each, so one curve would not be right for both.',
    sport: 'monitored', sportNote: 'Contains semaglutide, which is on the WADA monitoring programme. Cagrilintide is not named by the sources we checked.',
    late: { text: 'If the next dose is more than 48 hours away, take the missed one as soon as you can. If it is less than 48 hours away, skip it and take the next one on its usual day. After two or more missed in a row, the label mentions restarting at a lower dose: ask your prescriber.', restarts: true, before: 48, label: 'Glemway label', url: GLEMWAY },
  },
  {
    id: 'liraglutide', name: 'Liraglutide', aka: ['Saxenda', 'Victoza'], what: 'GLP‑1 agonist, taken daily.',
    approval: 'approved', approvalNote: 'FDA approved (Saxenda, Victoza).',
    farAbove: 9, incretin: true,
    restart: { hours: 72, text: 'The label says that after more than 3 days without it, you start again at the lowest dose and not at the one you were on. Ask your prescriber first.', label: 'Saxenda label', url: 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/206321s025lbl.pdf' },
    warns: [THYROID, NO_PAIR],
    halfLife: 13, tmax: 10, halfLifeNote: 'About 13 hours, from the Victoza label.', source: { label: 'Victoza label', url: 'https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=5a9ef4ea-c76a-4d34-a604-27c5b505f5a4' },
    sport: 'unlisted', sportNote: 'Not named by the sources we checked. Ask before you compete.',
  },
  {
    id: 'bpc-157', name: 'BPC-157', aka: ['body protection compound'], what: 'Synthetic peptide sold for tendon and gut healing. Nearly all evidence is from animals.',
    approval: 'unapproved', approvalNote: 'Not approved for human use.',
    halfLife: null, halfLifeNote: 'Under 30 minutes in animals. ' + NONE, source: { label: 'Vasireddi 2025, systematic review', url: 'https://doi.org/10.1177/15563316251355551' },
    sport: 'prohibited', sportNote: 'Named under S0, prohibited at all times.', unit: 'mcg',
  },
  {
    id: 'tb-500', name: 'TB-500', aka: ['thymosin beta-4', 'TB4'], what: 'Fragment of thymosin beta-4, sold for tissue repair.',
    approval: 'unapproved', approvalNote: 'Not approved for human use.', halfLife: null, halfLifeNote: NONE,
    sport: 'prohibited', sportNote: 'Named under S2, prohibited at all times.',
  },
  {
    id: 'ghk-cu', name: 'GHK-Cu', aka: ['copper peptide'], what: 'Copper-binding tripeptide, sold for skin and wound healing.',
    approval: 'unapproved', approvalNote: 'Used in cosmetics. Not approved for injection.', halfLife: null, halfLifeNote: NONE,
    sport: 'unapproved', sportNote: S0,
  },
  {
    id: 'kpv', name: 'KPV', aka: [], what: 'Three amino acids from alpha-MSH, sold for inflammation.',
    approval: 'unapproved', approvalNote: 'Not approved for human use.', halfLife: null, halfLifeNote: NONE,
    sport: 'unapproved', sportNote: S0, unit: 'mcg',
  },
  {
    id: 'cjc-1295-dac', name: 'CJC-1295 with DAC', aka: ['CJC'], what: 'Long-acting GHRH analogue. Raises growth hormone and IGF-1.',
    approval: 'unapproved', approvalNote: 'Not approved for human use.',
    halfLife: 166, tmax: 24, halfLifeNote: 'Between 5.8 and 8.1 days in healthy adults.', source: TEICHMAN,
    sport: 'prohibited', sportNote: 'Named under S2, prohibited at all times.',
  },
  {
    id: 'cjc-1295', name: 'CJC-1295 without DAC', aka: ['mod GRF 1-29', 'CJC no DAC'], what: 'Short-acting GHRH analogue. Raises growth hormone.',
    approval: 'unapproved', approvalNote: 'Not approved for human use.', halfLife: null, halfLifeNote: 'Often given as 30 minutes, without a human study behind it that we could find.',
    sport: 'prohibited', sportNote: 'GHRH analogues are prohibited at all times under S2.', unit: 'mcg',
  },
  {
    id: 'ipamorelin', name: 'Ipamorelin', aka: ['ipa'], what: 'Growth hormone secretagogue.',
    approval: 'unapproved', approvalNote: 'Not approved for human use.',
    halfLife: 2, tmax: 0.5, halfLifeNote: 'About 2 hours in healthy men.', source: { label: 'Gobburu 1999', url: 'https://doi.org/10.1023/a:1018955126402' },
    sport: 'prohibited', sportNote: 'Named under S2, prohibited at all times.', unit: 'mcg',
  },
  {
    id: 'sermorelin', name: 'Sermorelin', aka: ['GRF 1-29'], what: 'GHRH analogue. Raises growth hormone.',
    approval: 'unapproved', approvalNote: 'The approved product was withdrawn from sale. Compounded today.', halfLife: null, halfLifeNote: 'Minutes, so a curve would say nothing.',
    sport: 'prohibited', sportNote: 'Named under S2, prohibited at all times.', unit: 'mcg',
  },
  {
    id: 'tesamorelin', name: 'Tesamorelin', aka: ['Egrifta', 'tesa'], what: 'GHRH analogue. Raises growth hormone.',
    approval: 'approved', approvalNote: 'FDA approved for abdominal fat in people with HIV (Egrifta).',
    keepDays: { days: 7, note: 'The Egrifta WR label gives 7 days after mixing. For another product, go by its own label.' },
    halfLife: 0.19, tmax: 0.15, halfLifeNote: 'About 11 minutes, from the Egrifta WR label.', source: { label: 'Egrifta WR label', url: 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2025/022505s020lbl.pdf' },
    sport: 'prohibited', sportNote: 'Named under S2, prohibited at all times.',
  },
  {
    id: 'hgh', name: 'Growth hormone', aka: ['HGH', 'somatropin', '191aa', 'GH'], what: 'Human growth hormone, usually measured in IU.',
    approval: 'approved', approvalNote: 'FDA approved for specific conditions, not for performance.', halfLife: null, halfLifeNote: 'A few hours, varying by product, so a curve would say little.',
    sport: 'prohibited', sportNote: 'Prohibited at all times under S2.', unit: 'IU',
  },
  {
    id: 'igf-1', name: 'IGF-1 LR3', aka: ['IGF-1', 'mecasermin', 'IGF'], what: 'Insulin-like growth factor, in a longer-lasting form. It can lower blood sugar.',
    approval: 'unapproved', approvalNote: 'This form is not approved for human use.', halfLife: null, halfLifeNote: NONE,
    sport: 'prohibited', sportNote: 'IGF-1 and its analogues are named under S2, prohibited at all times.', unit: 'mcg',
  },
  {
    id: 'mk-677', name: 'MK-677', aka: ['ibutamoren'], what: 'Growth hormone secretagogue taken by mouth. Not a peptide, but often taken with them.',
    approval: 'unapproved', approvalNote: 'Not approved for human use.', halfLife: null, halfLifeNote: 'We have not checked a figure against a human study, so no curve is drawn.',
    sport: 'prohibited', sportNote: 'Named under S2, prohibited at all times.', route: 'oral',
  },
  {
    id: 'aod-9604', name: 'AOD-9604', aka: ['HGH fragment 176-191'], what: 'Fragment of growth hormone, sold for fat loss.',
    approval: 'unapproved', approvalNote: 'Not approved for human use.', halfLife: null, halfLifeNote: NONE,
    sport: 'prohibited', sportNote: 'Named under S2, prohibited at all times.', unit: 'mcg',
  },
  {
    id: 'mots-c', name: 'MOTS-c', aka: [], what: 'Mitochondrial peptide that activates AMPK.',
    approval: 'unapproved', approvalNote: 'Not approved for human use.', halfLife: null, halfLifeNote: NONE,
    sport: 'prohibited', sportNote: 'Named under S4, prohibited at all times.',
  },
  {
    id: 'ss-31', name: 'SS-31', aka: ['elamipretide', 'Forzinity'], what: 'Mitochondrial peptide.',
    approval: 'approved', approvalNote: 'FDA approved for Barth syndrome (Forzinity, 2025). Research vials are not that product.', halfLife: null, halfLifeNote: 'Hours. We have not confirmed a figure against the label, so no curve is drawn.',
    sport: 'unlisted', sportNote: 'Not named by the sources we checked. Ask before you compete.',
  },
  {
    id: 'thymosin-a1', name: 'Thymosin alpha-1', aka: ['TA1', 'Zadaxin'], what: 'Immune peptide.',
    approval: 'unapproved', approvalNote: 'Approved in some countries, not in the US.', halfLife: null, halfLifeNote: 'Around 2 hours, so a curve would say little.',
    sport: 'unlisted', sportNote: 'Not named by the sources we checked. Ask before you compete.',
  },
  {
    id: 'selank', name: 'Selank', aka: [], what: 'Peptide sold for anxiety, usually a nasal spray.',
    approval: 'unapproved', approvalNote: 'Not approved in the US.', halfLife: null, halfLifeNote: NONE, sport: 'unapproved', sportNote: 'Not named. It is registered in Russia, so the rule for drugs approved nowhere (S0) may not settle it. Treat it as prohibited until you have checked.', route: 'nasal', unit: 'mcg',
  },
  {
    id: 'semax', name: 'Semax', aka: [], what: 'Peptide sold for focus, usually a nasal spray.',
    approval: 'unapproved', approvalNote: 'Not approved in the US.', halfLife: null, halfLifeNote: NONE, sport: 'unapproved', sportNote: 'Not named. It is registered in Russia, so the rule for drugs approved nowhere (S0) may not settle it. Treat it as prohibited until you have checked.', route: 'nasal', unit: 'mcg',
  },
  {
    id: 'pt-141', name: 'PT-141', aka: ['bremelanotide', 'Vyleesi'], what: 'Melanocortin agonist, taken as needed.',
    approval: 'approved', approvalNote: 'FDA approved for low desire in premenopausal women (Vyleesi).', halfLife: null, halfLifeNote: 'Under 3 hours, so a curve would say little.',
    sport: 'unlisted', sportNote: 'Not named by the sources we checked. Ask before you compete.',
  },
];
const tablets = new Map(COMPOUNDS.filter((c) => c.pill).map((c) => [c.id, { ...c, ...c.pill!, minGapH: undefined, gapSource: undefined, farShot: undefined } as Compound]));
/** A tablet of a drug that also comes as a shot has its own label: its own late rule, and nothing about days between shots. */
export function compound(id: string | null, route?: Route): Compound | null {
  if (!id) return null;
  if (route === 'oral' && tablets.has(id)) return tablets.get(id)!;
  const c = COMPOUNDS.find((x) => x.id === id) ?? null;
  return c && route && route !== (c.route ?? 'injection') ? bareOf(c) : c;
}
/** Taken a way no label covers: what the label says about timing is about the other way, so it is not repeated here. */
const bares = new Map<string, Compound>();
function bareOf(c: Compound): Compound {
  if (!c.late && !c.restart && !c.minGapH) return c;
  if (!bares.has(c.id)) bares.set(c.id, { ...c, late: undefined, restart: undefined, minGapH: undefined, gapSource: undefined });
  return bares.get(c.id)!;
}
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** A whole name, already flattened, among the words of a longer one. */
const inside = (long: string, name: string) => { const ws = long.toLowerCase().split(/[^a-z0-9-]+/).map(flat).filter(Boolean); return ws.length > 1 && ws.some((w, i) => w === name || (w + (ws[i + 1] ?? '')) === name || (name.startsWith(w) && w.length >= 3 && /^\d*$/.test(name.slice(w.length)))); };
/** The known compounds a blend's own name gives away. A bare CJC stands for the kind without DAC, which is what blends use. */
export const partsOf = (name: string) => COMPOUNDS.filter((c) => c.id !== 'cjc-1295-dac' || /\bdac\b/i.test(name)).filter((c) => [c.name, ...c.aka].some((n) => inside(name, flat(n))) || (c.id === 'cjc-1295' && /\bcjc\b/i.test(name) && !/\bdac\b/i.test(name) && name.trim().split(/[^a-z0-9-]+/i).length > 1));
export function findCompounds(q: string): Compound[] {
  const t = q.toLowerCase().replace(/[^a-z0-9]/g, '');
  // a name in another alphabet is not one of these, and not all of them either
  if (!t) return q.trim() ? [] : COMPOUNDS;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const score = (c: Compound) => {
    const names = [c.name, ...c.aka].map(norm);
    // "cjc ipamorelin" is two of these in one vial: both are found
    const parts = names.some((n) => inside(q, n)) || partsOf(q).includes(c);
    return names.some((n) => n.startsWith(t)) ? 0 : names.some((n) => n.includes(t)) || parts ? 1 : 2;
  };
  return COMPOUNDS.map((c) => [score(c), c] as const).filter(([s]) => s < 2).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
}
export const SPORT_WORD: Record<Sport, string> = { prohibited: 'Prohibited in tested sport', monitored: 'Monitored, not prohibited', unapproved: 'Treat as prohibited', unlisted: 'Not named: check first' };
export const APPROVAL_WORD: Record<Approval, string> = { approved: 'Approved medicine', investigational: 'In trials, not approved', unapproved: 'Not approved' };
