// Import and export of a whole dataset as one JSON file. Pure helpers (no DOM, no storage, no network): the page
// reads the file locally and keeps the result in memory only.
import { validateDataset } from './importer.js';
import { deepFreeze } from './scenario.js';

export const MAX_BYTES = 2 * 1024 * 1024; // 2 MB, checked on the file size before it is read or parsed
const KEYS = ['meta', 'bands', 'operators', 'holdings', 'events', 'rules', 'sources', 'discrepancies', 'outcomes', 'reference'];
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const fileError = (message) => ({ ok: false, errors: [{ row: null, field: 'file', message }] });

/** Size check done before the file is read. */
export function checkSize(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return fileError('The file size could not be read.');
  if (bytes > MAX_BYTES) return fileError(`The file is too large (${Math.ceil(bytes / 1024).toLocaleString('en-US')} KB); the limit is 2 MB (2,048 KB).`);
  return { ok: true, errors: [] };
}

/** Parse the text, then validate it. Returns {ok, errors, json}; never throws. */
export function readImport(text) {
  let json;
  try { json = JSON.parse(String(text ?? '')); } catch (e) { return fileError(`The file is not valid JSON: ${e.message}`); }
  const r = validateDataset(json);
  return { ok: r.ok, errors: r.errors, json: r.ok ? json : null };
}

/** The current dataset as JSON in the import shape (all ten parts), for an operator to fill in. */
export function exportTemplate(data) {
  const out = {};
  for (const k of KEYS) if (data[k] !== undefined) out[k] = data[k];
  return `${JSON.stringify(out, null, 2)}\n`;
}

/**
 * Build the in-memory dataset from a validated file. The six required lists come from the file. Optional parts the
 * file leaves out: meta falls back to the baseline meta (as-of date, population) without its change log; discrepancies
 * and outcomes become empty; reference (general band facts) falls back to the baseline's.
 */
export function applyImport(json, baseline) {
  const meta = { ...(baseline.meta ?? {}), ...(isObj(json.meta) ? json.meta : {}) };
  meta.changes = isObj(json.meta) && Array.isArray(json.meta.changes) ? json.meta.changes : [];
  const out = {
    meta, bands: json.bands, operators: json.operators, holdings: json.holdings, events: json.events, rules: json.rules, sources: json.sources,
    discrepancies: Array.isArray(json.discrepancies) ? json.discrepancies : [],
    outcomes: Array.isArray(json.outcomes) ? json.outcomes : [],
    reference: json.reference ?? baseline.reference,
  };
  return deepFreeze(structuredClone(out));
}

const DRAWN = new Set(['gp', 'robi', 'bl', 'tt', 'unassigned', 'disputed']);
/** Notice for holdings of operators the views do not draw (they would silently drop out of totals), or null. */
export function undrawnNotice(data) {
  const hs = (data.holdings ?? []).filter((h) => !DRAWN.has(h.operator));
  if (!hs.length) return null;
  const mhz = Math.round(hs.reduce((s, h) => s + (Number(h.mhz) || 0), 0) * 1000) / 1000;
  return `${hs.length} holding${hs.length === 1 ? '' : 's'} (${mhz} MHz) belong to operators this view does not draw.`;
}
