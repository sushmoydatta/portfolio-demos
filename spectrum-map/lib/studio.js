// Scenario studio logic (pure, no DOM): presets, pricing, custom-step validation, before/after comparison,
// undo history, restore/guard rules and the share link. Built on scenario.js, calc.js and carrier.js.
// Every price and rule comes from data/rules.json and meta.json; nothing is invented here. Currency is the
// regulator's quoted currency (BDT crore or USD million per MHz); there is no FX conversion.
import { applyScenario, availableMHz, blockList, checkRules, decodeScenario, encodeScenario, skippedSteps } from './scenario.js';
import { totals, contiguity, cost } from './calc.js';
import { plannerRows } from './carrier.js';

export const OPERATORS = ['gp', 'robi', 'bl', 'tt'];
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const round = (x) => Math.round(x * 1e6) / 1e6;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const counted = (hs) => hs.filter((h) => h.note !== 'pilot');
const inForce = (r, asOf) => (!r.validFrom || r.validFrom <= asOf) && (!r.validTo || r.validTo >= asOf);

/** The dataset shape the scenario engine and the views use as baseline. */
export function baselineOf(data) {
  return { meta: data.meta, bands: data.bands, operators: data.operators, holdings: data.holdings, events: data.events };
}

/** Licence term in years if the rule's unit text states one ("15-year licence", "20 years"); else null. */
export function termOf(unit) {
  const m = /(\d+)\s?-?\s?years?\b/i.exec(String(unit ?? ''));
  return m ? Number(m[1]) : null;
}

/** Currency of a rule unit: scale turns the quoted unit into currency units (1 crore = 10^7; 1 million = 10^6). No FX. */
export function currencyOf(unit) {
  return /^USD million/.test(String(unit ?? '')) ? { currency: 'USD million', base: 'USD', scale: 1e6 } : { currency: 'BDT crore', base: 'BDT', scale: 1e7 };
}

const rulesOf = (data, kind, band) => (data.rules ?? []).filter((r) => r.kind === kind && r.band === band);
const tierRule = (r) => /first \w+ blocks|other \w+ blocks/.test(r.unit);

/** Latest ordinary base price (floor) in force on asOf for a band; the extended-900 tier rules are excluded. */
function baseRule(data, band) {
  const rs = rulesOf(data, 'basePrice', band).filter((r) => !tierRule(r) && r.validFrom && r.validFrom <= data.meta.asOf);
  return rs.length ? rs.reduce((a, b) => (b.validFrom > a.validFrom ? b : a)) : null;
}

/** Extended-900 block plan read from the data: block sizes in sale order, phase-1 cap, price tiers (blocks per tier, price). */
export function blockPlan(data) {
  const cap = rulesOf(data, 'cap', '900').find((r) => String(r.unit).startsWith('blocks'));
  const list = cap ? blockList(cap) : null;
  const tiers = rulesOf(data, 'basePrice', '900').filter(tierRule).map((r) => {
    const m = /(?:first|other) (\w+) blocks/.exec(r.unit);
    return { blocks: WORDS[m[1]] ?? null, price: r.value, ruleId: r.id, unit: r.unit, sources: r.sources ?? [], first: /first/.test(r.unit) };
  }).sort((x, y) => Number(y.first) - Number(x.first));
  return { blockList: list, blocks: list ? list.length : null, capBlocks: cap ? cap.value : null, capRule: cap ? cap.id : null, tiers, sources: cap?.sources ?? [] };
}

/** MHz of the first n blocks in sale order. */
export const firstBlocksMHz = (plan, n) => round((plan.blockList ?? []).slice(0, n).reduce((x, y) => x + y, 0));

/** Presets for one operator. Each has ops, the plain-language basis, and the sources behind its numbers. */
export function buildPresets(data, op) {
  const plan = blockPlan(data);
  const b700 = data.bands.find((b) => b.id === '700');
  const left700 = b700 ? availableMHz(data.holdings, b700) : null;
  const cap700 = rulesOf(data, 'cap', '700')[0];
  const base700 = baseRule(data, '700');
  const out = [];
  const blocks = (n) => ({ type: 'win', band: '900', operator: op, mhz: firstBlocksMHz(plan, n) });
  for (const n of [2, 4]) {
    out.push({
      id: `ext900-${n}`, title: `Extended 900: win ${n} blocks`, ops: plan.blockList ? [blocks(n)] : [],
      text: `The first ${n} blocks sold (${(plan.blockList ?? []).slice(0, n).join(' + ')} = ${firstBlocksMHz(plan, n)} MHz per direction) of the ${plan.blocks ?? '?'}-block offer, at the published tiered base prices.${n > (plan.capBlocks ?? n) ? ` Above the phase-1 limit of ${plan.capBlocks} blocks per bidder, so a warning is expected.` : ''}`,
      sources: [...new Set([...plan.sources, ...plan.tiers.flatMap((t) => t.sources)])],
    });
  }
  out.push({
    id: 'b700-remaining', title: '700 MHz: take the remaining spectrum', ops: left700 > 0 ? [{ type: 'win', band: '700', operator: op, mhz: left700 }] : [],
    text: `The ${left700 ?? '?'} MHz (per direction) of 700 MHz still unassigned after the 2026 auction and allocation, at the base price${base700 ? ` of ${base700.value} BDT crore per MHz` : ''}. The cap is ${cap700?.value ?? '?'} MHz per operator, so an operator already at the cap fails the check.`,
    sources: [...new Set([...(cap700?.sources ?? []), ...(base700?.sources ?? [])])],
  });
  const prop = (b) => rulesOf(data, 'renewalPrice', b).find((r) => !r.validTo);
  const held = ['900', '1800', '2100'].filter((b) => counted(data.holdings).some((h) => h.operator === op && h.band === b && h.mhz > 0));
  out.push({
    id: 'renew-proposed', title: 'Renewal at proposed prices (900 / 1800 / 2100)',
    ops: held.filter(prop).map((b) => ({ type: 'renew', band: b, operator: op, pricePerMHz: prop(b).value })),
    text: 'Renews every recorded 900, 1800 and 2100 MHz holding of this operator at the regulator\u2019s proposed price (not final), against the previous period\u2019s price. The headline figure is an upper bound on the recorded holdings, not the amount due.',
    sources: [...new Set(['900', '1800', '2100'].flatMap((b) => [...(prop(b)?.sources ?? []), ...(rulesOf(data, 'renewalPrice', b).find((r) => r.validTo)?.sources ?? [])]))],
  });
  return out;
}

/** The renewal caveat discrepancy (per-operator amounts due) from the data, or null. */
export function renewalCaveat(data) {
  return (data.discrepancies ?? []).find((d) => d.id === 'd-renewal-split') ?? null;
}

/** Price every step in the order given. Returns lines (one per op), totals per currency, never mixing currencies. */
export function priceOps(data, ops) {
  const plan = blockPlan(data);
  const pop = data.meta.population?.value;
  const lines = [];
  const sums = {};
  const prevSums = {};
  let used900 = 0;
  const ext900Expiry = (data.rules ?? []).find((r) => r.kind === 'licenceExpiry' && r.band === '900' && /extended/.test(r.unit));
  const skipped = skippedSteps(baselineOf(data), ops ?? []);
  (ops ?? []).forEach((op, index) => {
    const line = { index, type: op.type, band: op.band, operator: op.operator ?? null, a: op.a ?? null, b: op.b ?? null, mhz: isNum(op.mhz) ? op.mhz : null, priced: true, price: null, currency: null, unit: null, scale: null, total: null, perMHzPop: null, termYears: null, perYear: null, segments: null, basis: '', sources: [], notes: [], previous: null, skipped: null };
    lines.push(line);
    if (skipped[index] !== undefined) { line.skipped = skipped[index]; line.priced = false; return; }
    if (op.type === 'swap') { line.priced = false; line.notes.push('A swap is an exchange between operators; no price is published, so it is not priced.'); return; }
    const entered = isNum(op.pricePerMHz) && op.pricePerMHz >= 0 ? op.pricePerMHz : null;
    if (op.type === 'renew') {
      const prop = rulesOf(data, 'renewalPrice', op.band).find((r) => !r.validTo);
      const prev = rulesOf(data, 'renewalPrice', op.band).find((r) => r.validTo);
      const cur = currencyOf((prop ?? prev)?.unit);
      Object.assign(line, { currency: cur.currency, scale: cur.scale, unit: `${cur.currency} per MHz`, price: entered, sources: [...new Set([...(prop?.sources ?? []), ...(prev?.sources ?? [])])] });
      line.mhz = round(counted(data.holdings).filter((h) => h.operator === op.operator && h.band === op.band).reduce((s, h) => s + h.mhz, 0));
      if (!line.mhz) { line.notes.push('No recorded holding to renew.'); return; }
      line.basis = prop && entered === prop.value ? `proposed price (${prop.id}, not final)` : 'price entered';
      if (entered !== null) {
        const c = cost(line.mhz, entered, pop);
        Object.assign(line, { total: c.total, perMHzPop: c.perMHzPop === null ? null : c.perMHzPop * cur.scale });
        if (prop && entered === prop.value) line.termYears = termOf(prop.unit);
      }
      if (prev) { const pc = cost(line.mhz, prev.value, pop); line.previous = { price: prev.value, total: pc.total, perMHzPop: pc.perMHzPop === null ? null : pc.perMHzPop * cur.scale, ruleId: prev.id }; }
    } else {
      const rule = baseRule(data, op.band);
      const cur = currencyOf(rule?.unit ?? (op.band === '900' ? plan.tiers[0]?.unit : null));
      Object.assign(line, { currency: cur.currency, scale: cur.scale, unit: `${cur.currency} per MHz`, sources: rule?.sources ?? [] });
      if (entered !== null) { line.price = entered; line.basis = 'price entered'; line.termYears = rule ? termOf(rule.unit) : null; }
      else if (op.band === '900' && plan.tiers.length && plan.blockList && isNum(op.mhz)) {
        let from = used900; let left = op.mhz; let edge = 0; let cumBlocks = 0; const segs = [];
        for (const t of plan.tiers) {
          edge = firstBlocksMHz(plan, (cumBlocks += t.blocks ?? 0));
          const take = Math.max(0, Math.min(left, edge - from));
          if (take > 1e-9) { segs.push({ mhz: round(take), price: t.price, ruleId: t.ruleId }); left = round(left - take); from = round(from + take); }
        }
        if (left > 1e-9) { segs.push({ mhz: round(left), price: plan.tiers[plan.tiers.length - 1].price, ruleId: plan.tiers[plan.tiers.length - 1].ruleId }); line.notes.push('Beyond the published blocks; last tier price applied.'); }
        line.segments = segs;
        line.total = segs.reduce((s, x) => s + x.mhz * x.price, 0);
        line.price = op.mhz > 0 ? round(line.total / op.mhz) : null;
        line.basis = '2026 base price by block tier: first two blocks (3.4 MHz) then the other five (blocks sold in published order, 2.4 MHz block first)';
        line.sources = [...new Set(plan.tiers.flatMap((t) => t.sources))];
        line.notes.push(ext900Expiry ? `Extended 900 assignments are valid to ${ext900Expiry.value}; licence term from award is not public.` : 'Licence term not public.');
      } else if (rule) { line.price = rule.value; line.basis = `${rule.validFrom.slice(0, 4)} auction base price (${cur.currency}/MHz) \u2014 latest public base price for this band (${rule.id})`; line.termYears = termOf(rule.unit); }
      else line.notes.push('No sourced price for this band: enter a price to cost this step.');
      if (op.band === '900') used900 = round(used900 + (isNum(op.mhz) ? op.mhz : 0));
      if (line.price !== null && line.total === null && isNum(op.mhz)) line.total = op.mhz * line.price;
      if (line.total !== null && isNum(op.mhz) && op.mhz > 0) { const c = cost(op.mhz, line.total / op.mhz, pop); line.perMHzPop = c.perMHzPop === null ? null : c.perMHzPop * cur.scale; }
    }
    if (line.total !== null && line.termYears) line.perYear = line.total / line.termYears;
    if (line.total === null && !line.notes.length) line.notes.push('Price not set.');
    if (line.total !== null) sums[line.currency] = (sums[line.currency] ?? 0) + line.total;
    if (line.previous?.total != null) prevSums[line.currency] = (prevSums[line.currency] ?? 0) + line.previous.total;
  });
  for (const l of lines) {
    l.fdd = data.bands.find((b) => b.id === l.band)?.duplex === 'FDD';
    l.perMHzPopPaired = l.fdd && isNum(l.perMHzPop) ? l.perMHzPop / 2 : null;
  }
  return { lines, sums, previousSums: prevSums };
}

/** Plain decimals only ("5", "2.4", ".5"): no hex, exponent, sign, Infinity or separators. */
const strNum = (s) => (typeof s === 'number' ? s : typeof s === 'string' && /^\s*(\d+\.?\d*|\.\d+)\s*$/.test(s) ? Number(s) : NaN);

/** Validate the custom-step form (string fields). Returns {ok, errors, hints, op}; hints never block. */
export function validateOp(form, data, view) {
  const errors = [];
  const hints = [];
  const bands = new Set(data.bands.map((b) => b.id));
  if (!bands.has(form.band)) errors.push('Choose a band.');
  const opOk = (v) => OPERATORS.includes(v);
  const mhz = strNum(form.mhz);
  const price = strNum(form.price);
  const hasPrice = !(form.price === undefined || form.price === null || String(form.price).trim() === '');
  if (hasPrice && !(Number.isFinite(price) && price >= 0)) errors.push('Price must be a number, zero or more.');
  let op = null;
  if (form.type === 'win') {
    if (!opOk(form.operator)) errors.push('Choose one of the four operators.');
    if (!(Number.isFinite(mhz) && mhz > 0)) errors.push('MHz must be a number above zero.');
    if (!errors.length) {
      op = { type: 'win', band: form.band, operator: form.operator, mhz };
      if (hasPrice) op.pricePerMHz = price;
      const b = data.bands.find((x) => x.id === form.band);
      const room = b ? availableMHz((view ?? data).holdings, b) : null;
      if (room !== null && mhz > room + 1e-9) hints.push(`Only ${round(room)} MHz is available in the ${form.band} MHz band; the rule check will fail this step.`);
    }
  } else if (form.type === 'swap') {
    if (!opOk(form.a) || !opOk(form.b)) errors.push('Choose two of the four operators.');
    else if (form.a === form.b) errors.push('The two operators must differ.');
    if (!(Number.isFinite(mhz) && mhz > 0)) errors.push('MHz must be a number above zero.');
    if (!errors.length) op = { type: 'swap', band: form.band, a: form.a, b: form.b, mhz };
  } else if (form.type === 'renew') {
    if (!opOk(form.operator)) errors.push('Choose one of the four operators.');
    if (!hasPrice) errors.push('Enter a renewal price per MHz.');
    if (!errors.length) op = { type: 'renew', band: form.band, operator: form.operator, pricePerMHz: price };
  } else errors.push('Choose a step type.');
  return { ok: errors.length === 0, errors, hints, op: errors.length ? null : op };
}

/** MHz caps in force on asOf for one operator: held, cap and headroom per band. */
export function capHeadroom(view, rules, asOf, op) {
  const bands = [...new Set((rules ?? []).filter((r) => r.kind === 'cap' && String(r.unit).startsWith('MHz')).map((r) => r.band))];
  const out = [];
  for (const band of bands) {
    const caps = rules.filter((r) => r.kind === 'cap' && r.band === band && String(r.unit).startsWith('MHz') && inForce(r, asOf));
    if (!caps.length) continue;
    const cap = caps.reduce((a, b) => ((b.validFrom ?? '') > (a.validFrom ?? '') ? b : a));
    const held = round(counted(view.holdings).filter((h) => h.operator === op && h.band === band).reduce((s, h) => s + h.mhz, 0));
    out.push({ band, cap: cap.value, ruleId: cap.id, held, headroom: round(cap.value - held) });
  }
  return out;
}

const carrierCount = (rows, op, k) => rows.filter((r) => r.operator === op).reduce((s, r) => s + (r[k] ? r[k].carriers.length : 0), 0);
const anyUpTo = (rows, op) => rows.some((r) => r.operator === op && (r.lte?.upTo || r.nr?.upTo));
const carrierMHz = (rows, op, k) => round(rows.filter((r) => r.operator === op).reduce((s, r) => s + (r[k]?.total ?? 0), 0));
const widest = (rows, op, k) => rows.filter((r) => r.operator === op).reduce((m, r) => Math.max(m, r[k]?.widest ?? 0), 0);
const fill = (r, k) => { const f = r?.[k]; return f ? { count: f.carriers.length, widest: f.widest, total: f.total, upTo: f.upTo } : null; };
const sameFill = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Carrier fill of the bands whose fill changes between before and after rows, for one operator. */
function changedBands(rb, ra, id) {
  const bands = [...new Set([...rb, ...ra].filter((r) => r.operator === id).map((r) => r.band))];
  return bands.map((band) => {
    const b = rb.find((r) => r.operator === id && r.band === band);
    const a = ra.find((r) => r.operator === id && r.band === band);
    return { band, lte: { before: fill(b, 'lte'), after: fill(a, 'lte') }, nr: { before: fill(b, 'nr'), after: fill(a, 'nr') } };
  }).filter((x) => !sameFill(x.lte.before, x.lte.after) || !sameFill(x.nr.before, x.nr.after));
}

/** "up to 1 carrier, widest up to 10 MHz, 10 MHz total" for one band's fill (null: nothing). */
export function carrierText(f) {
  if (!f || !f.count) return 'none fit';
  const u = f.upTo ? 'up to ' : '';
  return `${u}${f.count} carrier${f.count === 1 ? '' : 's'}, widest ${u}${+f.widest.toFixed(3)} MHz, ${+f.total.toFixed(3)} MHz total`;
}

/** Per MHz-pop text for a priced line: the regulator basis (FDD paired counted once) and, for FDD, the 2\u00d7N basis beside it. */
export function perPopText(line, fdd) {
  if (line.perMHzPop === null || line.perMHzPop === undefined) return 'no data';
  const cur = line.currency === 'USD million' ? 'USD' : 'BDT';
  const one = num(line.perMHzPop);
  if (!fdd || line.perMHzPopPaired === null || line.perMHzPopPaired === undefined) return `${one} ${cur} per MHz per person`;
  return `${one} ${cur} per MHz (FDD paired counted once) per person; ${num(line.perMHzPopPaired)} ${cur} per MHz on a 2\u00d7N basis (both directions counted)`;
}

/** Before/after per operator: totals, per-band MHz, contiguity, cap headroom, carrier-planner fill. */
export function compareOperators(data, before, after) {
  const tb = totals(before.holdings);
  const ta = totals(after.holdings);
  const rb = plannerRows(before);
  const ra = plannerRows(after);
  const asOf = data.meta.asOf;
  return OPERATORS.map((id) => {
    const bands = [];
    const cont = {};
    for (const b of data.bands) {
      const x = tb.byBand[b.id]?.[id] ?? 0;
      const y = ta.byBand[b.id]?.[id] ?? 0;
      if (!x && !y) continue;
      bands.push({ band: b.id, duplex: b.duplex, before: x, after: y, delta: round(y - x) });
      cont[b.id] = { before: contiguity(before.holdings, b)[id] ?? null, after: contiguity(after.holdings, b)[id] ?? null };
    }
    const cb = capHeadroom(before, data.rules, asOf, id);
    const ca = capHeadroom(after, data.rules, asOf, id);
    const caps = cb.map((c) => { const a = ca.find((z) => z.band === c.band) ?? c; return { band: c.band, cap: c.cap, ruleId: c.ruleId, heldBefore: c.held, heldAfter: a.held, headroomBefore: c.headroom, headroomAfter: a.headroom }; });
    return {
      id, name: data.operators.find((o) => o.id === id)?.name ?? id,
      total: { before: tb.byOperator[id], after: ta.byOperator[id] }, bands, contiguity: cont, caps,
      carriers: {
        lteBefore: carrierCount(rb, id, 'lte'), lteAfter: carrierCount(ra, id, 'lte'),
        nrBefore: carrierCount(rb, id, 'nr'), nrAfter: carrierCount(ra, id, 'nr'),
        upToBefore: anyUpTo(rb, id), upToAfter: anyUpTo(ra, id),
        lteMHzBefore: carrierMHz(rb, id, 'lte'), lteMHzAfter: carrierMHz(ra, id, 'lte'),
        nrMHzBefore: carrierMHz(rb, id, 'nr'), nrMHzAfter: carrierMHz(ra, id, 'nr'),
        lteWidestBefore: widest(rb, id, 'lte'), lteWidestAfter: widest(ra, id, 'lte'),
        nrWidestBefore: widest(rb, id, 'nr'), nrWidestAfter: widest(ra, id, 'nr'),
        bands: changedBands(rb, ra, id),
      },
    };
  });
}

/** In-memory undo history of ops lists. */
export function makeHistory(initial = []) {
  let stack = [initial];
  return {
    push(ops) { stack.push(ops); },
    undo() { if (stack.length < 2) return null; stack.pop(); return stack[stack.length - 1]; },
    canUndo: () => stack.length > 1,
    previous: () => (stack.length > 1 ? stack[stack.length - 2] : null),
    current: () => stack[stack.length - 1],
    reset(ops) { stack = [ops]; },
  };
}

/** Apply a scenario safely: a failure returns the baseline, no ops and failed=true (never throws). */
export function safeView(baseline, ops, apply = applyScenario) {
  if (!ops || !ops.length) return { view: baseline, ops: [], failed: false };
  try { return { view: apply(baseline, ops), ops, failed: false }; } catch { return { view: baseline, ops: [], failed: true }; }
}

/** True when a scenario has steps and the engine skipped every one (e.g. a hand-edited link naming an unknown operator). */
export function allStepsSkipped(baseline, ops) {
  return Array.isArray(ops) && ops.length > 0 && Object.keys(skippedSteps(baseline, ops)).length === ops.length;
}

/** Ops to offer for restoring: only when the link carries no scenario and a readable, non-empty one is saved. */
export function restoreOffer(sParam, stored) {
  if (sParam !== null && sParam !== undefined) return null;
  if (!stored) return null;
  const d = decodeScenario(stored);
  return d && d.length ? d : null;
}

/** Warn before leaving only when the ops could not be saved and there are ops. */
export function needsGuard(saveResult, ops) {
  return !!saveResult && saveResult.saved === false && Array.isArray(ops) && ops.length > 0;
}

/** Share URL for the scenario on a route. */
export function shareUrl(base, route, ops) {
  return `${String(base).split('#')[0]}#/${route}?s=${encodeScenario(ops)}`;
}

/** Currency label of the price field for a step type and band ("BDT crore" or "USD million"), per MHz. */
export function priceUnit(data, type, band) {
  const r = rulesOf(data, type === 'renew' ? 'renewalPrice' : 'basePrice', band)[0];
  return currencyOf(r?.unit).currency;
}

/** True when saving would replace a different, readable, non-empty saved scenario (current = encoded ops now shown). */
export function needsReplaceConfirm(currentEnc, savedEnc) {
  if (!savedEnc || savedEnc === currentEnc) return false;
  const d = decodeScenario(savedEnc);
  return !!(d && d.length);
}

const num = (x) => Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** One-line description of a scenario step. */
export function describeStep(op, names) {
  const n = (id) => names[id] ?? id;
  if (op.type === 'win') return `Win ${num(op.mhz)} MHz of ${op.band} MHz for ${n(op.operator)}${isNum(op.pricePerMHz) ? ` at ${num(op.pricePerMHz)} per MHz (entered)` : ''}`;
  if (op.type === 'swap') return `Swap ${num(op.mhz)} MHz of ${op.band} MHz: ${n(op.a)} gives to ${n(op.b)}`;
  return `Renew ${n(op.operator)}\u2019s ${op.band} MHz holding at ${num(op.pricePerMHz)} per MHz`;
}

/** Short summary of an active scenario for the summary print pack: steps, tagged rule checks, cost lines. Null when no steps. */
export function scenarioSummary(data, ops) {
  if (!ops || !ops.length) return null;
  const names = Object.fromEntries((data.operators ?? []).map((o) => [o.id, o.name]));
  const res = checkRules(baselineOf(data), data.rules ?? [], ops);
  const checks = res.entries.map((e) => ({ tag: e.severity === 'warning' ? 'Warning' : 'Fail', text: String(e.message) }));
  if (!checks.length) checks.push({ tag: 'Pass', text: 'No rule failures or warnings for these steps.' });
  const priced = priceOps(data, ops);
  const cost = priced.lines.map((l) => {
    const step = describeStep(ops[l.index], names);
    if (l.skipped) return { step, text: `${step}: skipped, not applied and not costed (${l.skipped})` };
    if (l.total === null) return { step, text: `${step}: not priced${l.priced ? '' : ' (a swap has no published price)'}` };
    return { step, text: `${step}: ${num(l.total)} ${l.currency}${l.price !== null ? ` (${num(l.price)} ${l.unit})` : ''}` };
  });
  const sums = Object.entries(priced.sums).map(([c, v]) => `${num(v)} ${c}`);
  return { steps: ops.map((o) => describeStep(o, names)), checks, cost, sums };
}

/** Headline for the active scenario (pure): total MHz change, cost per currency, worst rule verdict, widest carrier before and after. */
export function scenarioHeadline(cmp, priced, result) {
  const dMHz = round((cmp ?? []).reduce((s, c) => s + (c.total.after - c.total.before), 0));
  const changed = (cmp ?? []).filter((c) => Math.abs(c.total.after - c.total.before) > 1e-9 || c.bands.some((b) => b.delta !== 0));
  const entries = result?.entries ?? [];
  const fails = entries.filter((e) => e.severity !== 'warning');
  const warns = entries.filter((e) => e.severity === 'warning');
  const worst = fails[0] ?? warns[0] ?? null;
  const verdict = fails.length ? { kind: 'Fail', mark: '\u2715' } : warns.length ? { kind: 'Warning', mark: '\u25b2' } : { kind: 'Pass', mark: '\u2713' };
  // Widest single carrier across an operator's changed bands, before and after (the bands the scenario touches).
  const side = (c, t) => {
    const bs = (c.carriers?.bands ?? []);
    if (!bs.length) return null;
    const pick = (w) => { const fs = bs.map((x) => x[t][w]).filter((f) => f && f.count); const m = Math.max(0, ...fs.map((f) => f.widest)); return { mhz: m, upTo: fs.some((f) => f.widest === m && f.upTo) }; };
    const bf = pick('before'); const af = pick('after');
    return { before: bf.mhz, after: af.mhz, upBefore: bf.upTo, upAfter: af.upTo };
  };
  return {
    dMHz,
    changes: changed.map((c) => ({ id: c.id, name: c.name, delta: round(c.total.after - c.total.before) })),
    changedOperators: changed.map((c) => c.name),
    cost: Object.entries(priced?.sums ?? {}).map(([currency, value]) => ({ currency, value })),
    verdict: { ...verdict, text: worst ? worst.message : 'No rule failures or warnings for these steps.', more: Math.max(0, entries.length - 1) },
    widestByOp: changed.map((c) => ({ id: c.id, operator: c.name, lte: side(c, 'lte'), nr: side(c, 'nr') })),
  };
}
