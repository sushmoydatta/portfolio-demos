// Text inks must stay readable on the darkest Holo Glass panel surface.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../shared/tokens.css', import.meta.url), 'utf8');
const token = (name) => {
  const m = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\b`));
  assert.ok(m, `${name} must be a #rrggbb token in tokens.css`);
  return m[1];
};
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const surface = () => token('--holo-glass-solid');
for (const [name, min] of [['--text-primary', 4.5], ['--text-secondary', 4.5], ['--holo-hud', 4.5], ['--text-muted', 3], ['--holo-dim', 3]]) {
  test(`${name} on glass ≥ ${min}:1`, () => {
    const r = ratio(token(name), surface());
    assert.ok(r >= min, `${name} ${token(name)} on ${surface()} = ${r.toFixed(2)}:1`);
  });
}
