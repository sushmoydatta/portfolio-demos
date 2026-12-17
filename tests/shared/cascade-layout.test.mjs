import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { layoutCascade } from '../../shared/cascade-layout.js';

const walk = JSON.parse(readFileSync(new URL('../../alarm-rca/data/walkthrough.json', import.meta.url), 'utf8')).tree;
const row = (name, tier, t, parent = null) => ({ name, domain: 'RADIO', tier, t, parent, lagSec: 0 });

test('ROOT is highest and alone at y=1', () => {
  const { nodes } = layoutCascade(walk);
  const top = nodes.filter((n) => n.y === 1);
  assert.equal(top.length, 1);
  assert.equal(top[0].tier, 'ROOT');
  assert.ok(nodes.every((n) => n.y <= 1));
});

test('earlier-than-root secondary gets negative x', () => {
  const { nodes } = layoutCascade(walk);
  const sec = nodes.find((n) => n.tier === 'SECONDARY');
  assert.ok(sec.t < walk[0].t);
  assert.ok(sec.x < 0, `x=${sec.x}`);
  assert.equal(nodes.find((n) => n.tier === 'ROOT').x, 0);
});

test('one-node tree has finite coordinates', () => {
  const { nodes, links } = layoutCascade([row('A', 'ROOT', 100)]);
  assert.equal(nodes.length, 1);
  for (const k of ['x', 'y', 'z']) assert.ok(Number.isFinite(nodes[0][k]), k);
  assert.equal(links.length, 0);
});

test('siblings at the same time get different z', () => {
  const { nodes } = layoutCascade([row('A', 'ROOT', 100), row('B', 'AUXILIARY', 150, 'A'), row('C', 'AUXILIARY', 150, 'A'), row('D', 'AUXILIARY', 150, 'A')]);
  const zs = nodes.filter((n) => n.tier === 'AUXILIARY').map((n) => n.z);
  assert.equal(new Set(zs).size, 3);
});

test('one link per non-root node, parent named', () => {
  const { links } = layoutCascade(walk);
  assert.equal(links.length, walk.length - 1);
  for (const l of links) assert.ok(walk.some((n) => n.name === l.from), l.from);
  assert.ok(links.every((l) => l.delayMs > 0));
});

test('all coordinates finite and within [-1,1]', () => {
  const { nodes } = layoutCascade(walk);
  for (const n of nodes) for (const k of ['x', 'y', 'z']) assert.ok(Number.isFinite(n[k]) && Math.abs(n[k]) <= 1, `${n.name} ${k}=${n[k]}`);
  assert.deepEqual(nodes.map((n) => n.order).sort((a, b) => a - b), nodes.map((_, i) => i));
});
