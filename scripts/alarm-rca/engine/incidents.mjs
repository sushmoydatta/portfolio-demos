// Stage 2 — incident building. Per site, an alarm within `gapSec` of that site's previous alarm joins
// the open incident; otherwise a new incident starts. NOISE never enters an incident. Repeats of the
// same alarm name inside one incident collapse into a single entry with a repeat count (flap suppression).
export const GAP_SEC = 240;

export function buildIncidents(calarms, { gapSec = GAP_SEC } = {}) {
  const bySite = new Map();
  for (const a of calarms) {
    if (a.domain === 'NOISE') continue;
    if (!bySite.has(a.site)) bySite.set(a.site, []);
    bySite.get(a.site).push(a);
  }
  const incidents = [];
  const sites = [...bySite.keys()].sort();
  for (const site of sites) {
    const list = bySite.get(site).sort((x, y) => x.t - y.t);
    let cur = null, prevT = -Infinity;
    for (const a of list) {
      if (!cur || a.t - prevT > gapSec) {
        cur = { id: `${site}@${a.t}`, site, start: a.t, end: a.t, alarms: [], _byName: new Map() };
        incidents.push(cur);
      }
      prevT = a.t;
      cur.end = a.t;
      const seen = cur._byName.get(a.name);
      if (seen) seen.repeats++;
      else {
        const entry = { name: a.name, domain: a.domain, t: a.t, repeats: 1 };
        cur._byName.set(a.name, entry);
        cur.alarms.push(entry);
      }
    }
  }
  for (const inc of incidents) delete inc._byName;
  incidents.sort((x, y) => x.start - y.start || (x.site < y.site ? -1 : 1));
  return incidents;
}
