// Timeline: done events by year, a Pending lane (upcoming / awaiting outcome) and a Horizon lane.
// Horizon items are anticipated, never facts: they carry no date and are kept out of every total.
import { escapeHtml, sourceRef, headlineStrip, detailsToggle, isDetailed, disclosure, fmtDate } from '../ui.js';
import { opClass } from '../lib/layout.js';
import { timelineLanes } from '../lib/compare.js';

export const title = 'Timeline';

const NO_DATA = '<span class="no-data">no data</span>';

function mhzBy(e, names) {
  const ents = Object.entries(e.mhzByOperator ?? {});
  if (!ents.length) return '';
  return ents.map(([id, v]) => `<span class="tl-op ${opClass(id)}"><i class="swatch"></i>${escapeHtml(names[id] ?? id)} ${escapeHtml(String(+Number(v).toFixed(3)))} MHz</span>`).join('');
}

function item(e, names, ctx, when, tag = e.kind, detailed = false) {
  return `<li class="tl-item"><div class="tl-when">${escapeHtml(when)}</div><div class="tl-body">
    <div><span class="tag">${escapeHtml(tag)} \u00b7 ${escapeHtml(e.band)} MHz</span>${escapeHtml(e.title)} ${sourceRef(e.sources, ctx.sources)}</div>
    ${detailed && mhzBy(e, names) ? `<div class="tl-mhz">${mhzBy(e, names)}</div>` : ''}</div></li>`;
}

const list = (arr, names, ctx, when, tag, detailed) => (arr.length ? `<ul class="tl-list">${arr.map((e) => item(e, names, ctx, when(e), tag, detailed)).join('')}</ul>` : `<p>${NO_DATA}</p>`);

export function render(el, ctx) {
  const view = ctx.view;
  const detailed = isDetailed(ctx, 'timeline');
  const names = Object.fromEntries(view.operators.map((o) => [o.id, o.name.split(' ')[0]]));
  const lanes = timelineLanes(view.events, view.meta.asOf);
  const years = lanes.years.slice().reverse();
  const done = years.reduce((n, y) => n + y.events.length, 0);
  const next = lanes.upcoming[0];
  const head = headlineStrip([
    { label: 'Next event', valueHtml: next ? escapeHtml(fmtDate(next.date)) : '<span class="no-data">none scheduled</span>', note: next ? `${next.kind} \u00b7 ${next.band} MHz` : '' },
    { label: 'Done', value: String(done), note: 'events on record' },
    { label: 'Pending', value: String(lanes.upcoming.length + lanes.awaiting.length), note: `${lanes.upcoming.length} upcoming \u00b7 ${lanes.awaiting.length} awaiting outcome` },
    { label: 'Anticipated', value: String(lanes.horizon.length), note: 'not fact, not counted' },
  ]);
  const fine = `<ul>
    <li>MHz per operator is given only where the source states it; Show details lists it under each event.</li>
    <li>Awaiting outcome: the date has passed and the outcome is not public.</li>
    <li>Anticipated items are plans or expectations reported publicly. No date is shown unless the source gives one, and none of them is counted in any total.</li>
  </ul>`;
  el.innerHTML = `<section class="sheet" aria-label="Timeline">
    <div class="sheet-head"><h2>Timeline</h2><span class="sheet-no">As of ${escapeHtml(view.meta.asOf)}</span></div>
    ${head}
    <div class="view-head"><h3>Looking ahead</h3>${detailsToggle('timeline', detailed, 'tl-body')}</div>
    <div id="tl-body"><div class="tl-lanes">
      <div class="tl-lane tl-pending"><h3>Pending</h3>
        <h4>Upcoming</h4>${list(lanes.upcoming, names, ctx, (e) => e.date, undefined, detailed)}
        <h4>Awaiting outcome</h4>${list(lanes.awaiting, names, ctx, (e) => e.date, undefined, detailed)}</div>
      <div class="tl-lane tl-horizon"><h3>Horizon <small>anticipated, not fact</small></h3>
        ${lanes.horizon.length ? list(lanes.horizon, names, ctx, (e) => (/^\d/.test(e.expected ?? '') ? `Expected ${e.expected}` : 'No date given'), 'anticipated', detailed) : '<p>No anticipated items recorded</p>'}</div>
    </div>
    <h3>Done, by year</h3>
    ${years.map((y) => `<div class="tl-year"><h4>${y.year}</h4>${list(y.events, names, ctx, (e) => e.date, undefined, detailed)}</div>`).join('') || `<p>${NO_DATA}</p>`}
    </div>
    ${disclosure(fine)}
  </section>`;
}
