// Pure helpers for the Operator comparison and Timeline views. No DOM.
// Spectrum figures come from layout.js (which calls calc.js); this file only groups and arranges them.
import { overviewFigures, splitPending } from './layout.js';

/** Per-operator totals (pilot excluded), MHz per million subscribers, coverage/capacity, and the subscriber month used. */
export function comparisonFigures(view) {
  const f = overviewFigures(view);
  const months = [...new Set(f.operators.map((o) => o.subs?.month).filter(Boolean))].sort();
  return {
    month: months.at(-1) ?? null,
    monthsDiffer: months.length > 1,
    operators: f.operators.map((o) => ({ id: o.id, name: o.name, totalMHz: o.totalMHz, perMillion: o.perMillion, coverage: o.coverage, capacity: o.capacity, subs: o.subs })),
  };
}

const LOWER = new Set(['drop_2g_pct', 'drop_volte_pct']);
const NAMES = {
  lte_dl_mbps: '4G download speed', all_dl_mbps: 'Download speed, all technologies',
  nr_dl_mbps: '5G download speed', drop_2g_pct: '2G call-drop rate', drop_volte_pct: 'VoLTE call-drop rate',
};
const ORDER = Object.keys(NAMES);

/** "8.23 Mbps"; a missing value reads "no data", never 0. */
export function valueLabel(value, unit) {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'no data';
  return `${Number(value.toPrecision(3))} ${unit}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-07" -> "July 2026"; "2025-10-01/2025-12-29" -> "1 October 2025 to 29 December 2025"; anything else unchanged. */
export function formatPeriod(p) {
  const day = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d); return m && +m[2] >= 1 && +m[2] <= 12 ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : null; };
  const month = (d) => { const m = /^(\d{4})-(\d{2})$/.exec(d); return m && +m[2] >= 1 && +m[2] <= 12 ? `${MONTHS[+m[2] - 1]} ${m[1]}` : null; };
  const parts = String(p ?? '').split('/');
  if (parts.length === 2 && day(parts[0]) && day(parts[1])) return `${day(parts[0])} to ${day(parts[1])}`;
  return month(p) ?? day(p) ?? String(p ?? '');
}

/** One group per metric + publisher + period. Each group has its own scale (widthFrac is relative to its own maximum). */
export function outcomeGroups(outcomes) {
  const map = new Map();
  for (const o of outcomes) {
    const key = `${o.metric}|${o.publisher}|${o.period}`;
    if (!map.has(key)) map.set(key, { key, metric: o.metric, publisher: o.publisher, period: o.period, method: o.method, unit: o.unit, rows: [], sources: [] });
    const g = map.get(key);
    g.rows.push({ operator: o.operator, value: o.value ?? null });
    for (const s of o.sources ?? []) if (!g.sources.includes(s)) g.sources.push(s);
  }
  return [...map.values()]
    .sort((a, b) => ORDER.indexOf(a.metric) - ORDER.indexOf(b.metric) || a.publisher.localeCompare(b.publisher) || a.period.localeCompare(b.period))
    .map((g) => {
      const max = Math.max(0, ...g.rows.map((r) => r.value ?? 0));
      return {
        ...g,
        title: NAMES[g.metric] ?? g.metric,
        direction: LOWER.has(g.metric) ? 'lower is better' : 'higher is better',
        periodLabel: formatPeriod(g.period),
        caption: `${g.publisher} \u00b7 ${formatPeriod(g.period)} \u00b7 ${g.method}`,
        rows: g.rows.map((r) => ({ ...r, label: valueLabel(r.value, g.unit), widthFrac: r.value === null || max <= 0 ? null : r.value / max })),
      };
    });
}

/** Timeline lanes: done events by year (oldest year first), pending split like the Overview, and horizon items (never facts). */
export function timelineLanes(events, asOf) {
  const byYear = new Map();
  for (const e of events.filter((x) => x.status === 'done').sort((a, b) => a.date.localeCompare(b.date))) {
    const y = Number(e.date.slice(0, 4));
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(e);
  }
  const { awaiting, upcoming } = splitPending(events, asOf);
  return {
    years: [...byYear.entries()].sort((a, b) => a[0] - b[0]).map(([year, evs]) => ({ year, events: evs })),
    awaiting, upcoming,
    horizon: events.filter((e) => e.status === 'horizon'),
  };
}
