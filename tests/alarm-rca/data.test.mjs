import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeAll } from '../../scripts/gen-alarm-rca.mjs';
import { engineRun } from './fixture.mjs';

const dirA = mkdtempSync(join(tmpdir(), 'arca-a-')), dirB = mkdtempSync(join(tmpdir(), 'arca-b-'));
const resA = writeAll(dirA);
writeAll(dirB);
const FILES = ['meta.json', 'overview.json', 'patterns.json', 'roots.json', 'anomalies.json', 'walkthrough.json', 'incidents.json'];
const load = (f) => JSON.parse(readFileSync(join(dirA, f), 'utf8'));

test('writes exactly the seven data files', () => {
  assert.deepEqual(readdirSync(dirA).sort(), FILES.slice().sort());
});

test('two runs give byte-identical files', () => {
  for (const f of FILES) assert.ok(readFileSync(join(dirA, f)).equals(readFileSync(join(dirB, f))), f);
});

test('total size under 2 MB', () => {
  const total = resA.files.reduce((s, f) => s + f.bytes, 0);
  assert.ok(total < 2 * 1024 * 1024, `${total} bytes`);
});

test('no file leaks the generator truth', () => {
  for (const f of FILES) assert.ok(!readFileSync(join(dirA, f), 'utf8').includes('truth'), f);
});

test('pattern ids are unique', () => {
  const p = load('patterns.json');
  assert.equal(new Set(p.map((x) => x.id)).size, p.length);
});

test('anomaly counts cover every alarm name used in patterns', () => {
  const { counts } = load('anomalies.json');
  for (const p of load('patterns.json')) { assert.ok(counts[p.parent], p.parent); assert.ok(counts[p.child], p.child); }
});

test('walkthrough traces one incident through every stage', () => {
  const w = load('walkthrough.json');
  for (const k of ['raw', 'classified', 'incident', 'rootRounds', 'tree', 'patterns']) assert.ok(w[k], k);
  assert.ok(w.raw.some((a) => /Door Open|Licence|Heartbeat/.test(a.name)), 'walkthrough should show a noise alarm being dropped');
  assert.notEqual(w.rootRounds[0].root, w.rootRounds.at(-1).root, 'walkthrough should show iteration correcting the root');
});

test('meta records the demo thresholds', () => {
  const { thresholds } = load('meta.json');
  assert.deepEqual(
    [thresholds.gapSec, thresholds.breach, thresholds.critical, thresholds.minDays, thresholds.minTotal, thresholds.keepStep, thresholds.keepCap],
    [240, 2.5, 4, 7, 30, 0.2, 1.6]);
});

test('incidents: one example per confident root, same order', () => {
  assert.deepEqual(load('incidents.json').map((x) => x.root), load('roots.json').confident.map((r) => r.name));
});

test('incidents: tree starts with the ROOT of that root', () => {
  for (const x of load('incidents.json')) {
    assert.equal(x.tree[0].tier, 'ROOT', x.root);
    assert.equal(x.tree[0].name, x.root);
    assert.ok(x.tree.length >= 2, x.root);
    for (const k of ['id', 'site', 'region', 'vendor', 'start', 'domain']) assert.ok(x[k] !== undefined, k);
  }
});

test('incidents: chosen deterministically (most alarms, then earliest)', async () => {
  const E = await engineRun();
  for (const x of load('incidents.json')) {
    const cands = E.incidents.filter((i) => E.trees.has(i.id) && E.rootScores.rootOf.get(i.id) === x.root);
    cands.sort((a, b) => E.trees.get(b.id).length - E.trees.get(a.id).length || a.start - b.start || (a.id < b.id ? -1 : 1));
    assert.equal(x.id, cands[0].id, x.root);
  }
});
