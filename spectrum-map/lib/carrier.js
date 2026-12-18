// Carrier planner logic (pure, no DOM). Built on calc.js; every figure comes from the holdings and
// band tables of the view it is given (baseline or scenario). Two things are deliberately simple and
// are labelled so on the page: the carrier fill is largest-first, not an optimised plan, and CA
// combinations are candidates built from the bands held, not checked against 3GPP or devices.
import { contiguity, aggregation } from './calc.js';

const OPS = ['gp', 'robi', 'bl', 'tt'];
const round = (x) => Math.round(x * 1e6) / 1e6;
const fmt = (n) => String(+Number(n).toFixed(3));
/** LTE carriers narrower than this are not planned (1.4 and 3 MHz are not realistic macro layers). */
export const MIN_LTE_CARRIER = 5;

/** "2×N MHz" for FDD (N per direction), "N MHz" for TDD. */
export function holdingLabel(mhz, duplex) {
  return duplex === 'FDD' ? `2\u00d7${fmt(mhz)} MHz` : `${fmt(mhz)} MHz`;
}

/** Largest-first fill of standard carrier widths into a block of mhz. Not an optimiser. */
export function packCarriers(mhz, widths) {
  if (!Number.isFinite(mhz) || mhz <= 0) return { carriers: [], spare: 0 };
  const desc = [...(widths ?? [])].sort((a, b) => b - a);
  const carriers = [];
  let rem = round(mhz);
  for (const w of desc) {
    while (rem >= w - 1e-9) { carriers.push(w); rem = round(rem - w); }
  }
  return { carriers, spare: rem < 1e-9 ? 0 : rem };
}

const num = (l) => parseInt(l.replace(/\D/g, ''), 10);
function combos(items, k) {
  if (k === 0) return [[]];
  const out = [];
  items.forEach((it, i) => combos(items.slice(i + 1), k - 1).forEach((rest) => out.push([it, ...rest])));
  return out;
}

/** Candidate inter-band CA combinations (2- and 3-band) from labels like "B1", "n78", in 3GPP notation. */
export function caCandidates(labels) {
  const uniq = [...new Set(labels ?? [])];
  const build = (prefix, tag) => {
    const nums = uniq.filter((l) => l.startsWith(prefix) && /^\d+$/.test(l.slice(prefix.length))).map(num).sort((a, b) => a - b);
    return [2, 3].flatMap((k) => combos(nums, k).map((c) => `CA_${c.map((n) => `${tag}${n}A`).join('-')}`));
  };
  return { lte: build('B', ''), nr: build('n', 'n') };
}

/** 3GPP name of an inter-band combination of labels, e.g. ["B1","B3"] -> "CA_1A-3A", ["n1","n3"] -> "CA_n1A-n3A". */
export function caName(labels) {
  const nr = labels[0].startsWith("n");
  return `CA_${[...labels].sort((a, b) => num(a) - num(b)).map((l) => (nr ? "n" : "") + num(l) + "A").join("-")}`;
}

const MULTI_NOTE = "carrier counts and widths assume the holding is contiguous; position not public";
const LEGACY = new Set(['900', '1800', '2100']);

/** One row per operator x band held (pilot, unassigned and disputed excluded). Follows the given view. */
export function plannerRows(view) {
  const bands = view.bands;
  const rows = [];
  for (const op of OPS) {
    for (const b of bands) {
      const hs = view.holdings.filter((h) => h.operator === op && h.band === b.id && h.note !== 'pilot' && h.mhz > 0);
      if (!hs.length) continue;
      const mhz = round(hs.reduce((s, h) => s + h.mhz, 0));
      const c = contiguity(view.holdings, b)[op];
      const largest = c && c.status === 'known'
        ? { status: 'known', mhz: c.largestKnown, text: `${holdingLabel(c.largestKnown, b.duplex)}, position public` }
        : { status: 'not-public', mhz: null, text: `\u2264 ${holdingLabel(mhz, b.duplex)}, if contiguous \u2014 position not public` };
      const lteW = (b.lteWidths ?? []).filter((w) => w >= MIN_LTE_CARRIER);
      const restricted = b.nrWidthsRestricted ?? [];
      const nrW = (b.nrWidths ?? []).filter((w) => !restricted.includes(w));
      const lte = lteW.length ? packCarriers(mhz, lteW) : null;
      const nr = nrW.length ? packCarriers(mhz, nrW) : null;
      const unknown = largest.status !== 'known';
      for (const f of [lte, nr]) {
        if (!f) continue;
        f.upTo = unknown && f.carriers.length > 0; // contiguity not public: even one wide carrier is an upper bound
        f.widest = f.carriers.length ? Math.max(...f.carriers) : 0;
        f.total = round(f.carriers.reduce((a, c) => a + c, 0));
      }
      const nBand = (b.band3gpp.split('/').find((l) => l.startsWith('n')) ?? null);
      const fit = nrW.filter((w) => w <= mhz + 1e-9);
      const nrSmallest = nBand && fit.length ? Math.min(...fit) : null;
      const nrFits = nrSmallest !== null;
      const notes = [];
      if (LEGACY.has(b.id)) notes.push('900/1800/2100 may still carry 2G/3G; fill assumes the whole holding is free');
      if (b.duplex === 'TDD') notes.push('TDD frame configuration not modelled');
      if (!lte) notes.push('NR-only band: no LTE carriers');
      if (lte?.upTo || nr?.upTo) notes.push(MULTI_NOTE);
      rows.push({
        operator: op, band: b.id, band3gpp: b.band3gpp, duplex: b.duplex, mhz,
        holdingText: holdingLabel(mhz, b.duplex), largest, lte, nr, nrFits, nrSmallest, nBand, notes,
        minLteCarrier: MIN_LTE_CARRIER, minNrCarrier: nrW.length ? Math.min(...nrW) : null,
        modelled: hs.some((h) => h.scenario),
        sources: [...new Set([...hs.flatMap((h) => h.sources ?? []), ...(b.sources ?? [])])],
      });
    }
  }
  return rows;
}

/** 3GPP labels (B and n) of the bands an operator holds, for the CA candidate list. */
export function heldLabels(view, op) {
  const held = aggregation(view.holdings, view.bands, op);
  const all = view.bands.filter((b) => held.includes(b.band3gpp.split('/')[0]));
  return all.flatMap((b) => b.band3gpp.split('/'));
}

/** 5G readiness from the data only: which held bands could host NR, the 3.5 GHz position, anticipated events. */
export function fiveGSummary(view) {
  const rows = plannerRows(view);
  const operators = view.operators.filter((o) => OPS.includes(o.id)).map((o) => ({
    id: o.id,
    name: o.name,
    nrBands: rows.filter((r) => r.operator === o.id && r.nrFits).map((r) => r.nBand).sort((a, b) => num(a) - num(b)),
    pilot35: view.holdings.some((h) => h.operator === o.id && h.band === '3500' && h.note === 'pilot'),
  }));
  const horizon = (view.events ?? []).filter((e) => e.status === 'horizon' && e.band === '3500');
  return {
    operators,
    horizon,
    n78: {
      text: 'n78 (3.5 GHz) is not assigned to any operator in the recorded data: no auction is recorded, only an experimental pilot block that is excluded from totals. A regulator roadmap anticipates opening part of the band in 2027; that is not a decision.',
    },
  };
}

/** Headline figures for a set of planner rows: total held (FDD per direction + TDD, as the Overview counts), widest LTE and NR carrier, NR-capable bands. */
export function carrierHeadline(rows) {
  const rs = rows ?? [];
  const widest = (key) => {
    const w = Math.max(0, ...rs.map((r) => (r[key] ? r[key].widest : 0)));
    return { mhz: w, upTo: w > 0 && rs.some((r) => r[key] && r[key].widest === w && r[key].upTo) };
  };
  return {
    totalMHz: round(rs.reduce((s, r) => s + r.mhz, 0)),
    lte: widest('lte'),
    nr: widest('nr'),
    nrBands: [...new Set(rs.filter((r) => r.nrFits).map((r) => r.nBand))].sort((a, b) => num(a) - num(b)),
  };
}
