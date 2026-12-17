import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer, resolveName } from '../../alarm-rca/qa.js';
import { createValidation, memoryStore } from '../../alarm-rca/validation.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../../alarm-rca/data/${f}.json`, import.meta.url), 'utf8'));
const db = Object.fromEntries(['meta', 'overview', 'patterns', 'roots', 'anomalies'].map((f) => [f, load(f)]));
db.patternById = new Map(db.patterns.map((p) => [p.id, p]));
const v = () => createValidation({ step: 0.2, cap: 1.6, store: memoryStore() });
const ask = (q, val = v()) => answer(q, db, val);
const NAMES = db.meta.vocab.map((x) => x.name);

test('resolveName: exact name inside a sentence', () => {
  assert.deepEqual(resolveName('why is backhaul link down a root', NAMES), { name: 'Backhaul Link Down' });
});
test('resolveName: alias', () => assert.deepEqual(resolveName('what happens after a mains failure', NAMES), { name: 'AC Supply Lost' }));
test('resolveName: misspelling gives did-you-mean, not a guess', () => {
  const r = resolveName('AC suply lst', NAMES);
  assert.ok(r.didYouMean && r.didYouMean.includes('AC Supply Lost'));
});
test('resolveName: nothing alarm-like gives null', () => assert.equal(resolveName('what is the weather', NAMES), null));

test('WHY_ROOT with the root score as evidence', () => {
  const a = ask('why is AC Supply Lost a root?');
  assert.equal(a.intent, 'WHY_ROOT');
  assert.ok(a.evidence.some((e) => /root/i.test(e.label)));
});
test('CHILDREN_OF lists Site Unreachable for Backhaul Link Down', () => {
  const a = ask('children of backhaul link down');
  assert.equal(a.intent, 'CHILDREN_OF');
  assert.match(a.text, /Site Unreachable/);
});
test('PARENT_OF for a symptom alarm', () => {
  const a = ask('what caused LTE cell out of service');
  assert.equal(a.intent, 'PARENT_OF');
  assert.match(a.text, /Site Unreachable|AC Supply Lost|Backhaul Link Down/);
});
test('SCORE_BREAKDOWN for a named pair shows all four factors', () => {
  const a = ask('score breakdown for AC Supply Lost to Battery Reserve Low');
  assert.equal(a.intent, 'SCORE_BREAKDOWN');
  for (const k of ['Confidence', 'Lift', 'Lag', 'Breadth']) assert.ok(a.evidence.some((e) => e.label.includes(k)), k);
});
test('IS_VALIDATED reflects a Keep', () => {
  const val = v();
  val.keep(db.patterns.find((p) => p.parent === 'AC Supply Lost').id);
  const a = ask('is AC Supply Lost validated?', val);
  assert.equal(a.intent, 'IS_VALIDATED'); assert.match(a.text, /1 kept/);
});
test('TOP_ROOTS returns five roots led by AC Supply Lost', () => {
  const a = ask('top roots');
  assert.equal(a.intent, 'TOP_ROOTS'); assert.equal(a.evidence.length, 5);
  assert.equal(a.evidence[0].label, 'AC Supply Lost');
});
test('ANOMALY_STATUS "today" resolves to the last date in the data', () => {
  const a = ask('anomalies today');
  assert.equal(a.intent, 'ANOMALY_STATUS'); assert.equal(a.window.from, db.meta.lastDate);
});
test('ALARM_STATS over the last 7 days', () => {
  const a = ask('how many Site Unreachable in the last 7 days');
  assert.equal(a.intent, 'ALARM_STATS'); assert.equal(a.window.days, 7); assert.match(a.text, /Site Unreachable/);
});
test('misspelt alarm asks "did you mean"', () => {
  const a = ask('why is AC suply lst a root');
  assert.ok(a.didYouMean.includes('AC Supply Lost'));
});
test('empty question → HELP', () => assert.equal(ask('').intent, 'HELP'));
test('off-topic question → HELP, no throw', () => assert.equal(ask('what is the weather').intent, 'HELP'));
test('intent without an alarm name asks which alarm', () => {
  const a = ask('children of');
  assert.equal(a.intent, 'CHILDREN_OF'); assert.match(a.text, /Which alarm/);
});
