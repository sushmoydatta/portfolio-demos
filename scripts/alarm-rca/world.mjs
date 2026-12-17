// The invented world for the Alarm Root-Cause Engine demo: Northwind Mobile in Valdoria.
// Nothing here comes from real data; names, sites and scale are all made up.

export const SEED = 20260302;
export const WINDOW_START = 1772391600; // 2026-03-02T00:00:00+05:00
export const DAYS = 28;
export const TZ_OFFSET_S = 5 * 3600;     // UTC+05:00

export const REGIONS = [
  { code: 'ASH', name: 'Ashmere' }, { code: 'BRE', name: 'Brenholt' }, { code: 'CAL', name: 'Calder Vale' },
  { code: 'DUN', name: 'Dunmore' }, { code: 'ELS', name: 'Elston' }, { code: 'FEN', name: 'Fenwick' },
  { code: 'GRE', name: 'Greyport' },
];

export const VENDORS = ['Vendor A', 'Vendor B', 'Vendor C'];

// layer = the export's own network-layer column; the engine maps it to a domain.
export const VOCAB = [
  { name: 'AC Supply Lost', layer: 'POWER' },
  { name: 'Battery Reserve Low', layer: 'POWER' },
  { name: 'Rectifier Module Fault', layer: 'POWER' },
  { name: 'DC Bus Undervoltage', layer: 'POWER' },
  { name: 'Generator Start Failure', layer: 'POWER' },
  { name: 'Backhaul Link Down', layer: 'TRANSPORT' },
  { name: 'Microwave Path Degraded', layer: 'TRANSPORT' },
  { name: 'Fibre Loss of Signal', layer: 'TRANSPORT' },
  { name: 'Clock Sync Lost', layer: 'TRANSPORT' },
  { name: 'Site Unreachable', layer: 'RADIO' },
  { name: 'LTE Cell Out of Service', layer: 'RADIO' },
  { name: 'NR Cell Out of Service', layer: 'RADIO' },
  { name: 'Radio Unit Link Lost', layer: 'RADIO' },
  { name: 'Antenna VSWR High', layer: 'RADIO' },
  { name: 'Control Association Lost', layer: 'CORE' },
  { name: 'User Plane Path Fault', layer: 'CORE' },
  { name: 'Throughput Degraded', layer: 'PERF' },
  { name: 'Counter Collection Gap', layer: 'PERF' },
  { name: 'Cabinet Door Open', layer: 'RADIO' },          // NOISE by name, whatever its layer
  { name: 'Software Licence Notice', layer: 'OSS' },      // NOISE by name
  { name: 'Monitoring Heartbeat Missed', layer: 'OSS' },  // NOISE by name
];

const LAYER = Object.fromEntries(VOCAB.map((v) => [v.name, v.layer]));
const NOISE_NAMES = ['Cabinet Door Open', 'Software Licence Notice', 'Monitoring Heartbeat Missed'];
// Names used for unplanned background traffic (everything except noise and the decoy child).
// The fluke's parent is a rare alarm seen only at its one site, so it is left out here.
const BACKGROUND_NAMES = VOCAB.map((v) => v.name).filter((n) => !NOISE_NAMES.includes(n) && n !== 'Counter Collection Gap' && n !== 'Rectifier Module Fault');
// Busier in the day than at night, like real alarm load.
const HOUR_WEIGHT = [3, 2, 2, 2, 2, 3, 5, 7, 9, 10, 10, 10, 9, 10, 10, 10, 9, 9, 8, 7, 6, 5, 4, 3];
const HOUR_CUM = HOUR_WEIGHT.reduce((acc, w) => (acc.push((acc.at(-1) || 0) + w), acc), []);

// Planted spikes for the Anomaly Radar: (name, day index, local hour, multiple of that hour's max on other days).
const SPIKES = {
  critical: { name: 'Fibre Loss of Signal', day: 22, hour: 14, mult: 5 },
  breach: { name: 'Antenna VSWR High', day: 17, hour: 10, mult: 3 },
  nearMiss: { name: 'User Plane Path Fault', day: 12, hour: 16, mult: 2 },
};

export const localDate = (t) => new Date((t + TZ_OFFSET_S) * 1000).toISOString().slice(0, 10);
export const localHour = (t) => new Date((t + TZ_OFFSET_S) * 1000).getUTCHours();

/**
 * Invent the raw alarm log, with the signals the engine is meant to find planted in it.
 * Returns { alarms: Alarm[] sorted by t, truth } — truth is for tests only and never reaches the page.
 */
export function generateAlarms(world, rng) {
  const { sites } = world;
  const end = WINDOW_START + DAYS * 86400;
  const alarms = [];
  const add = (t, site, name) => {
    t = Math.round(t);
    if (t < WINDOW_START || t >= end) return;
    const cleared = rng.next() < 0.05 ? null : t + rng.int(60, name === 'AC Supply Lost' ? 7200 : 3600);
    alarms.push({ t, site, name, layer: LAYER[name], cleared });
  };
  // A random time in the window, shaped by the daily load curve.
  const randTime = () => {
    const day = rng.int(0, DAYS - 1);
    const x = rng.next() * HOUR_CUM.at(-1);
    const hour = HOUR_CUM.findIndex((c) => x < c);
    return WINDOW_START + day * 86400 + hour * 3600 + rng.int(0, 3599);
  };
  const ids = rng.shuffle(sites.map((s) => s.id));
  let k = 0;
  const take = (n) => ids.slice(k, (k += n));
  const powerSites = take(60), backhaulSites = take(50), clockSites = take(15), coincidenceSites = take(40);
  const [flukeSite] = take(1), [flapSite] = take(1);
  let incidentsWithDecoy = 0;
  // The decoy child: joins a fixed share of every multi-alarm event, unrelated to its cause.
  const maybeDecoy = (t0, site) => { if (rng.next() < 0.4) { add(t0 + rng.int(5, 200), site, 'Counter Collection Gap'); incidentsWithDecoy++; } };

  // 1 + 9. Power chain, with occasional clock skew (battery alarm stamped a few seconds before the mains alarm).
  for (const site of powerSites) {
    for (let e = rng.int(4, 6); e > 0; e--) {
      const t0 = randTime();
      if (rng.next() < 0.15) add(t0 - rng.int(2, 5), site, 'Battery Reserve Low');
      else add(t0 + rng.int(60, 90), site, 'Battery Reserve Low');
      add(t0, site, 'AC Supply Lost');
      if (rng.next() < 0.75) { // battery ran out: the site drops
        const t2 = t0 + 90 + rng.int(40, 70);
        add(t2, site, 'Site Unreachable');
        add(t2 + rng.int(5, 20), site, 'LTE Cell Out of Service');
        add(t2 + rng.int(5, 20), site, 'NR Cell Out of Service');
      }
      if (rng.next() < 0.15) add(t0 + rng.int(120, 600), site, 'Cabinet Door Open'); // field visit during the outage
      maybeDecoy(t0, site);
    }
  }
  // 2. Transport chain.
  for (const site of backhaulSites) {
    for (let e = rng.int(3, 5); e > 0; e--) {
      const t0 = randTime(), t1 = t0 + rng.int(10, 30);
      add(t0, site, 'Backhaul Link Down');
      add(t1, site, 'Site Unreachable');
      add(t1 + rng.int(5, 20), site, 'LTE Cell Out of Service');
      if (rng.next() < 0.8) add(t1 + rng.int(5, 20), site, 'NR Cell Out of Service');
      maybeDecoy(t0, site);
    }
  }
  // 3. Clock chain: fewer sites, slower effect.
  for (const site of clockSites) {
    for (let e = rng.int(3, 5); e > 0; e--) {
      const t0 = randTime();
      add(t0, site, 'Clock Sync Lost');
      if (rng.next() < 0.8) add(t0 + rng.int(90, 150), site, 'Throughput Degraded');
      maybeDecoy(t0, site);
    }
  }
  // 5. Coincidence: always together, but with no repeatable delay.
  const coincidencePair = ['Microwave Path Degraded', 'Antenna VSWR High'];
  for (const site of coincidenceSites) {
    for (let e = rng.int(2, 4); e > 0; e--) {
      const t0 = randTime();
      add(t0, site, coincidencePair[0]);
      add(t0 + rng.int(0, 235), site, coincidencePair[1]);
      maybeDecoy(t0, site);
    }
  }
  // 6. Local fluke: a strong pair, but at one site only.
  const flukePair = ['Rectifier Module Fault', 'Radio Unit Link Lost'];
  for (let e = rng.int(40, 48); e > 0; e--) {
    const t0 = randTime();
    add(t0, flukeSite, flukePair[0]);
    add(t0 + rng.int(20, 30), flukeSite, flukePair[1]);
  }
  // 7. Flapping: one alarm repeating fast inside an incident.
  for (let e = 10; e > 0; e--) {
    const t0 = randTime();
    const n = rng.int(6, 15);
    for (let i = 0; i < n; i++) add(t0 + Math.floor((i * 60) / n), flapSite, 'Radio Unit Link Lost');
    add(t0 + rng.int(65, 90), flapSite, 'LTE Cell Out of Service');
  }
  // Background: unplanned pairs, singles, the decoy on its own, and noise floods.
  for (const s of sites) {
    for (let d = rng.poisson(0.15 * DAYS); d > 0; d--) {
      const t0 = randTime();
      add(t0, s.id, rng.pick(BACKGROUND_NAMES));
      add(t0 + rng.int(5, 200), s.id, rng.pick(BACKGROUND_NAMES));
      maybeDecoy(t0, s.id);
    }
    for (let d = rng.poisson(2.2 * DAYS); d > 0; d--) add(randTime(), s.id, rng.pick(BACKGROUND_NAMES));
    for (let d = rng.poisson(0.3 * DAYS); d > 0; d--) add(randTime(), s.id, 'Counter Collection Gap');
    for (let d = rng.poisson(0.9 * DAYS); d > 0; d--) add(randTime(), s.id, rng.pick(NOISE_NAMES));
  }
  // 10–12. Spikes: top one hour up to a multiple of that hour's max on every other day.
  const spikes = {};
  for (const [key, sp] of Object.entries(SPIKES)) {
    const date = localDate(WINDOW_START + sp.day * 86400 + 3600);
    const perDay = {};
    for (const a of alarms) if (a.name === sp.name && localHour(a.t) === sp.hour) { const d = localDate(a.t); perDay[d] = (perDay[d] || 0) + 1; }
    const histMax = Math.max(1, ...Object.entries(perDay).filter(([d]) => d !== date).map(([, c]) => c));
    const target = Math.round(sp.mult * histMax);
    const hourStart = WINDOW_START + sp.day * 86400 + sp.hour * 3600;
    for (let i = perDay[date] || 0; i < target; i++) add(hourStart + rng.int(0, 3599), rng.pick(sites).id, sp.name);
    spikes[key] = { name: sp.name, date, hour: sp.hour };
  }
  alarms.sort((a, b) => a.t - b.t || (a.site < b.site ? -1 : a.site > b.site ? 1 : 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return {
    alarms,
    truth: { powerSites, backhaulSites, clockSites, coincidenceSites, flukeSite, flapSite, coincidencePair, flukePair,
      skewPair: ['AC Supply Lost', 'Battery Reserve Low'], spikes, incidentsWithDecoy },
  };
}

export function buildWorld(rng) {
  const sites = [];
  const used = new Set();
  for (const r of REGIONS) {
    const n = rng.int(30, 38);
    for (let i = 0; i < n; i++) {
      let num;
      do { num = rng.int(100, 9899); } while (used.has(r.code + num));
      used.add(r.code + num);
      sites.push({ id: `NWM-${r.code}-${String(num).padStart(4, '0')}`, region: r.code, vendor: rng.pick(VENDORS) });
    }
  }
  sites.sort((a, b) => (a.id < b.id ? -1 : 1));
  return { regions: REGIONS, sites, vocab: VOCAB.map((v) => ({ ...v })) };
}
