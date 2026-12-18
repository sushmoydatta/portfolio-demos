import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from './load.mjs';
import { validateDataset } from '../../spectrum-map/lib/importer.js';

const good = () => structuredClone(loadData());

test('the shipped baseline validates', () => {
  const r = validateDataset(good());
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
});

test('validateDataset reports row and field for a holding with no source', () => {
  const d = good();
  d.holdings[2].sources = [];
  const r = validateDataset(d);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.row === d.holdings[2].id && e.field === 'sources' && e.message));
});

test('unknown source id, unknown band, bad operator and bad mhz are reported', () => {
  const d = good();
  d.holdings[0].sources = ['s-nope'];
  d.holdings[1].band = 'zzz';
  d.holdings[2].operator = '';
  d.holdings[3].mhz = -1;
  d.holdings[4].mhz = 'ten';
  const f = validateDataset(d).errors.map((e) => `${e.row}:${e.field}`);
  for (const h of [0, 1, 2, 3, 4]) assert.ok(f.some((x) => x.startsWith(`${d.holdings[h].id}:`)), `row ${h}`);
});

test('missing required arrays are reported', () => {
  const d = good();
  delete d.events;
  const r = validateDataset(d);
  assert.ok(r.errors.some((e) => e.field === 'events'));
});

test('overlap and band-width problems are reported', () => {
  const d = good();
  d.holdings.push({ id: 'x', operator: 'bl', band: '700', mhz: 10, position: { ul: [728, 738] }, positionStatus: 'public', sources: [d.sources[0].id] });
  const r = validateDataset(d);
  assert.ok(r.errors.some((e) => /overlap/.test(e.message)));
  assert.ok(r.errors.some((e) => /width/.test(e.message)));
});

test('never throws on garbage', () => {
  const junk = [null, undefined, 'x', 7, [], {}, [1, 2], { holdings: 'a' }, { bands: [null], operators: [], holdings: [null, 3, {}, { band: {} }], rules: [], events: [], sources: [null] },
    { bands: [{ id: '1' }], operators: [], holdings: [{ band: '1', operator: 'a', mhz: 1, sources: 5 }], rules: 3, events: [], sources: [] }];
  for (const j of junk) {
    const r = validateDataset(j);
    assert.equal(r.ok, false);
    assert.ok(Array.isArray(r.errors) && r.errors.length > 0);
  }
});

test('M1: malformed band and source rows and duplicate holding ids are reported', () => {
  const d = good();
  d.bands.push(null, { name: 'no id' });
  d.sources.push('x', { title: 'no id' });
  d.holdings.push({ ...d.holdings[0] });
  const e = validateDataset(d).errors;
  assert.equal(e.filter((x) => x.field === 'band').length, 2);
  assert.equal(e.filter((x) => x.field === 'source').length, 2);
  assert.ok(e.some((x) => x.field === 'id' && /duplicate/i.test(x.message)));
  assert.equal(validateDataset({ ...good(), bands: [null] }).ok, false);
});

test('M5: more than 5000 holdings is refused with one error', () => {
  const d = good();
  d.holdings = Array.from({ length: 5001 }, (_, i) => ({ ...d.holdings[0], id: `h${i}` }));
  const r = validateDataset(d);
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0].message, /5000/);
});

test('F1: source urls must be http(s); javascript: and data: are reported by row', () => {
  const d = good();
  d.sources[0].url = 'javascript:alert(1)';
  d.sources[1].url = 'data:text/html,x';
  d.sources[2].url = undefined;
  d.sources[3].url = 'HTTPS://example.org/ok';
  const e = validateDataset(d).errors.filter((x) => x.field === 'url');
  assert.deepEqual(e.map((x) => x.row), [d.sources[0].id, d.sources[1].id, d.sources[2].id]);
});

test('F2: holdings of operators not in the file are rejected row by row; unassigned/disputed are reserved', () => {
  const d = good();
  d.holdings[0].operator = 'ghost';
  const e = validateDataset(d).errors;
  assert.ok(e.some((x) => x.row === d.holdings[0].id && x.field === 'operator' && /ghost/.test(x.message)));
  assert.equal(validateDataset(good()).ok, true);
});

test('F4: malformed events, rules and operators are refused row by row, never thrown', () => {
  const d = good();
  d.events.push(null, { id: 'e-x', date: '17/12/2026', title: 'x', kind: 'auction' }, { id: 'e-y', date: '2026-01-01', kind: 'auction' });
  d.rules.push(7, { id: 'r-x', kind: 'cap' });
  d.operators.push('x', { id: 'op-x' });
  const e = validateDataset(d).errors;
  for (const f of ['event', 'date', 'title']) assert.ok(e.some((x) => x.field === f && /event|date|title/i.test(x.message)), f);
  assert.ok(e.some((x) => x.row === 'r-x' && x.field === 'band'));
  assert.ok(e.some((x) => x.field === 'rule'));
  assert.ok(e.some((x) => x.field === 'operator' && /name|object/.test(x.message)));
});
