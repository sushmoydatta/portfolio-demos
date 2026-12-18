import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import { applyScenario } from '../../spectrum-map/lib/scenario.js';
import { comparisonFigures, outcomeGroups, valueLabel, timelineLanes } from '../../spectrum-map/lib/compare.js';

const data = structuredClone(loadData());
const baseline = { meta: data.meta, bands: data.bands, operators: data.operators, holdings: data.holdings, events: data.events };

test('comparison totals at baseline, pilot excluded, subscriber month named', () => {
  const f = comparisonFigures(baseline);
  const t = Object.fromEntries(f.operators.map((o) => [o.id, o.totalMHz]));
  assert.deepEqual(t, { gp: 137.4, robi: 124, bl: 80, tt: 65.2 });
  assert.equal(f.month, '2026-10');
  for (const o of f.operators) assert.ok(o.perMillion > 0 && Math.abs(o.coverage + o.capacity - o.totalMHz) < 1e-9);
});

test('a scenario changes the comparison totals', () => {
  const h = structuredClone(baseline.holdings);
  h.find((x) => x.id === 'gp-700').mhz += 5;
  const f = comparisonFigures({ ...baseline, holdings: h });
  assert.equal(f.operators.find((o) => o.id === 'gp').totalMHz, 142.4);
});

test('results panel: 6 outcome groups, never mixing publishers, periods or metrics', () => {
  const g = outcomeGroups(data.outcomes);
  assert.equal(g.length, 6);
  const keys = g.map((x) => `${x.metric}|${x.publisher}|${x.period}`);
  assert.equal(new Set(keys).size, 6);
  for (const grp of g) {
    const rows = data.outcomes.filter((o) => `${o.metric}|${o.publisher}|${o.period}` === `${grp.metric}|${grp.publisher}|${grp.period}`);
    assert.equal(grp.rows.length, rows.length);
    assert.ok(grp.caption.includes(grp.publisher) && grp.caption.includes(grp.periodLabel) && grp.caption.includes(grp.method));
    assert.match(grp.direction, /better/);
  }
  assert.match(g.find((x) => x.metric === 'drop_2g_pct').direction, /lower is better/);
  assert.match(g.find((x) => x.metric === 'nr_dl_mbps').direction, /higher is better/);
});

test('a null value maps to "no data", never 0', () => {
  assert.equal(valueLabel(null, 'Mbps'), 'no data');
  assert.equal(valueLabel(8.2264, 'Mbps'), '8.23 Mbps');
  const grp = outcomeGroups(data.outcomes).find((x) => x.metric === 'lte_dl_mbps' && x.publisher === 'BTRC');
  const tt = grp.rows.find((r) => r.operator === 'tt');
  assert.equal(tt.value, null);
  assert.equal(tt.label, 'no data');
  assert.equal(tt.widthFrac, null);
});

test('timeline buckets done events by year; pending and horizon are separate', () => {
  const lanes = timelineLanes(data.events, data.meta.asOf);
  const years = lanes.years.map((y) => y.year);
  assert.deepEqual(years, [...years].sort((a, b) => a - b));
  assert.equal(years[0], 2012);
  for (const y of lanes.years) for (const e of y.events) { assert.equal(e.status, 'done'); assert.equal(e.date.slice(0, 4), String(y.year)); }
  assert.equal(lanes.upcoming.some((e) => e.date === '2026-12-21'), true);
  assert.equal(lanes.awaiting.length, 3);
  const hz = data.events.filter((e) => e.status === 'horizon');
  assert.equal(lanes.horizon.length, hz.length);
  for (const e of hz) {
    assert.ok(!lanes.years.some((y) => y.events.includes(e)));
    assert.ok(!lanes.upcoming.includes(e) && !lanes.awaiting.includes(e));
  }
});

// ---- Fix round 1: rendered output ----
import * as timeline from '../../spectrum-map/views/timeline.js';
import * as compare from '../../spectrum-map/views/compare.js';
const ctx = { data, view: baseline, scenario: [], sources: data.sources };
const html = (v) => { const el = { innerHTML: '' }; v.render(el, ctx); return el.innerHTML; };

test('horizon lane never shows fact-style kind tags and the private-5G item names its two ranges', () => {
  const out = html(timeline);
  const lane = out.slice(out.indexOf('tl-horizon'), out.indexOf('Done, by year'));
  assert.match(lane, /anticipated \u00b7 3500 MHz/);
  assert.ok(!/auction|allocation|renewal/.test(lane.replace(/anticipated, not fact/g, '').replace(/<h3>.*?<\/h3>/g, '').replace(/Anticipated:[^<]*/g, '')), 'kind words leak into horizon lane');
  const hz = data.events.find((e) => e.id === 'hz-3500-private-5g');
  assert.match(hz.title, /40 MHz \(3760-3800 MHz\) for private 5G/);
  assert.match(hz.title, /50 MHz \(3310-3360 MHz\) for security agencies/);
  assert.doesNotMatch(hz.title, /upper 3\.5/);
});

test('compare: one MHz-per-million chart, direction lines are explicit, totals sit in the row labels', () => {
  const out = html(compare);
  assert.equal(out.split('Spectrum held per million subscribers').length - 1, 1);
  assert.equal((out.match(/class="hbars"/g) ?? []).length, 7);
  assert.match(out, /not a quality score; more is neither better nor worse on its own/);
  assert.match(out, /Subscriber month used: 2026-10/);
  assert.equal((out.match(/lower is better/g) ?? []).length, 2); // the direction line is the one statement; the restated bar cue was cut
  assert.match(out, /Grameenphone \u00b7 137\.4 MHz/);
  assert.match(out, /Robi \u00b7 124 MHz/);
});
