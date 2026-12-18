import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import { buildSteps, clampStep, PRESENT_SCENARIO_ID } from '../../spectrum-map/lib/present.js';
import { buildPresets } from '../../spectrum-map/lib/studio.js';
import { overviewFigures } from '../../spectrum-map/lib/layout.js';

const data = structuredClone(loadData());
const SHEETS = ['overview', 'bandplan', 'compare', 'timeline', 'register', 'reference', 'carriers', 'scenarios', 'sources'];
const BAD = /undefined|NaN|\bnull\b|\[object|Infinity/;

test('steps are well formed: 6-9, unique ids, real sheets, text present', () => {
  const steps = buildSteps(data, []);
  assert.ok(steps.length >= 6 && steps.length <= 9, `got ${steps.length}`);
  assert.equal(new Set(steps.map((s) => s.id)).size, steps.length);
  for (const s of steps) {
    assert.ok(SHEETS.includes(s.route), s.id);
    assert.ok(typeof s.title === 'string' && s.title.length > 3, s.id);
    assert.ok(typeof s.caption === 'string' && s.caption.length > 30, s.id);
  }
  const routes = new Set(steps.map((s) => s.route));
  for (const r of ['overview', 'bandplan', 'compare', 'timeline', 'scenarios', 'carriers', 'sources']) assert.ok(routes.has(r), r);
});

test('clampStep keeps a 1-based step inside 1..total and survives junk', () => {
  assert.equal(clampStep('3', 8), 3);
  assert.equal(clampStep(1, 8), 1);
  assert.equal(clampStep(8, 8), 8);
  assert.equal(clampStep(9, 8), 8);
  assert.equal(clampStep(0, 8), 1);
  assert.equal(clampStep(-4, 8), 1);
  assert.equal(clampStep('x', 8), 1);
  assert.equal(clampStep(null, 8), 1);
  assert.equal(clampStep(2.9, 8), 2);
  assert.equal(clampStep(5, 0), 1);
});

test('captions never contain undefined / NaN, with baseline and with scenarios', () => {
  const presets = buildPresets(data, 'gp');
  for (const ops of [[], presets.find((p) => p.id === 'ext900-2').ops, presets.find((p) => p.id === 'b700-remaining').ops, presets.find((p) => p.id === 'renew-proposed').ops]) {
    for (const s of buildSteps(data, ops)) {
      assert.doesNotMatch(s.caption, BAD, `${s.id}: ${s.caption}`);
      assert.doesNotMatch(s.title, BAD, s.id);
    }
  }
});

test('captions take their figures from the data (change the data, the caption changes)', () => {
  const a = buildSteps(data, []);
  const f = overviewFigures({ ...data });
  const ov = a.find((s) => s.id === 'overview');
  assert.ok(ov.caption.includes(String(+f.totalMHz.toFixed(1))), ov.caption);
  const d2 = structuredClone(data);
  d2.holdings.find((h) => h.operator === 'gp' && h.note !== 'pilot' && h.mhz > 0).mhz += 7;
  const b = buildSteps(d2, []);
  assert.notEqual(b.find((s) => s.id === 'overview').caption, ov.caption);
});

test('scenario and carrier-impact steps use the extended-900 two-block preset; others show the reader\'s view', () => {
  const preset = buildPresets(data, 'gp').find((p) => p.id === PRESENT_SCENARIO_ID);
  const steps = buildSteps(data, []);
  const withOps = steps.filter((s) => s.ops);
  assert.deepEqual(withOps.map((s) => s.route).sort(), ['carriers', 'scenarios']);
  for (const s of withOps) assert.deepEqual(s.ops, preset.ops);
  assert.match(steps.find((s) => s.route === 'scenarios').caption, /modelled/i);
});

test('the results step carries the causal disclaimer and the timeline step names the upcoming auction', () => {
  const steps = buildSteps(data, []);
  assert.match(steps.find((s) => s.id === 'results').caption, /not a causal claim/i);
  const tl = steps.find((s) => s.route === 'timeline');
  assert.match(tl.caption, /2026-12-21/);
});

test('F2: overview caption count and sum agree when an undrawn operator is present', () => {
  const d = structuredClone(data);
  d.operators.push({ id: 'zed', name: 'Zed Net', subscribers: [] });
  d.holdings.push({ id: 'z1', operator: 'zed', band: '1800', mhz: 5, sources: [d.sources[0].id] });
  const c = buildSteps(d, []).find((s) => s.id === 'overview').caption;
  assert.match(c, /^4 operators hold 406\.6 MHz/);
});
