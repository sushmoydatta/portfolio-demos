// Overview: headline strip and one operator table; Show details adds coverage/capacity, the band snapshot, change log and pending events.
// Every figure comes from lib/layout.js, which calls lib/calc.js; the view only draws.
import { escapeHtml, fmtMHz, sourceRef, headlineStrip, detailsToggle, isDetailed, disclosure, markRef, markerNote, fmtPerM, fmtDate } from '../ui.js';
import { overviewFigures, splitPending, opClass, bandRemainders } from '../lib/layout.js';

export const title = 'Overview';

const NO_DATA = '<span class="no-data">no data</span>';
const num = (n, d = 1) => (n === null || n === undefined || Number.isNaN(n) ? NO_DATA : escapeHtml((+n.toFixed(d)).toLocaleString('en-GB', { minimumFractionDigits: 0 })));
const mhz = (n) => (n === null || n === undefined ? NO_DATA : escapeHtml(fmtMHz(n)));
const SEGS = ['gp', 'robi', 'bl', 'tt'];

function headline(f) {
  const subs = f.subs;
  return headlineStrip([
    { label: 'Held, four operators', valueHtml: num(f.totalMHz), unit: 'MHz' },
    { label: 'Subscribers', valueHtml: subs ? num(subs.millions, 2) : NO_DATA, unit: subs ? 'M' : '', note: subs ? (subs.range ?? subs.month) : 'no figure reported' },
    { label: 'Unassigned', valueHtml: num(f.unassignedMHz), unit: 'MHz', note: 'free, not yet allocated' },
    { label: 'Disputed', valueHtml: num(f.disputedMHz), unit: 'MHz', note: 'tied up in a dispute' },
  ]);
}

/** The main view: one row per operator. Details add coverage/capacity, the subscriber month and sources under each row. */
function operators(f, ctx, detailed) {
  const rows = f.operators.map((o) => {
    const cov = o.coverage ?? 0; const cap = o.capacity ?? 0;
    const refs = sourceRef([o.totalSource, o.subs?.source].filter(Boolean), ctx.sources);
    const main = `<tr class="${opClass(o.id)}"><th scope="row"><i class="swatch"></i>${escapeHtml(o.name)}</th><td class="num">${mhz(o.totalMHz)}</td><td class="num">${o.subs ? `${num(o.subs.millions, 2)} M` : NO_DATA}</td><td class="num">${o.perMillion === null ? NO_DATA : fmtPerM(o.perMillion)}</td></tr>`;
    if (!detailed) return main;
    const more = `<tr class="${opClass(o.id)} sub-row"><td colspan="4">${cov + cap > 0 ? `<div class="mixbar" role="img" aria-label="Coverage ${num(cov)} MHz, capacity ${num(cap)} MHz"><span style="flex:${cov}"></span><span style="flex:${cap}"></span></div>` : ''}<span class="sub-line">Coverage ${o.coverage === null ? NO_DATA : `${num(o.coverage)} MHz`} \u00b7 capacity ${o.capacity === null ? NO_DATA : `${num(o.capacity)} MHz`}${o.subs ? ` \u00b7 subscribers ${escapeHtml(o.subs.month)}` : ''} \u00b7 sources ${refs || NO_DATA}</span></td></tr>`;
    return main + more;
  }).join('');
  return `<table class="register ov-ops"><caption class="vh">Operators: total held, subscribers and MHz per million subscribers</caption><thead><tr><th scope="col">Operator</th><th scope="col" class="num">Total held</th><th scope="col" class="num">Subscribers</th><th scope="col" class="num">MHz per M subs</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function snapshot(f, view) {
  const rem = Object.fromEntries(bandRemainders(view).map((r) => [r.band, r]));
  const max = Math.max(1, ...view.bands.map((b) => (f.byBand[b.id] ? Object.values(f.byBand[b.id]).reduce((s, v) => s + v, 0) : 0) + (rem[b.id]?.notRecorded ?? 0)));
  const order = [...SEGS, 'unassigned', 'disputed'];
  const name = Object.fromEntries(view.operators.map((o) => [o.id, o.name.split(' ')[0]]));
  const nameOf = (id) => (id === 'unassigned' ? 'Unassigned' : id === 'disputed' ? 'Disputed' : name[id] ?? id);
  const m = (v) => String(+v.toFixed(3));
  // One labelling rule for every segment: the bar carries no text; the line under it names every segment as "Name N MHz".
  const rows = view.bands.map((b) => {
    const tot = f.byBand[b.id] ?? {};
    const norec = rem[b.id]?.notRecorded ?? 0;
    const sum = Object.values(tot).reduce((s, v) => s + v, 0);
    const pilotOnly = sum === 0 && view.holdings.some((h) => h.band === b.id && h.note === 'pilot');
    const segs = order.filter((id) => tot[id] > 0).map((id) => ({ id, label: nameOf(id), mhz: tot[id], cls: id === 'unassigned' ? 'is-unassigned' : id === 'disputed' ? 'is-disputed' : opClass(id) }));
    if (norec > 0) segs.push({ id: 'norec', label: 'Not recorded as offered or held', mhz: norec, cls: 'is-norec' });
    const track = segs.map((g) => `<span class="snap-seg ${escapeHtml(g.cls)}" style="flex:0 1 ${(g.mhz / max * 100).toFixed(2)}%" title="${escapeHtml(`${g.label} ${m(g.mhz)} MHz`)}"></span>`).join('');
    const head = `<strong class="mono">${escapeHtml(b.id)}</strong> MHz band${pilotOnly ? markRef() : ` \u00b7 held in total ${escapeHtml(m(sum))} MHz`}`;
    return `<div class="snap-row"><div class="snap-head">${head}</div>${pilotOnly ? '' : `<div class="snap-track" aria-hidden="true">${track}</div><ul class="snap-caption">${segs.map((g) => `<li>${escapeHtml(g.label)} ${escapeHtml(m(g.mhz))} MHz</li>`).join('')}</ul>`}</div>`;
  }).join('');
  const hasPilot = view.holdings.some((h) => h.note === 'pilot');
  const legend = `<div class="legend" aria-label="Legend">${SEGS.map((id) => `<span class="${opClass(id)}"><i class="swatch"></i>${escapeHtml(name[id] ?? id)}</span>`).join('')}<span><i class="swatch is-paper"></i>Unassigned</span><span><i class="swatch is-hatch"></i>Disputed</span><span><i class="swatch is-dashed"></i>Not recorded</span></div>`;
  return `<h3>Band snapshot</h3>${legend}<div class="snap">${rows}</div>${hasPilot ? markerNote('Pilot block only, outside the totals.') : ''}`;
}

function changes(view) {
  const list = [...(view.meta.changes ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  return `<div><h3>Changed since last revision</h3>${list.length
    ? `<ul class="plain-list">${list.map((c) => `<li><time>${escapeHtml(c.date)}</time>${escapeHtml(c.text)}</li>`).join('')}</ul>`
    : `<p>${NO_DATA}</p>`}</div>`;
}

function eventList(list, ctx) {
  return list.length
    ? `<ul class="plain-list">${list.map((e) => `<li><time>${escapeHtml(e.date)}</time><span class="tag">${escapeHtml(e.kind)}${e.band ? ` · ${escapeHtml(e.band)} MHz` : ''}</span>${escapeHtml(e.title)} ${sourceRef(e.sources, ctx.sources)}</li>`).join('')}</ul>`
    : `<p>${NO_DATA}</p>`;
}

function pending(view, ctx) {
  const { awaiting, upcoming } = splitPending(view.events, view.meta.asOf);
  return `<div><h3>Upcoming</h3>${eventList(upcoming.slice(0, 4), ctx)}<h3 style="margin-top:12px">Awaiting outcome</h3><p class="kpi-note">Date has passed; the outcome is not public.</p>${eventList(awaiting, ctx)}</div>`;
}

/** One line: the soonest pending event on or after the as-of date, from the data. */
function nextLine(view, ctx) {
  const next = splitPending(view.events, view.meta.asOf).upcoming[0];
  if (!next) return '';
  const [lead, rest = ''] = String(next.title).split(':');
  const amt = /^\s*([\d.]+ MHz)/.exec(rest);
  return `<p class="next-line"><strong>Next:</strong> ${escapeHtml(fmtDate(next.date))} \u2014 ${escapeHtml(lead.trim())}${amt ? ` (${escapeHtml(amt[1])})` : ''} ${sourceRef(next.sources, ctx.sources)}</p>`;
}

export function render(el, ctx) {
  const view = ctx.view;
  const f = overviewFigures(view);
  const detailed = isDetailed(ctx, 'overview');
  const subs = f.subs;
  const fine = `<ul>
    <li>Held = the four operators' holdings; the Teletalk 3.5 GHz pilot is not counted. FDD figures are per direction (paired, 2\u00d7N MHz).</li>
    <li>Subscribers: ${subs ? `${escapeHtml(subs.range ? `latest of each, ${subs.range}` : `${subs.month}, same month for all`)}, ${subs.operatorsCounted} of ${view.operators.length} operators` : 'no figure reported'}. MHz per M subs = held MHz divided by subscribers in millions.</li>
    <li>Unassigned = recorded as offered or free, not yet allocated${f.notRecordedMHz > 0 ? `. A further ${escapeHtml(String(+f.notRecordedMHz.toFixed(1)))} MHz of band width is not recorded as offered or held (see Band plan)` : ''}. Disputed = tied up in a dispute, hatched on the plan.</li>
    <li>Coverage = bands below 1 GHz; capacity = higher bands.</li>
    <li>Holdings by band: one row per band, bar lengths share one MHz scale across rows (FDD per direction); every segment is named under its bar; dashed = not recorded as offered or held.</li>
  </ul>`;
  el.innerHTML = `<section class="sheet" aria-label="Overview">
    <div class="sheet-head"><h2>Overview</h2><span class="sheet-no">As of ${escapeHtml(view.meta.asOf)} \u00b7 R${escapeHtml(view.meta.revision)}</span></div>
    ${headline(f)}${nextLine(view, ctx)}
    <div class="view-head"><h3>Operators</h3>${detailsToggle('overview', detailed, 'ov-details')}</div>
    ${operators(f, ctx, detailed)}
    <div class="ov-snap">${snapshot(f, view)}</div>
    ${detailed ? `<div id="ov-details"><div class="two-col" style="margin-top:14px">${changes(view)}${pending(view, ctx)}</div></div>` : ''}
    ${disclosure(fine)}</section>`;
}
