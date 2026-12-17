// Small hand-drawn SVG chart helpers shared by the demos. Each returns SVG markup as a string, sized
// by viewBox so it scales to its container. Every mark carries a <title> so hovering shows its value.
// Colours are passed in (CSS variables are fine); text uses the page's text colours, never series colours.

import { layoutCascade } from './cascade-layout.js';
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (v) => (Math.abs(v) >= 1000 ? v.toLocaleString('en-US') : String(Math.round(v * 100) / 100));
const niceMax = (m) => {
  if (!(m > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(m)), f = m / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
};
const open = (w, h, label) => `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(label || 'chart')}" xmlns="http://www.w3.org/2000/svg">`;

function yAxis(max, x0, x1, top, bottom, ticks = 4) {
  let s = '';
  for (let i = 0; i <= ticks; i++) {
    const v = (max / ticks) * i, y = bottom - ((bottom - top) * i) / ticks;
    s += `<line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" class="grid"/>`;
    s += `<text x="${x0 - 6}" y="${y + 4}" text-anchor="end" class="tick">${fmt(v)}</text>`;
  }
  return s;
}

/** Vertical bars, or horizontal with opts.horizontal (long labels on the left). */
export function bars(data, { width = 600, height = 220, color = 'var(--series-1)', horizontal = false, label = 'bar chart', valueSuffix = '' } = {}) {
  if (!data.length) return `${open(width, 40, label)}<text x="0" y="24" class="tick">No data</text></svg>`;
  if (horizontal) {
    const rowH = 22, left = 190, h = data.length * rowH + 8;
    const max = niceMax(Math.max(...data.map((d) => d.value)));
    let s = open(width, h, label);
    data.forEach((d, i) => {
      const y = 4 + i * rowH, w = ((width - left - 50) * d.value) / max;
      s += `<g><title>${esc(d.label)}: ${fmt(d.value)}${valueSuffix}</title>`;
      s += `<text x="${left - 8}" y="${y + 14}" text-anchor="end" class="lbl">${esc(d.label)}</text>`;
      s += `<rect x="${left}" y="${y + 3}" width="${Math.max(w, 1)}" height="${rowH - 8}" rx="3" fill="${d.color || color}"/>`;
      s += `<text x="${left + Math.max(w, 1) + 6}" y="${y + 14}" class="val">${fmt(d.value)}</text></g>`;
    });
    return s + '</svg>';
  }
  const left = 44, right = 8, top = 10, bottom = height - 24;
  const max = niceMax(Math.max(...data.map((d) => d.value)));
  const bw = (width - left - right) / data.length;
  let s = open(width, height, label) + yAxis(max, left, width - right, top, bottom);
  data.forEach((d, i) => {
    const h = ((bottom - top) * d.value) / max, x = left + i * bw + 1;
    s += `<g><title>${esc(d.label)}: ${fmt(d.value)}${valueSuffix}</title><rect x="${x}" y="${bottom - h}" width="${Math.max(bw - 2, 1)}" height="${h}" rx="2" fill="${d.color || color}"/>`;
    s += `<rect x="${x}" y="${top}" width="${Math.max(bw - 2, 1)}" height="${bottom - top}" fill="transparent"/></g>`;
    if (data.length <= 12 || i % Math.ceil(data.length / 12) === 0) s += `<text x="${x + bw / 2}" y="${height - 6}" text-anchor="middle" class="tick">${esc(d.label)}</text>`;
  });
  return s + `<line x1="${left}" x2="${width - right}" y1="${bottom}" y2="${bottom}" class="axis"/></svg>`;
}

/** Stacked vertical bars: categories along x, series [{name, color, values[]}] stacked with 2px gaps. */
export function stacked(categories, series, { width = 600, height = 220, label = 'stacked bar chart', tickEvery = 1 } = {}) {
  const left = 44, right = 8, top = 10, bottom = height - 24;
  const totals = categories.map((_, i) => series.reduce((s, r) => s + (r.values[i] || 0), 0));
  const max = niceMax(Math.max(0, ...totals));
  const bw = (width - left - right) / Math.max(categories.length, 1);
  let s = open(width, height, label) + yAxis(max, left, width - right, top, bottom);
  categories.forEach((c, i) => {
    let y = bottom;
    const tip = `${esc(c)} — ${series.filter((r) => r.values[i]).map((r) => `${esc(r.name)} ${fmt(r.values[i])}`).join(', ')} (total ${fmt(totals[i])})`;
    s += `<g><title>${tip}</title>`;
    for (const r of series) {
      const v = r.values[i] || 0;
      if (!v) continue;
      const h = ((bottom - top) * v) / max;
      s += `<rect x="${left + i * bw + 1}" y="${y - h}" width="${Math.max(bw - 2, 1)}" height="${Math.max(h - 2, 0.5)}" fill="${r.color}"/>`;
      y -= h;
    }
    s += `<rect x="${left + i * bw}" y="${top}" width="${bw}" height="${bottom - top}" fill="transparent"/></g>`;
    if (i % tickEvery === 0) s += `<text x="${left + i * bw + bw / 2}" y="${height - 6}" text-anchor="middle" class="tick">${esc(c)}</text>`;
  });
  return s + `<line x1="${left}" x2="${width - right}" y1="${bottom}" y2="${bottom}" class="axis"/></svg>`;
}

/** Lines: series [{name, color, values[]}], shared x labels. */
export function line(series, { width = 600, height = 200, labels = [], label = 'line chart', tickEvery = 1 } = {}) {
  const left = 44, right = 12, top = 10, bottom = height - 24;
  const n = Math.max(1, ...series.map((s) => s.values.length));
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const x = (i) => left + (n === 1 ? (width - left - right) / 2 : ((width - left - right) * i) / (n - 1));
  const y = (v) => bottom - ((bottom - top) * v) / max;
  let s = open(width, height, label) + yAxis(max, left, width - right, top, bottom);
  for (const sr of series) {
    if (sr.values.length > 1) s += `<polyline fill="none" stroke="${sr.color || 'var(--series-1)'}" stroke-width="2" points="${sr.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>`;
    sr.values.forEach((v, i) => { s += `<circle cx="${x(i)}" cy="${y(v)}" r="${sr.values.length > 40 ? 1.5 : 3}" fill="${sr.color || 'var(--series-1)'}"><title>${esc(labels[i] ?? i)} · ${esc(sr.name)}: ${fmt(v)}</title></circle>`; });
  }
  labels.forEach((l, i) => { if (i % tickEvery === 0) s += `<text x="${x(i)}" y="${height - 6}" text-anchor="middle" class="tick">${esc(l)}</text>`; });
  return s + `<line x1="${left}" x2="${width - right}" y1="${bottom}" y2="${bottom}" class="axis"/></svg>`;
}

/** Historical min–max band (area) with the chosen day's actual counts (line + dots). */
export function band({ min, max, actual }, { width = 600, height = 220, labels = [], label = 'band chart', color = 'var(--series-1)', flag = () => false } = {}) {
  const left = 44, right = 12, top = 10, bottom = height - 24, n = Math.max(actual.length, 1);
  const top_ = niceMax(Math.max(0, ...max, ...actual));
  const x = (i) => left + (n === 1 ? 0 : ((width - left - right) * i) / (n - 1));
  const y = (v) => bottom - ((bottom - top) * v) / top_;
  let s = open(width, height, label) + yAxis(top_, left, width - right, top, bottom);
  const up = max.map((v, i) => `${x(i)},${y(v)}`), down = min.map((v, i) => `${x(i)},${y(v)}`).reverse();
  s += `<path d="M${[...up, ...down].join(' L')} Z" class="band-area"/>`;
  s += `<path d="M${actual.map((v, i) => `${x(i)},${y(v)}`).join(' L')}" fill="none" stroke="${color}" stroke-width="2"/>`;
  actual.forEach((v, i) => {
    const f = flag(i);
    s += `<circle cx="${x(i)}" cy="${y(v)}" r="${f ? 5 : 3}" fill="${f ? 'var(--status-critical)' : color}" stroke="var(--surface-1)" stroke-width="2"><title>${esc(labels[i] ?? i)}: ${fmt(v)} (normal range ${fmt(min[i])}–${fmt(max[i])})</title></circle>`;
  });
  labels.forEach((l, i) => { if (i % 3 === 0) s += `<text x="${x(i)}" y="${height - 6}" text-anchor="middle" class="tick">${esc(l)}</text>`; });
  return s + `<line x1="${left}" x2="${width - right}" y1="${bottom}" y2="${bottom}" class="axis"/></svg>`;
}

/** Score ring 0..1 with the percentage in the middle. */
export function ring(value, { size = 44, color = 'var(--series-1)', label = 'score' } = {}) {
  const v = Math.min(1, Math.max(0, Number(value) || 0)), r = size / 2 - 4, c = 2 * Math.PI * r;
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg" style="flex:none"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" class="ring-track" stroke-width="4"/>`
    + `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(c * v).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`
    + `<text x="${size / 2}" y="${size / 2 + 4}" text-anchor="middle" class="ring-text">${Math.round(v * 100)}</text></svg>`;
}

/** Flat cause tree (the 3D cascade's fallback and readable twin): tier top→bottom, time left→right.
 *  Labels never overlap: each goes above its node, and is pushed down (with a leader line) if it would collide. */
export function tree(rows, { width = 640, height = 300, color = () => 'var(--series-1)', label = 'incident cause tree' } = {}) {
  const { nodes, links } = layoutCascade(rows);
  const left = 92, right = 24, top = 34, bottom = 40, CH = 6.6, LH = 15;
  const plotH = height - top - bottom;
  const px = (n) => left + ((n.x + 1) / 2) * (width - left - right);
  const py = (n) => top + ((1 - n.y) / 2) * plotH + (n.tier === 'ROOT' ? 0 : n.z * 18);
  const at = new Map(nodes.map((n) => [n.name, n]));

  // Place labels in time order, greedily, against every label and node already placed.
  const placed = [], marks = nodes.map((n) => ({ x0: px(n) - 9, x1: px(n) + 9, y0: py(n) - 9, y1: py(n) + 9 }));
  const hits = (b) => [...placed, ...marks].some((q) => b.x0 < q.x1 && q.x0 < b.x1 && b.y0 < q.y1 && q.y0 < b.y1);
  const lab = new Map();
  for (const n of nodes.slice().sort((p, q) => p.order - q.order)) {
    const w = n.name.length * CH, cx = px(n), cy = py(n);
    const x0 = Math.min(Math.max(cx - w / 2, 4), width - right - w);
    let y = cy - 12;
    for (let k = 0; k < 40; k++) {
      const box = { x0, x1: x0 + w, y0: y - 12, y1: y + 2 };
      if (!hits(box)) { placed.push(box); break; }
      y = k === 0 ? cy + 24 : y + LH;
    }
    lab.set(n.name, { x: x0, y, far: Math.abs(y - (cy - 12)) > 2 });
  }
  const H = Math.max(height, Math.max(...[...lab.values()].map((l) => l.y)) + bottom - 8);

  let s = open(width, H, label);
  [['ROOT', 1], ['SECONDARY', 0], ['AUXILIARY', -1]].forEach(([t, y]) => {
    const yy = top + ((1 - y) / 2) * plotH;
    s += `<line x1="${left - 6}" x2="${width - right}" y1="${yy}" y2="${yy}" class="grid"/><text x="8" y="${yy + 4}" class="tick">${t}</text>`;
  });
  for (const l of links) {
    const a = at.get(l.from), b = at.get(l.to);
    if (!a || !b) continue;
    const [x1, y1, x2, y2] = [px(a), py(a), px(b), py(b)];
    s += `<path d="M${x1},${y1} C${x1},${(y1 + y2) / 2} ${x2},${(y1 + y2) / 2} ${x2},${y2}" fill="none" stroke="var(--holo-edge-hi, var(--axis))" stroke-width="1.5"/>`;
  }
  for (const n of nodes) {
    const x = px(n), y = py(n), r = n.tier === 'ROOT' ? 9 : n.tier === 'SECONDARY' ? 7 : 5.5, L = lab.get(n.name);
    const lagTxt = n.tier === 'ROOT' ? 'root' : `${n.lagSec >= 0 ? '+' : '−'}${Math.abs(Math.round(n.lagSec))} s`;
    if (L.far) s += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(L.x + 2).toFixed(1)}" y2="${(L.y - 5).toFixed(1)}" class="grid"/>`;
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${color(n.domain)}" stroke="var(--holo-page, var(--surface-1))" stroke-width="2"><title>${esc(n.name)} · ${esc(n.domain)} · ${n.tier} · ${lagTxt}</title></circle>`;
    s += `<text x="${L.x.toFixed(1)}" y="${L.y.toFixed(1)}" text-anchor="start" class="lbl">${esc(n.name)}</text>`;
  }
  return s + `<text x="${width - right}" y="${H - 8}" text-anchor="end" class="tick">time from root →</text></svg>`;
}
