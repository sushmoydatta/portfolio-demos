import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreRoots } from '../../scripts/alarm-rca/engine/rootScore.mjs';
import { tierIncident } from '../../scripts/alarm-rca/engine/tiering.mjs';
import { generated } from './fixture.mjs';

const inc = (id, list) => ({ id, site: 'S', start: list[0][1], end: list.at(-1)[1],
  alarms: list.map(([name, t, domain = 'RADIO']) => ({ name, t, domain, repeats: 1 })) });

test('iteration corrects a root that round 1 got wrong by time order', () => {
  const incidents = [inc('1', [['A', 0], ['B', 60]]), inc('2', [['A', 0], ['B', 60]]), inc('3', [['A', 0], ['B', 60]]),
    inc('skew', [['B', 0], ['A', 3]])];
  const r = scoreRoots(incidents);
  assert.equal(r.firstRootOf.get('skew'), 'B');
  assert.equal(r.rootOf.get('skew'), 'A');
  assert.equal(r.scores.get('A').score, 1);
  assert.ok(r.changedPerRound[1] > 0);
});

test('single-alarm incidents do not count towards root scores', () => {
  const r = scoreRoots([inc('1', [['A', 0]]), inc('2', [['B', 0], ['A', 5]])]);
  assert.equal(r.scores.get('A').root, 0);
});

test('tree: power root, battery secondary, cell outage auxiliary under site unreachable', () => {
  const scores = new Map([['AC', 0.9], ['BRL', 0.3], ['SU', 0.2], ['LTE', 0]].map(([n, s]) => [n, { score: s }]));
  const tree = tierIncident(inc('x', [['AC', 0, 'POWER'], ['BRL', 70, 'POWER'], ['SU', 150], ['LTE', 160]]), scores, 'AC');
  const by = Object.fromEntries(tree.map((n) => [n.name, n]));
  assert.equal(by.AC.tier, 'ROOT'); assert.equal(by.AC.parent, null);
  assert.equal(by.BRL.tier, 'SECONDARY'); assert.equal(by.BRL.parent, 'AC');
  assert.equal(by.LTE.tier, 'AUXILIARY'); assert.equal(by.LTE.parent, 'SU'); assert.equal(by.LTE.lagSec, 10);
});

test('domain tie-break only for near-equal scores: POWER beats RADIO', () => {
  const tree = (rScore) => tierIncident(inc('x', [['X', 0, 'CORE'], ['P', 10, 'POWER'], ['R', 20, 'RADIO']]),
    new Map([['X', { score: 0.9 }], ['P', { score: 0.5 }], ['R', { score: rScore }]]), 'X');
  // 0.52 vs 0.50 is a near-tie: POWER is more root-like, so R hangs under P
  assert.equal(tree(0.52).find((n) => n.name === 'R').parent, 'P');
  // 0.60 vs 0.50 is a real gap: the score wins, so R hangs from the root
  assert.equal(tree(0.6).find((n) => n.name === 'R').parent, 'X');
});

test('generated: AC Supply Lost scores as a root, cell outage as a child', () => {
  const r = scoreRoots(generated().incidents);
  assert.ok(r.scores.get('AC Supply Lost').score > 0.8, String(r.scores.get('AC Supply Lost').score));
  assert.ok(r.scores.get('LTE Cell Out of Service').score < 0.2);
});

test('signal 9: skewed power incidents end with AC Supply Lost as root after iteration', () => {
  const { incidents } = generated();
  const r = scoreRoots(incidents);
  const skewed = incidents.filter((i) => {
    const ac = i.alarms.find((a) => a.name === 'AC Supply Lost'), b = i.alarms.find((a) => a.name === 'Battery Reserve Low');
    return ac && b && b.t < ac.t;
  });
  assert.ok(skewed.length >= 10, `only ${skewed.length} skewed`);
  for (const i of skewed) assert.equal(r.firstRootOf.get(i.id), 'Battery Reserve Low');
  for (const i of skewed) assert.equal(r.rootOf.get(i.id), 'AC Supply Lost');
  assert.ok(r.changedPerRound[1] > 0);
});
