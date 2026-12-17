import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hourlyCounts, detectAnomalies } from '../../scripts/alarm-rca/engine/anomaly.mjs';
import { engineRun } from './fixture.mjs';

const T0 = 1772391600; // 2026-03-02T00:00+05:00
const at = (day, hour, n, name = 'X') =>
  Array.from({ length: n }, (_, i) => ({ t: T0 + day * 86400 + hour * 3600 + i, name, domain: 'RADIO', site: 'S' }));

test('counts are per name, local date and local hour; NOISE excluded', () => {
  const c = hourlyCounts([...at(0, 14, 3), { t: T0 + 14 * 3600, name: 'N', domain: 'NOISE' }]);
  assert.equal(c.X['2026-03-02'][14], 3);
  assert.equal(c.N, undefined);
});

test('7 baseline days at 2/h and a day at 10 → CRITICAL', () => {
  const calarms = [];
  for (let d = 0; d < 7; d++) calarms.push(...at(d, 9, 2));
  calarms.push(...at(7, 9, 10));
  calarms.push(...at(8, 3, 20)); // volume for the total guard, a different hour
  const a = detectAnomalies(hourlyCounts(calarms)).filter((x) => x.hour === 9);
  assert.equal(a.length, 1);
  assert.equal(a[0].severity, 'CRITICAL'); assert.equal(a[0].ratio, 5); assert.equal(a[0].histMax, 2);
});

test('only 5 baseline days → nothing', () => {
  const calarms = [];
  for (let d = 0; d < 5; d++) calarms.push(...at(d, 9, 5));
  calarms.push(...at(5, 9, 40));
  assert.equal(detectAnomalies(hourlyCounts(calarms)).length, 0);
});

const E = await engineRun();
const find = (s) => E.anomalies.find((a) => a.name === s.name && a.date === s.date && a.hour === s.hour);

test('signal 10: planted critical spike found as CRITICAL', () => {
  const a = find(E.truth.spikes.critical);
  assert.ok(a); assert.equal(a.severity, 'CRITICAL');
});

test('signal 11: planted breach found as BREACH', () => {
  const a = find(E.truth.spikes.breach);
  assert.ok(a); assert.equal(a.severity, 'BREACH');
});

test('signal 12: near-miss produces no anomaly', () => {
  assert.equal(find(E.truth.spikes.nearMiss), undefined);
});
