import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import { applyScenario } from '../../spectrum-map/lib/scenario.js';
import { axisOf, makeScale, planBand, packAmounts, overviewFigures, nextPending, labelTier, placeAmounts, splitPending, ABBR } from '../../spectrum-map/lib/layout.js';

const data = structuredClone(loadData());
const baseline = { meta: data.meta, bands: data.bands, operators: data.operators, holdings: data.holdings, events: data.events };
const band = (id) => data.bands.find((b) => b.id === id);

test('x-scale maps band edges to the drawing edges and is linear', () => {
  const [lo, hi] = axisOf(band('900'));
  assert.deepEqual([lo, hi], [880, 915]);
  const x = makeScale([lo, hi], 100, 800);
  assert.equal(x(880), 100);
  assert.equal(x(915), 800);
  assert.equal(x(897.5), 450);
  const [tlo, thi] = axisOf(band('3500'));
  assert.deepEqual([tlo, thi], [3300, 3800]);
});

test('not-public holdings are never given a frequency position', () => {
  for (const b of data.bands) {
    const plan = planBand(baseline.holdings, b);
    for (const p of plan.positioned) assert.equal(p.h.positionStatus, 'public');
    for (const h of plan.amountOnly) {
      assert.notEqual(h.positionStatus, 'public');
      assert.ok(!plan.positioned.some((p) => p.h.id === h.id));
    }
    const packed = packAmounts(plan.amountOnly, 1000);
    for (const p of packed) assert.ok(!('freq' in p) && !('ul' in p) && !('dl' in p));
  }
  // the public tt-700 block is drawn at its frequency; gp-700 is amount only
  const p700 = planBand(baseline.holdings, band('700'));
  assert.deepEqual(p700.positioned.find((p) => p.h.id === 'tt-700').ul, [723, 733]);
  assert.ok(p700.amountOnly.some((h) => h.id === 'gp-700'));
});

test('packAmounts sizes blocks in MHz and never exceeds the span', () => {
  const packed = packAmounts([{ id: 'a', mhz: 10 }, { id: 'b', mhz: 5 }], 30);
  assert.deepEqual(packed.map((p) => [p.offset, p.width]), [[0, 10], [10, 5]]);
  const squeezed = packAmounts([{ id: 'a', mhz: 40 }, { id: 'b', mhz: 20 }], 30);
  assert.ok(squeezed[1].offset + squeezed[1].width <= 30 + 1e-9);
});

test('the Teletalk 3.5 GHz pilot is flagged and kept out of the totals', () => {
  const plan = planBand(baseline.holdings, band('3500'));
  assert.ok(plan.amountOnly.some((h) => h.note === 'pilot'));
  const f = overviewFigures(baseline);
  assert.equal(f.totalMHz, 406.6);
});

test('overview KPIs at baseline', () => {
  const f = overviewFigures(baseline);
  assert.equal(f.totalMHz, 406.6);
  assert.ok(f.unassignedMHz > 0 && f.disputedMHz > 0);
  assert.equal(f.subs.month, '2026-10');
  assert.ok(Math.abs(f.subs.millions - (87.22 + 59.43 + 38.34 + 6.96)) < 1e-9);
  assert.equal(f.operators.length, 4);
  for (const o of f.operators) assert.ok(o.totalMHz > 0 && o.subs.millions > 0);
});

test('missing subscribers read as null, not 0', () => {
  const noSubs = { ...baseline, operators: baseline.operators.map((o) => (o.id === 'tt' ? { ...o, subscribers: [] } : o)) };
  const f = overviewFigures(noSubs);
  assert.equal(f.operators.find((o) => o.id === 'tt').subs, null);
  assert.equal(f.operators.find((o) => o.id === 'tt').perMillion, null);
  assert.equal(f.subs.operatorsCounted, 3);
});

test('scenario: robi wins 3.6 MHz of 900 changes the 900 row and the KPIs', () => {
  const view = applyScenario(baseline, [{ type: 'win', band: '900', operator: 'robi', mhz: 3.6 }]);
  const before = planBand(baseline.holdings, band('900'));
  const after = planBand(view.holdings, band('900'));
  assert.notDeepEqual(after, before);
  const f0 = overviewFigures(baseline);
  const f1 = overviewFigures(view);
  assert.equal(f1.operators.find((o) => o.id === 'robi').totalMHz, +(f0.operators.find((o) => o.id === 'robi').totalMHz + 3.6).toFixed(3));
  assert.equal(f1.unassignedMHz, +(f0.unassignedMHz - 3.6).toFixed(3));
  assert.equal(f1.totalMHz, +(f0.totalMHz + 3.6).toFixed(3));
});

test('nextPending sorts pending events by date and skips done ones', () => {
  const n = nextPending(baseline.events, 3);
  assert.equal(n.length, 3);
  assert.ok(n.every((e) => e.status === 'pending'));
  assert.ok(n[0].date <= n[1].date && n[1].date <= n[2].date);
});

// ---- fix round 1 ----
test('labelTier falls back from full to abbreviation + MHz to abbreviation, never a bare number', () => {
  const b = { name: 'Grameenphone', abbr: ABBR.gp, mhz: 7.4 };
  assert.equal(labelTier(b, 400), 'Grameenphone 7.4 MHz');
  assert.equal(labelTier(b, 55), 'GP 7.4');
  assert.equal(labelTier(b, 25), 'GP');
  assert.equal(labelTier(b, 5), '');
  assert.deepEqual([ABBR.gp, ABBR.robi, ABBR.bl, ABBR.tt, ABBR.unassigned, ABBR.disputed], ['GP', 'Robi', 'BL', 'TT', 'Unas.', 'Disp.']);
  assert.equal(labelTier({ name: 'Unassigned', abbr: ABBR.unassigned, mhz: 5 }, 60), 'Unas. 5');
});

test('placeAmounts insets the not-public run so it does not start at the axis origin', () => {
  const placed = placeAmounts([{ id: 'a', mhz: 10 }, { id: 'b', mhz: 5 }], 15, 56, 628);
  assert.notEqual(placed[0].x, 56);
  assert.ok(placed[0].x > 56);
  const last = placed.at(-1);
  assert.ok(last.x + last.w <= 628);
  assert.ok(placed[1].x >= placed[0].x + placed[0].w - 1e-9);
});

const withSubs = (map) => ({ ...baseline, operators: baseline.operators.map((o) => ({ ...o, subscribers: map[o.id] ?? [] })) });
test('subscriber KPI uses the latest month all operators share and names it', () => {
  const f = overviewFigures(baseline);
  assert.equal(f.subs.month, '2026-10');
  assert.equal(f.subs.range, null);
  const sep = (m) => ({ month: '2026-09', millions: m });
  const oct = (m) => ({ month: '2026-10', millions: m });
  const differ = overviewFigures(withSubs({ gp: [sep(1), oct(2)], robi: [sep(3)], bl: [sep(4), oct(5)], tt: [sep(6), oct(7)] }));
  assert.equal(differ.subs.month, '2026-09');
  assert.equal(differ.subs.millions, 14);
  const none = overviewFigures(withSubs({ gp: [oct(2)], robi: [sep(3)], bl: [sep(4)], tt: [sep(6)] }));
  assert.equal(none.subs.range, '2026-09 to 2026-10');
});

test('splitPending separates passed dates (awaiting outcome) from upcoming, against asOf', () => {
  const { awaiting, upcoming } = splitPending(baseline.events, data.meta.asOf);
  assert.ok(awaiting.length >= 1 && upcoming.length >= 1);
  assert.ok(awaiting.every((e) => e.status === 'pending' && e.date < data.meta.asOf));
  assert.ok(upcoming.every((e) => e.status === 'pending' && e.date >= data.meta.asOf));
  assert.deepEqual(upcoming.map((e) => e.date), upcoming.map((e) => e.date).sort());
});
