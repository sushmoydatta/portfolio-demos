// "Ask the engine" (demo). Deterministic, no language model, as in the real tool's default mode:
//   1. match the question to an intent by keywords
//   2. find the alarm it names: exact name → alias → fuzzy (a near miss asks "Did you mean…?")
//   3. look the answer up in the engine's results
//   4. fill a template, and show the numbers used as evidence
// Time words ("today", "yesterday", "last 7 days") are read against the last date in the data.
import { displayScore } from './validation.js';

const ALIASES = {
  'mains': 'AC Supply Lost', 'power cut': 'AC Supply Lost', 'power failure': 'AC Supply Lost', 'ac fail': 'AC Supply Lost',
  'battery': 'Battery Reserve Low', 'backhaul': 'Backhaul Link Down', 'transport down': 'Backhaul Link Down',
  'microwave': 'Microwave Path Degraded', 'fibre': 'Fibre Loss of Signal', 'fiber': 'Fibre Loss of Signal',
  'clock': 'Clock Sync Lost', 'sync': 'Clock Sync Lost', 'site down': 'Site Unreachable', 'unreachable': 'Site Unreachable',
  '4g down': 'LTE Cell Out of Service', 'lte down': 'LTE Cell Out of Service', 'lte cell': 'LTE Cell Out of Service',
  '5g down': 'NR Cell Out of Service', 'nr down': 'NR Cell Out of Service', 'nr cell': 'NR Cell Out of Service',
  'vswr': 'Antenna VSWR High', 'radio unit': 'Radio Unit Link Lost', 'throughput': 'Throughput Degraded',
  'counter gap': 'Counter Collection Gap', 'rectifier': 'Rectifier Module Fault', 'generator': 'Generator Start Failure',
  'door': 'Cabinet Door Open', 'licence': 'Software Licence Notice', 'license': 'Software Licence Notice', 'heartbeat': 'Monitoring Heartbeat Missed',
};
const STOP = new Set(['of', 'the', 'a', 'an', 'is', 'to', 'in', 'on', 'for', 'and']);

const INTENTS = [
  ['HELP', /^\s*(help|\?|what can (i|you) ask)/i],
  ['TOP_ROOTS', /\btop\b.*\b(roots?|causes?)\b|\bmain (root )?causes\b|\bbiggest (root|cause)/i],
  ['SCORE_BREAKDOWN', /\bscore|breakdown|factors?\b/i],
  ['IS_VALIDATED', /validat|\bkept\b|\bremoved\b|confirm|reviewed/i],
  ['ANOMALY_STATUS', /anomal|spike/i],
  ['ALARM_STATS', /how many|how often|\bcount|\bstats?\b|statistics|occurr/i],
  ['PARENT_OF', /what caus|\bparents?\b|\broot of\b|upstream|\bcause of\b|what triggers|why did|comes? before/i],
  ['CHILDREN_OF', /\bchild(ren)?\b|follow|\bafter\b|downstream|effects? of|lead to|leads to|impact/i],
  ['WHY_ROOT', /\bwhy\b.*\broot\b|\bwhy is\b|\bis\b.*\ba root\b/i],
];
const NEEDS_NAME = new Set(['WHY_ROOT', 'CHILDREN_OF', 'PARENT_OF', 'SCORE_BREAKDOWN', 'IS_VALIDATED', 'ALARM_STATS']);

function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const tokens = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((t) => t && !STOP.has(t));
const close = (a, b) => a === b || (Math.min(a.length, b.length) >= 3 && lev(a, b) <= (b.length <= 5 ? 1 : 2));

/** All alarm names written out exactly or by alias, in the order they appear. */
export function findNames(text, names) {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ')} `;
  const hits = [];
  for (const nm of names) { const i = t.indexOf(` ${nm.toLowerCase()} `); if (i >= 0) hits.push({ nm, i, len: nm.length }); }
  for (const [al, nm] of Object.entries(ALIASES)) {
    const i = t.indexOf(` ${al} `);
    if (i >= 0 && names.includes(nm) && !hits.some((h) => h.nm === nm || (i >= h.i && i < h.i + h.len))) hits.push({ nm, i, len: al.length });
  }
  return hits.sort((a, b) => a.i - b.i).map((h) => h.nm);
}

export function resolveName(text, names) {
  const exact = findNames(text, names);
  if (exact.length) return { name: exact[0] };
  const q = tokens(text);
  const scored = names.map((nm) => {
    const nt = tokens(nm);
    const hit = nt.filter((t) => q.some((x) => close(x, t)));
    return { nm, s: hit.length / nt.length, strong: hit.some((t) => t.length >= 4) };
  }).filter((x) => x.s >= 0.6 && x.strong).sort((a, b) => b.s - a.s);
  return scored.length ? { didYouMean: scored.slice(0, 3).map((x) => x.nm) } : null;
}

function windowOf(q, meta) {
  const dates = meta.dates, last = dates.length - 1;
  const w = (from, to, label) => ({ from: dates[from], to: dates[to], days: to - from + 1, label, i0: from, i1: to });
  if (/\btoday\b/i.test(q)) return w(last, last, 'today');
  if (/\byesterday\b/i.test(q)) return w(last - 1, last - 1, 'yesterday');
  const m = q.match(/last (\d+) days?/i);
  if (m) { const k = Math.min(Math.max(1, +m[1]), dates.length); return w(last - k + 1, last, `the last ${k} days`); }
  if (/last week|past week/i.test(q)) return w(last - 6, last, 'the last 7 days');
  return w(0, last, `all ${dates.length} days`);
}

const pct = (x) => `${Math.round(x * 100)}%`;
const f3 = (x) => Number(x).toFixed(3);
const lagTxt = (s) => (Math.abs(s) >= 90 ? `${(s / 60).toFixed(1)} min` : `${Math.round(s)} s`);
const help = () => ({ intent: 'HELP', text: 'I answer questions about this demo\'s alarms from the engine\'s results. Try: "why is AC Supply Lost a root?", "children of Backhaul Link Down", "what caused NR Cell Out of Service", "score breakdown for AC Supply Lost to Battery Reserve Low", "top roots", "anomalies in the last 7 days", "how many Site Unreachable yesterday".' });

export function answer(question, db, v) {
  const q = String(question || '').trim();
  if (!q) return help();
  const intent = (INTENTS.find(([, re]) => re.test(q)) || ['HELP'])[0];
  if (intent === 'HELP') return help();
  const names = db.meta.vocab.map((x) => x.name);
  const window = windowOf(q, db.meta);
  const live = (p) => v.status(p.id) !== 'removed';
  const byShown = (a, b) => displayScore(b, v) - displayScore(a, v);
  let name = null;
  if (NEEDS_NAME.has(intent) || intent === 'ANOMALY_STATUS') {
    const r = resolveName(q, names);
    if (r?.didYouMean) return { intent, text: `I couldn't match an alarm name exactly. Did you mean ${r.didYouMean.map((x) => `“${x}”`).join(' or ')}?`, didYouMean: r.didYouMean };
    name = r?.name || null;
    if (!name && NEEDS_NAME.has(intent)) return { intent, text: 'Which alarm? Name one, for example “AC Supply Lost” or “Site Unreachable”.' };
  }

  switch (intent) {
    case 'WHY_ROOT': {
      const s = db.roots.scores.find((x) => x.name === name);
      if (!s) return { intent, text: `${name} never appears with other alarms in an incident, so it has no root score.` };
      const kids = db.patterns.filter((p) => p.parent === name && p.score > 0 && live(p)).sort(byShown);
      const parents = db.patterns.filter((p) => p.child === name && p.score > 0 && live(p)).sort(byShown);
      const confident = db.roots.confident.some((r) => r.name === name);
      const evidence = [{ label: 'Times root', value: s.root }, { label: 'Times child', value: s.child }, { label: 'Root-ness (root ÷ all)', value: pct(s.score) }];
      let text;
      if (s.score >= 0.5) {
        text = `${name} starts the incident in ${pct(s.score)} of the multi-alarm incidents it appears in (${s.root} of ${s.root + s.child}), so the engine treats it as a root${confident ? ' and lists it as a confident root' : ', though an uncertain one'}.`;
        if (kids[0]) { text += ` Its strongest learned child is ${kids[0].child}, about ${lagTxt(kids[0].lagMedian)} later at ${kids[0].sites} sites.`; evidence.push({ label: `Best child: ${kids[0].child}`, value: f3(displayScore(kids[0], v)) }); }
      } else {
        text = `${name} is mostly a symptom, not a root: it starts only ${pct(s.score)} of the incidents it appears in.`;
        if (parents[0]) { text += ` It most often follows ${parents[0].parent}.`; evidence.push({ label: `Main parent: ${parents[0].parent}`, value: f3(displayScore(parents[0], v)) }); }
      }
      return { intent, text, evidence };
    }
    case 'CHILDREN_OF': {
      const kids = db.patterns.filter((p) => p.parent === name && p.score > 0 && live(p)).sort(byShown).slice(0, 6);
      if (!kids.length) return { intent, text: `The engine learned no child alarms for ${name}.` };
      return { intent, text: `After ${name}, the engine learned these follow: ${kids.map((p) => `${p.child} (~${lagTxt(p.lagMedian)}, ${p.sites} sites)`).join(', ')}.`,
        evidence: kids.map((p) => ({ label: `${p.child} · ${p.linkType === 'DIRECT' ? 'direct' : 'root → descendant'}`, value: f3(displayScore(p, v)) })) };
    }
    case 'PARENT_OF': {
      const ps = db.patterns.filter((p) => p.child === name && p.score > 0 && live(p)).sort(byShown).slice(0, 5);
      if (!ps.length) return { intent, text: `The engine learned no parent alarms for ${name}; it usually starts incidents itself.` };
      return { intent, text: `${name} is most often caused by: ${ps.map((p) => `${p.parent} (${p.linkType === 'DIRECT' ? 'direct' : 'further up the chain'})`).join(', ')}.`,
        evidence: ps.map((p) => ({ label: `${p.parent} → ${name}`, value: f3(displayScore(p, v)) })) };
    }
    case 'SCORE_BREAKDOWN': {
      const all = findNames(q, names);
      let p;
      if (all.length >= 2) p = db.patterns.filter((x) => x.parent === all[0] && x.child === all[1]).sort((a, b) => (a.linkType === 'DIRECT' ? -1 : 1) - (b.linkType === 'DIRECT' ? -1 : 1))[0];
      p ||= db.patterns.filter((x) => (x.parent === name || x.child === name) && x.score > 0).sort(byShown)[0];
      if (!p) return { intent, text: `No learned link involving ${name}.` };
      return { intent, text: `${p.parent} → ${p.child}: ${f3(p.wilson)} × ${f3(p.liftFactor)} × ${f3(p.lagFactor)} × ${f3(p.breadthFactor)} = ${f3(p.score)}, × weight ${v.weight(p.id)} = ${f3(displayScore(p, v))}. The weakest factor sets the ceiling.`,
        evidence: [
          { label: `Confidence (Wilson lower bound; raw ${pct(p.confidence)})`, value: f3(p.wilson) },
          { label: `Lift factor (lift ${Number(p.lift).toFixed(2)}×)`, value: f3(p.liftFactor) },
          { label: `Lag consistency (median ${lagTxt(p.lagMedian)}, spread ${lagTxt(p.lagSpread)})`, value: f3(p.lagFactor) },
          { label: `Breadth (${p.sites} sites)`, value: f3(p.breadthFactor) },
          { label: 'Engineer weight', value: v.weight(p.id) },
        ] };
    }
    case 'IS_VALIDATED': {
      const ps = db.patterns.filter((p) => (p.parent === name || p.child === name) && p.score > 0);
      const c = v.counts(ps.map((p) => p.id));
      return { intent, text: `Links involving ${name}: ${c.kept} kept, ${c.removed} removed, ${c.pending} still pending review.`,
        evidence: ps.filter((p) => v.status(p.id) !== 'pending').map((p) => ({ label: `${p.parent} → ${p.child}`, value: v.status(p.id) })) };
    }
    case 'TOP_ROOTS': {
      const rows = [...db.roots.confident.map((r) => ({ r, c: 1 })), ...db.roots.uncertain.map((r) => ({ r, c: 0 }))].map(({ r, c }) => {
        const kids = r.children.map((id) => db.patternById.get(id)).filter((p) => p && live(p));
        return { name: r.name, c, s: kids.length ? Math.max(...kids.map((p) => displayScore(p, v))) : 0 };
      }).filter((x) => x.s > 0).sort((a, b) => b.c - a.c || b.s - a.s).slice(0, 5);
      return { intent, text: `Top roots: ${rows.map((x, i) => `${i + 1}. ${x.name}${x.c ? '' : ' (uncertain)'}`).join(', ')}.`,
        evidence: rows.map((x) => ({ label: x.name, value: f3(x.s) })) };
    }
    case 'ANOMALY_STATUS': {
      const list = db.anomalies.cards.filter((a) => a.date >= window.from && a.date <= window.to && (!name || a.name === name));
      const crit = list.filter((a) => a.severity === 'CRITICAL').length;
      return { intent, window, text: list.length
        ? `${list.length} anomal${list.length === 1 ? 'y' : 'ies'} ${window.label}${name ? ` for ${name}` : ''} (${crit} critical). Highest: ${list[0].name} at ${list[0].ratio}× its normal maximum on ${list[0].date} ${String(list[0].hour).padStart(2, '0')}:00.`
        : `No anomalies ${window.label}${name ? ` for ${name}` : ''}.`,
        evidence: list.slice(0, 6).map((a) => ({ label: `${a.severity} · ${a.name} · ${a.date} ${String(a.hour).padStart(2, '0')}:00`, value: `${a.ratio}×` })) };
    }
    case 'ALARM_STATS': {
      const row = db.overview.alarms.find((a) => a.name === name);
      const days = row ? row.perDay.slice(window.i0, window.i1 + 1) : [];
      const total = days.reduce((s, x) => s + x, 0);
      const peak = days.length ? days.indexOf(Math.max(...days)) : -1;
      return { intent, window, text: `${name}: ${total.toLocaleString('en-US')} alarms ${window.label} (${window.from} to ${window.to}), about ${(total / Math.max(days.length, 1)).toFixed(1)} a day.`,
        evidence: [{ label: 'Total', value: total }, { label: 'Busiest day', value: peak >= 0 ? `${db.meta.dates[window.i0 + peak]} (${days[peak]})` : '–' }, { label: 'Sites that ever raised it', value: row ? row.sites : 0 }] };
    }
    default: return help();
  }
}
