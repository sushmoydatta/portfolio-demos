// Scenario engine: apply what-if operations to a dataset, check the rules, and encode scenarios for share links.
// Pure ES module: no DOM, no fetch. Used by the browser views and the Node tests.

const EPS = 1e-9;
const FIXED_OPERATORS = ['gp', 'robi', 'bl', 'tt', 'unassigned', 'disputed'];
const CAP_OPERATORS = ['gp', 'robi', 'bl', 'tt'];
const VERSION = 'v1';
const MAX_CHARS = 8000;
const MAX_OPS = 200;

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const round = (x) => Math.round(x * 1e6) / 1e6;
/** Holdings that count toward totals and checks (the pilot block does not). */
const counted = (holdings) => holdings.filter((h) => h.note !== 'pilot');

/** Freeze an object and everything inside it, and return it. */
export function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

/** Width in MHz of a band: the uplink span for FDD, the TDD span otherwise. */
function bandWidth(band) {
  const span = band.duplex === 'TDD' ? band.tdd : band.ul;
  return Array.isArray(span) && isNum(span[0]) && isNum(span[1]) ? span[1] - span[0] : null;
}

/** The position range that matters for overlap: ul for FDD, tdd for TDD. */
function rangeOf(h, band) {
  const r = h.position?.[band.duplex === 'TDD' ? 'tdd' : 'ul'];
  return Array.isArray(r) && isNum(r[0]) && isNum(r[1]) ? r : null;
}

/** Check that one operation is well formed (types and finite numbers); returns true or false. */
function validOp(op) {
  if (!isObj(op)) return false;
  const str = (...ks) => ks.every((k) => typeof op[k] === 'string' && op[k] !== '');
  if (op.type === 'win') return str('band', 'operator') && isNum(op.mhz) && op.mhz >= 0 && validPosition(op.position);
  if (op.type === 'swap') return str('band', 'a', 'b') && isNum(op.mhz) && op.mhz >= 0;
  if (op.type === 'renew') return str('band', 'operator') && isNum(op.pricePerMHz) && op.pricePerMHz >= 0;
  return false;
}

/** A position is absent, or {ul:[lo,hi], dl?:[lo,hi]}, or {tdd:[lo,hi]} with finite lo <= hi. */
function validPosition(p) {
  if (p === undefined || p === null) return true;
  if (!isObj(p)) return false;
  const pair = (r) => Array.isArray(r) && r.length === 2 && isNum(r[0]) && isNum(r[1]) && r[0] <= r[1];
  if (p.tdd !== undefined) return pair(p.tdd);
  return pair(p.ul) && (p.dl === undefined || pair(p.dl));
}

/** Take up to mhz from a list of holdings in order, removing emptied ones; returns the taken amount. */
function take(list, mhz, markScenario) {
  let left = mhz;
  for (const h of [...list]) {
    const t = Math.min(h.mhz, left);
    if (t <= 0) continue;
    h.mhz = round(h.mhz - t);
    left = round(left - t);
    if (markScenario) { h.position = null; h.positionStatus = 'not-public'; h.scenario = true; }
  }
  return round(mhz - left);
}

/** Cut a won position out of a holding's position; returns the remainder, or null if it is not one contiguous piece. */
function cutPosition(have, won) {
  if (!isObj(have) || !isObj(won)) return null;
  const out = {};
  for (const key of Object.keys(won)) {
    const [h, w] = [have[key], won[key]];
    if (!Array.isArray(h) || !(h[0] <= w[0] + EPS && w[1] <= h[1] + EPS)) return null;
    const left = w[0] - h[0] > EPS;
    const right = h[1] - w[1] > EPS;
    if (left === right) return null;
    out[key] = left ? [h[0], round(w[0])] : [round(w[1]), h[1]];
  }
  return Object.keys(out).length ? out : null;
}

/** Take a win's MHz from the unassigned holdings; the remainder keeps its position only if the cut leaves one piece. */
function takeUnassigned(list, mhz, position) {
  let left = mhz;
  for (const h of list) {
    const t = Math.min(h.mhz, left);
    if (t <= 0) continue;
    const rest = cutPosition(h.position, position);
    h.mhz = round(h.mhz - t);
    left = round(left - t);
    h.position = rest;
    h.positionStatus = rest ? 'public' : 'not-public';
    h.scenario = true;
  }
}

/** Display name for an operator id from a dataset's operators list; the id itself if unknown. */
export function nameOf(operators, id) {
  if (id === 'unassigned') return 'Unassigned';
  if (id === 'disputed') return 'Disputed';
  return (operators ?? []).find((o) => o.id === id)?.name ?? id;
}

/** Split a band's room: unassigned MHz on record, and the rest of the width that is neither held nor recorded as offered. */
export function availability(holdings, band) {
  const room = availableMHz(holdings, band);
  if (room === null) return null;
  const unassigned = round(counted(holdings).filter((h) => h.band === band.id && h.operator === 'unassigned').reduce((s, h) => s + h.mhz, 0));
  return { room, unassigned: Math.min(unassigned, room), notRecorded: Math.max(0, round(room - unassigned)) };
}

/** MHz still available in a band (width minus non-pilot MHz of the four operators and disputed); null if the width is unknown. */
export function availableMHz(holdings, band) {
  const width = bandWidth(band);
  if (!isNum(width)) return null;
  const held = counted(holdings).filter((h) => h.band === band.id && [...CAP_OPERATORS, 'disputed'].includes(h.operator));
  return round(width - held.reduce((s, h) => s + h.mhz, 0));
}

/** Run the operations on a copy of the baseline; returns the new dataset and any problems found. */
function run(baseline, ops) {
  const ds = structuredClone(baseline);
  ds.holdings = Array.isArray(ds.holdings) ? ds.holdings : [];
  const problems = [];
  const bands = new Set((ds.bands ?? []).map((b) => b.id));
  const opers = new Set([...FIXED_OPERATORS, ...(ds.operators ?? []).map((o) => o.id)]);
  let n = 0;
  let cur = -1;
  const bad = (rule, message) => problems.push({ rule, message, index: cur });
  const nm = (id) => nameOf(ds.operators, id);
  const inBand = (band, operator) => ds.holdings.filter((h) => h.band === band && h.operator === operator && h.note !== 'pilot');
  const prune = () => { ds.holdings = ds.holdings.filter((h) => h.mhz > EPS); };
  const add = (band, operator, mhz, position, kind = 'swap') => ds.holdings.push({
    id: `scn-${band}-${operator}-${++n}`, operator, band, mhz, event: null,
    position: position ?? null, positionStatus: position ? 'public' : 'not-public',
    confidence: 'C', derived: true, sources: [], scenario: true, scenarioKind: kind,
  });

  for (const [i, op] of (Array.isArray(ops) ? ops : []).entries()) {
    cur = i;
    if (!validOp(op)) { bad('scenario-op', 'A scenario step is malformed (unknown type or missing numbers), so it was skipped.'); continue; }
    const names = [op.operator, op.a, op.b].filter((x) => x !== undefined);
    if (!bands.has(op.band)) { bad('scenario-band', `Band "${op.band}" is not in the dataset, so the ${op.type} step was skipped.`); continue; }
    const unknown = names.find((x) => !opers.has(x));
    if (unknown) { bad('scenario-operator', `Operator "${unknown}" is not in the dataset, so the ${op.type} step was skipped.`); continue; }
    if (op.type === 'win') {
      const av = availability(ds.holdings, ds.bands.find((b) => b.id === op.band));
      if (av !== null && op.mhz > av.room + EPS) bad('scenario-available', `not enough spectrum available in ${op.band} MHz band: ${op.mhz} MHz requested, ${av.room} MHz available (${av.unassigned} MHz unassigned, ${av.notRecorded} MHz not recorded as offered or held)`);
      takeUnassigned(inBand(op.band, 'unassigned'), op.mhz, op.position);
      prune();
      add(op.band, op.operator, op.mhz, op.position, 'win');
    } else if (op.type === 'swap') {
      const held = round(inBand(op.band, op.a).reduce((s, h) => s + h.mhz, 0));
      if (op.mhz > held + EPS) { bad('scenario-negative', `${nm(op.a)} would go below zero in band ${op.band}: swapping ${op.mhz} MHz but it holds ${held} MHz.`); continue; }
      take(inBand(op.band, op.a), op.mhz, true);
      prune();
      add(op.band, op.b, op.mhz, null);
    } else {
      const own = inBand(op.band, op.operator);
      if (!own.length) { bad('scenario-renew', `${nm(op.operator)} holds nothing in band ${op.band}, so there is nothing to renew.`); continue; }
      for (const h of own) h.scenarioPrice = op.pricePerMHz;
    }
  }
  return { dataset: ds, problems };
}

/** Steps the engine skipped (malformed, unknown band or operator, nothing to take or renew): step index -> reason. */
export function skippedSteps(baseline, ops) {
  const out = {};
  const skip = new Set(['scenario-op', 'scenario-band', 'scenario-operator', 'scenario-negative', 'scenario-renew']);
  for (const p of run(baseline, ops).problems) if (skip.has(p.rule) && out[p.index] === undefined) out[p.index] = p.message;
  return out;
}

/** Apply scenario operations to a baseline and return a new dataset; the baseline is never changed. */
export function applyScenario(baseline, ops) {
  return run(baseline, ops).dataset;
}

/** Check cap, band-width and overlap rules over holdings; opts: {asOf, events}. Entries carry a severity. */
export function checkHoldings(holdings, bands, rules, opts = {}) {
  const failures = [];
  const warnings = [];
  for (const band of bands) {
    const rows = counted(holdings).filter((h) => h.band === band.id);
    capRules(rules, band.id, failures, warnings, rows, opts, opts.operators);
    const width = bandWidth(band);
    const sum = round(rows.reduce((s, h) => s + h.mhz, 0));
    if (width !== null && sum > width + EPS) {
      failures.push({ rule: 'band-width', severity: 'fail', band: band.id, message: `Band ${band.id} holds ${sum} MHz in total but is only ${width} MHz wide (rule band-width).` });
    }
    overlaps(rows, band, failures);
  }
  return { failures, warnings };
}

/** True when a rule is in force on a date (validFrom <= asOf, validTo absent or >= asOf). */
const inForce = (r, asOf) => !asOf || ((!r.validFrom || r.validFrom <= asOf) && (!r.validTo || r.validTo >= asOf));

/** The published block sizes in MHz, in the order they are sold (2.4 MHz block first), from the rule's blocksMHz; null if absent or malformed. */
export function blockList(rule) {
  const l = rule?.blocksMHz;
  return Array.isArray(l) && l.length && l.every((x) => isNum(x) && x > 0) ? [...l] : null;
}

/** Fewest published blocks (largest first) that cover mhz; a partly used block counts as a block. */
export function blocksNeeded(mhz, list) {
  const sorted = [...list].sort((x, y) => y - x);
  let sum = 0;
  let n = 0;
  while (n < sorted.length && sum < mhz - 1e-9) { sum += sorted[n]; n += 1; }
  return n;
}

/** Enforce the MHz cap in force (hard fail); check block caps as warnings. */
function capRules(rules, bandId, failures, warnings, rows, opts, operators) {
  const nm = (id) => nameOf(operators, id);
  const caps = (rules ?? []).filter((r) => r.kind === 'cap' && r.band === bandId && inForce(r, opts.asOf));
  const mhzCaps = caps.filter((r) => String(r.unit).startsWith('MHz'));
  if (mhzCaps.length) {
    const cap = mhzCaps.reduce((a, b) => ((b.validFrom ?? '') > (a.validFrom ?? '') ? b : a));
    for (const op of CAP_OPERATORS) {
      const sum = round(rows.filter((h) => h.operator === op).reduce((s, h) => s + h.mhz, 0));
      if (sum > cap.value + EPS) failures.push({ rule: cap.id, severity: 'fail', band: bandId, message: `${nm(op)} would hold ${sum} MHz in band ${bandId}, over the ${cap.value} MHz cap in rule ${cap.id}.` });
    }
  }
  for (const r of caps.filter((c) => String(c.unit).startsWith('blocks'))) {
    const list = blockList(r);
    if (!list) continue;
    for (const op of CAP_OPERATORS) {
      const won = rows.filter((h) => h.operator === op && h.scenarioKind === 'win').reduce((s, h) => s + h.mhz, 0);
      const n = blocksNeeded(won, list);
      if (n > r.value) warnings.push({ rule: r.id, severity: 'warning', band: bandId, message: `${nm(op)} would hold ${n} blocks of extended ${bandId}; phase 1 allows ${r.value} per bidder (phase 2 has no limit) (rule ${r.id})` });
    }
  }
}

/** Report every pair of public positions in a band that overlap (touching edges are fine). */
function overlaps(rows, band, failures) {
  const pub = rows.filter((h) => h.positionStatus === 'public' && rangeOf(h, band));
  for (let i = 0; i < pub.length; i++) {
    for (let j = i + 1; j < pub.length; j++) {
      const [a, b] = [rangeOf(pub[i], band), rangeOf(pub[j], band)];
      if (a[0] < b[1] - EPS && b[0] < a[1] - EPS) {
        failures.push({ rule: 'overlap', severity: 'fail', band: band.id, a: pub[i].id, b: pub[j].id, message: `Positions of ${pub[i].id} and ${pub[j].id} overlap in band ${band.id} (rule overlap).` });
      }
    }
  }
}

/** Apply ops to the baseline dataset and check cap, band width and overlap; never throws. */
export function checkRules(dataset, rules, ops) {
  const { dataset: ds, problems } = run(dataset, ops);
  const { failures, warnings } = checkHoldings(ds.holdings, ds.bands ?? [], rules, { asOf: dataset?.meta?.asOf, events: dataset?.events, operators: ds.operators });
  const fails = [...problems.map((p) => ({ ...p, severity: 'fail' })), ...failures];
  return { ok: fails.length === 0, failures: fails, warnings, entries: [...fails, ...warnings] };
}

/** Encode scenario ops as a URL-safe string ("v1." plus base64url of JSON). */
export function encodeScenario(ops) {
  const bytes = new TextEncoder().encode(JSON.stringify(ops));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `${VERSION}.${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

/** Decode a share string back to ops; returns null on any malformed input. */
export function decodeScenario(str) {
  try {
    const m = /^v1\.([A-Za-z0-9_-]*)$/.exec(str);
    if (!m || str.length > MAX_CHARS) return null;
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const ops = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return Array.isArray(ops) && ops.length <= MAX_OPS && ops.every(validOp) ? ops : null;
  } catch {
    return null;
  }
}
