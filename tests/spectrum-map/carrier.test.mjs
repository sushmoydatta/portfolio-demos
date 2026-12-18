import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import { applyScenario } from '../../spectrum-map/lib/scenario.js';
import { packCarriers, caCandidates, caName, plannerRows, fiveGSummary, holdingLabel } from '../../spectrum-map/lib/carrier.js';

const data = structuredClone(loadData());
const view = { meta: data.meta, bands: data.bands, operators: data.operators, holdings: data.holdings, events: data.events };
const band = (id) => data.bands.find((b) => b.id === id);
const row = (rows, op, b) => rows.find((r) => r.operator === op && r.band === b);

test('packCarriers: largest-first fill', () => {
  assert.deepEqual(packCarriers(20, [5, 10, 15, 20]), { carriers: [20], spare: 0 });
  assert.deepEqual(packCarriers(7.4, [1.4, 3, 5, 10]), { carriers: [5, 1.4], spare: 1 });
  assert.deepEqual(packCarriers(80, band('2300').nrWidths), { carriers: [80], spare: 0 });
  assert.deepEqual(packCarriers(80, [5, 10, 15, 20]), { carriers: [20, 20, 20, 20], spare: 0 });
  assert.deepEqual(packCarriers(0, [5]), { carriers: [], spare: 0 });
  assert.deepEqual(packCarriers(null, [5]), { carriers: [], spare: 0 });
  assert.deepEqual(packCarriers(4, [5, 10]), { carriers: [], spare: 4 });
  assert.deepEqual(packCarriers(10, []), { carriers: [], spare: 10 });
});

test('caCandidates: 3GPP notation, 2- and 3-band, deterministic, NR separate', () => {
  const r = caCandidates(['B28', 'B1', 'B3', 'B8', 'B41', 'n78', 'n1', 'n3']);
  assert.equal(r.lte[0], 'CA_1A-3A');
  assert.ok(r.lte.includes('CA_3A-8A') && r.lte.includes('CA_1A-3A-8A'));
  assert.ok(r.lte.every((c) => c.split('-').length <= 3));
  assert.equal(r.lte.length, 10 + 10); // C(5,2)+C(5,3)
  assert.deepEqual(r.nr, ['CA_n1A-n3A', 'CA_n1A-n78A', 'CA_n3A-n78A', 'CA_n1A-n3A-n78A']);
  assert.deepEqual(caCandidates(['B3', 'B1', 'B8']), caCandidates(['B8', 'B1', 'B3']));
  assert.deepEqual(caCandidates(['B3']), { lte: [], nr: [] });
  assert.deepEqual(caCandidates([]), { lte: [], nr: [] });
});

test('plannerRows: Grameenphone 900 (2x7.4, position not public)', () => {
  const r = row(plannerRows(view), 'gp', '900');
  assert.equal(r.holdingText, '2\u00d77.4 MHz');
  assert.equal(r.largest.status, 'not-public');
  assert.equal(r.largest.text, '\u2264 2\u00d77.4 MHz, if contiguous \u2014 position not public');
  assert.deepEqual(r.lte.carriers, [5]); // 1.4 and 3 MHz LTE carriers not planned
  assert.equal(r.lte.spare, 2.4);
  assert.deepEqual(r.nr.carriers, [5]);
  assert.equal(r.nr.spare, 2.4);
  assert.equal(r.nrFits, true);
  assert.ok(r.notes.some((n) => /2G\/3G/.test(n)));
});

test('plannerRows: Teletalk 700 position public, 2x10', () => {
  const r = row(plannerRows(view), 'tt', '700');
  assert.equal(r.holdingText, '2\u00d710 MHz');
  assert.equal(r.largest.status, 'known');
  assert.equal(r.largest.text, '2\u00d710 MHz, position public');
  assert.deepEqual(r.lte.carriers, [10]);
  assert.deepEqual(r.nr.carriers, [10]);
  assert.ok(!r.notes.some((n) => /2G\/3G/.test(n)));
});

test('plannerRows: TDD shown without 2x, TDD note, 80 MHz NR carrier', () => {
  const r = row(plannerRows(view), 'gp', '2600');
  assert.equal(r.holdingText, '80 MHz');
  assert.deepEqual(r.nr.carriers, [80]);
  assert.deepEqual(r.lte.carriers, [20, 20, 20, 20]);
  assert.ok(r.notes.some((n) => /TDD frame configuration not modelled/.test(n)));
});

test('plannerRows: pilot, unassigned and disputed excluded; every operator row has sources', () => {
  const rows = plannerRows(view);
  assert.ok(!rows.some((x) => x.band === '3500'));
  assert.ok(rows.every((x) => ['gp', 'robi', 'bl', 'tt'].includes(x.operator)));
  assert.ok(rows.every((x) => x.sources.length > 0));
  assert.equal(rows.length, 18); // gp 5, robi 4, bl 4, tt 5
});

test('nrFits: needs an n-band and at least one standalone NR carrier to fit', () => {
  const small = applyScenario(view, []);
  const mk = (b, mhz) => ({ ...small, holdings: [{ id: 'x', operator: 'gp', band: b, mhz, positionStatus: 'not-public', sources: ['s-x'] }] });
  assert.equal(plannerRows(mk('900', 4))[0].nrFits, false); // below 5 MHz
  assert.equal(plannerRows(mk('900', 5))[0].nrFits, true);
  const noN = { ...view, bands: [{ ...band('900'), band3gpp: 'B8' }], holdings: [{ id: 'x', operator: 'gp', band: '900', mhz: 10, positionStatus: 'not-public', sources: [] }] };
  assert.equal(plannerRows(noN)[0].nrFits, false);
});

test('plannerRows follows scenario input and marks modelled rows', () => {
  const scn = { ...view, holdings: [...data.holdings, { id: 'scn-1', operator: 'bl', band: '700', mhz: 10, positionStatus: 'not-public', sources: [], scenario: true }] };
  const r = row(plannerRows(scn), 'bl', '700');
  assert.ok(r);
  assert.equal(r.modelled, true);
  assert.equal(row(plannerRows(view), 'bl', '700'), undefined);
});

test('holdingLabel', () => {
  assert.equal(holdingLabel(10, 'FDD'), '2\u00d710 MHz');
  assert.equal(holdingLabel(80, 'TDD'), '80 MHz');
});

test('fiveGSummary: NR-capable held bands per operator and the 3.5 GHz position', () => {
  const s = fiveGSummary(view);
  const gp = s.operators.find((o) => o.id === 'gp');
  assert.ok(gp.nrBands.includes('n3') && gp.nrBands.includes('n41'));
  const tt = s.operators.find((o) => o.id === 'tt');
  assert.ok(tt.pilot35);
  assert.equal(s.operators.find((o) => o.id === 'robi').pilot35, false);
  assert.deepEqual(s.horizon.map((e) => e.id).sort(), ['hz-3500-open-2027', 'hz-3500-private-5g']);
  assert.ok(s.n78.text.includes('not'));
});

test('minimum planned LTE carrier is 5 MHz: Robi 900 (2x9) is [5] with 4 spare, no 3 MHz carrier', () => {
  const r = row(plannerRows(view), 'robi', '900');
  assert.deepEqual(r.lte.carriers, [5]);
  assert.equal(r.lte.spare, 4);
  assert.equal(r.minLteCarrier, 5);
  for (const x of plannerRows(view)) assert.ok((x.lte?.carriers ?? []).every((w) => w >= 5));
});

test('NR channel fits: names the smallest standalone NR carrier that fits; below that it is false', () => {
  const rows = plannerRows(view);
  assert.equal(row(rows, 'gp', '900').nrSmallest, 5);
  assert.equal(row(rows, 'bl', '2300').nrSmallest, 10); // n40 5 MHz is CA/DC-only
  const mk = (b, mhz) => ({ ...view, holdings: [{ id: 'x', operator: 'gp', band: b, mhz, positionStatus: 'not-public', sources: [] }] });
  const r4 = plannerRows(mk('900', 4))[0];
  assert.equal(r4.nrFits, false);
  assert.equal(r4.nrSmallest, null);
  const r5 = plannerRows(mk('2300', 5))[0]; // only the restricted 5 MHz would fit
  assert.equal(r5.nrFits, false);
});

test('restricted NR widths (n8 25/35 DL-only, n40 5 CA/DC-only) are skipped for standalone carriers; data kept', () => {
  assert.deepEqual(band('900').nrWidthsRestricted, [25, 35]);
  assert.deepEqual(band('2300').nrWidthsRestricted, [5]);
  assert.ok(band('900').nrWidths.includes(35) && band('2300').nrWidths.includes(5));
  const mk = (b, mhz) => ({ ...view, holdings: [{ id: 'x', operator: 'gp', band: b, mhz, positionStatus: 'not-public', sources: [] }] });
  assert.deepEqual(plannerRows(mk('900', 40))[0].nr.carriers, [20, 20]); // not 35 + 5
  assert.deepEqual(plannerRows(mk('2300', 15))[0].nr.carriers, [15]);
  assert.deepEqual(plannerRows(mk('2300', 7))[0].nr.carriers, []); // 5 is restricted
});

test('carriers on a not-public block (even a single one) are labelled up-to with a contiguity note; known blocks are plain', () => {
  const rows = plannerRows(view);
  const g = row(rows, 'gp', '2600');
  assert.equal(g.lte.upTo, true);
  assert.equal(g.nr.upTo, true); // single 80 MHz carrier: still an upper bound, contiguity is not public
  assert.ok(g.notes.includes('carrier counts and widths assume the holding is contiguous; position not public'));
  assert.equal(row(rows, 'gp', '1800').lte.upTo, true); // one 20 MHz carrier, position not public
  const pub = { ...view, holdings: [{ id: 'x', operator: 'bl', band: '2300', mhz: 40, positionStatus: 'public', position: { tdd: [2300, 2340] }, sources: [] }] };
  const p = plannerRows(pub)[0];
  assert.deepEqual(p.lte.carriers, [20, 20]);
  assert.equal(p.lte.upTo, false);
  assert.ok(!p.notes.some((n) => /contiguous/.test(n)));
});

test('caName builds 3GPP labels for LTE and NR pairs', () => {
  assert.equal(caName(['B1', 'B3']), 'CA_1A-3A');
  assert.equal(caName(['n1', 'n3']), 'CA_n1A-n3A');
});

test('D3: carrierHeadline totals held, widest carriers (up-to flag) and NR-capable bands', async () => {
  const { carrierHeadline, plannerRows } = await import('../../spectrum-map/lib/carrier.js');
  const { loadData } = await import('./load.mjs');
  const { baselineOf } = await import('../../spectrum-map/lib/studio.js');
  const rows = plannerRows(baselineOf(loadData())).filter((r) => r.operator === 'gp');
  const h = carrierHeadline(rows);
  assert.equal(h.totalMHz, Math.round(rows.reduce((s, r) => s + r.mhz, 0) * 1e6) / 1e6);
  assert.equal(h.lte.mhz, Math.max(...rows.map((r) => r.lte?.widest ?? 0)));
  assert.equal(typeof h.lte.upTo, 'boolean');
  assert.ok(h.nrBands.length > 0 && h.nrBands.every((b) => /^n\d+$/.test(b)));
  const e = carrierHeadline([]);
  assert.deepEqual([e.totalMHz, e.lte.mhz, e.nr.mhz, e.nrBands.length], [0, 0, 0, 0]);
});
