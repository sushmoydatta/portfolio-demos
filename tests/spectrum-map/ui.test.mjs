import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, fmtMHz, sourceRef, headlineStrip, detailsOn, setDetails, isDetailed, detailsToggle, disclosure, markRef, markerNote, menuStep, fmtPerM, fmtDate } from '../../spectrum-map/ui.js';
import { loadData } from './load.mjs';
import { baselineOf } from '../../spectrum-map/lib/studio.js';
import * as overviewView from '../../spectrum-map/views/overview.js';
import * as compareView from '../../spectrum-map/views/compare.js';

test('escapeHtml', () => {
  assert.equal(escapeHtml('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(escapeHtml(null), '');
});
test('fmtMHz', () => {
  assert.equal(fmtMHz(137.4), '137.4 MHz');
  assert.equal(fmtMHz(20), '20 MHz');
  assert.equal(fmtMHz(20.50), '20.5 MHz');
  for (const v of [null, undefined, NaN]) assert.equal(fmtMHz(v), 'no data');
  assert.equal(fmtMHz(0), '0 MHz');
});
test('sourceRef links known ids and flags unknown', () => {
  const sources = [{ id: 's1', url: 'https://example.org/a?x=1&y=2', publisher: 'Pub <b>', published: '2026-01-02' }];
  const h = sourceRef(['s1', 'nope'], sources);
  assert.match(h, /target="_blank" rel="noopener"/);
  assert.match(h, /href="https:\/\/example\.org\/a\?x=1&amp;y=2"/);
  assert.match(h, /title="Pub &lt;b&gt; 2026-01-02"/);
  assert.match(h, /\[source missing\]/);
  assert.ok(!h.includes('<b>'));
  assert.equal(sourceRef([], sources), '');
});

test('F1: sourceRef refuses a non-http(s) href', () => {
  const h = sourceRef(['s1'], [{ id: 's1', url: 'javascript:alert(1)', publisher: 'P', published: '2026' }]);
  assert.doesNotMatch(h, /javascript:/i);
  assert.match(h, /src-missing/);
});

// ---- declutter helpers ----
test('headlineStrip: 2-4 figures, escaped, notes optional', () => {
  const h = headlineStrip([{ label: 'A <b>', value: '1', unit: 'MHz', note: 'n & m' }, { label: 'B', valueHtml: '<span class="no-data">no data</span>' }, null]);
  assert.equal((h.match(/class="kpi"/g) ?? []).length, 2);
  assert.match(h, /A &lt;b&gt;/);
  assert.match(h, /n &amp; m/);
  assert.match(h, /role="list"/);
  assert.equal((headlineStrip(Array.from({ length: 7 }, (_, i) => ({ label: `L${i}`, value: String(i) }))).match(/class="kpi"/g) ?? []).length, 4);
});

test('details state is per sheet and a context can force it', () => {
  assert.equal(detailsOn('zz-test'), false);
  setDetails('zz-test', true);
  assert.equal(detailsOn('zz-test'), true);
  assert.equal(detailsOn('zz-other'), false);
  assert.equal(isDetailed({}, 'zz-test'), true);
  assert.equal(isDetailed({ details: false }, 'zz-test'), false);
  assert.equal(isDetailed({ details: true }, 'zz-other'), true);
  setDetails('zz-test', false);
  assert.match(detailsToggle('zz-test', false, 'x'), /aria-expanded="false"/);
  assert.match(detailsToggle('zz-test', true), /aria-expanded="true"/);
});

test('disclosure is a native details element; marker is announced and explained once', () => {
  assert.match(disclosure('<p>x</p>'), /^<details class="fineprint"><summary>How this is calculated /);
  assert.match(markRef(), /\u2020/);
  assert.match(markRef(), /see note/);
  assert.match(markerNote('a < b'), /a &lt; b/);
});

test('menuStep wraps and handles Home/End', () => {
  assert.equal(menuStep(-1, 3, 'ArrowDown'), 0);
  assert.equal(menuStep(2, 3, 'ArrowDown'), 0);
  assert.equal(menuStep(0, 3, 'ArrowUp'), 2);
  assert.equal(menuStep(1, 3, 'Home'), 0);
  assert.equal(menuStep(1, 3, 'End'), 2);
  assert.equal(menuStep(1, 3, 'a'), null);
  assert.equal(menuStep(0, 0, 'ArrowDown'), null);
});

test('Overview and Compare open on the answer; every caveat sits in one disclosure', () => {
  const data = loadData(); const view = baselineOf(data);
  const draw = (v, d) => { const el = { innerHTML: '' }; v.render(el, { view, data, sources: data.sources, details: d }); return el.innerHTML; };
  for (const [v, name] of [[overviewView, 'overview'], [compareView, 'compare']]) {
    const off = draw(v, false);
    assert.equal((off.match(/<details class="fineprint"/g) ?? []).length, 1, `${name}: one disclosure`);
    assert.match(off, /class="kpis headline"/);
  }
  const off = draw(overviewView, false); const on = draw(overviewView, true);
  assert.match(off, /data-details="overview"/);
  assert.match(off, /<h3>Band snapshot/); // holdings by band are in the main view
  assert.match(off, /<strong>Next:<\/strong> 21 Dec 2026 \u2014 Extended 900 MHz auction \(8\.4 MHz\)/);
  assert.doesNotMatch(off, /Awaiting outcome/);
  assert.match(on, /Awaiting outcome/);
  assert.match(on, /Changed since last revision/);
  assert.match(off, /pilot is not counted/);
  assert.match(off, /per direction \(paired, 2\u00d7N MHz\)/);
  assert.match(off, /not recorded as offered or held/);
  // one rounding rule: MHz per M subs has two decimals on both sheets
  const cmp = draw(compareView, false);
  for (const v of ['1.58', '2.09', '9.37']) { assert.ok(off.includes(`>${v}<`) || off.includes(`>${v} `), `overview ${v}`); assert.ok(cmp.includes(v), `compare ${v}`); }
  assert.match(cmp, /Spectrum &rarr; delivered results/);
  assert.match(cmp, /Spectrum is one input; results also depend on sites, backhaul and load\./);
  assert.match(cmp, /Coverage &lt;1 GHz 17\.4 MHz \u00b7 Capacity 120 MHz/);
  assert.equal(fmtPerM(2.1), '2.10'); assert.equal(fmtPerM(null), 'no data');
  assert.equal(fmtDate('2026-12-21'), '21 Dec 2026');
  assert.match(cmp, /Highest MHz per M subscribers/);
  assert.doesNotMatch(cmp, /Most MHz/);
});

// ---- D2: timeline, register, reference, sources ----
import * as timelineView from '../../spectrum-map/views/timeline.js';
import * as registerView from '../../spectrum-map/views/register.js';
import * as referenceView from '../../spectrum-map/views/reference.js';
import * as sourcesView from '../../spectrum-map/views/sources.js';
test('D2 sheets: headline first, fine print folded, details add the secondary content', () => {
  const data = loadData(); const view = baselineOf(data);
  const draw = (v, details) => { const el = { innerHTML: '', querySelector: () => null }; v.render(el, { data, view, scenario: [], sources: data.sources, details }); return el.innerHTML; };
  for (const v of [timelineView, referenceView, sourcesView]) {
    const h = draw(v, false);
    const hi = h.indexOf('class="kpis headline"');
    const firstBody = Math.min(...['<table', 'tl-lanes'].map((k) => (h.indexOf(k) < 0 ? Infinity : h.indexOf(k))));
    assert.ok(hi > -1 && hi < firstBody, 'headline comes before the main view');
    assert.match(h, /<details class="fineprint">/);
  }
  assert.ok(!draw(timelineView, false).includes('tl-mhz') && draw(timelineView, true).includes('tl-mhz'));
  assert.ok(!/<h3>Band occupancy/.test(draw(referenceView, false)) && /<h3>Band occupancy/.test(draw(referenceView, true)));
  assert.match(draw(referenceView, false), /<table class="register ref-gen"/);
  const src = draw(sourcesView, false);
  assert.equal((src.match(/id="src-\d+"/g) ?? []).length, 50);
});

test('register: detail columns hidden by default, shown with details, always in the export columns', async () => {
  const { DETAIL_KEYS, visibleColumns, HOLDING_COLUMNS, EVENT_COLUMNS, RULE_COLUMNS, toCsv } = await import('../../spectrum-map/lib/register.js');
  const sets = { holdings: HOLDING_COLUMNS, events: EVENT_COLUMNS, rules: RULE_COLUMNS };
  for (const [type, cols] of Object.entries(sets)) {
    const hidden = visibleColumns(type, cols, false).map((c) => c.key);
    const shown = visibleColumns(type, cols, true).map((c) => c.key);
    for (const k of DETAIL_KEYS[type]) { assert.ok(!hidden.includes(k), `${type}.${k} hidden by default`); assert.ok(shown.includes(k), `${type}.${k} shown with details`); }
    assert.equal(shown.length, cols.length);
    const head = toCsv([], cols).split('\r\n')[0];
    for (const k of DETAIL_KEYS[type]) assert.ok(head.includes(cols.find((c) => c.key === k).label), `${type}.${k} in export`);
  }
});
