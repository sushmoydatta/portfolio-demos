import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeStore } from '../../spectrum-map/lib/storage.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };

test('working store saves and reads', () => {
  const s = makeStore(mem());
  assert.equal(s.get('a'), null);
  const r = s.set('a', '1');
  assert.equal(r.saved, true);
  assert.equal(s.get('a'), '1');
});
test('throwing store never throws and reports it', () => {
  const s = makeStore(blocked);
  assert.equal(s.get('a'), null);
  assert.deepEqual(s.set('a', '1'), { saved: false, message: 'not saved (storage blocked)' });
});
test('missing backend behaves as blocked', () => {
  assert.equal(makeStore(undefined).set('a', 'b').saved, false);
});
