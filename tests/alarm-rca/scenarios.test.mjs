import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../../scripts/alarm-rca/rng.mjs';
import { buildWorld, generateAlarms, SEED, WINDOW_START, DAYS } from '../../scripts/alarm-rca/world.mjs';

const gen = () => { const rng = makeRng(SEED); return generateAlarms(buildWorld(rng), rng); };
const { alarms, truth } = gen();

test('alarms are sorted and inside the window', () => {
  const end = WINDOW_START + DAYS * 86400;
  for (let i = 0; i < alarms.length; i++) {
    assert.ok(alarms[i].t >= WINDOW_START && alarms[i].t < end, `t out of window at ${i}`);
    if (i) assert.ok(alarms[i].t >= alarms[i - 1].t, `unsorted at ${i}`);
  }
});

test('between 25k and 35k alarms', () => {
  assert.ok(alarms.length >= 25000 && alarms.length <= 35000, `got ${alarms.length}`);
});

test('deterministic for the seed', () => {
  assert.deepEqual(gen().alarms, alarms);
});

test('every power-chain site has AC Supply Lost', () => {
  assert.ok(truth.powerSites.length >= 40);
  const withAc = new Set(alarms.filter((a) => a.name === 'AC Supply Lost').map((a) => a.site));
  for (const s of truth.powerSites) assert.ok(withAc.has(s), s);
});

test('flap site has at least 6 Radio Unit Link Lost within 60 s', () => {
  const ts = alarms.filter((a) => a.site === truth.flapSite && a.name === 'Radio Unit Link Lost').map((a) => a.t);
  const burst = ts.some((t, i) => ts.filter((u) => u >= t && u - t <= 60).length >= 6);
  assert.ok(burst);
});

test('every alarm has the Alarm shape', () => {
  const layers = new Set(['RADIO', 'TRANSPORT', 'CORE', 'POWER', 'PERF', 'OSS']);
  for (const a of alarms.slice(0, 2000)) {
    assert.equal(typeof a.t, 'number'); assert.equal(typeof a.site, 'string'); assert.equal(typeof a.name, 'string');
    assert.ok(layers.has(a.layer)); assert.ok(a.cleared === null || a.cleared > a.t);
  }
});
