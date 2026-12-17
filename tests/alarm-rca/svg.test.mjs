import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bars, line, band, ring, stacked } from '../../shared/svg.js';

const valid = (s) => { assert.match(s, /^<svg[\s\S]*<\/svg>$/); assert.ok(!s.includes('NaN'), 'contains NaN'); };

test('bars with no data still returns a valid svg', () => valid(bars([])));
test('bars with all-zero values has no NaN', () => valid(bars([{ label: 'a', value: 0 }, { label: 'b', value: 0 }])));
test('bars carries a tooltip title per bar', () => {
  const s = bars([{ label: 'Ashmere', value: 12 }]);
  valid(s); assert.match(s, /<title>Ashmere: 12<\/title>/);
});
test('ring shows the percentage', () => { const s = ring(0.73); valid(s); assert.match(s, />73</); });
test('ring clamps out-of-range values', () => { assert.match(ring(1.4), />100</); assert.match(ring(-1), />0</); });
test('band draws the min–max area and the actual line: two paths', () => {
  const s = band({ min: [0, 1, 0], max: [2, 3, 2], actual: [1, 9, 1] });
  valid(s); assert.equal(s.match(/<path /g).length, 2);
});
test('line with one series and one point is valid', () => valid(line([{ name: 'x', values: [3] }])));
test('stacked bars escape labels', () => {
  const s = stacked(['d1'], [{ name: '<b>', color: '#fff', values: [2] }]);
  valid(s); assert.ok(!s.includes('<b>'));
});

// ---- tree (flat fallback for the 3D cascade)
import { tree as treeSvg } from '../../shared/svg.js';
const TREE = [
  { name: 'Root <b>', domain: 'POWER', t: 100, parent: null, tier: 'ROOT', lagSec: 0 },
  { name: 'Kid A', domain: 'RADIO', t: 90, parent: 'Root <b>', tier: 'SECONDARY', lagSec: -10 },
  { name: 'Kid B', domain: 'RADIO', t: 200, parent: 'Kid A', tier: 'AUXILIARY', lagSec: 110 },
];

test('tree: one circle per node', () => {
  assert.equal((treeSvg(TREE).match(/<circle/g) || []).length, 3);
});

test('tree: escapes names', () => {
  const s = treeSvg(TREE);
  assert.ok(!s.includes('Root <b>'));
  assert.ok(s.includes('Root &lt;b&gt;'));
});

test('tree: one path per link', () => {
  assert.equal((treeSvg(TREE).match(/<path/g) || []).length, 2);
});

test('tree: labels of a bunched incident do not overlap', () => {
  const w = JSON.parse(readFileSync(new URL('../../alarm-rca/data/incidents.json', import.meta.url), 'utf8'))[0].tree;
  const s = treeSvg(w);
  const boxes = [...s.matchAll(/<text x="([\d.]+)" y="([\d.]+)" text-anchor="(\w+)" class="lbl">([^<]*)<\/text>/g)].map(([, x, y, a, t]) => {
    const wd = t.length * 6.6, x0 = a === 'start' ? +x : a === 'end' ? +x - wd : +x - wd / 2;
    return { t, x0, x1: x0 + wd, y0: +y - 12, y1: +y + 2 };
  });
  assert.equal(boxes.length, w.length);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1), `${a.t} overlaps ${b.t}`);
  }
});
