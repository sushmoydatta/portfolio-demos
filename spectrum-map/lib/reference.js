// Reference view maths: log-frequency strip and band occupancy. No DOM.
import { totals } from './calc.js';

export const RADIO_LO_HZ = 3e3;
export const RADIO_HI_HZ = 3e12;

/** x for a frequency in Hz on a log axis from 3 kHz to 3 THz mapped to [x0, x1]. */
export function logX(hz, x0, x1) {
  const a = Math.log10(RADIO_LO_HZ); const b = Math.log10(RADIO_HI_HZ);
  return x0 + ((Math.log10(hz) - a) / (b - a)) * (x1 - x0);
}

const ORDER = ['gp', 'robi', 'bl', 'tt', 'unassigned', 'disputed'];
const bandWidth = (b) => (b.duplex === 'TDD' ? b.tdd[1] - b.tdd[0] : b.ul[1] - b.ul[0]);

/** Per band: width (one direction), segments by holder (pilot excluded, scenario-aware), held MHz of the four operators. */
export function occupancy(view) {
  const t = totals(view.holdings).byBand;
  return view.bands.map((b) => {
    const tot = t[b.id] ?? {};
    const segs = ORDER.filter((id) => tot[id] > 0).map((id) => ({ id, mhz: tot[id] }));
    const held = segs.filter((s) => s.id !== 'unassigned' && s.id !== 'disputed').reduce((a, s) => a + s.mhz, 0);
    return { band: b.id, width: bandWidth(b), segs, held, pilotOnly: !segs.length && view.holdings.some((h) => h.band === b.id && h.note === 'pilot') };
  });
}

/** Frequency span of a band in Hz, from its lowest to its highest edge. */
export function bandSpanHz(b) {
  const r = [b.ul, b.dl, b.tdd].filter(Boolean);
  return [Math.min(...r.map((x) => x[0])) * 1e6, Math.max(...r.map((x) => x[1])) * 1e6];
}
