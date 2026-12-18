// Presentation mode: the scripted briefing steps. Pure (no DOM). Every figure in a caption is read from the data
// through the same lib functions the sheets use, so a caption can never disagree with the sheet beside it.
import { overviewFigures } from './layout.js';
import { comparisonFigures, outcomeGroups, timelineLanes } from './compare.js';
import { baselineOf, buildPresets, compareOperators, priceOps, safeView } from './studio.js';
import { applyScenario, checkRules } from './scenario.js';
import { fiveGSummary } from './carrier.js';

export const PRESENT_SCENARIO_ID = 'ext900-2';
const PRESENT_OPERATOR = 'gp';
const OPS = ['gp', 'robi', 'bl', 'tt'];
const ok = (x) => typeof x === 'number' && Number.isFinite(x);
const n1 = (x) => (ok(x) ? String(+x.toFixed(1)) : 'no data');
const n2 = (x) => (ok(x) ? String(+x.toFixed(2)) : 'no data');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const short = (name) => String(name ?? '').split(' ')[0];

/** Clamp a 1-based step number (string or number) to 1..total. Junk gives 1. */
export function clampStep(raw, total) {
  const t = Math.max(1, Math.floor(Number(total)) || 1);
  const v = Math.floor(Number(raw));
  if (!Number.isFinite(v)) return 1;
  return Math.min(t, Math.max(1, v));
}

function overviewStep(view, f) {
  const subs = f.subs ? `, with ${n2(f.subs.millions)} million subscribers` : '';
  return {
    id: 'overview', route: 'overview', title: 'Where the four operators stand',
    caption: `${plural(view.operators.filter((o) => OPS.includes(o.id)).length, 'operator')} hold ${n1(f.totalMHz)} MHz (FDD per direction, 3.5 GHz pilot excluded)${subs}. ${n1(f.unassignedMHz)} MHz is unassigned and ${n1(f.disputedMHz)} MHz is disputed; every figure links to its public source, as of ${view.meta.asOf}.`,
  };
}

function bandStep(view, f) {
  const rows = view.bands.map((b) => {
    const t = f.byBand[b.id] ?? {};
    const held = OPS.reduce((s, id) => s + (t[id] ?? 0), 0);
    return { b, held, unassigned: t.unassigned ?? 0, disputed: t.disputed ?? 0 };
  });
  const top = rows.reduce((a, r) => (r.unassigned > a.unassigned ? r : a), rows[0]);
  const text = top && top.unassigned > 0
    ? `The ${top.b.id} MHz band (${top.b.band3gpp}, ${top.b.duplex}) has ${n1(top.held)} MHz held by operators and ${n1(top.unassigned)} MHz still unassigned (MHz per direction for FDD)${top.disputed > 0 ? `, with ${n1(top.disputed)} MHz disputed` : ''}`
    : 'No band has unassigned spectrum in this dataset';
  return {
    id: 'bandplan', route: 'bandplan', title: 'The band plan',
    caption: `${text}. Blocks sit on a true MHz axis where the position is public; otherwise they are amounts only, never a guessed frequency.`,
  };
}

function compareSteps(view, data) {
  const cf = comparisonFigures(view);
  const have = cf.operators.filter((o) => ok(o.totalMHz));
  const per = cf.operators.filter((o) => ok(o.perMillion));
  const hi = (a, k) => a.reduce((x, y) => (y[k] > x[k] ? y : x), a[0]);
  const lo = (a, k) => a.reduce((x, y) => (y[k] < x[k] ? y : x), a[0]);
  const range = have.length ? `Total spectrum held runs from ${n1(lo(have, 'totalMHz').totalMHz)} MHz (${short(lo(have, 'totalMHz').name)}) to ${n1(hi(have, 'totalMHz').totalMHz)} MHz (${short(hi(have, 'totalMHz').name)}).` : 'No operator totals are available.';
  const pm = per.length ? ` Per million subscribers: ${n2(lo(per, 'perMillion').perMillion)} to ${n2(hi(per, 'perMillion').perMillion)} MHz${cf.month ? ` (subscribers as of ${cf.month})` : ''}, not a quality score.` : '';
  const groups = outcomeGroups(data.outcomes ?? []);
  const pubs = [...new Set(groups.map((g) => g.publisher))];
  const res = groups.length
    ? `${plural(groups.length, 'published result chart')} from ${pubs.length > 1 ? `${pubs.slice(0, -1).join(', ')} and ${pubs.at(-1)}` : pubs[0]} sit beside spectrum per subscriber: side by side, not a causal claim.`
    : 'No published results are loaded; the panel shows spectrum per subscriber only. Side by side, not a causal claim.';
  return [
    { id: 'compare', route: 'compare', title: 'Operator comparison', caption: `${range}${pm}` },
    { id: 'results', route: 'compare', scrollTo: 'results', title: 'Spectrum and published results', caption: res },
  ];
}

function timelineStep(view) {
  const lanes = timelineLanes(view.events ?? [], view.meta.asOf);
  const next = lanes.upcoming.find((e) => e.band === '900') ?? lanes.upcoming[0];
  const head = next ? `Next dated event on the record: ${next.date}, ${next.title}.` : 'No upcoming dated event is on the record.';
  return {
    id: 'timeline', route: 'timeline', title: 'Timeline and what is coming',
    caption: `${head} ${plural(lanes.upcoming.length, 'item')} upcoming and ${lanes.awaiting.length} awaiting an outcome; ${plural(lanes.horizon.length, 'anticipated item')} are expectations, not facts.`,
  };
}

function scenarioSteps(data) {
  const base = baselineOf(data);
  const preset = buildPresets(data, PRESENT_OPERATOR).find((p) => p.id === PRESENT_SCENARIO_ID);
  const ops = preset?.ops?.length ? preset.ops : null;
  const name = data.operators.find((o) => o.id === PRESENT_OPERATOR)?.name ?? PRESENT_OPERATOR;
  if (!ops) return [];
  const checks = checkRules(base, data.rules, ops);
  const sums = Object.entries(priceOps(data, ops).sums);
  const cost = sums.length ? `At published base prices the steps cost ${sums.map(([c, v]) => `${n1(v)} ${c}`).join(' and ')} (regulator's currency, not converted; a floor, not an auction result).` : 'No step could be priced from the published prices.';
  const view = applyScenario(base, ops);
  const row = compareOperators(data, base, view).find((o) => o.id === PRESENT_OPERATOR);
  const b = row?.bands.find((x) => x.band === ops[0].band);
  const move = b ? ` ${short(name)}'s ${ops[0].band} MHz holding goes from ${n1(b.before)} to ${n1(b.after)} MHz per direction.` : '';
  const car = row?.carriers;
  const cb = car?.bands.find((x) => x.band === ops[0].band);
  const unit = (f) => (f ? `${f.upTo ? 'up to ' : ''}${f.count} carrier${f.count === 1 ? '' : 's'}, widest ${f.upTo ? 'up to ' : ''}${n1(f.widest)} MHz, ${n1(f.total)} MHz in total` : 'none');
  const carrier = car
    ? `In the largest-first fill, the ${ops[0].band} MHz band's LTE goes from ${unit(cb?.lte.before)} to ${unit(cb?.lte.after)}, and 5G NR from ${unit(cb?.nr.before)} to ${unit(cb?.nr.after)}${car.upToAfter ? '; positions are not public, so figures are upper bounds' : ''}.`
    : 'The carrier planner shows no change.';
  return [
    {
      id: 'scenario', route: 'scenarios', ops, title: 'A modelled scenario',
      caption: `Modelled, not real. ${preset.title} for ${name}.${move} Rule checks on this step: ${plural(checks.failures.length, 'failure')} and ${plural(checks.warnings.length, 'warning')}. ${cost}`,
    },
    { id: 'carriers', route: 'carriers', ops, title: 'Carrier impact of the scenario', caption: `Same modelled scenario. ${carrier} Any 2G/3G still in the band leaves less room.` },
  ];
}

function sourcesStep(data) {
  return {
    id: 'sources', route: 'sources', title: 'Sources and verification',
    caption: `${plural((data.sources ?? []).length, 'public source')} back the figures, each with its link, published date and the date it was read. ${plural((data.discrepancies ?? []).length, 'source conflict')} ${(data.discrepancies ?? []).length === 1 ? 'is' : 'are'} listed with both sides and how each is treated; where a position is not public the sheets say so instead of guessing.`,
  };
}

/** The briefing script for this dataset. userOps is the reader's own scenario (shown on the neutral steps). */
export function buildSteps(data, userOps = []) {
  const view = safeView(baselineOf(data), userOps).view;
  const f = overviewFigures(view);
  return [overviewStep(view, f), bandStep(view, f), ...compareSteps(view, data), timelineStep(view), ...scenarioSteps(data), sourcesStep(data)]
    .map((s) => ({ ops: null, scrollTo: null, ...s }));
}
