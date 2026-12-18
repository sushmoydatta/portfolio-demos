import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import { applyScenario } from '../../spectrum-map/lib/scenario.js';
import { holdingRows, filterRows, searchRows, sortRows, query, toCsv, toJson, csvCell, exportName, HOLDING_COLUMNS } from '../../spectrum-map/lib/register.js';
import { logX, occupancy, RADIO_LO_HZ, RADIO_HI_HZ } from '../../spectrum-map/lib/reference.js';

const data = structuredClone(loadData());
const base = { meta: data.meta, bands: data.bands, operators: data.operators, holdings: data.holdings, events: data.events };
const rows = holdingRows(base);

test('search matches operator name and band', () => {
  const r = searchRows(rows, 'grameen');
  assert.ok(r.length && r.every((x) => x.operatorName === 'Grameenphone'));
  const b = searchRows(rows, '2600');
  assert.ok(b.length && b.every((x) => JSON.stringify(x).includes('2600')));
  assert.equal(searchRows(rows, '').length, rows.length);
});

test('sort by mhz asc/desc is stable', () => {
  const asc = sortRows(rows, 'mhz', 'asc');
  for (let i = 1; i < asc.length; i++) assert.ok(asc[i - 1].mhz <= asc[i].mhz);
  const desc = sortRows(rows, 'mhz', 'desc');
  for (let i = 1; i < desc.length; i++) assert.ok(desc[i - 1].mhz >= desc[i].mhz);
  const ties = asc.filter((x) => x.mhz === asc[0].mhz).map((x) => x.id);
  const orig = rows.filter((x) => x.mhz === asc[0].mhz).map((x) => x.id);
  assert.deepEqual(ties, orig);
});

test('filter by confidence, operator, band', () => {
  assert.ok(filterRows(rows, { confidence: 'A' }).every((x) => x.confidence === 'A'));
  assert.ok(filterRows(rows, { operator: 'tt', band: '700' }).every((x) => x.operatorId === 'tt' && x.band === '700'));
  assert.equal(query(rows, { confidence: 'Z' }).length, 0);
});

test('pilot row is marked and a scenario view adds a modelled row', () => {
  assert.ok(rows.some((r) => r.status === 'pilot — outside totals'));
  const view = applyScenario(base, [{ type: 'win', operator: 'gp', band: '700', mhz: 5 }]);
  const r2 = holdingRows(view);
  const mod = r2.filter((r) => r.status === 'modelled');
  assert.ok(mod.length >= 1 && mod.every((r) => r.scenario === true));
  assert.equal(rows.filter((r) => r.status === 'modelled').length, 0);
});

test('positions and missing values read right', () => {
  const tt = rows.find((r) => r.id === 'tt-700');
  assert.equal(tt.position, '723–733 / 778–788 MHz');
  assert.equal(rows.find((r) => r.id === 'gp-700').position, 'not public');
});

test('CSV injection guard and RFC 4180 quoting', () => {
  assert.equal(csvCell('=SUM(1)'), "'=SUM(1)");
  for (const s of ['+1', '-x', '@a', '\tx', '\rx']) assert.ok(csvCell(s).replace(/^"/, '').startsWith("'"));
  assert.equal(csvCell(-5), '-5');
  assert.equal(csvCell('-5.5'), '-5.5');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('l1\nl2'), '"l1\nl2"');
  assert.equal(csvCell(null), '');
});

test('CSV column order, sources and scenario flag', () => {
  const csv = toCsv(rows.slice(0, 2), HOLDING_COLUMNS);
  const head = csv.split('\r\n')[0].split(',');
  assert.deepEqual(head, HOLDING_COLUMNS.map((c) => c.label));
  assert.deepEqual(head.slice(-2), ['sources', 'scenario']);
  assert.match(csv, /s-telenor-spectrum; s-dvt-2026-gp700/);
  assert.equal(JSON.parse(toJson(rows.slice(0, 1)))[0].id, rows[0].id);
});

test('export file names', () => {
  assert.equal(exportName('holdings', '2026-12-17', false, 'csv'), 'spectrum-holdings-2026-12-17.csv');
  assert.equal(exportName('holdings', '2026-12-17', true, 'json'), 'spectrum-holdings-2026-12-17-scenario.json');
});

test('log-scale x maps 3 kHz and 3 THz to the ends', () => {
  assert.equal(logX(RADIO_LO_HZ, 0, 100), 0);
  assert.ok(Math.abs(logX(RADIO_HI_HZ, 0, 100) - 100) < 1e-9);
  assert.ok(logX(1e9, 0, 100) > logX(1e6, 0, 100));
});

test('occupancy reflects scenarios and excludes the pilot', () => {
  const o = occupancy(base).find((b) => b.band === '3500');
  assert.equal(o.held, 0);
  const o7 = occupancy(base).find((b) => b.band === '700');
  assert.ok(o7.segs.some((s) => s.id === 'unassigned') && o7.segs.some((s) => s.id === 'disputed'));
  const view = applyScenario(base, [{ type: 'win', operator: 'gp', band: '700', mhz: 5 }]);
  const gp = (v) => occupancy(v).find((b) => b.band === '700').segs.filter((s) => s.id === 'gp').reduce((a, s) => a + s.mhz, 0);
  assert.equal(gp(view), gp(base) + 5);
});

import { queryFor, eventRows, discrepancyRows } from '../../spectrum-map/lib/register.js';
test('holdings-only filters never trim other tabs', () => {
  const ev = eventRows(base);
  const f = { operator: 'gp', band: '700', confidence: 'A' };
  assert.equal(queryFor('events', ev, f).length, ev.length);
  const dr = discrepancyRows(data.discrepancies);
  assert.equal(queryFor('discrepancies', dr, f).length, dr.length);
  assert.ok(queryFor('holdings', rows, f).length < rows.length);
  assert.equal(queryFor('events', ev, { q: 'zzzz-none' }).length, 0);
});
