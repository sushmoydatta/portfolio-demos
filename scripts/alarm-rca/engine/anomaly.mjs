// Stage 7 — anomaly radar. Counts each alarm per local date and hour of day, then compares every hour
// with the same hour on every *other* day (leave-the-day-out baseline, so a spike cannot hide itself).
//   BREACH    count ≥ 2.5 × the historical max for that hour
//   CRITICAL  count ≥ 4 × the historical max
// Guards: at least `minDays` other days with the alarm, and at least `minTotal` occurrences in total.
const TZ_OFFSET_S = 5 * 3600; // UTC+05:00
const local = (t) => new Date((t + TZ_OFFSET_S) * 1000);

/** CAlarm[] → { [name]: { [YYYY-MM-DD]: number[24] } }, NOISE excluded. */
export function hourlyCounts(calarms) {
  const out = {};
  for (const a of calarms) {
    if (a.domain === 'NOISE') continue;
    const d = local(a.t), date = d.toISOString().slice(0, 10);
    ((out[a.name] ||= {})[date] ||= new Array(24).fill(0))[d.getUTCHours()]++;
  }
  return out;
}

export function detectAnomalies(counts, { breach = 2.5, critical = 4, minDays = 7, minTotal = 30 } = {}) {
  const out = [];
  for (const name of Object.keys(counts).sort()) {
    const byDate = counts[name];
    const dates = Object.keys(byDate).sort();
    const total = dates.reduce((s, d) => s + byDate[d].reduce((x, y) => x + y, 0), 0);
    if (total < minTotal || dates.length - 1 < minDays) continue;
    for (const date of dates) {
      for (let hour = 0; hour < 24; hour++) {
        const count = byDate[date][hour];
        if (!count) continue;
        let histMin = Infinity, histMax = 0;
        for (const o of dates) if (o !== date) { const c = byDate[o][hour]; histMin = Math.min(histMin, c); histMax = Math.max(histMax, c); }
        const ratio = count / Math.max(histMax, 1);
        if (ratio < breach) continue;
        out.push({ name, date, hour, count, histMin, histMax, ratio: Math.round(ratio * 100) / 100,
          severity: ratio >= critical ? 'CRITICAL' : 'BREACH' });
      }
    }
  }
  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'CRITICAL' ? -1 : 1) || b.ratio - a.ratio
    || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || a.hour - b.hour || (a.name < b.name ? -1 : 1));
}
