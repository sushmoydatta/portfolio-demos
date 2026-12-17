import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createValidation, displayScore, memoryStore } from '../../alarm-rca/validation.js';

const make = (store = memoryStore()) => createValidation({ step: 0.2, cap: 1.6, store });

test('a new pattern has weight 1 and status pending', () => {
  const v = make();
  assert.equal(v.weight('p'), 1); assert.equal(v.status('p'), 'pending');
});

test('keep raises weight by 0.2 up to the 1.6 cap', () => {
  const v = make();
  v.keep('p'); assert.equal(v.weight('p'), 1.2); assert.equal(v.status('p'), 'kept');
  for (let i = 0; i < 5; i++) v.keep('p');
  assert.equal(v.weight('p'), 1.6);
});

test('remove sets weight 0 and status removed', () => {
  const v = make(); v.keep('p'); v.remove('p');
  assert.equal(v.weight('p'), 0); assert.equal(v.status('p'), 'removed');
});

test('restore brings back the weight and status from before the remove', () => {
  const v = make(); v.keep('p'); v.remove('p'); v.restore('p');
  assert.equal(v.weight('p'), 1.2); assert.equal(v.status('p'), 'kept');
});

test('undo reverts only the last action', () => {
  const v = make(); v.keep('a'); v.keep('b'); v.undo();
  assert.equal(v.status('b'), 'pending'); assert.equal(v.status('a'), 'kept');
  assert.equal(v.log().at(-1).action, 'undo');
});

test('every log entry is attributed to eng.demo', () => {
  const v = make(); v.keep('a'); v.remove('b');
  assert.ok(v.log().length >= 2);
  for (const e of v.log()) assert.equal(e.user, 'eng.demo');
});

test('decisions persist through the store', () => {
  const store = memoryStore();
  make(store).keep('a');
  assert.equal(make(store).status('a'), 'kept');
});

test('a store that throws still lets decisions work in memory', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
  const v = make(broken);
  v.keep('a'); v.remove('b');
  assert.equal(v.status('a'), 'kept'); assert.equal(v.weight('b'), 0);
});

test('reset clears all decisions', () => {
  const v = make(); v.keep('a'); v.reset();
  assert.equal(v.status('a'), 'pending'); assert.equal(v.log().length, 0);
});

test('displayScore multiplies the score by the weight', () => {
  const v = make(); v.keep('x');
  assert.equal(displayScore({ id: 'x', score: 0.5 }, v), 0.6);
});
