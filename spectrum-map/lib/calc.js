// Pure calculations for the spectrum map. No DOM; used by the browser views and Node tests.

const OPERATORS = ['gp', 'robi', 'bl', 'tt'];
const round = (x) => Math.round(x * 1e6) / 1e6;

/** True for the Teletalk pilot block, which sits outside reported totals. */
const isPilot = (h) => h.note === 'pilot';
/** Holdings that count toward reported figures. */
const counted = (holdings) => holdings.filter((h) => !isPilot(h));

/** Totals per operator (four operators only) and per band (includes unassigned/disputed). */
export function totals(holdings) {
  const byOperator = Object.fromEntries(OPERATORS.map((o) => [o, 0]));
  const byBand = {};
  for (const h of counted(holdings)) {
    byBand[h.band] ??= {};
    byBand[h.band][h.operator] = round((byBand[h.band][h.operator] ?? 0) + h.mhz);
    if (h.operator in byOperator) byOperator[h.operator] = round(byOperator[h.operator] + h.mhz);
  }
  return { byOperator, byBand };
}

/** MHz held per million subscribers; null when there are no subscribers. */
export function mhzPerMillionSubs(totalMHz, millions) {
  return Number.isFinite(totalMHz) && Number.isFinite(millions) && millions > 0 ? totalMHz / millions : null;
}

/** Coverage (bands with role "coverage", i.e. below 1 GHz) vs capacity MHz per operator. */
export function coverageCapacity(holdings, bands) {
  const role = Object.fromEntries(bands.map((b) => [b.id, b.role === 'coverage' ? 'coverage' : 'capacity']));
  const out = Object.fromEntries(OPERATORS.map((o) => [o, { coverage: 0, capacity: 0 }]));
  for (const h of counted(holdings)) {
    if (!out[h.operator]) continue;
    const k = role[h.band] ?? 'capacity';
    out[h.operator][k] = round(out[h.operator][k] + h.mhz);
  }
  return out;
}

/** The [lo, hi] frequency range used to compare positions (UL for FDD, the tdd range for TDD). */
function range(h) {
  const p = h.position;
  return p ? (p.ul ?? p.tdd ?? null) : null;
}

/** Largest run of touching or overlapping [lo, hi] ranges, in MHz. */
function largestMergedRun(ranges) {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  let best = 0;
  let cur = null;
  for (const [lo, hi] of sorted) {
    cur = cur && lo <= cur[1] ? [cur[0], Math.max(cur[1], hi)] : [lo, hi];
    best = Math.max(best, cur[1] - cur[0]);
  }
  return round(best);
}

/** Per operator in a band: amount, and the largest contiguous block when every position is public. */
export function contiguity(holdings, band) {
  const groups = {};
  for (const h of counted(holdings)) {
    if (h.band !== band.id) continue;
    (groups[h.operator] ??= []).push(h);
  }
  const out = {};
  for (const [op, hs] of Object.entries(groups)) {
    const amount = round(hs.reduce((s, h) => s + h.mhz, 0));
    const allPublic = hs.every((h) => h.positionStatus === 'public' && range(h));
    out[op] = allPublic
      ? { largestKnown: largestMergedRun(hs.map(range)), amount, status: 'known' }
      : { largestKnown: null, amount, status: 'not-public' };
  }
  return out;
}

/** Standard LTE and NR carrier widths of the band that fit within mhz, ascending. */
export function carrierFit(mhz, band) {
  const fit = (list) => (list ?? []).filter((w) => w <= mhz).sort((a, b) => a - b);
  return { lte: fit(band.lteWidths), nr: fit(band.nrWidths) };
}

/** Short 3GPP label for a band, e.g. "B28/n28" -> "B28", "n78" -> "n78". */
const label = (b) => b.band3gpp.split('/')[0];
const labelNumber = (b) => parseInt(label(b).replace(/\D/g, ''), 10);

/** Band labels an operator can aggregate, ordered by band number. */
export function aggregation(holdings, bands, op) {
  const held = new Set(counted(holdings).filter((h) => h.operator === op).map((h) => h.band));
  return bands.filter((b) => held.has(b.id)).sort((a, b) => labelNumber(a) - labelNumber(b)).map(label);
}

/** Total price and price per MHz per person. Units: price is in the source's currency per MHz, population is a head count, perMHzPop is price per MHz per person. Null total/perMHzPop when mhz or price is missing; null perMHzPop without a usable population. */
export function cost(mhz, pricePerMHz, population) {
  if (!Number.isFinite(mhz) || !Number.isFinite(pricePerMHz)) return { total: null, perMHzPop: null };
  const total = mhz * pricePerMHz;
  const perMHzPop = population > 0 && mhz > 0 ? total / (mhz * population) : null;
  return { total, perMHzPop };
}
