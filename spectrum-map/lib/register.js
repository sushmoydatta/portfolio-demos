// Register logic: build rows from the (possibly scenario) view, search, filter, sort, and export. No DOM.

export const CONFIDENCE = {
  A: 'A: regulator or operator filing',
  B: 'B: two or more agreeing reports',
  C: 'C: single or wiki-derived report',
  D: 'D: derived remainder',
};
const PILOT = 'pilot — outside totals';
const rng = (r) => `${r[0]}–${r[1]}`;

/** "723–733 / 778–788 MHz" for public positions, "not public" otherwise. */
export function positionText(h) {
  const p = h.position;
  if (h.positionStatus !== 'public' || !p) return 'not public';
  const parts = [p.ul && rng(p.ul), p.dl && rng(p.dl), p.tdd && rng(p.tdd)].filter(Boolean);
  return parts.length ? `${parts.join(' / ')} MHz` : 'not public';
}

const holderName = (view, id) => (id === 'unassigned' ? 'Unassigned' : id === 'disputed' ? 'Disputed' : view.operators.find((o) => o.id === id)?.name ?? id);

export function holdingRows(view) {
  return view.holdings.map((h) => ({
    id: h.id, operatorId: h.operator, operatorName: holderName(view, h.operator), band: h.band,
    mhz: typeof h.mhz === 'number' ? h.mhz : null, position: positionText(h), confidence: h.confidence ?? null,
    status: h.scenario ? 'modelled' : h.note === 'pilot' ? PILOT : 'sourced',
    derived: !!h.derived, note: h.note === 'pilot' ? '' : (h.note ?? ''), sources: [...(h.sources ?? [])], scenario: !!h.scenario,
  }));
}

/** Columns that sit behind "Show details" in the table. Exports never use this: they always carry every column. */
export const DETAIL_KEYS = { holdings: ['note', 'scenario'], events: ['mhz'], rules: ['validFrom', 'validTo'], discrepancies: [] };
export function visibleColumns(type, columns, detailed) {
  const hide = DETAIL_KEYS[type] ?? [];
  return detailed ? columns : columns.filter((c) => !hide.includes(c.key));
}

export const HOLDING_COLUMNS = [
  { key: 'operatorName', label: 'operator' }, { key: 'band', label: 'band' }, { key: 'mhz', label: 'mhz', num: true },
  { key: 'position', label: 'position' }, { key: 'confidence', label: 'confidence' }, { key: 'status', label: 'status' },
  { key: 'note', label: 'note' }, { key: 'sources', label: 'sources' }, { key: 'scenario', label: 'scenario' },
];

const names = (view) => Object.fromEntries(view.operators.map((o) => [o.id, o.name]));
export function eventRows(view) {
  const n = names(view);
  return view.events.map((e) => ({
    id: e.id, date: e.date ?? e.expected ?? '', kind: e.kind, status: e.status, band: e.band ?? '', title: e.title,
    mhz: Object.entries(e.mhzByOperator ?? {}).map(([k, v]) => `${n[k] ?? k} ${v}`).join('; '), sources: [...(e.sources ?? [])], scenario: false,
  }));
}
export const EVENT_COLUMNS = [
  { key: 'date', label: 'date' }, { key: 'kind', label: 'kind' }, { key: 'status', label: 'status' }, { key: 'band', label: 'band' },
  { key: 'title', label: 'title' }, { key: 'mhz', label: 'mhz by operator' }, { key: 'sources', label: 'sources' },
];
export function ruleRows(rules) {
  return rules.map((r) => ({
    id: r.id, kind: r.kind, band: r.band, value: r.value, unit: r.unit, validFrom: r.validFrom ?? '', validTo: r.validTo ?? '', sources: [...(r.sources ?? [])],
  }));
}
export const RULE_COLUMNS = [
  { key: 'kind', label: 'kind' }, { key: 'band', label: 'band' }, { key: 'value', label: 'value', num: true }, { key: 'unit', label: 'unit' },
  { key: 'validFrom', label: 'valid from' }, { key: 'validTo', label: 'valid to' }, { key: 'sources', label: 'sources' },
];
export function discrepancyRows(list) {
  return list.map((x) => ({
    id: x.id, topic: x.topic, sideA: x.sideA.claim, sideB: x.sideB.claim, treatment: x.treatment,
    sources: [...new Set([...x.sideA.sources, ...x.sideB.sources])],
  }));
}
export const DISCREPANCY_COLUMNS = [
  { key: 'topic', label: 'topic' }, { key: 'sideA', label: 'side A' }, { key: 'sideB', label: 'side B' },
  { key: 'treatment', label: 'treatment' }, { key: 'sources', label: 'sources' },
];

export const text = (r) => Object.entries(r).filter(([k]) => k !== 'operatorId' && k !== 'scenario').map(([, v]) => (Array.isArray(v) ? v.join(' ') : v ?? '')).join(' ').toLowerCase();

export function searchRows(rows, q) {
  const t = String(q ?? '').trim().toLowerCase();
  return t ? rows.filter((r) => text(r).includes(t)) : rows;
}

export function filterRows(rows, f = {}) {
  return rows.filter((r) => (!f.operator || r.operatorId === f.operator) && (!f.band || r.band === f.band) && (!f.confidence || r.confidence === f.confidence));
}

/** Stable sort; null/missing values go last in either direction. */
export function sortRows(rows, key, dir = 'asc') {
  if (!key) return rows;
  const s = dir === 'desc' ? -1 : 1;
  const cmp = (a, b) => {
    const x = Array.isArray(a) ? a.join('; ') : a; const y = Array.isArray(b) ? b.join('; ') : b;
    if (x === null || x === undefined || x === '') return (y === null || y === undefined || y === '') ? 0 : 1;
    if (y === null || y === undefined || y === '') return -1;
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true })) * s;
  };
  return rows.map((r, i) => [r, i]).sort((p, q) => cmp(p[0][key], q[0][key]) || p[1] - q[1]).map((p) => p[0]);
}

export function query(rows, { q = '', operator = '', band = '', confidence = '', sort = '', dir = 'asc' } = {}) {
  return sortRows(searchRows(filterRows(rows, { operator, band, confidence }), q), sort, dir);
}

/** query() for a record type: operator/band/confidence filters exist only on Holdings, so they never trim other tabs. */
export function queryFor(type, rows, state = {}) {
  return type === 'holdings' ? query(rows, state) : query(rows, { q: state.q, sort: state.sort, dir: state.dir });
}

/** One CSV cell: RFC 4180 quoting; text starting with = + - @ tab or CR is prefixed with ' (formula guard). Numbers and plain numeric strings are left alone. */
export function csvCell(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = Array.isArray(v) ? v.join('; ') : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows, columns) {
  const head = columns.map((c) => csvCell(c.label)).join(',');
  return [head, ...rows.map((r) => columns.map((c) => csvCell(r[c.key])).join(','))].join('\r\n') + '\r\n';
}

export function toJson(rows) { return JSON.stringify(rows, null, 2); }

export function exportName(type, asOf, scenario, ext) {
  return `spectrum-${type}-${asOf}${scenario ? '-scenario' : ''}.${ext}`;
}
