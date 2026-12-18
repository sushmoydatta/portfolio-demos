// Pure layout and figure helpers for the Overview and Band plan views. No DOM.
// Every number comes from calc.js; this file only arranges them.
import { totals, coverageCapacity, mhzPerMillionSubs } from './calc.js';

const OPS = ['gp', 'robi', 'bl', 'tt'];
const r3 = (x) => +x.toFixed(3);

const OP_CLASS = { gp: 'op-gp', robi: 'op-robi', bl: 'op-banglalink', tt: 'op-teletalk' };
/** CSS class (colour token) for an operator id; '' for unassigned and disputed. */
export const opClass = (id) => OP_CLASS[id] ?? '';

/** [lo, hi] MHz the band's row is drawn over: the uplink range (FDD) or the TDD range. */
export function axisOf(band) {
  return band.ul ?? band.tdd;
}

/** Linear map from MHz in `domain` to x in [x0, x1]. */
export function makeScale(domain, x0, x1) {
  const [lo, hi] = domain;
  return (mhz) => x0 + ((mhz - lo) / (hi - lo)) * (x1 - x0);
}

/** Split a band's holdings: public positions get a frequency, everything else is amount-only. */
export function planBand(holdings, band) {
  const positioned = [];
  const amountOnly = [];
  for (const h of holdings) {
    if (h.band !== band.id) continue;
    const p = h.position;
    if (h.positionStatus === 'public' && p && (p.ul || p.tdd)) positioned.push({ h, ul: p.ul ?? null, dl: p.dl ?? null, tdd: p.tdd ?? null });
    else amountOnly.push(h);
  }
  return { positioned, amountOnly };
}

/** Lay amount-only blocks end to end, sized in MHz (offset/width are amounts, never frequencies). Squeezed to fit `span`. */
export function packAmounts(blocks, span) {
  const sum = blocks.reduce((s, h) => s + h.mhz, 0);
  const k = sum > span ? span / sum : 1;
  let at = 0;
  return blocks.map((h) => {
    const width = h.mhz * k;
    const out = { h, offset: at, width };
    at += width;
    return out;
  });
}

/** Figures for the Overview, all from calc.js. A missing number is null, never 0. */
export function overviewFigures(view) {
  const t = totals(view.holdings);
  const cc = coverageCapacity(view.holdings, view.bands);
  const bands = Object.values(t.byBand);
  const operators = view.operators.map((o) => {
    const last = [...(o.subscribers ?? [])].sort((a, b) => a.month.localeCompare(b.month)).at(-1) ?? null;
    const totalMHz = t.byOperator[o.id] ?? null;
    return {
      id: o.id, name: o.name, totalMHz, subs: last,
      perMillion: last && totalMHz !== null ? mhzPerMillionSubs(totalMHz, last.millions) : null,
      coverage: cc[o.id]?.coverage ?? null, capacity: cc[o.id]?.capacity ?? null,
      totalSource: o.reportedTotalSource ?? null,
    };
  });
  const subs = subscriberTotal(view.operators);
  return {
    totalMHz: r3(OPS.reduce((s, id) => s + (t.byOperator[id] ?? 0), 0)),
    unassignedMHz: r3(bands.reduce((s, b) => s + (b.unassigned ?? 0), 0)),
    disputedMHz: r3(bands.reduce((s, b) => s + (b.disputed ?? 0), 0)),
    notRecordedMHz: r3(bandRemainders(view).reduce((s, x) => s + x.notRecorded, 0)),
    subs,
    operators, byBand: t.byBand,
  };
}

/** Per band: width, MHz held by the four operators, unassigned, disputed, and the rest of the band that the data does not
 *  record as offered or held (notRecorded). Pilot excluded. Width is the uplink span (FDD) or the TDD span. */
export function bandRemainders(view) {
  const t = totals(view.holdings);
  return view.bands.map((b) => {
    const span = b.duplex === 'TDD' ? b.tdd : b.ul;
    const width = Array.isArray(span) ? r3(span[1] - span[0]) : null;
    const row = t.byBand[b.id] ?? {};
    const held = r3(OPS.reduce((s, id) => s + (row[id] ?? 0), 0));
    const unassigned = row.unassigned ?? 0;
    const disputed = row.disputed ?? 0;
    const pilotOnly = held + unassigned + disputed === 0;
    return { band: b.id, width, held, unassigned, disputed, notRecorded: width === null || pilotOnly ? 0 : Math.max(0, r3(width - held - unassigned - disputed)) };
  });
}

/** The next `n` pending events, soonest first. */
export function nextPending(events, n) {
  return events.filter((e) => e.status === 'pending').sort((a, b) => a.date.localeCompare(b.date)).slice(0, n);
}

/** Subscriber total for the latest month every reporting operator shares; falls back to each operator's latest, labelled as a range. */
function subscriberTotal(operators) {
  const rep = operators.filter((o) => (o.subscribers ?? []).length);
  if (!rep.length) return null;
  const sets = rep.map((o) => new Set(o.subscribers.map((s) => s.month)));
  const common = [...sets[0]].filter((m) => sets.every((s) => s.has(m))).sort().at(-1);
  const pick = (o, m) => o.subscribers.find((s) => s.month === m).millions;
  if (common) return { millions: r3(rep.reduce((s, o) => s + pick(o, common), 0)), month: common, range: null, operatorsCounted: rep.length };
  const latest = rep.map((o) => o.subscribers.map((s) => s.month).sort().at(-1));
  const months = [...latest].sort();
  return {
    millions: r3(rep.reduce((s, o, i) => s + pick(o, latest[i]), 0)), month: months.at(-1),
    range: `${months[0]} to ${months.at(-1)}`, operatorsCounted: rep.length,
  };
}

export const ABBR = { gp: 'GP', robi: 'Robi', bl: 'BL', tt: 'TT', unassigned: 'Unas.', disputed: 'Disp.' };

/** Longest label that fits `width`: full name + MHz, abbreviation + MHz, abbreviation; otherwise ''. Never a bare number. */
export function labelTier({ name, abbr, mhz }, width, charW = 7.4, pad = 6) {
  const m = +Number(mhz).toFixed(3);
  return [`${name} ${m} MHz`, `${abbr} ${m}`, abbr].find((t) => t.length * charW + pad <= width) ?? '';
}

/** Not-public blocks laid end to end (sized by the axis scale) but inset from the axis start, so the run never reads as a frequency. */
export function placeAmounts(blocks, span, x0, x1, inset = 14) {
  const area = x1 - x0 - 2 * inset;
  const sum = blocks.reduce((s, h) => s + h.mhz, 0);
  const k = Math.min((x1 - x0) / span, area / (sum || 1));
  let x = x0 + inset;
  return blocks.map((h) => { const w = h.mhz * k; const out = { h, x, w }; x += w; return out; });
}

/** Pending events split by asOf: date passed (awaiting outcome) and future (upcoming), each oldest first. */
export function splitPending(events, asOf) {
  const p = events.filter((e) => e.status === 'pending').sort((a, b) => a.date.localeCompare(b.date));
  return { awaiting: p.filter((e) => e.date < asOf), upcoming: p.filter((e) => e.date >= asOf) };
}
