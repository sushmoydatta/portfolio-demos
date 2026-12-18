import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import {
  applyScenario, checkRules, encodeScenario, decodeScenario, deepFreeze, availableMHz,
} from '../../spectrum-map/lib/scenario.js';
import { totals } from '../../spectrum-map/lib/calc.js';

const base = structuredClone(loadData());
const snapshot = JSON.stringify(base);
deepFreeze(base);
const { rules } = base;
const fails = (ops) => checkRules(base, rules, ops);

test('applyScenario leaves baseline deep-equal and frozen', () => {
  const out = applyScenario(base, [
    { type: 'win', band: '700', operator: 'bl', mhz: 5 },
    { type: 'swap', band: '700', a: 'gp', b: 'robi', mhz: 5 },
    { type: 'renew', band: '700', operator: 'gp', pricePerMHz: 3 },
  ]);
  assert.equal(JSON.stringify(base), snapshot);
  assert.ok(Object.isFrozen(base) && Object.isFrozen(base.holdings[0]));
  assert.notEqual(out, base);
  assert.notEqual(out.holdings, base.holdings);
});

test('win takes MHz from the unassigned holding and adds a scenario holding', () => {
  const out = applyScenario(base, [{ type: 'win', band: '700', operator: 'bl', mhz: 5, position: { ul: [703, 708], dl: [758, 763] } }]);
  const t = totals(out.holdings).byBand['700'];
  assert.equal(t.unassigned, undefined);
  assert.equal(t.bl, 5);
  const h = out.holdings.find((x) => x.scenario && x.operator === 'bl');
  assert.deepEqual([h.event, h.sources, h.positionStatus], [null, [], 'public']);
  assert.ok(!out.holdings.some((x) => x.id === 'unassigned-700'));
});

test('win in a band with no unassigned adds new spectrum, not-public without a position', () => {
  const out = applyScenario(base, [{ type: 'win', band: '2300', operator: 'bl', mhz: 5 }]);
  const h = out.holdings.find((x) => x.scenario);
  assert.equal(h.positionStatus, 'not-public');
  assert.equal(h.position, null);
});

test('swap moves MHz; renew records scenarioPrice without changing MHz', () => {
  const out = applyScenario(base, [
    { type: 'swap', band: '700', a: 'gp', b: 'robi', mhz: 4 },
    { type: 'renew', band: '700', operator: 'tt', pricePerMHz: 2.5 },
  ]);
  const t = totals(out.holdings).byBand['700'];
  assert.equal(t.gp, 6);
  assert.equal(t.robi, 4);
  assert.equal(t.tt, 10);
  assert.equal(out.holdings.find((h) => h.id === 'tt-700').scenarioPrice, 2.5);
});

test('baseline passes all checks with no ops', () => {
  const r = fails([]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.failures, []);
});

test('win 15 MHz of 700 for robi fails the 10 MHz cap', () => {
  const r = fails([{ type: 'win', band: '700', operator: 'robi', mhz: 15 }]);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.rule === 'r-2026-cap-700' && f.message.includes('r-2026-cap-700')));
});

test('win beyond band width fails', () => {
  const r = fails([{ type: 'win', band: '700', operator: 'bl', mhz: 10 }]);
  assert.ok(r.failures.some((f) => f.rule === 'band-width'));
  assert.ok(r.failures.some((f) => f.rule === 'scenario-available'));
});

test('overlapping public blocks fail; touching edges are allowed', () => {
  const bad = fails([{ type: 'win', band: '700', operator: 'bl', mhz: 5, position: { ul: [728, 738], dl: [783, 793] } }]);
  assert.ok(bad.failures.some((f) => f.rule === 'overlap'));
  const ok = fails([{ type: 'win', band: '700', operator: 'bl', mhz: 5, position: { ul: [733, 738], dl: [788, 793] } }]);
  assert.ok(!ok.failures.some((f) => f.rule === 'overlap'));
});

test('available spectrum: robi wins the 8.4 MHz of 900 and the unassigned holding is removed', () => {
  const ops = [{ type: 'win', band: '900', operator: 'robi', mhz: 8.4 }];
  assert.equal(fails(ops).ok, true);
  assert.ok(!applyScenario(base, ops).holdings.some((h) => h.id === 'unassigned-900'));
});

test('a win above what is available fails with scenario-available', () => {
  const r = fails([{ type: 'win', band: '900', operator: 'robi', mhz: 9 }]);
  assert.equal(r.ok, false);
  const f = r.failures.find((x) => x.rule === 'scenario-available');
  assert.equal(f.severity, 'fail');
  assert.equal(f.message, 'not enough spectrum available in 900 MHz band: 9 MHz requested, 8.4 MHz available (8.4 MHz unassigned, 0 MHz not recorded as offered or held)');
});

test('900 block cap is a warning: blocks are [2.4, 1 x 6], 2.4 first; 5.4 MHz = 4 blocks warns, 3.4 MHz = 2 blocks does not', () => {
  const r = fails([{ type: 'win', band: '900', operator: 'robi', mhz: 5.4 }]);
  assert.equal(r.ok, true);
  assert.equal(r.warnings.length, 1);
  assert.equal(r.warnings[0].severity, 'warning');
  assert.match(r.warnings[0].message, /Robi Axiata would hold 4 blocks of extended 900; phase 1 allows 2 per bidder \(phase 2 has no limit\)/);
  assert.equal(fails([{ type: 'win', band: '900', operator: 'robi', mhz: 2.4 }]).warnings.length, 0);
  assert.equal(fails([{ type: 'win', band: '900', operator: 'robi', mhz: 3.4 }]).warnings.length, 0);
});

test('MHz cap in force on asOf: a superseded cap is ignored', () => {
  const ds = structuredClone(base);
  ds.meta.asOf = '2026-06-01';
  const rs = [
    { id: 'old', kind: 'cap', band: '700', value: 15, unit: 'MHz per operator', validFrom: '2020-01-01', validTo: '2026-01-05' },
    { id: 'mid', kind: 'cap', band: '700', value: 12, unit: 'MHz per operator', validFrom: '2026-01-06' },
    { id: 'future', kind: 'cap', band: '700', value: 5, unit: 'MHz per operator', validFrom: '2027-01-01' },
  ];
  const ops = [{ type: 'swap', band: '700', a: 'tt', b: 'gp', mhz: 3 }];
  assert.equal(checkRules(ds, rs, ops).ok, false); // gp 13 > mid 12
  assert.ok(checkRules(ds, rs, ops).failures.some((f) => f.rule === 'mid'));
  assert.ok(!checkRules(ds, rs, []).failures.some((f) => f.rule === 'old' || f.rule === 'future'));
});

test('negative, unknown band and unknown operator are failures, not exceptions', () => {
  assert.equal(fails([{ type: 'swap', band: '700', a: 'gp', b: 'robi', mhz: 99 }]).ok, false);
  assert.equal(fails([{ type: 'win', band: 'nope', operator: 'gp', mhz: 1 }]).ok, false);
  assert.equal(fails([{ type: 'win', band: '700', operator: 'zz', mhz: 1 }]).ok, false);
  assert.equal(fails([{ type: 'bogus' }, null]).ok, false);
});

test('encode/decode round-trip and malformed input returns null', () => {
  const ops = [
    { type: 'win', band: '700', operator: 'bl', mhz: 5, position: { ul: [703, 708], dl: [758, 763] } },
    { type: 'swap', band: '700', a: 'gp', b: 'robi', mhz: 4 },
    { type: 'renew', band: '700', operator: 'tt', pricePerMHz: 2.5 },
  ];
  const s = encodeScenario(ops);
  assert.match(s, /^[A-Za-z0-9_.-]+$/);
  assert.deepEqual(decodeScenario(s), ops);
  assert.deepEqual(decodeScenario(encodeScenario([])), []);
});

test('decodeScenario of a truncated string returns null', () => {
  const s = encodeScenario([{ type: 'swap', band: '700', a: 'gp', b: 'robi', mhz: 4 }]);
  assert.equal(decodeScenario(s.slice(0, s.length - 6)), null);
  assert.equal(decodeScenario(s.slice(0, 5)), null);
});

test('decodeScenario rejects garbage, wrong version, unknown ops, bad fields', () => {
  const enc = (v, ver = 'v1') => `${ver}.${Buffer.from(JSON.stringify(v)).toString('base64url')}`;
  for (const bad of [null, undefined, 5, {}, '', '!!!', 'v1.', 'v1.%%%', 'v2.W10', enc({}), enc([{ type: 'nuke' }]),
    enc([{ type: 'win', band: '700', operator: 'bl' }]), enc([{ type: 'win', band: '700', operator: 'bl', mhz: null }]),
    enc([{ type: 'swap', band: '700', a: 'gp', b: 'robi', mhz: 'x' }]), enc([null]), enc([], 'v9')]) {
    assert.equal(decodeScenario(bad), null, String(bad));
  }
});

test('I1: partial win inside the unassigned 900 block cuts it, no false overlap', () => {
  const ops = [{ type: 'win', band: '900', operator: 'robi', mhz: 3.6, position: { ul: [880, 883.6], dl: [925, 928.6] } }];
  const r = fails(ops);
  assert.ok(!r.failures.some((f) => f.rule === 'overlap'), JSON.stringify(r.failures));
  assert.equal(r.ok, true);
  const rest = applyScenario(base, ops).holdings.find((h) => h.id === 'unassigned-900');
  assert.equal(rest.mhz, 4.8);
  assert.deepEqual(rest.position.ul, [883.6, 888.4]);
  assert.equal(rest.scenario, true);
});

test('I1: win with no position, or a middle cut, nulls the unassigned position', () => {
  const a = applyScenario(base, [{ type: 'win', band: '900', operator: 'robi', mhz: 3.6 }]);
  const ra = a.holdings.find((h) => h.id === 'unassigned-900');
  assert.deepEqual([ra.position, ra.positionStatus, ra.scenario], [null, 'not-public', true]);
  const b = applyScenario(base, [{ type: 'win', band: '900', operator: 'robi', mhz: 2, position: { ul: [883, 885], dl: [928, 930] } }]);
  assert.equal(b.holdings.find((h) => h.id === 'unassigned-900').position, null);
});

test('I2: unknown band width gives null availability and does not fail a win', () => {
  const ds = { meta: {}, operators: [], events: [], bands: [{ id: 'x', duplex: 'FDD', ul: null, tdd: null }],
    holdings: [{ id: 'u', operator: 'unassigned', band: 'x', mhz: 5, position: null, positionStatus: 'not-public' }] };
  assert.equal(availableMHz(ds.holdings, ds.bands[0]), null);
  assert.equal(checkRules(ds, [], [{ type: 'win', band: 'x', operator: 'gp', mhz: 50 }]).ok, true);
});

test('M4: a partly used block counts as a block (3.5 MHz = 2.4 + 1 + part of a third = 3 blocks, warns)', () => {
  const r = fails([{ type: 'win', band: '900', operator: 'robi', mhz: 3.5 }]);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0].message, /3 blocks/);
  assert.equal(fails([{ type: 'win', band: '900', operator: 'robi', mhz: 2.5 }]).warnings.length, 0);
});

test('M5: oversize share strings and op lists decode to null', () => {
  const enc = (v) => `v1.${Buffer.from(JSON.stringify(v)).toString('base64url')}`;
  const op = { type: 'renew', band: '7', operator: 'a', pricePerMHz: 1 };
  assert.equal(decodeScenario(enc(Array(201).fill(op))), null);
  assert.equal(decodeScenario(`v1.${'A'.repeat(8000)}`), null);
  assert.deepEqual(decodeScenario(enc(Array(5).fill(op))).length, 5);
});
