import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANDS, STAGES, findStage } from '../../alarm-rca/architecture.js';

test('three bands: runner, engine, serving', () => {
  assert.deepEqual(BANDS.map((b) => b.id), ['runner', 'engine', 'serving']);
});

test('engine band runs the eight stages in order, then the additive dashboard tables', () => {
  const ids = BANDS.find((b) => b.id === 'engine').stages.map((s) => s.id);
  assert.deepEqual(ids, ['intake', 'domains', 'classify', 'incidents', 'roots', 'tiers', 'patterns', 'report', 'dashtables']);
});

test('every stage says what it does, reads, writes and why it is safe to re-run', () => {
  for (const s of STAGES) {
    for (const k of ['name', 'tech', 'does', 'reads', 'writes', 'safe']) {
      assert.ok(typeof s[k] === 'string' && s[k].trim().length > 0, `${s.id}.${k}`);
    }
  }
});

test('stage ids are unique and STAGES flattens the bands', () => {
  assert.equal(new Set(STAGES.map((s) => s.id)).size, STAGES.length);
  assert.equal(STAGES.length, BANDS.reduce((n, b) => n + b.stages.length, 0));
});

test('findStage: known id, and unknown id falls back to the first stage', () => {
  assert.equal(findStage('roots').id, 'roots');
  assert.equal(findStage('nope'), STAGES[0]);
  assert.equal(findStage(null), STAGES[0]);
});

test('privacy guard: no timings, file names or code identifiers in the text', () => {
  const text = JSON.stringify(BANDS);
  assert.doesNotMatch(text, /\d+\s*(s|sec|secs|seconds|min|mins|minutes)\b/i, 'timings must be in words');
  assert.doesNotMatch(text, /\.(py|csv|json|db|sql|log)\b/i, 'no file names');
  assert.doesNotMatch(text, /\b[a-z]+_[a-z_]+\b/, 'no snake_case identifiers');
});
