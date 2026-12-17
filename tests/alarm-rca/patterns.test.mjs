import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engineRun } from './fixture.mjs';

const E = await engineRun();
const { patterns, report, truth } = E;
const rankOf = (p) => patterns.indexOf(p);
const find = (parent, child) => patterns.filter((p) => p.parent === parent && p.child === child)
  .sort((a, b) => b.score - a.score)[0];

test('no pattern score is NaN and patterns are sorted by score', () => {
  for (const p of patterns) assert.ok(Number.isFinite(p.score), p.id);
  for (let i = 1; i < patterns.length; i++) assert.ok(patterns[i - 1].score >= patterns[i].score);
});

test('pattern ids are unique', () => {
  assert.equal(new Set(patterns.map((p) => p.id)).size, patterns.length);
});

test('signal 1: AC Supply Lost is the top confident root, POWER with RADIO children', () => {
  const top = report.confident[0];
  assert.equal(top.name, 'AC Supply Lost');
  assert.equal(top.domain, 'POWER');
  assert.ok(top.children.some((c) => c.childDomain === 'RADIO'));
});

test('signal 2: Backhaul Link Down is a confident root with Site Unreachable as a child', () => {
  const r = report.confident.find((x) => x.name === 'Backhaul Link Down');
  assert.ok(r, 'not confident');
  assert.ok(r.children.some((c) => c.child === 'Site Unreachable'));
});

test('signal 3: Clock Sync Lost → Throughput Degraded exists and ranks below the top power and backhaul patterns', () => {
  const clock = find('Clock Sync Lost', 'Throughput Degraded');
  assert.ok(clock);
  const topPower = patterns.find((p) => p.parent === 'AC Supply Lost');
  const topBackhaul = patterns.find((p) => p.parent === 'Backhaul Link Down');
  assert.ok(rankOf(clock) > rankOf(topPower) && rankOf(clock) > rankOf(topBackhaul));
});

test('signal 4: the common child Counter Collection Gap has a low lift factor and stays out of the top 10', () => {
  const decoys = patterns.filter((p) => p.child === 'Counter Collection Gap');
  assert.ok(decoys.length > 0);
  for (const p of decoys) {
    assert.ok(p.liftFactor < 0.2, `${p.id} liftFactor ${p.liftFactor}`);
    assert.ok(rankOf(p) >= 10, `${p.id} rank ${rankOf(p)}`);
  }
});

test('signal 5: the coincidence pair has an inconsistent lag and stays out of the top 10', () => {
  const [a, b] = truth.coincidencePair;
  const p = find(a, b);
  const power = find('AC Supply Lost', 'Battery Reserve Low');
  assert.ok(p && power);
  assert.ok(p.lagFactor < power.lagFactor / 2, `${p.lagFactor} vs ${power.lagFactor}`);
  assert.ok(rankOf(p) >= 10, `rank ${rankOf(p)}`);
});

test('signal 6: the one-site fluke has breadth < 0.15 and stays out of the top 10', () => {
  const [a, b] = truth.flukePair;
  const p = find(a, b);
  assert.ok(p);
  assert.equal(p.sites, 1);
  assert.ok(p.breadthFactor < 0.15);
  assert.ok(rankOf(p) >= 10, `rank ${rankOf(p)}`);
});
