// Operator comparison: totals with coverage/capacity split, MHz per million subscribers; Show details adds the
// Spectrum -> results panel. Spectrum figures come from lib/compare.js (-> layout.js -> calc.js) and respect
// the active scenario; outcomes are the published results as recorded. No ranking, no combined score.
import { escapeHtml, sourceRef, headlineStrip, disclosure, fmtPerM } from '../ui.js';
import { opClass } from '../lib/layout.js';
import { comparisonFigures, outcomeGroups } from '../lib/compare.js';

export const title = 'Operator comparison';

const NO_DATA = '<span class="no-data">no data</span>';
const fmt = (n, d = 1) => escapeHtml(String(+n.toFixed(d)));

/** One SVG: per operator, a headline label "Name · total MHz", then a bar split into sub-1 GHz coverage (solid) and capacity (lighter). Text is ink only; nothing needs sideways scrolling. */
function totalsChart(f) {
  const W = 360; const rowH = 58;
  const ops = f.operators;
  const max = Math.max(1, ...ops.map((o) => o.totalMHz ?? 0));
  const k = W / max;
  const rows = ops.map((o, i) => {
    const y = i * rowH;
    const name = escapeHtml(o.name.split(' ')[0]);
    if (o.totalMHz === null) return `<text x="0" y="${y + 13}" class="tot">${name} \u00b7 no data</text>`;
    const cw = (o.coverage ?? 0) * k; const pw = (o.capacity ?? 0) * k;
    const seg = (x, w, nameL, v, op) => (w > 0 ? `<g><title>${escapeHtml(`${o.name}: ${nameL} ${+v.toFixed(3)} MHz`)}</title><rect x="${x}" y="${y + 20}" width="${Math.max(0.5, w - 1)}" height="12" style="fill:var(--c);opacity:${op}"/></g>` : '');
    const parts = [];
    if ((o.coverage ?? 0) > 0) parts.push(`Coverage <1 GHz ${+o.coverage.toFixed(3)} MHz`);
    if ((o.capacity ?? 0) > 0) parts.push(`Capacity ${+o.capacity.toFixed(3)} MHz`);
    return `<g class="${opClass(o.id)}"><text x="0" y="${y + 13}" class="tot">${name} \u00b7 ${fmt(o.totalMHz)} MHz</text>${seg(0, cw, 'Coverage', o.coverage ?? 0, 1)}${seg(cw, pw, 'Capacity', o.capacity ?? 0, 0.5)}<text x="0" y="${y + 50}">${escapeHtml(parts.join(' \u00b7 '))}</text></g>`;
  }).join('');
  return `<svg class="chart-svg cmp-svg" viewBox="0 0 ${W} ${ops.length * rowH}" role="img" aria-label="Total MHz per operator, split into coverage (below 1 GHz) and capacity">${rows}</svg>`;
}

function perMillionChart(f) {
  const ops = f.operators;
  const max = Math.max(0, ...ops.map((o) => o.perMillion ?? 0));
  return `<div class="hbars" role="list">${ops.map((o) => {
    const bar = o.perMillion === null ? '' : `<span class="hb-bar" style="width:${(o.perMillion / max * 100).toFixed(1)}%"></span>`;
    return `<div class="hb ${opClass(o.id)}" role="listitem"><span class="hb-name">${escapeHtml(o.name.split(' ')[0])}</span><span class="hb-track">${bar}</span><span class="hb-val">${o.perMillion === null ? NO_DATA : `${fmtPerM(o.perMillion)} MHz/M`}</span></div>`;
  }).join('')}</div>`;
}

function perMillionCard(f) {
  return `<div class="cmp-card"><h3>Spectrum held per million subscribers</h3><p class="kpi-note">MHz per M subscribers, ${f.month ? escapeHtml(f.month) : 'no data'}</p>${perMillionChart(f)}</div>`;
}

function resultsPanel(view, ctx, groups) {
  const nm = Object.fromEntries(view.operators.map((o) => [o.id, o.name.split(' ')[0]]));
  const cards = groups.map((g) => `<figure class="res-card" aria-label="${escapeHtml(`${g.title}, ${g.caption}`)}">
      <figcaption><strong>${escapeHtml(g.title)}</strong><span class="dir">${escapeHtml(g.publisher)} \u00b7 ${escapeHtml(g.periodLabel ?? g.period)} \u00b7 ${escapeHtml(g.unit)} \u00b7 ${escapeHtml(g.direction)} ${sourceRef(g.sources, ctx.sources)}</span></figcaption>
      <div class="hbars" role="list">${g.rows.map((r) => `<div class="hb ${opClass(r.operator)}" role="listitem"><span class="hb-name">${escapeHtml(nm[r.operator] ?? r.operator)}</span><span class="hb-track">${r.widthFrac === null ? '' : `<span class="hb-bar" style="width:${(r.widthFrac * 100).toFixed(1)}%"></span>`}</span><span class="hb-val">${r.value === null ? NO_DATA : escapeHtml(r.label)}</span></div>`).join('')}</div></figure>`).join('');
  return `<h3>Spectrum &rarr; delivered results</h3>
    <p class="kpi-note">Spectrum is one input; results also depend on sites, backhaul and load.</p>
    <div class="res-grid">${cards || `<p>${NO_DATA}</p>`}</div>`;
}

export function render(el, ctx) {
  const view = ctx.view;
  const f = comparisonFigures(view);
  const withTotal = f.operators.filter((o) => o.totalMHz !== null);
  const big = withTotal.length ? withTotal.reduce((a, o) => (o.totalMHz > a.totalMHz ? o : a)) : null;
  const withPm = f.operators.filter((o) => o.perMillion !== null);
  const topPm = withPm.length ? withPm.reduce((a, o) => (o.perMillion > a.perMillion ? o : a)) : null;
  const first = (o) => o.name.split(' ')[0];
  const groups = outcomeGroups(ctx.data.outcomes ?? []);
  const pubs = [...new Set(groups.map((g) => g.publisher))];
  const head = headlineStrip([
    { label: 'Largest holding', valueHtml: big ? fmt(big.totalMHz) : NO_DATA, unit: big ? 'MHz' : '', note: big ? first(big) : '' },
    { label: 'Highest MHz per M subscribers', valueHtml: topPm ? fmtPerM(topPm.perMillion) : NO_DATA, unit: topPm ? 'MHz/M' : '', note: topPm ? `${first(topPm)} \u00b7 not a quality score` : '' },
    { label: 'Delivered-result measures', value: String(groups.length), note: pubs.join(', ') },
  ]);
  const methods = groups.map((g) => `<li>${escapeHtml(g.title)} (${escapeHtml(g.publisher)}, ${escapeHtml(g.periodLabel ?? g.period)}): ${escapeHtml(g.method)}</li>`).join('');
  const fine = `<ul>
    <li>Total MHz = held MHz including any active scenario; the Teletalk 3.5 GHz pilot is not counted. Coverage = bands below 1 GHz (solid); capacity = higher bands (lighter).</li>
    <li>MHz per M subs = held MHz (scenario-aware, pilot excluded) divided by subscribers. Subscriber month used: ${f.month ? escapeHtml(f.month) : 'no data'}${f.monthsDiffer ? ' (latest month; operators differ)' : ' (same month for all operators)'}. It is spectrum available per subscriber \u2014 not a quality score; more is neither better nor worse on its own.</li>
    <li>Published results are recorded as reported, each with its publisher and period. They sit side by side, not a causal claim; no ranking or combined score is made. Methods:<ul>${methods}</ul></li>
  </ul>`;
  el.innerHTML = `<section class="sheet" aria-label="Operator comparison">
    <div class="sheet-head"><h2>Operator comparison</h2><span class="sheet-no">As of ${escapeHtml(view.meta.asOf)}</span></div>
    ${head}
    <h3>Spectrum held by operator</h3>
    <div class="cmp-main"><div class="cmp-card"><h3>Total MHz</h3>${totalsChart(f)}</div>${perMillionCard(f)}</div>
    ${resultsPanel(view, ctx, groups)}
    ${disclosure(fine)}</section>`;
}
