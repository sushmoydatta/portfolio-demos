#!/usr/bin/env node
// Generator for the Alarm Root-Cause Engine demo.
//   1. invent Northwind Mobile's sites and a seeded alarm log with planted signals (scripts/alarm-rca/world.mjs)
//   2. run the engine stages on it (scripts/alarm-rca/run.mjs) — the stand-in for the real tool's backend
//   3. write the results to alarm-rca/data/*.json — the stand-in for its database; the page only reads these
// Usage: node scripts/gen-alarm-rca.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRng } from './alarm-rca/rng.mjs';
import { buildWorld, generateAlarms, SEED, WINDOW_START, DAYS, localDate, localHour } from './alarm-rca/world.mjs';
import { runEngine } from './alarm-rca/run.mjs';
import { GAP_SEC } from './alarm-rca/engine/incidents.mjs';
import { CONFIDENT_ROOT_SCORE, CONFIDENT_CHILD_SCORE } from './alarm-rca/engine/report.mjs';

const DOMAINS = ['POWER', 'TRANSPORT', 'CORE', 'RADIO', 'PERF', 'OSS', 'NOISE'];
const THRESHOLDS = { gapSec: GAP_SEC, breach: 2.5, critical: 4, minDays: 7, minTotal: 30, keepStep: 0.2, keepCap: 1.6,
  confidentRootScore: CONFIDENT_ROOT_SCORE, confidentChildScore: CONFIDENT_CHILD_SCORE, wilsonZ: 1.96, breadthK: 8 };

const round = (_k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v);
const json = (x) => JSON.stringify(x, round);

export function buildData() {
  const rng = makeRng(SEED);
  const world = buildWorld(rng);
  const { alarms } = generateAlarms(world, rng);
  const E = runEngine(alarms);
  const siteInfo = new Map(world.sites.map((s) => [s.id, s]));
  const dates = Array.from({ length: DAYS }, (_, d) => localDate(WINDOW_START + d * 86400 + 3600));
  const dayIdx = new Map(dates.map((d, i) => [d, i]));
  const domainOf = new Map(E.calarms.map((a) => [a.name, a.domain]));
  const multi = E.incidents.filter((i) => E.trees.has(i.id));

  // ---- meta
  const meta = {
    title: 'Alarm Root-Cause Engine', operator: 'Northwind Mobile', country: 'Valdoria', seed: SEED,
    window: { start: WINDOW_START, days: DAYS, tz: 'UTC+05:00' }, firstDate: dates[0], lastDate: dates.at(-1), dates,
    regions: world.regions, sites: world.sites,
    vocab: world.vocab.map((v) => ({ name: v.name, layer: v.layer, domain: domainOf.get(v.name) || 'OTHER' })),
    stages: {
      rawAlarms: alarms.length, noiseAlarms: E.calarms.filter((a) => a.domain === 'NOISE').length,
      incidents: E.incidents.length, multiAlarmIncidents: multi.length,
      rootRounds: E.rootScores.rounds, changedPerRound: E.rootScores.changedPerRound,
      patterns: E.patterns.length, confidentRoots: E.report.confident.length, uncertainRoots: E.report.uncertain.length,
      anomalies: E.anomalies.length,
    },
    thresholds: THRESHOLDS,
  };

  // ---- overview
  const domainMix = Object.fromEntries(DOMAINS.map((d) => [d, 0]));
  const sitesByDomain = Object.fromEntries(DOMAINS.map((d) => [d, new Set()]));
  const dailyByDomain = Object.fromEntries(DOMAINS.map((d) => [d, new Array(DAYS).fill(0)]));
  const hourlyByDomain = Object.fromEntries(DOMAINS.map((d) => [d, new Array(24).fill(0)]));
  const alarmDaily = {};
  for (const a of E.calarms) {
    domainMix[a.domain]++; sitesByDomain[a.domain].add(a.site);
    const di = dayIdx.get(localDate(a.t));
    dailyByDomain[a.domain][di]++; hourlyByDomain[a.domain][localHour(a.t)]++;
    (alarmDaily[a.name] ||= { domain: a.domain, perDay: new Array(DAYS).fill(0), sites: new Set() }).perDay[di]++;
    alarmDaily[a.name].sites.add(a.site);
  }
  const overview = {
    kpis: { rawAlarms: alarms.length, analysedAlarms: alarms.length - domainMix.NOISE, incidents: multi.length,
      sites: new Set(E.calarms.map((a) => a.site)).size, patterns: E.patterns.filter((p) => p.score > 0).length,
      confidentRoots: E.report.confident.length, anomalies: E.anomalies.length,
      criticalAnomalies: E.anomalies.filter((a) => a.severity === 'CRITICAL').length },
    domainMix,
    sitesByDomain: Object.fromEntries(DOMAINS.map((d) => [d, sitesByDomain[d].size])),
    sitesByRootDomain: Object.fromEntries(DOMAINS.filter((d) => d !== 'NOISE').map((d) => [d, new Set(multi.filter((i) => domainOf.get(E.rootScores.rootOf.get(i.id)) === d).map((i) => i.site)).size])),
    dailyByDomain, hourlyByDomain,
    alarms: Object.keys(alarmDaily).sort().map((name) => ({ name, domain: alarmDaily[name].domain,
      perDay: alarmDaily[name].perDay, sites: alarmDaily[name].sites.size })),
  };

  // ---- patterns
  const patterns = E.patterns;

  // ---- roots
  const rootRow = (r) => ({ name: r.name, domain: r.domain, score: r.score, rootScore: r.rootScore, sites: r.sites,
    incidents: r.incidents, children: r.children.map((c) => c.id) });
  const lastDate = dates.at(-1);
  const active = multi.filter((i) => localDate(i.start) === lastDate).map((i) => {
    const root = E.rootScores.rootOf.get(i.id), s = siteInfo.get(i.site);
    return { id: i.id, site: i.site, region: s.region, vendor: s.vendor, start: i.start, root, rootDomain: domainOf.get(root),
      dependents: E.trees.get(i.id).slice(1).map((n) => n.name) };
  });
  const roots = {
    scores: [...E.rootScores.scores.entries()].sort((a, b) => b[1].score - a[1].score || (a[0] < b[0] ? -1 : 1))
      .map(([name, s]) => ({ name, domain: domainOf.get(name), root: s.root, child: s.child, score: s.score })),
    confident: E.report.confident.map(rootRow), uncertain: E.report.uncertain.map(rootRow), active,
  };

  // ---- anomalies (cards carry how many sites the spike came from: one site = a local burst)
  const cards = E.anomalies.map((a) => {
    const sites = new Set(E.calarms.filter((x) => x.name === a.name && localDate(x.t) === a.date && localHour(x.t) === a.hour).map((x) => x.site));
    return { ...a, sites: sites.size };
  });
  const anomalies = { cards, counts: E.counts };

  // ---- walkthrough: one skewed power incident with a noise alarm nearby, traced through every stage
  const pick = multi.find((i) => {
    const ac = i.alarms.find((a) => a.name === 'AC Supply Lost'), b = i.alarms.find((a) => a.name === 'Battery Reserve Low');
    return ac && b && b.t < ac.t && i.alarms.some((a) => a.name === 'Site Unreachable')
      && E.calarms.some((x) => x.site === i.site && x.domain === 'NOISE' && x.t >= i.start - 900 && x.t <= i.end + 900);
  });
  const raw = alarms.filter((x) => x.site === pick.site && x.t >= pick.start - 900 && x.t <= pick.end + 900);
  const tree = E.trees.get(pick.id);
  const edgeIds = new Set();
  for (const n of tree.slice(1)) {
    edgeIds.add(`${n.parent}>${n.name}|DIRECT`);
    if (n.parent !== tree[0].name) edgeIds.add(`${tree[0].name}>${n.name}|ROOT_DESCENDANT`);
  }
  const walkthrough = {
    site: siteInfo.get(pick.site), raw,
    classified: E.calarms.filter((x) => x.site === pick.site && x.t >= pick.start - 900 && x.t <= pick.end + 900),
    incident: pick,
    rootRounds: [{ round: 1, root: E.rootScores.firstRootOf.get(pick.id) }, { round: E.rootScores.rounds, root: E.rootScores.rootOf.get(pick.id) }],
    rootScores: tree.map((n) => ({ name: n.name, ...E.rootScores.scores.get(n.name) })),
    tree,
    patterns: patterns.filter((p) => edgeIds.has(p.id)),
  };

  // ---- incidents: one example per confident root for the 3D drill-down (the largest tree, then the earliest)
  const incidents = roots.confident.map((r) => {
    const best = multi.filter((i) => E.rootScores.rootOf.get(i.id) === r.name)
      .sort((a, b) => E.trees.get(b.id).length - E.trees.get(a.id).length || a.start - b.start || (a.id < b.id ? -1 : 1))[0];
    const s = siteInfo.get(best.site);
    return { root: r.name, domain: r.domain, id: best.id, site: best.site, region: s.region, vendor: s.vendor,
      start: best.start, tree: E.trees.get(best.id) };
  });

  return { 'meta.json': meta, 'overview.json': overview, 'patterns.json': patterns, 'roots.json': roots,
    'anomalies.json': anomalies, 'walkthrough.json': walkthrough, 'incidents.json': incidents };
}

export function writeAll(outDir) {
  mkdirSync(outDir, { recursive: true });
  const files = [];
  for (const [name, data] of Object.entries(buildData())) {
    const text = json(data);
    writeFileSync(join(outDir, name), text);
    files.push({ name, bytes: Buffer.byteLength(text) });
  }
  return { files };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'alarm-rca', 'data');
  const { files } = writeAll(out);
  let total = 0;
  for (const f of files) { total += f.bytes; console.log(`${f.name.padEnd(18)} ${(f.bytes / 1024).toFixed(1).padStart(8)} KB`); }
  console.log(`${'total'.padEnd(18)} ${(total / 1024).toFixed(1).padStart(8)} KB`);
}
