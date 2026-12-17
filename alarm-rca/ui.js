// Small display helpers shared by the views.
export { esc } from '../shared/svg.js';
const DOMAIN_VAR = { POWER: '--d-power', TRANSPORT: '--d-transport', CORE: '--d-core', RADIO: '--d-radio', PERF: '--d-perf', OSS: '--d-oss', NOISE: '--d-noise', OTHER: '--d-other' };
export const DOMAIN_ORDER = ['RADIO', 'POWER', 'TRANSPORT', 'CORE', 'PERF', 'OSS', 'NOISE'];
export const domainColor = (d) => `var(${DOMAIN_VAR[d] || '--d-other'})`;
export const domainBadge = (d) => `<span class="dom" style="background:${domainColor(d)}">${d}</span>`;
export const n = (v) => Number(v).toLocaleString('en-US');
export const pct = (v) => `${Math.round(v * 100)}%`;
export const fixed = (v, d = 2) => Number(v).toFixed(d);
export const legend = (items) => `<div class="legend">${items.map(([label, color]) => `<span><i style="background:${color}"></i>${label}</span>`).join('')}</div>`;
// Local time in the demo's made-up zone (UTC+05:00).
export const localTime = (t) => new Date((t + 5 * 3600) * 1000).toISOString().replace('T', ' ').slice(0, 19);
export const shortDate = (iso) => { const [, m, d] = iso.split('-'); return `${+d} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m - 1]}`; };
export const lag = (s) => (Math.abs(s) >= 90 ? `${(s / 60).toFixed(1)} min` : `${Math.round(s)} s`);
// Acknowledged anomalies (by card key), saved like validation; memory-only if storage is blocked.
const ACK_KEY = 'arca.ack';
let ackMem = null;
export const cardKey = (a) => `${a.name}|${a.date}|${a.hour}`;
export function acks() {
  if (ackMem) return ackMem;
  try { ackMem = new Set(JSON.parse(localStorage.getItem(ACK_KEY) || '[]')); } catch { ackMem = new Set(); }
  return ackMem;
}
export function setAck(key, on) {
  const s = acks();
  on ? s.add(key) : s.delete(key);
  try { localStorage.setItem(ACK_KEY, JSON.stringify([...s])); } catch { /* memory only */ }
}
// Chart widths in px for the current layout, so chart text renders at its real size on any screen.
export function chartWidths(el) {
  const full = Math.max(300, Math.round(el.clientWidth - 34));
  return { full, half: window.innerWidth > 900 ? Math.round((el.clientWidth - 16) / 2 - 34) : full };
}
