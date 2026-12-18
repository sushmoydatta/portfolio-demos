import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import {
  totals, mhzPerMillionSubs, coverageCapacity, contiguity, carrierFit, aggregation, cost,
} from '../../spectrum-map/lib/calc.js';

const { holdings, bands } = loadData();
const band = (id) => bands.find((b) => b.id === id);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('totals: gp 137.4, tt 65.2 excludes the pilot, only four operators in byOperator', () => {
  const t = totals(holdings);
  near(t.byOperator.gp, 137.4);
  near(t.byOperator.tt, 65.2);
  assert.deepEqual(Object.keys(t.byOperator).sort(), ['bl', 'gp', 'robi', 'tt']);
  assert.ok(holdings.some((h) => h.note === 'pilot'));
  assert.equal(t.byBand['3500']?.tt, undefined); // pilot not counted anywhere
});

test('totals: unassigned and disputed appear in byBand only', () => {
  const t = totals(holdings);
  assert.ok(Object.values(t.byBand).some((b) => b.unassigned > 0));
  assert.ok(Object.values(t.byBand).some((b) => b.disputed > 0));
  assert.equal(t.byOperator.unassigned, undefined);
  assert.equal(t.byOperator.disputed, undefined);
});

test('mhzPerMillionSubs', () => {
  near(mhzPerMillionSubs(100, 50), 2);
  assert.equal(mhzPerMillionSubs(100, 0), null);
});

test('coverageCapacity: gp 17.4 / 120', () => {
  const c = coverageCapacity(holdings, bands);
  near(c.gp.coverage, 17.4);
  near(c.gp.capacity, 120);
  assert.deepEqual(Object.keys(c).sort(), ['bl', 'gp', 'robi', 'tt']);
});

test('carrierFit', () => {
  assert.deepEqual(carrierFit(15, band('1800')).lte, [1.4, 3, 5, 10, 15]);
  assert.equal(Math.max(...carrierFit(60, band('3500')).nr), 60);
  assert.deepEqual(carrierFit(1, band('1800')).lte, []);
  assert.deepEqual(carrierFit(10, { lteWidths: [], nrWidths: [] }), { lte: [], nr: [] });
});

test('contiguity: not-public holding gives status not-public', () => {
  const c = contiguity(holdings, band('700'));
  assert.equal(c.gp.status, 'not-public');
  assert.equal(c.gp.largestKnown, null);
  near(c.gp.amount, 10);
});

test('contiguity: single public holding is known (real data)', () => {
  const c = contiguity(holdings, band('700'));
  assert.equal(c.tt.status, 'known');
  near(c.tt.largestKnown, 10);
});

const fdd = (id, op, ul) => ({
  id, operator: op, band: 'x', mhz: ul[1] - ul[0], positionStatus: 'public',
  position: { ul, dl: [ul[0] + 100, ul[1] + 100] },
});
const fx = { id: 'x', duplex: 'FDD' };

test('contiguity: adjacent and overlapping blocks merge, gaps do not', () => {
  const adj = contiguity([fdd('a', 'gp', [703, 708]), fdd('b', 'gp', [708, 718])], fx);
  assert.equal(adj.gp.largestKnown, 15);
  const ovl = contiguity([fdd('a', 'gp', [703, 710]), fdd('b', 'gp', [708, 718])], fx);
  assert.equal(ovl.gp.largestKnown, 15);
  const gap = contiguity([fdd('a', 'gp', [703, 708]), fdd('b', 'gp', [710, 720])], fx);
  assert.equal(gap.gp.largestKnown, 10);
  near(gap.gp.amount, 15);
});

test('contiguity: TDD uses tdd range; mixed public/not-public is not-public', () => {
  const t = (id, r) => ({ id, operator: 'bl', band: 'y', mhz: r[1] - r[0], positionStatus: 'public', position: { tdd: r } });
  const c = contiguity([t('a', [2500, 2540]), t('b', [2540, 2560])], { id: 'y', duplex: 'TDD' });
  assert.equal(c.bl.largestKnown, 60);
  const m = contiguity([t('a', [2500, 2540]), { id: 'c', operator: 'bl', band: 'y', mhz: 5, positionStatus: 'not-public', position: null }], { id: 'y', duplex: 'TDD' });
  assert.equal(m.bl.status, 'not-public');
  assert.equal(m.bl.largestKnown, null);
  near(m.bl.amount, 45);
});

test('aggregation: gp lists B1,B3,B8,B28,B41', () => {
  const a = aggregation(holdings, bands, 'gp');
  assert.deepEqual(a, ['B1', 'B3', 'B8', 'B28', 'B41']);
  assert.equal(a.join('+'), 'B1+B3+B8+B28+B41');
});

test('cost', () => {
  const c = cost(10, 5, 1000);
  assert.equal(c.total, 50);
  near(c.perMHzPop, 50 / (10 * 1000));
  assert.equal(cost(10, 5, 0).perMHzPop, null);
  assert.equal(cost(10, 5, undefined).perMHzPop, null);
  assert.equal(cost(10, 5, 0).total, 50);
});

test('mhzPerMillionSubs: missing or invalid inputs give null', () => {
  assert.equal(mhzPerMillionSubs(null, 5), null);
  assert.equal(mhzPerMillionSubs(undefined, 5), null);
  assert.equal(mhzPerMillionSubs(NaN, 5), null);
  assert.equal(mhzPerMillionSubs(100, null), null);
  assert.equal(mhzPerMillionSubs(100, undefined), null);
  assert.equal(mhzPerMillionSubs(100, -3), null);
  near(mhzPerMillionSubs(0, 5), 0);
});

test('cost: missing mhz or price gives null total and perMHzPop', () => {
  for (const [m, p] of [[null, 5], [undefined, 5], [10, null], [10, undefined], [NaN, 5], [10, Infinity]]) {
    assert.deepEqual(cost(m, p, 1000), { total: null, perMHzPop: null });
  }
});
