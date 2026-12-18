import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import { applyScenario, checkRules, encodeScenario, decodeScenario, deepFreeze } from '../../spectrum-map/lib/scenario.js';
import {
  blockPlan, buildPresets, priceOps, validateOp, compareOperators, capHeadroom, makeHistory,
  safeView, restoreOffer, needsGuard, shareUrl, baselineOf,
} from '../../spectrum-map/lib/studio.js';

const data = deepFreeze(structuredClone(loadData()));
const base = baselineOf(data);
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('block plan: [2.4, 1 x 6] MHz = 8.4, tiers 2 @ 214 then 5 @ 178 (BDT crore per MHz), read from the data', () => {
  const p = blockPlan(data);
  assert.deepEqual(p.blockList, [2.4, 1, 1, 1, 1, 1, 1]);
  assert.equal(p.blocks, 7);
  assert.equal(p.capBlocks, 2);
  assert.deepEqual(p.tiers.map((t) => [t.blocks, t.price]), [[2, 214], [5, 178]]);
  near(p.blockList.reduce((a, b) => a + b, 0), 8.4);
  assert.ok(data.rules.find((r) => r.id === 'r-2026-cap-900ext').sources.includes('s-fe-2026-900ext'));
});

test('presets are per operator and carry sources', () => {
  const ps = buildPresets(data, 'robi');
  assert.deepEqual(ps.map((p) => p.id), ['ext900-2', 'ext900-4', 'b700-remaining', 'renew-proposed']);
  for (const p of ps) { assert.ok(p.sources.length > 0, p.id); assert.ok(p.ops.every((o) => o.operator === 'robi')); }
  near(ps[0].ops[0].mhz, 3.4);
  near(ps[1].ops[0].mhz, 5.4);
  assert.equal(ps[2].ops[0].mhz, 5);
  assert.equal(ps[2].ops[0].band, '700');
  assert.deepEqual(ps[3].ops.map((o) => [o.band, o.pricePerMHz]), [['900', 316], ['1800', 264], ['2100', 229]]);
});

test('ext900: 2 blocks is clean; 4 blocks is a warning, not a fail', () => {
  const ps = buildPresets(data, 'gp');
  const two = checkRules(base, data.rules, ps[0].ops);
  assert.equal(two.ok, true); assert.equal(two.warnings.length, 0);
  const four = checkRules(base, data.rules, ps[1].ops);
  assert.equal(four.ok, true);
  assert.equal(four.warnings.length, 1);
  assert.equal(four.warnings[0].severity, 'warning');
});

test('700 remaining 5 MHz: fails with the cap reason for an operator already at 10', () => {
  const gp = checkRules(base, data.rules, buildPresets(data, 'gp')[2].ops);
  assert.equal(gp.ok, false);
  assert.ok(gp.failures.some((f) => f.rule === 'r-2026-cap-700' && /cap/.test(f.message)));
  const robi = checkRules(base, data.rules, buildPresets(data, 'robi')[2].ops);
  assert.equal(robi.ok, true);
});

test('cost: 900 two blocks = 3.4 MHz = 727.6 crore; four blocks = 3.4 x 214 + 2 x 178 = 1,083.6', () => {
  const [two, four] = buildPresets(data, 'bl');
  const l2 = priceOps(data, two.ops).lines[0];
  near(l2.total, 727.6); assert.equal(l2.currency, 'BDT crore'); assert.equal(l2.termYears, null);
  const l4 = priceOps(data, four.ops).lines[0];
  near(l4.total, 1083.6);
  assert.deepEqual(l4.segments.map((s) => [s.mhz, s.price]), [[3.4, 214], [2, 178]]);
  near(l2.perMHzPop, (727.6 / 3.4 * 1e7) / data.meta.population.value, 1e-6);
});

test('cost: 700 win uses base 237 and the 15-year term; renewal uses 20 years only at the proposed price', () => {
  const l = priceOps(data, [{ type: 'win', band: '700', operator: 'robi', mhz: 5 }]).lines[0];
  assert.equal(l.price, 237); near(l.total, 1185); assert.equal(l.termYears, 15); near(l.perYear, 1185 / 15);
  const r = buildPresets(data, 'gp')[3];
  const rl = priceOps(data, r.ops).lines;
  assert.equal(rl.length, 3);
  const l900 = rl.find((x) => x.band === '900');
  near(l900.mhz, 7.4); near(l900.total, 7.4 * 316); near(l900.previous.price, 195); near(l900.previous.total, 7.4 * 195);
  assert.equal(l900.termYears, 20);
  const other = priceOps(data, [{ type: 'renew', band: '900', operator: 'gp', pricePerMHz: 300 }]).lines[0];
  assert.equal(other.termYears, null); assert.equal(other.perYear, null);
});

test('cost: no sourced price means "not set", never zero; swap is not priced; currencies never summed together', () => {
  const l = priceOps(data, [{ type: 'win', band: '2300', operator: 'gp', mhz: 5 }, { type: 'swap', band: '1800', a: 'gp', b: 'robi', mhz: 2 }]);
  assert.equal(l.lines[0].total, null);
  assert.equal(l.lines[1].priced, false);
  const mixed = priceOps(data, [{ type: 'win', band: '700', operator: 'robi', mhz: 1 }, { type: 'win', band: '1800', operator: 'robi', mhz: 1, pricePerMHz: 5 }]);
  assert.ok(Object.keys(mixed.sums).length >= 1);
  for (const [cur, v] of Object.entries(mixed.sums)) assert.ok(Number.isFinite(v), cur);
  // a hand-edited non-numeric price is ignored, not turned into NaN
  const w = priceOps(data, [{ type: 'win', band: '700', operator: 'robi', mhz: 5, pricePerMHz: 'x' }]).lines[0];
  assert.equal(w.price, 237);
});

test('cost: later 900 wins continue the MHz already taken (the first 3.4 MHz overall carry the higher price)', () => {
  const ops = [{ type: 'win', band: '900', operator: 'gp', mhz: 2.4 }, { type: 'win', band: '900', operator: 'robi', mhz: 2.4 }];
  const { lines } = priceOps(data, ops);
  assert.equal(lines[0].price, 214);
  near(lines[1].total, 1 * 214 + 1.4 * 178);
});

test('validateOp: field messages and a built op', () => {
  assert.equal(validateOp({ type: 'win', band: '700', operator: 'gp', mhz: '' }, data).ok, false);
  assert.equal(validateOp({ type: 'win', band: '700', operator: 'gp', mhz: '-1' }, data).ok, false);
  assert.equal(validateOp({ type: 'win', band: '99', operator: 'gp', mhz: '5' }, data).ok, false);
  assert.equal(validateOp({ type: 'win', band: '700', operator: 'unassigned', mhz: '5' }, data).ok, false);
  assert.equal(validateOp({ type: 'swap', band: '1800', a: 'gp', b: 'gp', mhz: '2' }, data).ok, false);
  assert.equal(validateOp({ type: 'renew', band: '900', operator: 'gp', price: '' }, data).ok, false);
  const ok = validateOp({ type: 'win', band: '700', operator: 'robi', mhz: '5', price: '' }, data);
  assert.equal(ok.ok, true); assert.deepEqual(ok.op, { type: 'win', band: '700', operator: 'robi', mhz: 5 });
  const withPrice = validateOp({ type: 'win', band: '700', operator: 'robi', mhz: '5', price: '200' }, data);
  assert.equal(withPrice.op.pricePerMHz, 200);
  const over = validateOp({ type: 'win', band: '700', operator: 'robi', mhz: '9' }, data);
  assert.equal(over.ok, true); assert.ok(over.hints.some((h) => /available/.test(h)));
  const sw = validateOp({ type: 'swap', band: '1800', a: 'gp', b: 'robi', mhz: '2' }, data);
  assert.deepEqual(sw.op, { type: 'swap', band: '1800', a: 'gp', b: 'robi', mhz: 2 });
});

test('cap headroom uses the cap in force on asOf', () => {
  const h = capHeadroom(base, data.rules, data.meta.asOf, 'gp');
  assert.equal(h.length, 1);
  assert.deepEqual([h[0].band, h[0].cap, h[0].held, h[0].headroom], ['700', 10, 10, 0]);
  const r = capHeadroom(base, data.rules, data.meta.asOf, 'robi');
  assert.equal(r[0].headroom, 10);
  assert.deepEqual(capHeadroom(base, data.rules, '2025-01-01', 'gp'), []); // cap not yet in force
});

test('compareOperators: totals, contiguity, headroom and planner-fill change after a win', () => {
  const ops = [{ type: 'win', band: '700', operator: 'robi', mhz: 5 }];
  const after = applyScenario(base, ops);
  const c = compareOperators(data, base, after);
  const robi = c.find((x) => x.id === 'robi');
  near(robi.total.after - robi.total.before, 5);
  const b700 = robi.bands.find((b) => b.band === '700');
  assert.deepEqual([b700.before, b700.after], [0, 5]);
  assert.equal(robi.caps[0].headroomBefore, 10); assert.equal(robi.caps[0].headroomAfter, 5);
  assert.ok(robi.carriers.lteAfter >= robi.carriers.lteBefore);
  assert.equal(robi.contiguity['700'].after.status, 'not-public');
  assert.deepEqual(c.map((x) => x.id), ['gp', 'robi', 'bl', 'tt']);
  const gp = c.find((x) => x.id === 'gp');
  assert.equal(gp.total.before, gp.total.after);
  assert.equal(data.holdings.length, loadData().holdings.length); // baseline not mutated
});

test('history: push, undo, reset', () => {
  const h = makeHistory([]);
  assert.equal(h.canUndo(), false);
  h.push([{ a: 1 }]); h.push([{ a: 1 }, { a: 2 }]);
  assert.equal(h.canUndo(), true);
  assert.deepEqual(h.previous(), [{ a: 1 }]);
  assert.deepEqual(h.undo(), [{ a: 1 }]);
  assert.deepEqual(h.undo(), []);
  assert.equal(h.undo(), null);
  h.reset([{ z: 1 }]); assert.equal(h.canUndo(), false); assert.deepEqual(h.current(), [{ z: 1 }]);
});

test('safeView: a scenario that fails to apply gives the baseline and a flag', () => {
  const boom = () => { throw new Error('boom'); };
  const r = safeView(base, [{ type: 'win', band: '700', operator: 'robi', mhz: 5 }], boom);
  assert.equal(r.failed, true); assert.equal(r.view, base); assert.deepEqual(r.ops, []);
  const ok = safeView(base, [{ type: 'win', band: '700', operator: 'robi', mhz: 5 }]);
  assert.equal(ok.failed, false); assert.notEqual(ok.view, base); assert.equal(ok.ops.length, 1);
  assert.equal(safeView(base, []).view, base);
});

test('restore offer: only with no s= and a saved, readable, non-empty scenario', () => {
  const ops = [{ type: 'win', band: '700', operator: 'robi', mhz: 5 }];
  const enc = encodeScenario(ops);
  assert.deepEqual(restoreOffer(null, enc), ops);
  assert.equal(restoreOffer(enc, enc), null);
  assert.equal(restoreOffer(null, null), null);
  assert.equal(restoreOffer(null, ''), null);
  assert.equal(restoreOffer(null, encodeScenario([])), null);
  assert.equal(restoreOffer(null, 'v1.garbage!'), null);
});

test('unsaved-changes guard only when storage failed and there are ops', () => {
  assert.equal(needsGuard({ saved: false }, [{ type: 'win' }]), true);
  assert.equal(needsGuard({ saved: false }, []), false);
  assert.equal(needsGuard({ saved: true }, [{ type: 'win' }]), false);
  assert.equal(needsGuard(null, [{ type: 'win' }]), false);
});

test('share link round-trips; truncated links are rejected; a well-formed hand edit is just another scenario', () => {
  const ops = [{ type: 'win', band: '700', operator: 'robi', mhz: 5 }];
  const url = shareUrl('https://example.org/spectrum-map/', 'scenarios', ops);
  assert.equal(url, `https://example.org/spectrum-map/#/scenarios?s=${encodeScenario(ops)}`);
  const s = encodeScenario(ops);
  for (const n of [3, 10, s.length - 1, s.length - 5]) assert.equal(decodeScenario(s.slice(0, n)), null, `cut at ${n}`);
  assert.equal(decodeScenario(s.replace('.', '.!')), null);
  const edited = encodeScenario([{ type: 'win', band: '700', operator: 'robi', mhz: 50 }]); // Task 4 ruling: accepted, then checked
  const d = decodeScenario(edited);
  assert.ok(d);
  assert.equal(checkRules(base, data.rules, d).ok, false);
});

test('price field unit follows the regulator quote for the band', async () => {
  const { priceUnit } = await import('../../spectrum-map/lib/studio.js');
  assert.equal(priceUnit(data, 'win', '700'), 'BDT crore');
  assert.equal(priceUnit(data, 'win', '1800'), 'USD million');
  assert.equal(priceUnit(data, 'renew', '1800'), 'BDT crore');
  assert.equal(priceUnit(data, 'win', '2300'), 'BDT crore');
});

test('strNum-style parsing: only plain decimals are accepted in the form', () => {
  for (const bad of ['0x10', '1e2', 'Infinity', '-Infinity', 'NaN', '1,5', '+5', ' ', '5 5', '.', '--1']) {
    assert.equal(validateOp({ type: 'win', band: '700', operator: 'gp', mhz: bad }, data).ok, false, bad);
  }
  for (const good of ['5', '5.5', '.5', ' 2.4 ']) assert.equal(validateOp({ type: 'win', band: '700', operator: 'gp', mhz: good }, data).ok, true, good);
  assert.equal(validateOp({ type: 'win', band: '700', operator: 'gp', mhz: '5', price: '1e2' }, data).ok, false);
});

test('priceOps flags steps the engine skips, with the reason', () => {
  const ops = [{ type: 'win', band: 'zz', operator: 'gp', mhz: 5 }, { type: 'win', band: '700', operator: 'nobody', mhz: 5 }, { type: 'renew', band: '1800', operator: 'unassigned', pricePerMHz: 1 }, { type: 'swap', band: '1800', a: 'gp', b: 'robi', mhz: 500 }];
  const { lines } = priceOps(data, ops);
  assert.equal(lines.length, 4);
  assert.match(lines[0].skipped, /band/i); assert.match(lines[1].skipped, /operator/i);
  assert.equal(lines[0].total, null); assert.equal(lines[1].total, null);
  assert.match(lines[3].skipped, /below zero/);
  assert.equal(priceOps(data, [{ type: 'win', band: '700', operator: 'robi', mhz: 5 }]).lines[0].skipped, null);
});

test('default prices for 1800/2100 are labelled as 2021 base prices with their age', () => {
  const l = priceOps(data, [{ type: 'win', band: '1800', operator: 'robi', mhz: 1 }]).lines[0];
  assert.equal(l.currency, 'USD million'); assert.match(l.basis, /2021/); assert.match(l.basis, /latest public base price/);
});

test('saved-scenario guard: replace only needs confirming when a different saved scenario exists', async () => {
  const { needsReplaceConfirm } = await import('../../spectrum-map/lib/studio.js');
  const a = encodeScenario([{ type: 'win', band: '700', operator: 'robi', mhz: 5 }]);
  const b = encodeScenario([{ type: 'win', band: '700', operator: 'bl', mhz: 5 }]);
  const none = encodeScenario([]);
  assert.equal(needsReplaceConfirm(none, b), true);
  assert.equal(needsReplaceConfirm(null, null), false);
  assert.equal(needsReplaceConfirm(a, a), false);
  assert.equal(needsReplaceConfirm(a, b), true);
  assert.equal(needsReplaceConfirm(a, 'v1.garbage!'), false);
  assert.equal(needsReplaceConfirm(a, none), false);
});

test('R2: scenarioSummary lists steps, tagged rule checks and cost lines with units', async () => {
  const { scenarioSummary, buildPresets } = await import('../../spectrum-map/lib/studio.js');
  const { loadData } = await import('./load.mjs');
  const d = structuredClone(loadData());
  assert.equal(scenarioSummary(d, []), null);
  const ops = buildPresets(d, 'gp').find((p) => p.id === 'ext900-2').ops;
  const s = scenarioSummary(d, ops);
  assert.equal(s.steps.length, 1);
  assert.match(s.steps[0], /Win 3\.4 MHz of 900 MHz for Grameenphone/);
  assert.deepEqual(s.checks.map((c) => c.tag), ['Pass']);
  assert.match(s.cost[0].text, /BDT crore/);
  assert.match(s.sums[0], /727\.6 BDT crore/);
  const bad = scenarioSummary(d, buildPresets(d, 'gp').find((p) => p.id === 'b700-remaining').ops);
  assert.ok(bad.checks.some((c) => c.tag === 'Fail' && c.text.length > 10));
  for (const t of [...s.steps, ...s.checks.map((c) => c.text), ...s.cost.map((c) => c.text), ...s.sums]) assert.doesNotMatch(t, /undefined|NaN|null/);
});

test('D3: scenarioHeadline gives change, cost, worst verdict and widest carrier before and after', async () => {
  const { scenarioHeadline, buildPresets, baselineOf, compareOperators, priceOps } = await import('../../spectrum-map/lib/studio.js');
  const { applyScenario, checkRules } = await import('../../spectrum-map/lib/scenario.js');
  const { loadData } = await import('./load.mjs');
  const d = structuredClone(loadData());
  const base = baselineOf(d);
  const run = (id) => { const ops = buildPresets(d, 'gp').find((p) => p.id === id).ops; return scenarioHeadline(compareOperators(d, base, applyScenario(base, ops)), priceOps(d, ops), checkRules(base, d.rules, ops)); };
  const ok = run('ext900-2');
  assert.equal(ok.dMHz, 3.4);
  assert.deepEqual(ok.changedOperators, ['Grameenphone']);
  assert.equal(ok.verdict.kind, 'Pass');
  assert.match(String(ok.cost[0].value), /^727\.6/);
  assert.equal(ok.cost[0].currency, 'BDT crore');
  assert.ok(ok.widestByOp[0].lte.after > ok.widestByOp[0].lte.before);
  assert.deepEqual(ok.changes.map((c) => [c.name, c.delta]), [['Grameenphone', 3.4]]);
  assert.equal(run('b700-remaining').verdict.kind, 'Fail');
  assert.equal(run('ext900-4').verdict.kind, 'Warning');
  const none = scenarioHeadline(compareOperators(d, base, base), priceOps(d, []), checkRules(base, d.rules, []));
  assert.equal(none.dMHz, 0); assert.deepEqual(none.widestByOp, []); assert.deepEqual(none.changes, []); assert.equal(none.verdict.kind, 'Pass');
});

test('D3 round 1: a swap shows per-operator changes, not 0 MHz, and the widest carrier per changed operator', async () => {
  const { scenarioHeadline, baselineOf, compareOperators, priceOps } = await import('../../spectrum-map/lib/studio.js');
  const { applyScenario, checkRules } = await import('../../spectrum-map/lib/scenario.js');
  const { loadData } = await import('./load.mjs');
  const d = structuredClone(loadData());
  const base = baselineOf(d);
  const ops = [{ type: 'swap', band: '1800', mhz: 5, a: 'gp', b: 'robi' }];
  const h = scenarioHeadline(compareOperators(d, base, applyScenario(base, ops)), priceOps(d, ops), checkRules(base, d.rules, ops));
  assert.equal(h.dMHz, 0);
  assert.deepEqual(h.changes.map((c) => [c.id, c.delta]), [['gp', -5], ['robi', 5]]);
  assert.deepEqual(h.widestByOp.map((w) => w.id), ['gp', 'robi']);
  for (const w of h.widestByOp) assert.ok(w.lte && w.nr);
});
