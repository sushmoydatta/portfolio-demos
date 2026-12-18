// Validates a user-imported spectrum dataset. Pure ES module; never throws on bad input.
import { checkHoldings } from './scenario.js';

const REQUIRED = ['bands', 'operators', 'holdings', 'rules', 'events', 'sources'];
const MAX_HOLDINGS = 5000;
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** True for an object with a non-empty text id. */
const hasId = (x) => isObj(x) && typeof x.id === 'string' && x.id !== '';

/** Holding ids that appear more than once. */
function duplicateIds(holdings) {
  const seen = new Set();
  const dup = new Set();
  for (const h of holdings) if (isObj(h) && typeof h.id === 'string') (seen.has(h.id) ? dup : seen).add(h.id);
  return [...dup];
}

/** Errors for one holding: band, operator, mhz and sources must be present and consistent. */
function holdingErrors(h, i, bandIds, sourceIds, opIds) {
  if (!isObj(h)) return [{ row: i, field: 'holding', message: 'This holding is not an object.' }];
  const row = typeof h.id === 'string' && h.id ? h.id : i;
  const err = (field, message) => ({ row, field, message });
  const out = [];
  if (typeof h.band !== 'string' || !bandIds.has(h.band)) out.push(err('band', `Band "${h.band}" is not one of the dataset's bands.`));
  if (typeof h.operator !== 'string' || !h.operator) out.push(err('operator', 'The holding needs an operator.'));
  else if (!opIds.has(h.operator)) out.push(err('operator', `Operator "${h.operator}" is not in the file's operators list (unassigned and disputed are reserved).`));
  if (typeof h.mhz !== 'number' || !Number.isFinite(h.mhz) || h.mhz < 0) out.push(err('mhz', 'mhz must be a finite number, zero or more.'));
  if (!Array.isArray(h.sources) || !h.sources.length) out.push(err('sources', 'Every holding needs at least one source id.'));
  else for (const s of h.sources) if (!sourceIds.has(s)) out.push(err('sources', `Source id "${s}" is not in the sources list.`));
  return out;
}

const rowOf = (x, i) => (isObj(x) && typeof x.id === 'string' && x.id ? x.id : i);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v) => typeof v === 'string' && v.trim() !== '';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const pair = (r) => Array.isArray(r) && r.length === 2 && isNum(r[0]) && isNum(r[1]) && r[0] < r[1];
const widths = (w) => Array.isArray(w) && w.every((x) => isNum(x) && x > 0);

/** Errors for one band row: everything the views and the carrier planner read must be present and well formed. */
function bandErrors(b, i) {
  if (!isObj(b) || !hasId(b)) return [];
  const row = b.id;
  const out = [];
  const add = (field, message) => out.push({ row, field, message });
  if (b.duplex !== 'FDD' && b.duplex !== 'TDD') add('duplex', 'duplex must be "FDD" or "TDD".');
  if (b.duplex === 'FDD') {
    if (!pair(b.ul)) add('ul', 'An FDD band needs ul as [low, high] in MHz, low below high.');
    if (!pair(b.dl)) add('dl', 'An FDD band needs dl as [low, high] in MHz, low below high.');
  } else if (b.duplex === 'TDD' && !pair(b.tdd)) add('tdd', 'A TDD band needs tdd as [low, high] in MHz, low below high.');
  if (typeof b.band3gpp !== 'string' || !b.band3gpp.trim()) add('band3gpp', 'band3gpp must be text such as "B3/n3".');
  if (!widths(b.lteWidths)) add('lteWidths', 'lteWidths must be a list of positive numbers (may be empty).');
  if (!widths(b.nrWidths)) add('nrWidths', 'nrWidths must be a list of positive numbers (may be empty).');
  if (b.role !== undefined && typeof b.role !== 'string') add('role', 'role must be text.');
  if (b.nrWidthsRestricted !== undefined && !widths(b.nrWidthsRestricted)) add('nrWidthsRestricted', 'nrWidthsRestricted must be a list of positive numbers.');
  return out;
}

/** Errors for the optional lists a file may carry: discrepancies, outcomes, reference and meta.changes. */
function optionalErrors(json) {
  const out = [];
  const add = (row, field, message) => out.push({ row, field, message });
  if (json.discrepancies !== undefined) {
    if (!Array.isArray(json.discrepancies)) add(null, 'discrepancies', 'discrepancies must be a list.');
    else json.discrepancies.forEach((d, i) => {
      const row = rowOf(d, i);
      if (!isObj(d)) return add(i, 'discrepancy', 'This discrepancy is not an object.');
      if (!text(d.id)) add(row, 'id', 'A discrepancy needs a text id.');
      if (!text(d.topic)) add(row, 'topic', 'A discrepancy needs a topic.');
      if (!text(d.treatment)) add(row, 'treatment', 'A discrepancy needs a treatment.');
      for (const k of ['sideA', 'sideB']) if (!(isObj(d[k]) && text(d[k].claim) && Array.isArray(d[k].sources))) add(row, k, `${k} needs a claim (text) and a sources list.`);
    });
  }
  if (json.outcomes !== undefined) {
    if (!Array.isArray(json.outcomes)) add(null, 'outcomes', 'outcomes must be a list.');
    else json.outcomes.forEach((o, i) => {
      const row = rowOf(o, i);
      if (!isObj(o)) return add(i, 'outcome', 'This outcome is not an object.');
      for (const k of ['id', 'metric', 'operator', 'unit', 'period', 'publisher']) if (!text(o[k])) add(row, k, `An outcome needs ${k} as text.`);
      if (o.value !== null && o.value !== undefined && !isNum(o.value)) add(row, 'value', 'value must be a number or empty.');
    });
  }
  if (json.reference !== undefined && !(isObj(json.reference) && Array.isArray(json.reference.itu) && Array.isArray(json.reference.generations))) add(null, 'reference', 'reference must be an object with itu and generations lists.');
  if (json.meta !== undefined) {
    if (!isObj(json.meta)) add(null, 'meta', 'meta must be an object.');
    else if (json.meta.changes !== undefined) {
      if (!Array.isArray(json.meta.changes)) add(null, 'meta.changes', 'meta.changes must be a list.');
      else json.meta.changes.forEach((c, i) => {
        if (!(isObj(c) && typeof c.date === 'string' && DATE.test(c.date) && text(c.text))) add(i, 'meta.changes', 'Each change needs a date (YYYY-MM-DD) and a text.');
      });
    }
  }
  return out;
}

/** Shape errors for operators, events, rules and source urls, so a malformed row is reported instead of crashing a view. */
function shapeErrors(json) {
  const out = [];
  const add = (row, field, message) => out.push({ row, field, message });
  json.operators.forEach((o, i) => {
    if (!isObj(o)) return add(i, 'operator', 'This operator is not an object.');
    if (!text(o.id)) add(rowOf(o, i), 'id', 'An operator needs a text id.');
    if (!text(o.name)) add(rowOf(o, i), 'name', 'An operator needs a name.');
  });
  json.events.forEach((e, i) => {
    if (!isObj(e)) return add(i, 'event', 'This event is not an object.');
    const row = rowOf(e, i);
    if (!text(e.id)) add(row, 'id', 'An event needs a text id.');
    if (!text(e.title)) add(row, 'title', 'An event needs a title.');
    if (!text(e.kind)) add(row, 'kind', 'An event needs a kind.');
    const horizon = e.status === 'horizon' && (e.date === undefined || e.date === null);
    if (!horizon && !(typeof e.date === 'string' && DATE.test(e.date))) add(row, 'date', 'An event date must read YYYY-MM-DD (only an anticipated horizon item may have none).');
  });
  json.rules.forEach((r, i) => {
    if (!isObj(r)) return add(i, 'rule', 'This rule is not an object.');
    const row = rowOf(r, i);
    if (!text(r.id)) add(row, 'id', 'A rule needs a text id.');
    if (!text(r.kind)) add(row, 'kind', 'A rule needs a kind.');
    if (!text(r.band)) add(row, 'band', 'A rule needs a band.');
  });
  json.sources.forEach((s, i) => {
    if (isObj(s) && !(typeof s.url === 'string' && /^https?:\/\//i.test(s.url))) add(rowOf(s, i), 'url', 'A source url must start with http:// or https://.');
  });
  return out;
}

/** Validate an imported dataset; returns {ok, errors:[{row, field, message}]}. */
export function validateDataset(json) {
  try {
    if (!isObj(json)) return { ok: false, errors: [{ row: null, field: 'dataset', message: 'The file must contain one JSON object.' }] };
    const errors = REQUIRED.filter((k) => !Array.isArray(json[k])).map((k) => ({ row: null, field: k, message: `Required list "${k}" is missing.` }));
    if (errors.length) return { ok: false, errors };
    if (json.holdings.length > MAX_HOLDINGS) return { ok: false, errors: [{ row: null, field: 'holdings', message: `Too many holdings: ${json.holdings.length} (the limit is ${MAX_HOLDINGS}).` }] };
    const bands = json.bands.filter(hasId);
    const bandIds = new Set(bands.map((b) => b.id));
    const sourceIds = new Set(json.sources.filter(hasId).map((s) => s.id));
    json.bands.forEach((b, i) => { if (!hasId(b)) errors.push({ row: i, field: 'band', message: 'This band is not an object with a text id.' }); });
    json.sources.forEach((s, i) => { if (!hasId(s)) errors.push({ row: i, field: 'source', message: 'This source is not an object with a text id.' }); });
    errors.push(...shapeErrors(json), ...optionalErrors(json));
    json.bands.forEach((b, i) => errors.push(...bandErrors(b, i)));
    const opIds = new Set([...json.operators.filter(hasId).map((o) => o.id), 'unassigned', 'disputed']);
    duplicateIds(json.holdings).forEach((id) => errors.push({ row: id, field: 'id', message: `Duplicate holding id "${id}".` }));
    json.holdings.forEach((h, i) => errors.push(...holdingErrors(h, i, bandIds, sourceIds, opIds)));
    const sound = json.holdings.filter((h) => isObj(h) && bandIds.has(h.band) && Number.isFinite(h.mhz) && h.mhz >= 0);
    const { failures } = checkHoldings(sound, bands, []);
    for (const f of failures) errors.push({ row: `band:${f.band}`, field: f.rule === 'overlap' ? 'position' : 'mhz', message: f.message });
    return { ok: errors.length === 0, errors };
  } catch (e) {
    return { ok: false, errors: [{ row: null, field: 'dataset', message: `The dataset could not be read: ${e.message}` }] };
  }
}
