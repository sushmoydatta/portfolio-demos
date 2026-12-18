// Carrier planner: headline, one table per operator and band (largest-first carrier fill, NR readiness), then
// candidate CA pairs and a 5G summary. Show details adds the contiguous block, notes and sources. Follows ctx.view
// (baseline or scenario). Logic lives in lib/carrier.js; assumptions are stated once, in the fine print.
import { escapeHtml, sourceRef, headlineStrip, detailsToggle, isDetailed, disclosure, markRef, markerNote } from '../ui.js';
import { opClass } from '../lib/layout.js';
import { plannerRows, caCandidates, caName, heldLabels, fiveGSummary, carrierHeadline } from '../lib/carrier.js';

export const title = 'Carrier planner';

const state = { op: '' };
const fmt = (n) => String(+Number(n).toFixed(3));
const NOTE_LIST = [
  '900/1800/2100 may still carry 2G/3G; the fill assumes the whole holding is free.',
  'TDD frame configuration is not modelled.',
  'NR-only band: no LTE carriers.',
  'Carrier counts and widths assume the holding is contiguous; the position is not public.',
];

function fillText(f) {
  if (!f) return '<span class="soft">n/a</span>';
  if (!f.carriers.length) return `<span class="soft">none fit</span> \u00b7 spare ${fmt(f.spare)} MHz`;
  return `${f.upTo ? '<span class="soft">up to</span> ' : ''}${f.carriers.map(fmt).join(' + ')} MHz${f.spare ? ` \u00b7 spare ${fmt(f.spare)} MHz` : ''}`;
}

function headline(rows, sel, names) {
  const cell = (id) => carrierHeadline(rows.filter((r) => r.operator === id));
  const w = (x) => (x.mhz ? `${x.upTo ? 'up to ' : ''}${fmt(x.mhz)} MHz` : 'none');
  const wn = (x) => (x.mhz ? `${x.upTo ? 'up to ' : ''}${fmt(x.mhz)}` : 'none');
  if (sel.length === 1) {
    const h = carrierHeadline(rows);
    return headlineStrip([
      { label: `${names[sel[0]] ?? sel[0]}: total held`, value: fmt(h.totalMHz), unit: 'MHz', note: 'FDD per direction, TDD as is' },
      { label: 'Widest LTE carrier (MHz)', value: wn(h.lte) },
      { label: 'Widest NR carrier (MHz)', value: wn(h.nr) },
      { label: 'NR-capable bands', value: String(h.nrBands.length), note: h.nrBands.join(' ') || 'none' },
    ], 'Carrier planner headline');
  }
  return headlineStrip(sel.map((id) => {
    const h = cell(id);
    return { label: names[id] ?? id, value: fmt(h.totalMHz), unit: 'MHz held', note: `LTE ${w(h.lte)} \u00b7 NR ${w(h.nr)} \u00b7 ${h.nrBands.length} NR-capable band${h.nrBands.length === 1 ? '' : 's'}` };
  }), 'Carrier planner headline');
}

function fineprint(view) {
  return disclosure(`<ul class="method">
      <li><strong>Units.</strong> FDD figures are per direction (paired, shown as 2\u00d7N MHz: N MHz uplink plus N MHz downlink). TDD figures are the single shared block, N MHz. Carrier widths are channel bandwidths in MHz per direction. Total held adds FDD per-direction MHz and TDD MHz, as the Overview does.</li>
      <li><strong>Fill method.</strong> A largest-first fill of the band's standard carrier widths into the holding: a first-order view, not an optimised plan. "Spare" is what is left after the fill, below the smallest planned carrier. LTE carriers narrower than 5 MHz (1.4 and 3 MHz) are not planned. NR channel widths that 3GPP restricts (for example n8 25/35 MHz, downlink-only, and n40 5 MHz, carrier-aggregation or dual-connectivity only) are not used for a standalone carrier. Guard bands between carriers and at block edges are not modelled, so a real plan may fit fewer or narrower carriers.</li>
      <li><strong>Contiguity.</strong> A block is shown as contiguous only where the position is public; otherwise the holding is an upper bound, "if contiguous", and every fill (count and widest carrier) is labelled "up to", because a single wide carrier needs the whole holding to be contiguous. The largest contiguous block per row is under Show details.</li>
      <li><strong>NR channel fits</strong> means the band has an NR (n) designation and at least one standalone NR channel width fits inside the holding; the smallest such width is named. It is a statement about spectrum only.</li>
      <li><strong>Row marker \u2020.</strong> The row carries an assumption; its text is under Show details. The assumptions are: ${NOTE_LIST.map(escapeHtml).join(' ')}</li>
      <li><strong>Not modelled.</strong> TDD frame configuration, 2G/3G refarming (the fill assumes the whole holding is free), dynamic spectrum sharing, UE and network support.</li>
      <li><strong>Source.</strong> ${view.meta?.asOf ? `As of ${escapeHtml(view.meta.asOf)}` : 'Current view'}; the pilot block, unassigned and disputed spectrum are not planned.</li></ul>`);
}

function table(rows, names, ctx, detailed) {
  if (!rows.length) return '<p><span class="no-data">no data</span></p>';
  const body = rows.map((r) => `<tr${r.modelled ? ' class="is-modelled"' : ''}>
    <td><span class="reg-op ${opClass(r.operator)}"><i class="swatch"></i>${escapeHtml(names[r.operator] ?? r.operator)}</span>${r.modelled ? ' <span class="stamp-mini">modelled</span>' : ''}</td>
    <td>${escapeHtml(r.band)} MHz${r.notes.length ? markRef() : ''}<br><span class="soft">${escapeHtml(r.band3gpp)} \u00b7 ${escapeHtml(r.duplex)}</span></td>
    <td class="num">${escapeHtml(r.holdingText)}</td>
    <td>${fillText(r.lte)}</td>
    <td>${fillText(r.nr)}</td>
    <td>${r.nrFits ? `\u2713 ${escapeHtml(r.nBand)}: from ${fmt(r.nrSmallest)} MHz` : `no${r.nBand ? '' : ' (no n-band)'}`}</td>
    ${detailed ? `<td>${escapeHtml(r.largest.text)}</td><td class="notes">${r.notes.map(escapeHtml).join('<br>') || '<span class="soft">\u2014</span>'}</td><td>${sourceRef(r.sources, ctx.sources)}</td>` : ''}</tr>`).join('');
  const extra = detailed ? '<th scope="col">Largest contiguous block</th><th scope="col">Notes</th><th scope="col">Sources</th>' : '';
  return `<p class="scroll-hint">Scroll sideways to see all columns &rarr;</p>
    <div class="scroll-wrap"><div class="sheet-scroll"><table class="register carrier-table"><caption class="vh">Carrier fill per operator and band</caption><thead><tr>
      <th scope="col">Operator</th><th scope="col">Band</th><th scope="col">Holding</th><th scope="col">LTE carriers</th><th scope="col">NR carriers</th><th scope="col">NR channel fits</th>${extra}
    </tr></thead><tbody>${body}</tbody></table></div></div>`;
}

function matrix(labels, tag) {
  const ls = labels.filter((l) => l.startsWith(tag)).sort((a, b) => parseInt(a.slice(tag.length), 10) - parseInt(b.slice(tag.length), 10));
  if (ls.length < 2) return { html: '<p class="soft">Fewer than two bands held: no inter-band pairs.</p>', pairs: 0 };
  let pairs = 0;
  const head = '<tr><th scope="col"><span class="vh">band</span></th>' + ls.map((l) => `<th scope="col">${escapeHtml(l)}</th>`).join('') + '</tr>';
  const rows = ls.map((a, i) => '<tr><th scope="row">' + escapeHtml(a) + '</th>' + ls.map((b, j) => {
    if (j <= i) return '<td class="ca-blank"></td>';
    pairs += 1; const n = caName([a, b]);
    return `<td class="ca-yes" title="${escapeHtml(n)}" aria-label="${escapeHtml(n)}: both bands held">\u25cf</td>`;
  }).join('') + '</tr>').join('');
  return { html: `<table class="ca-matrix"><thead>${head}</thead><tbody>${rows}</tbody></table>`, pairs };
}

function caSection(view, ops, names) {
  const intro = '<p class="kpi-note">A mark means both bands are held: a candidate for inter-band carrier aggregation (hover for its 3GPP name, e.g. CA_1A-3A). Whether each is defined in 3GPP TS 36.101/38.101 and supported by networks and devices is not checked.</p>';
  const more = disclosure('<p>Candidates are Class A, 2- and 3-band, inter-band only. NR pairs are not listed as defined combinations.</p>', 'About these pairs');
  const per = ops.map((id) => { const labels = heldLabels(view, id); return { id, labels, lte: matrix(labels, 'B'), nr: matrix(labels, 'n') }; });
  if (ops.length > 1) {
    const rows = per.map((p) => `<li><span class="${opClass(p.id)}"><i class="swatch"></i><strong>${escapeHtml(names[p.id] ?? p.id)}</strong></span>: LTE (B) ${p.lte.pairs} two-band pairs \u00b7 NR (n) ${p.nr.pairs} two-band pairs</li>`).join('');
    return `<h3>Inter-band pairs held (CA candidates)</h3>${intro}
      <ul class="method">${rows}</ul>
      <p class="kpi-note">Choose one operator above to see its pair matrix and candidate list.</p>${more}`;
  }
  const p = per[0];
  const ca = caCandidates(p.labels);
  const detail = ca.lte.length ? `<details><summary>List the ${ca.lte.length} LTE 2- and 3-band candidates</summary><p class="ca-list">${ca.lte.map((c) => `<code>${escapeHtml(c)}</code>`).join(' ')}</p></details>` : '';
  return `<h3>Inter-band pairs held (CA candidates)</h3>${intro}
    <div class="ca-pair"><div><p><strong>LTE (B)</strong>: ${p.lte.pairs} two-band pair${p.lte.pairs === 1 ? '' : 's'}</p>${p.lte.html}${detail}</div>
    <div><p><strong>NR (n)</strong>: ${p.nr.pairs} two-band pair${p.nr.pairs === 1 ? '' : 's'}</p>${p.nr.html}</div></div>${more}`;
}

function fiveGSection(view, ops, names, ctx) {
  const s = fiveGSummary(view);
  const list = s.operators.filter((o) => ops.includes(o.id)).map((o) => `<li><span class="${opClass(o.id)}"><i class="swatch"></i><strong>${escapeHtml(names[o.id] ?? o.id)}</strong></span>: ${o.nrBands.length ? o.nrBands.map((b) => `<code>${escapeHtml(b)}</code>`).join(' ') : 'none'}${o.pilot35 ? '; plus the 3.5 GHz pilot (n78), not counted' : ''}</li>`).join('');
  const hz = s.horizon.map((e) => `<li>${escapeHtml(e.title)} <span class="soft">(expected: ${escapeHtml(e.expected)})</span> ${sourceRef(e.sources, ctx.sources)}</li>`).join('');
  return `<h3>NR-capable holdings (from spectrum only)</h3>
    <p class="kpi-note">Held bands where a standalone NR channel fits. Network, licence-condition and device readiness are not assessed.</p>
    <ul class="method">${list}</ul>
    <p><strong>n78 / 3.5 GHz:</strong> not assigned to any operator in the recorded data; only an experimental pilot, excluded from totals.</p>
    ${hz ? `<ul class="method">${hz}</ul>` : '<p class="kpi-note">No anticipated 3.5 GHz items recorded.</p>'}
    ${disclosure(`<p>Held bands with an NR designation where a standalone NR channel fits are refarm or DSS candidates, not a deployment claim. No claim is made about real network deployments beyond what the cited sources state.</p><p>${escapeHtml(s.n78.text)}</p>`, 'About NR-capable holdings and n78')}`;
}

export function render(el, ctx) {
  const view = ctx.view;
  const names = Object.fromEntries(view.operators.map((o) => [o.id, o.name]));
  const opIds = view.operators.map((o) => o.id).filter((id) => ['gp', 'robi', 'bl', 'tt'].includes(id));
  if (state.op && !opIds.includes(state.op)) state.op = '';
  const sel = state.op ? [state.op] : opIds;
  const isScn = !!(ctx.scenario && ctx.scenario.length);
  const detailed = isDetailed(ctx, 'carriers');
  const rows = plannerRows(view).filter((r) => sel.includes(r.operator));
  el.innerHTML = `<section class="sheet" aria-label="Carrier planner">
    <div class="sheet-head"><h2>Carrier planner</h2><span class="sheet-no">As of ${escapeHtml(view.meta.asOf)}${isScn ? ' \u00b7 scenario view' : ''}</span></div>
    <div class="reg-tools"><label>Operator<select id="cp-op"><option value="">All operators</option>${opIds.map((id) => `<option value="${escapeHtml(id)}"${id === state.op ? ' selected' : ''}>${escapeHtml(names[id] ?? id)}</option>`).join('')}</select></label>${detailsToggle('carriers', detailed, 'cp-body')}</div>
    ${headline(rows, sel, names)}
    <div id="cp-body">
    <h3>Carrier fill per operator and band</h3>
    ${table(rows, names, ctx, detailed)}
    ${rows.some((r) => r.notes.length) ? markerNote('Row carries an assumption (2G/3G, TDD frame or contiguity). Explained below; per row under Show details.') : ''}
    </div>
    ${fineprint(view)}
    ${caSection(view, sel, names)}
    ${fiveGSection(view, sel, names, ctx)}</section>`;
  el.querySelector('#cp-op').addEventListener('change', (e) => { state.op = e.target.value; render(el, ctx); });
}
