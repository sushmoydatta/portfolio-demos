import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import { MAX_BYTES, checkSize, readImport, exportTemplate, applyImport } from '../../spectrum-map/lib/dataio.js';
import { validateDataset } from '../../spectrum-map/lib/importer.js';
import { overviewFigures } from '../../spectrum-map/lib/layout.js';

const good = () => structuredClone(loadData());

test('size cap is 2 MB and is checked on the byte count', () => {
  assert.equal(MAX_BYTES, 2 * 1024 * 1024);
  assert.equal(checkSize(1000).ok, true);
  assert.equal(checkSize(MAX_BYTES).ok, true);
  const r = checkSize(MAX_BYTES + 1);
  assert.equal(r.ok, false);
  assert.match(r.errors[0].message, /2 MB/);
  assert.equal(checkSize(-1).ok, false);
  assert.equal(checkSize(NaN).ok, false);
});

test('a malformed file gives one parse error, no throw', () => {
  for (const text of ['{ not json', '', '   ', '{"bands": [}']) {
    const r = readImport(text);
    assert.equal(r.ok, false);
    assert.equal(r.errors[0].field, 'file');
    assert.match(r.errors[0].message, /JSON/);
  }
});

test('a JSON file that is not a dataset is reported by the validator', () => {
  for (const text of ['[]', '7', 'null', '{}']) assert.equal(readImport(text).ok, false);
});

test('an overlapping-blocks file is rejected with the overlap row', () => {
  const d = good();
  d.holdings.push({ id: 'x-ovl', operator: 'bl', band: '700', mhz: 10, position: { ul: [728, 738] }, positionStatus: 'public', sources: [d.sources[0].id] });
  const r = readImport(JSON.stringify(d));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /overlap/.test(e.message)));
});

test('a holding with a missing source is rejected with row and field', () => {
  const d = good();
  d.holdings[1].sources = [];
  const r = readImport(JSON.stringify(d));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.row === d.holdings[1].id && e.field === 'sources'));
});

test('round trip: the exported template validates with no errors', () => {
  const text = exportTemplate(good());
  const r = readImport(text);
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
  assert.deepEqual(validateDataset(JSON.parse(text)).errors, []);
});

test('applyImport keeps the file\'s data, fills only optional parts, freezes the result and does not touch the baseline', () => {
  const base = good();
  const file = { bands: base.bands, operators: base.operators, holdings: base.holdings.slice(0, 5).map((h) => ({ ...h })), rules: [], events: [], sources: base.sources };
  const before = JSON.stringify(base);
  const out = applyImport(file, base);
  assert.equal(out.holdings.length, 5);
  assert.deepEqual(out.meta.changes, []);
  assert.deepEqual(out.discrepancies, []);
  assert.deepEqual(out.outcomes, []);
  assert.ok(out.reference);
  assert.ok(Object.isFrozen(out) && Object.isFrozen(out.holdings[0]));
  assert.equal(JSON.stringify(base), before);
  const f = overviewFigures({ meta: out.meta, bands: out.bands, operators: out.operators, holdings: out.holdings, events: out.events });
  assert.ok(Number.isFinite(f.totalMHz));
});

test('F2: notice counts holdings of operators the view does not draw', async () => {
  const { undrawnNotice } = await import('../../spectrum-map/lib/dataio.js');
  const d = good();
  assert.equal(undrawnNotice(d), null);
  d.operators.push({ id: 'zed', name: 'Zed Net' });
  d.holdings.push({ id: 'z1', operator: 'zed', band: '1800', mhz: 5, sources: [d.sources[0].id] }, { id: 'z2', operator: 'zed', band: '1800', mhz: 2.5, sources: [d.sources[0].id] });
  assert.equal(undrawnNotice(d), '2 holdings (7.5 MHz) belong to operators this view does not draw.');
});
