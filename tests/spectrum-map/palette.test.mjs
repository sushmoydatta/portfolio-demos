// Operator palette on the cream drawing sheet. Reads the tokens from styles.css so CSS and test cannot drift.
// Contrast: WCAG 2.x relative-luminance ratio (same maths as tests/shared/contrast.test.mjs).
// CVD separation: simulate deuteranopia, protanopia, tritanopia with Machado et al. 2009 (severity 1.0)
// matrices applied in linear sRGB, convert to OKLab, require deltaE (Euclidean) x 100 >= 8 for each
// adjacent pair in the order GP, Robi, Banglalink, Teletalk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../spectrum-map/styles.css', import.meta.url), 'utf8');
const token = (name) => {
  const m = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\b`));
  assert.ok(m, `${name} must be a #rrggbb token in spectrum-map/styles.css`);
  return m[1].toLowerCase();
};
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const rgb = (hex) => [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
const lum = (hex) => { const [r, g, b] = rgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const MACHADO = {
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
const mul = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
const clamp = (v) => Math.min(1, Math.max(0, v));
const oklab = ([r, g, b]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const dE = (a, b) => 100 * Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]));

const paper = () => token('--paper');
const ops = () => [['GP', '--op-gp'], ['Robi', '--op-robi'], ['Banglalink', '--op-banglalink'], ['Teletalk', '--op-teletalk']].map(([n, t]) => [n, token(t)]);

for (const [name, hex] of ops()) {
  test(`${name} ${hex} on paper >= 3:1`, () => {
    const r = ratio(hex, paper());
    assert.ok(r >= 3, `${name} ${hex} on ${paper()} = ${r.toFixed(2)}:1`);
  });
}
test('ink on paper >= 4.5:1', () => {
  const r = ratio(token('--ink'), paper());
  assert.ok(r >= 4.5, `ink on paper = ${r.toFixed(2)}:1`);
});
test('adjacent operator pairs are CVD-separable (deltaE x100 >= 8)', () => {
  const o = ops();
  for (let i = 0; i < o.length - 1; i++) {
    const [na, a] = o[i], [nb, b] = o[i + 1];
    for (const [mode, M] of Object.entries(MACHADO)) {
      const sim = (h) => mul(M, rgb(h)).map(clamp);
      const d = dE(sim(a), sim(b));
      assert.ok(d >= 8, `${na}/${nb} under ${mode}: deltaE ${d.toFixed(1)} < 8`);
    }
  }
});

test('--ink-soft and --stamp-red >= 4.5:1 on paper', () => {
  for (const t of ['--ink-soft', '--stamp-red']) {
    const r = ratio(token(t), paper());
    assert.ok(r >= 4.5, `${t} on paper = ${r.toFixed(2)}:1`);
  }
});
test('print block forces print-color-adjust: exact on hatch, swatch, banner, primary button, sheet content', () => {
  const start = css.indexOf('@media print');
  assert.ok(start >= 0, 'print block exists');
  const block = css.slice(start);
  assert.match(block, /print-color-adjust:\s*exact/);
  for (const sel of ['.hatch', '.swatch', '.scenario-banner', '.btn-primary', '.sheet *']) {
    const re = new RegExp(`[^{}]*${sel.replace(/[.*]/g, '\\$&')}[^{}]*\\{[^}]*print-color-adjust:\\s*exact`);
    assert.match(block, re, `${sel} needs print-color-adjust: exact`);
  }
});
test('no font-size below 11px', () => {
  const sizes = [...css.matchAll(/font-size:\s*([\d.]+)(px|rem|em)/g)].map((m) => [m[0], +m[1] * (m[2] === 'px' ? 1 : 16)]);
  const shorthand = [...css.matchAll(/font:\s*(?:[\w]+\s+)*?([\d.]+)(px|rem)\b/g)].map((m) => [m[0], +m[1] * (m[2] === 'px' ? 1 : 16)]);
  assert.ok(sizes.length + shorthand.length > 5);
  for (const [s, px] of [...sizes, ...shorthand]) assert.ok(px >= 11, `${s} is ${px}px < 11px`);
});
