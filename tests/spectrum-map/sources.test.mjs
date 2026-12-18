import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import { sourcesModel, PUBLISHER_TYPES } from '../../spectrum-map/lib/sources.js';

const data = loadData();

test('Sources model lists every source exactly once, grouped by publisher type', () => {
  const m = sourcesModel(data);
  const ids = m.groups.flatMap((g) => g.sources.map((s) => s.id));
  assert.equal(ids.length, data.sources.length);
  assert.deepEqual([...ids].sort(), data.sources.map((s) => s.id).sort());
  assert.equal(new Set(ids).size, ids.length);
  for (const g of m.groups) {
    assert.ok(PUBLISHER_TYPES.some((t) => t.id === g.id));
    assert.ok(g.sources.length > 0);
    for (const s of g.sources) assert.ok(s.url && s.published && s.accessed);
  }
});

test('Sources model lists every discrepancy exactly once and cites known sources', () => {
  const m = sourcesModel(data);
  assert.deepEqual(m.discrepancies.map((d) => d.id).sort(), data.discrepancies.map((d) => d.id).sort());
  const known = new Set(data.sources.map((s) => s.id));
  for (const d of m.discrepancies) for (const id of d.sources) assert.ok(known.has(id), id);
});

test('Original-vs-new table covers six original screens and the new items', () => {
  const m = sourcesModel(data);
  assert.equal(m.changes.filter((r) => r.kind === 'original').length, 6);
  assert.ok(m.changes.filter((r) => r.kind === 'new').length >= 8);
  assert.ok(!JSON.stringify(m.changes).toLowerCase().includes('replica'));
});
