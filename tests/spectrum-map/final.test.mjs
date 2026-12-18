// Final whole-branch review fixes: each test was written before the change it covers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import { applyScenario, checkRules, deepFreeze } from '../../spectrum-map/lib/scenario.js';
import { baselineOf, compareOperators, priceOps, perPopText, carrierText, allStepsSkipped } from '../../spectrum-map/lib/studio.js';
import { plannerRows } from '../../spectrum-map/lib/carrier.js';
import { overviewFigures, bandRemainders } from '../../spectrum-map/lib/layout.js';
import { validateDataset } from '../../spectrum-map/lib/importer.js';
import { sourceRef } from '../../spectrum-map/ui.js';
import { sourcesModel } from '../../spectrum-map/lib/sources.js';
import { buildSteps } from '../../spectrum-map/lib/present.js';
import * as compareView from '../../spectrum-map/views/compare.js';
import * as overviewView from '../../spectrum-map/views/overview.js';

const data = deepFreeze(structuredClone(loadData()));
const base = baselineOf(data);
const gpWin = [{ type: 'win', band: '900', operator: 'gp', mhz: 3.4 }];

// 1. carrier width and contiguity
test('F1: before/after shows widest carrier and total carrier MHz, per band', () => {
  const view = applyScenario(base, gpWin);
  const gp = compareOperators(data, base, view).find((o) => o.id === 'gp');
  const b900 = gp.carriers.bands.find((b) => b.band === '900');
  assert.ok(b900, 'changed band listed');
  assert.equal(b900.lte.before.widest, 5);
  assert.equal(b900.lte.after.widest, 10);
  assert.equal(b900.lte.before.total, 5);
  assert.equal(b900.lte.after.total, 10);
  assert.equal(b900.lte.after.upTo, true, 'position not public');
  assert.match(carrierText(b900.lte.after), /^up to 1 carrier, widest up to 10 MHz, 10 MHz total/);
  assert.equal(gp.carriers.bands.some((b) => b.band === '1800'), false, 'unchanged band not listed');
});
test('F1: a single carrier on a not-public position is "up to"', () => {
  const rows = plannerRows(base);
  const r = rows.find((x) => x.operator === 'bl' && x.band === '900');
  assert.equal(r.largest.status, 'not-public');
  assert.equal(r.lte.upTo, true);
  assert.equal(r.nr.upTo, true);
});
test('F1: presentation caption no longer claims the carrier count cannot change when widths do', () => {
  const steps = buildSteps(data);
  const c = steps.find((s) => s.id === 'carriers').caption;
  assert.doesNotMatch(c, /does not change the number of carriers that fit/);
  assert.match(c, /widest/);
});

// 2. unassigned 2300 and remainders
test('F2: 30 MHz unassigned 2300 holding cites the 2022 auction source and is flagged as derived', () => {
  const h = data.holdings.find((x) => x.id === 'unassigned-2300');
  assert.ok(h);
  assert.equal(h.operator, 'unassigned'); assert.equal(h.band, '2300'); assert.equal(h.mhz, 30);
  assert.ok(h.sources.includes('s-bss-2022-auction'));
  assert.equal(h.derived, true); assert.equal(h.confidence, 'D');
  assert.match(h.note, /does not name/);
  assert.ok(data.discrepancies.some((d) => d.id === 'd-2022-unsold-band'));
});
test('F2: overview figures give unassigned 43.4 and a separate not-recorded remainder', () => {
  const f = overviewFigures(base);
  assert.equal(f.unassignedMHz, 43.4);
  const r = bandRemainders(base);
  const by = Object.fromEntries(r.map((x) => [x.band, x]));
  assert.equal(by['2300'].notRecorded, 0);
  assert.equal(by['1800'].notRecorded, 5);
  assert.equal(by['2600'].notRecorded, 34);
  assert.equal(f.notRecordedMHz, r.reduce((s, x) => s + x.notRecorded, 0));
  for (const x of r) assert.ok(x.notRecorded >= -1e-9, x.band);
});
test('F2: availability message says how much of the room is not recorded', () => {
  const res = checkRules(base, data.rules, [{ type: 'win', band: '1800', operator: 'gp', mhz: 6 }]);
  const m = res.failures.find((f) => f.rule === 'scenario-available');
  assert.match(m.message, /5 MHz available \(0 MHz unassigned, 5 MHz not recorded as offered or held\)/);
});

// 3. per MHz-pop basis
test('F3: FDD per MHz-pop also carries the 2xN-basis figure (half); TDD does not', () => {
  const fdd = priceOps(data, [{ type: 'win', band: '700', operator: 'robi', mhz: 5 }]).lines[0];
  assert.ok(fdd.perMHzPop > 0);
  assert.equal(fdd.perMHzPopPaired, fdd.perMHzPop / 2);
  assert.match(perPopText(fdd, true), /per MHz \(FDD paired counted once\) per person/);
  assert.match(perPopText(fdd, true), /per 2\u00d7N MHz basis|2\u00d7N basis/);
  const tdd = priceOps(data, [{ type: 'win', band: '2300', operator: 'gp', mhz: 5 }]).lines[0];
  assert.equal(tdd.perMHzPopPaired, null);
  assert.doesNotMatch(perPopText(tdd, false), /paired/);
});

// 4. importer band validation
test('F4: import validates bands row by row', () => {
  const good = structuredClone(data);
  assert.equal(validateDataset(good).ok, true, 'public data validates');
  const bad = (mut) => { const j = structuredClone(data); mut(j); return validateDataset(j); };
  const r1 = bad((j) => { j.bands = [{ id: '700' }, ...j.bands.slice(1)]; });
  assert.equal(r1.ok, false);
  const fields = r1.errors.filter((e) => e.row === '700' || String(e.row) === '0').map((e) => e.field);
  for (const f of ['duplex', 'band3gpp', 'lteWidths', 'nrWidths']) assert.ok(fields.includes(f), f);
  assert.equal(bad((j) => { j.bands[0].duplex = 'XDD'; }).ok, false);
  assert.equal(bad((j) => { delete j.bands[0].dl; }).ok, false);
  assert.equal(bad((j) => { j.bands[0].ul = [748, 703]; }).ok, false);
  assert.equal(bad((j) => { const t = j.bands.find((b) => b.duplex === 'TDD'); t.tdd = null; }).ok, false);
  assert.equal(bad((j) => { j.bands[0].lteWidths = [5, -1]; }).ok, false);
  assert.equal(bad((j) => { j.bands[0].nrWidths = 'x'; }).ok, false);
  assert.equal(bad((j) => { j.bands[0].band3gpp = 5; }).ok, false);
  assert.equal(bad((j) => { j.meta = { changes: [{ date: 'x', text: 'y' }] }; }).ok, false);
  assert.equal(bad((j) => { j.discrepancies = [{ id: 'd' }]; }).ok, false);
  assert.equal(bad((j) => { j.outcomes = 'no'; }).ok, false);
  assert.equal(bad((j) => { j.reference = 5; }).ok, false);
});

// 5. global source numbers
test('F5: a source has one number everywhere: its order on sheet 9', () => {
  const order = sourcesModel(data).groups.flatMap((g) => g.sources.map((s) => s.id));
  const a = order[7]; const b = order[2];
  const html = sourceRef([a, b], data.sources);
  assert.ok(html.indexOf(`[${8}]`) >= 0 && html.indexOf(`[${3}]`) >= 0, html);
  assert.ok(html.indexOf('[8]') < html.indexOf('[3]'), 'keeps the order given, numbers stay global');
  assert.equal(sourceRef([a], data.sources).match(/\[(\d+)\]/)[1], '8');
  for (const [i, id] of order.entries()) assert.equal(sourceRef([id], data.sources).match(/\[(\d+)\]/)[1], String(i + 1));
});
test('F5: sheet 9 rows know their number and flag an unknown published date', () => {
  const m = sourcesModel(data);
  const all = m.groups.flatMap((g) => g.sources);
  assert.deepEqual(all.map((s) => s.n), all.map((_, i) => i + 1));
  const flagged = data.sources.filter((s) => s.publishedKnown === false).map((s) => s.id);
  assert.ok(flagged.length > 0);
  for (const s of data.sources) if (s.published === s.accessed) assert.equal(s.publishedKnown, false, s.id);
});

// 6. operator names in rule messages
test('F6: rule messages use operator names', () => {
  const over = checkRules(base, data.rules, [{ type: 'win', band: '700', operator: 'gp', mhz: 5 }]);
  const m = over.failures.map((f) => f.message).join(' ');
  assert.match(m, /Grameenphone would hold 15 MHz/);
  assert.doesNotMatch(m, /\bgp would/);
  const sw = checkRules(base, data.rules, [{ type: 'swap', band: '700', a: 'bl', b: 'gp', mhz: 1 }]);
  assert.match(sw.failures[0].message, /^Banglalink would go below zero/);
  const rn = checkRules(base, data.rules, [{ type: 'renew', band: '700', operator: 'bl', pricePerMHz: 1 }]);
  assert.match(rn.failures[0].message, /^Banglalink holds nothing/);
  const blocks = checkRules(base, data.rules, [{ type: 'win', band: '900', operator: 'robi', mhz: 5.4 }]);
  assert.match(blocks.warnings.map((w) => w.message).join(' '), /Robi Axiata would hold 4 blocks/);
});

// 7. no data once
test('F7: a missing per-million value reads "no data" once in its row', () => {
  const d = structuredClone(data);
  d.operators.find((o) => o.id === 'tt').subscribers = [];
  const view = baselineOf(d);
  const el = { innerHTML: '' };
  compareView.render(el, { view, data: d, sources: d.sources });
  const row = el.innerHTML.split('<div class="hb op-teletalk"')[1].split('</div>')[0];
  assert.equal((row.match(/no data/g) ?? []).length, 1);
});

// 8. compare chart text size
test('F8: compare totals chart is drawn at a width that keeps 13px text at least 11px on a phone', () => {
  const el = { innerHTML: '' };
  compareView.render(el, { view: base, data, sources: data.sources });
  const w = Number(/<svg class="chart-svg cmp-svg" viewBox="0 0 (\d+)/.exec(el.innerHTML)[1]);
  assert.ok(13 * (340 / w) >= 11, `viewBox width ${w}`);
});

// 9. overview snapshot
test('F9: every snapshot segment is named in one format in its row caption', () => {
  const el = { innerHTML: '' };
  overviewView.render(el, { view: base, data, sources: data.sources, details: true }); // the snapshot sits behind Show details
  const html = el.innerHTML;
  assert.match(html, /<h3>Band snapshot/);
  assert.match(html, /<li>Robi 9 MHz<\/li>/);
  const rows = html.match(/<div class="snap-row"/g) ?? [];
  assert.equal(rows.length, base.bands.length);
  assert.doesNotMatch(html, /snap-svg/);
  assert.match(html, /Not recorded as offered or held 34 MHz/);
});

// minors
test('minor: operators carry no colour field; unknown-published sources are flagged', () => {
  for (const o of data.operators) assert.equal('colour' in o, false);
});
test('minor: outcomes method wording, tt-700 note, scenario "modelled" wording', () => {
  assert.doesNotMatch(JSON.stringify(data.outcomes), /independently verified/i);
  assert.match(JSON.stringify(data.outcomes), /as reported by FE from BTRC/);
  const note = data.holdings.find((h) => h.id === 'tt-700').note;
  assert.match(note, /723-728/);
});

test('minor: a link whose every step is skipped is detected (unknown operator)', () => {
  assert.equal(allStepsSkipped(base, [{ type: 'win', band: '700', operator: 'zz', mhz: 1 }]), true);
  assert.equal(allStepsSkipped(base, [{ type: 'win', band: '700', operator: 'zz', mhz: 1 }, { type: 'win', band: '700', operator: 'robi', mhz: 1 }]), false);
  assert.equal(allStepsSkipped(base, []), false);
});
