import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../../scripts/alarm-rca/rng.mjs';
import { buildWorld, SEED } from '../../scripts/alarm-rca/world.mjs';

const SPEC_NAMES = ['AC Supply Lost', 'Battery Reserve Low', 'Rectifier Module Fault', 'Backhaul Link Down',
  'Microwave Path Degraded', 'Clock Sync Lost', 'Site Unreachable', 'LTE Cell Out of Service',
  'NR Cell Out of Service', 'Radio Unit Link Lost', 'Control Association Lost', 'Throughput Degraded',
  'Counter Collection Gap', 'Cabinet Door Open', 'Software Licence Notice'];

test('same seed gives the same world', () => {
  assert.deepEqual(buildWorld(makeRng(SEED)), buildWorld(makeRng(SEED)));
});

test('rng is deterministic and in [0,1)', () => {
  const a = makeRng(7), b = makeRng(7);
  for (let i = 0; i < 100; i++) { const x = a.next(); assert.equal(x, b.next()); assert.ok(x >= 0 && x < 1); }
});

test('about 240 sites with valid unique ids', () => {
  const { sites } = buildWorld(makeRng(SEED));
  assert.ok(sites.length >= 220 && sites.length <= 260, `got ${sites.length}`);
  for (const s of sites) assert.match(s.id, /^NWM-(ASH|BRE|CAL|DUN|ELS|FEN|GRE)-\d{4}$/);
  assert.equal(new Set(sites.map((s) => s.id)).size, sites.length);
});

test('every vendor is Vendor A, B or C', () => {
  for (const s of buildWorld(makeRng(SEED)).sites) assert.ok(['Vendor A', 'Vendor B', 'Vendor C'].includes(s.vendor));
});

test('vocabulary contains every name in the spec', () => {
  const names = buildWorld(makeRng(SEED)).vocab.map((v) => v.name);
  for (const n of SPEC_NAMES) assert.ok(names.includes(n), n);
});
