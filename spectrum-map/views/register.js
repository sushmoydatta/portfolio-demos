// Register: every record as a searchable, sortable table with confidence and sources; exports the rows on screen.
// Holdings come from ctx.view, so scenario rows show through (labelled "modelled"). Logic lives in lib/register.js.
import { escapeHtml, fmtMHz, sourceRef, headlineStrip, detailsToggle, isDetailed, disclosure, markRef } from '../ui.js';
import { opClass } from '../lib/layout.js';
import {
  CONFIDENCE, holdingRows, queryFor, eventRows, ruleRows, discrepancyRows, query, toCsv, toJson, exportName,
  DETAIL_KEYS, visibleColumns, HOLDING_COLUMNS, EVENT_COLUMNS, RULE_COLUMNS, DISCREPANCY_COLUMNS,
} from '../lib/register.js';

export const title = 'Register';

const TYPES = [
  { id: 'holdings', label: 'Holdings', columns: HOLDING_COLUMNS },
  { id: 'events', label: 'Events', columns: EVENT_COLUMNS },
  { id: 'rules', label: 'Rules', columns: RULE_COLUMNS },
  { id: 'discrepancies', label: 'Discrepancies', columns: DISCREPANCY_COLUMNS },
];
const NO_DATA = '<span class="no-data">no data</span>';
const state = { type: 'holdings', q: '', operator: '', band: '', confidence: '', sort: '', dir: 'asc' };

function allRows(type, ctx) {
  const v = ctx.view;
  if (type === 'holdings') return holdingRows(v);
  if (type === 'events') return eventRows(v);
  if (type === 'rules') return ruleRows(ctx.data.rules);
  return discrepancyRows(ctx.data.discrepancies);
}

function cell(col, r, ctx, detailed) {
  const v = r[col.key];
  if (col.key === 'sources') return (v ?? []).length ? sourceRef(v, ctx.sources) : (r.scenario ? '<span class="soft">modelled, none</span>' : NO_DATA);
  if (col.key === 'mhz' && typeof v === 'number') return escapeHtml(fmtMHz(v));
  if (col.key === 'mhz' && r.mhz === null) return NO_DATA;
  if (col.key === 'operatorName') return `<span class="reg-op ${opClass(r.operatorId)}"><i class="swatch"></i>${escapeHtml(v)}</span>${!detailed && r.note ? markRef() : ''}`;
  if (col.key === 'confidence') return v ? `<span class="conf" tabindex="0" role="note" data-tip="${escapeHtml(CONFIDENCE[v] ?? '')}" aria-label="${escapeHtml(CONFIDENCE[v] ?? v)}" title="${escapeHtml(CONFIDENCE[v] ?? '')}">${escapeHtml(v)}</span>` : NO_DATA;
  if (col.key === 'scenario') return v ? 'yes' : 'no';
  if (col.key === 'position' && v === 'not public') return '<span class="soft">not public</span>';
  if (col.key === 'status') return r.status === 'modelled' ? '<span class="stamp-mini">modelled</span>' : escapeHtml(v);
  if (v === null || v === undefined || v === '') return NO_DATA;
  return escapeHtml(Array.isArray(v) ? v.join('; ') : String(v));
}

export function render(el, ctx) {
  const view = ctx.view;
  const isScn = !!(ctx.scenario && ctx.scenario.length);
  const opt = (list, cur, all) => `<option value="">${all}</option>${list.map(([v, l]) => `<option value="${escapeHtml(v)}"${v === cur ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}`;
  const detailed = isDetailed(ctx, 'register');
  const shownCols = (t) => visibleColumns(t.id, t.columns, detailed);
  const hold = holdingRows(view);
  const nAB = hold.filter((r) => r.confidence === 'A' || r.confidence === 'B').length;
  const nDer = hold.filter((r) => r.derived).length;
  const head = headlineStrip([
    { label: 'Records', value: String(hold.length + eventRows(view).length + ruleRows(ctx.data.rules).length + discrepancyRows(ctx.data.discrepancies).length), note: `${hold.length} holdings \u00b7 ${eventRows(view).length} events \u00b7 ${ruleRows(ctx.data.rules).length} rules \u00b7 ${discrepancyRows(ctx.data.discrepancies).length} discrepancies` },
    { label: 'Holdings, confidence A/B', value: String(nAB), note: `of ${hold.length} holdings` },
    { label: 'Holdings, derived', value: String(nDer), note: 'worked out, not stated by a source' },
  ]);
  const fine = `<ul>
    <li>Confidence: ${Object.values(CONFIDENCE).map(escapeHtml).join('; ')}. Hover or focus a letter in the table for its meaning.</li>
    <li>Exports contain exactly the rows shown, from the ${isScn ? 'scenario' : 'baseline'} view, and every column of the record type, including those behind Show details.</li>
    <li>\u2020 marks a holding that has a note; Show details adds the Note column.</li>
    <li>Operator, band and confidence filters apply to Holdings only; search applies to every record type.</li>
  </ul>`;
  const tabs = TYPES.map((t) => `<button type="button" role="tab" data-type="${t.id}" aria-selected="${t.id === state.type}">${t.label}</button>`).join('');
  el.innerHTML = `<section class="sheet" aria-label="Register">
    <div class="sheet-head"><h2>Register</h2><span class="sheet-no">As of ${escapeHtml(view.meta.asOf)}${isScn ? ' · scenario view' : ''}</span></div>
    ${head}
    <div class="tabs" role="tablist" aria-label="Record type">${tabs}</div>
    <div class="reg-tools">
      <label>Search<input type="search" id="reg-q" value="${escapeHtml(state.q)}" placeholder="operator, band, note..."></label>
      <span id="reg-filters"></span>
      <button type="button" class="btn" id="reg-csv">Export CSV</button><button type="button" class="btn" id="reg-json">Export JSON</button><span class="kpi-note">Export includes all columns</span>
    </div>
    <div class="view-head"><p class="kpi-note" id="reg-count" role="status" style="margin:0"></p><span id="reg-toggle"></span></div>
    <p class="scroll-hint">Scroll sideways to see all columns &rarr;</p>
    <div class="scroll-wrap"><div class="sheet-scroll"><table class="register" id="reg-table"></table></div></div>
    ${disclosure(fine)}</section>`;

  const $ = (s) => el.querySelector(s);
  const drawFilters = () => {
    const box = $('#reg-filters');
    if (state.type !== 'holdings') { box.innerHTML = ''; return; }
    const ops = [...view.operators.map((o) => [o.id, o.name]), ['unassigned', 'Unassigned'], ['disputed', 'Disputed']];
    box.innerHTML = `<label>Operator<select id="f-op">${opt(ops, state.operator, 'All')}</select></label>
      <label>Band<select id="f-band">${opt(view.bands.map((b) => [b.id, `${b.id} MHz`]), state.band, 'All')}</select></label>
      <label>Confidence<select id="f-conf">${opt(['A', 'B', 'C', 'D'].map((c) => [c, c]), state.confidence, 'All')}</select></label>`;
  };
  const current = () => {
    const t = TYPES.find((x) => x.id === state.type);
    const rows = queryFor(state.type, allRows(state.type, ctx), state);
    return { t, rows };
  };
  const draw = () => {
    const { t, rows } = current();
    const total = allRows(state.type, ctx).length;
    $('#reg-count').textContent = `${rows.length} of ${total} ${t.label.toLowerCase()} shown`;
    const cols = shownCols(t);
    $('#reg-toggle').innerHTML = DETAIL_KEYS[t.id].length ? detailsToggle('register', detailed, 'reg-table') : '';
    const head = cols.map((c) => {
      const key = c.key === 'sources' || c.key === 'scenario' ? null : c.key;
      const sorted = key && state.sort === key;
      const label = escapeHtml(c.label);
      return `<th scope="col" class="${c.num ? 'num' : ''}"${key ? ` aria-sort="${sorted ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"` : ''}>${key ? `<button type="button" class="sort" data-sort="${key}">${label}<span aria-hidden="true">${sorted ? (state.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span></button>` : label}</th>`;
    }).join('');
    const body = rows.length ? rows.map((r) => `<tr class="${r.status === 'modelled' ? 'is-modelled' : ''}">${cols.map((c) => `<td class="${c.num ? 'num' : ''}">${cell(c, r, ctx, detailed)}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${cols.length}">No rows match.</td></tr>`;
    $('#reg-table').innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;
  };
  const download = (ext) => {
    const { t, rows } = current();
    const body = ext === 'csv' ? toCsv(rows, t.columns) : toJson(rows);
    const url = URL.createObjectURL(new Blob([body], { type: ext === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = exportName(t.id, view.meta.asOf, isScn, ext);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  el.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-type]');
    if (tab) { state.type = tab.dataset.type; state.sort = ''; state.dir = 'asc'; el.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-selected', String(b === tab))); drawFilters(); draw(); return; }
    const s = e.target.closest('[data-sort]');
    if (s) { const k = s.dataset.sort; if (state.sort === k) state.dir = state.dir === 'asc' ? 'desc' : 'asc'; else { state.sort = k; state.dir = 'asc'; } draw(); el.querySelector(`[data-sort="${k}"]`)?.focus(); return; }
    if (e.target.closest('#reg-csv')) download('csv');
    else if (e.target.closest('#reg-json')) download('json');
  });
  el.addEventListener('input', (e) => { if (e.target.id === 'reg-q') { state.q = e.target.value; draw(); } });
  el.addEventListener('change', (e) => {
    const m = { 'f-op': 'operator', 'f-band': 'band', 'f-conf': 'confidence' }[e.target.id];
    if (m) { state[m] = e.target.value; draw(); }
  });
  drawFilters(); draw();
}
