// Scenario studio: what-if steps (win / swap / renew) on the recorded holdings, with rule checks,
// before/after per operator, cost in the regulator's quoted currency, undo, autosave and a share link.
// All logic is in lib/studio.js and lib/scenario.js; this file draws it. Results are modelled, never real.
import { escapeHtml, sourceRef, headlineStrip, disclosure } from '../ui.js';
import { opClass } from '../lib/layout.js';
import { checkRules, encodeScenario, decodeScenario } from '../lib/scenario.js';
import { holdingLabel } from '../lib/carrier.js';
import {
  needsReplaceConfirm, OPERATORS, baselineOf, blockPlan, buildPresets, priceOps, priceUnit, validateOp, compareOperators,
  makeHistory, needsGuard, restoreOffer, shareUrl, renewalCaveat, perPopText, carrierText, scenarioHeadline,
} from '../lib/studio.js';

export const title = 'Scenario studio';

const KEY = 'spm.scenario';
const state = {
  op: 'gp', hist: makeHistory([]), lastEnc: null, save: null, guard: false, preCtx: null,
  form: { type: 'win', band: '700', operator: 'robi', a: 'gp', b: 'robi', mhz: '', price: '' },
  formMsg: { errors: [], hints: [] }, shareUrl: null, shareMsg: '', pending: null, paused: false, preNote: '',
};
let guardInstalled = false;

const fmt = (n) => (Number.isFinite(Number(n)) && n !== null && n !== undefined ? String(+Number(n).toFixed(3)) : '?');
const money = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const mhzLabel = (mhz, duplex) => holdingLabel(mhz, duplex);

function opName(names, id) { return names[id] ?? id; }

function describeOp(op, names) {
  if (op.type === 'win') return `Win ${fmt(op.mhz)} MHz of ${op.band} MHz for ${opName(names, op.operator)}${Number.isFinite(op.pricePerMHz) ? ` at ${money(op.pricePerMHz)} per MHz (entered)` : ''}`;
  if (op.type === 'swap') return `Swap ${fmt(op.mhz)} MHz of ${op.band} MHz: ${opName(names, op.a)} gives to ${opName(names, op.b)}`;
  return `Renew ${opName(names, op.operator)}\u2019s ${op.band} MHz holding at ${money(op.pricePerMHz)} per MHz`;
}

const BLOCK_SRC = 's-fe-2026-900ext';
function blockPlanText(plan, ctx) {
  const l = plan.blockList ?? [];
  const t = plan.tiers.map((x) => `${x.blocks === null ? '?' : x.blocks} ${x.first ? 'first' : 'other'} blocks at ${x.price}`).join(', ');
  return `${l.length} blocks (${l.join(' + ')} = ${fmt(l.reduce((a, b) => a + b, 0))} MHz per direction), priced ${escapeHtml(t)} BDT crore per MHz; the first two blocks are 3.4 MHz and the other five 5 MHz. Assumption: the blocks are sold in that order, the 2.4 MHz block first, so a win of N blocks takes the first N; later 900 steps in the list continue from what is already taken. A bidder\u2019s block count is the fewest published blocks that cover its MHz. ${sourceRef([BLOCK_SRC], ctx.sources)}`;
}

function pricingBasis(ctx) {
  return `<strong>Price basis (explicit assumption).</strong> A price per MHz is applied to MHz as the regulator counts it: FDD paired spectrum counted once (2\u00d710 MHz = 10 MHz). If a price applied to both directions, FDD costs would double. This matches the two 700 MHz cases in the sources: Teletalk\u2019s 10 MHz block 723-733 paired with 778-788 MHz at Tk 2.37 billion per MHz gives Tk 23.70 billion in total ${sourceRef(['s-fe-2026-tt700'], ctx.sources)}, and Grameenphone\u2019s 10 MHz at BDT 2.37 billion per MHz gives BDT 23.7 billion ${sourceRef(['s-dvt-2026-gp700'], ctx.sources)}. For other bands the same convention is assumed, not confirmed.`;
}

function checkList(result, scenarioActive) {
  const items = result.entries.map((e) => (e.severity === 'warning'
    ? `<li class="is-warn"><span class="check-tag">\u25b2 Warning</span>${escapeHtml(e.message)}</li>`
    : `<li class="is-fail"><span class="check-tag">\u2715 Fail</span>${escapeHtml(e.message)}</li>`));
  if (!items.length && scenarioActive) items.push('<li class="is-pass"><span class="check-tag">\u2713 Pass</span>No rule failures or warnings for these steps.</li>');
  return `<ul class="checks" aria-label="Rule checks">${items.join('')}</ul>`;
}

function assumptionsBody(data, plan, ctx) {
  const asOf = data.meta.asOf;
  const pop = data.meta.population;
  const capSrc = [...new Set(data.rules.filter((r) => r.kind === 'cap').flatMap((r) => r.sources ?? []))];
  return `<ul class="method assume-cols">
      <li><strong>Modelled.</strong> Spectrum availability (a win can only take what is left in the band: band width minus what the four operators and disputed spectrum hold. That room is the recorded unassigned spectrum plus any part of the band the data does not record as offered or held, which is labelled \u201cnot recorded\u201d on the Band plan and in the rule message; whether the regulator would offer it is not known); the MHz caps in force on the data date (${escapeHtml(asOf)}); band width and overlap checks where positions are public; and the extended 900 MHz phase-1 limit of ${escapeHtml(String(plan.capBlocks ?? '?'))} blocks per bidder, shown as a <em>warning</em> because it binds phase 1 only (phase 2 has no limit). ${sourceRef(capSrc, ctx.sources)}</li>
      <li><strong>Not modelled.</strong> Auction dynamics and bidding (a modelled win is not a prediction that the operator wins or at what price); the spectrum position after a win unless a position is public (a won block is shown with no position, so contiguity is \u201cnot public\u201d); guard bands; payment schedules and instalments; taxes and VAT; currency conversion (no FX). The scenario is modelled, not a forecast and not real.</li>
      <li><strong>Units.</strong> MHz is counted per direction for FDD (a \u201c2\u00d7N MHz\u201d holding is N MHz uplink plus N MHz downlink). TDD is one shared block of N MHz. Totals in the comparison add FDD per-direction MHz and TDD MHz, as the Overview does.</li>
      <li>${pricingBasis(ctx)}</li>
      <li><strong>Cost.</strong> Total = MHz \u00d7 price per MHz, in the currency the regulator quoted (BDT crore, where 1 crore = 10 million; or USD million for the older 2018 and 2021 base prices); no currency conversion, and different currencies are never added together. Per MHz-pop = the price per MHz divided by the population of ${escapeHtml(pop.value.toLocaleString('en-US'))} (${escapeHtml(String(pop.year))} census ${sourceRef([pop.source], ctx.sources)}), in whole currency units (BDT or USD) per MHz per person; for FDD bands the pair is counted once, and the 2\u00d7N-basis figure used in international benchmarks (both directions counted, half as large) is shown beside it. Per-year figures appear only where the licence term is stated in the source; otherwise \u201cterm not public\u201d. Prices are base (floor) or proposed prices, not auction results.</li>
      <li><strong>Extended 900 block plan.</strong> ${blockPlanText(plan, ctx)}</li>
      <li><strong>Rule checks.</strong> Run on the steps against the rules in force on ${escapeHtml(asOf)}: availability, MHz caps, band width, overlap of public positions, and the extended 900 phase-1 block limit (warning). A failure is shown, never hidden.</li>
      <li><strong>Carrier planner change.</strong> Uses the Carrier planner\u2019s largest-first fill (not an optimised plan), LTE and NR standalone, over all the operator\u2019s bands: count, widest single carrier and total carrier MHz. Where a position is not public the count is \u201cup to\u201d: the fill then assumes the holding is one contiguous block, which no public source confirms.</li>
      <li><strong>Share and save.</strong> The scenario is stored in the link and, if the browser allows, autosaved on this device only. A shared link is just a list of steps; every step is re-checked against the rules when opened.</li></ul>`;
}

function presetLine(p) {
  if (!p.ops.length) return 'No step available for this operator.';
  if (p.id === 'renew-proposed') return `Renew ${p.ops.map((o) => o.band).join(', ')} MHz holdings at proposed prices.`;
  return `Win ${fmt(p.ops[0].mhz)} MHz of ${p.ops[0].band} MHz.`;
}

function presetCard(p, data, ctx, names, base) {
  const priced = p.ops.length ? priceOps(data, p.ops) : null;
  const res = p.ops.length ? checkRules(base, data.rules, p.ops) : null;
  const verdict = res ? res.entries.map((e) => (e.severity === 'warning' ? `<p class="field-hint"><strong>\u25b2 Warning:</strong> ${escapeHtml(e.message)}</p>` : `<p class="field-error">\u2715 Fail: ${escapeHtml(e.message)}</p>`)).join('') || '<p class="field-hint"><strong>\u2713 Pass</strong> against the rules checked.</p>' : '';
  const cost = priced ? Object.entries(priced.sums).map(([cur, v]) => `${money(v)} ${escapeHtml(cur)}`).join(' + ') : '';
  const prev = priced && Object.keys(priced.previousSums).length ? Object.entries(priced.previousSums).map(([cur, v]) => `${money(v)} ${escapeHtml(cur)}`).join(' + ') : '';
  const renew = p.id === 'renew-proposed';
  const cav = renew ? renewalCaveat(data) : null;
  const more = `<p>${escapeHtml(p.text)}</p>
    ${p.ops.length ? `<p class="field-hint">Steps: ${p.ops.map((o) => escapeHtml(describeOp(o, names))).join('; ')}.</p>` : ''}
    ${prev ? `<p class="field-hint">At previous-period prices: ${prev}. Modelled.</p>` : ''}
    ${cav ? `<p class="field-hint"><strong>Caveat (${escapeHtml(cav.id)}):</strong> only part of each recorded holding falls due in November 2026, and the amounts due per operator are reported differently. ${escapeHtml(cav.treatment)} ${sourceRef([...cav.sideA.sources, ...cav.sideB.sources], ctx.sources)}</p>` : ''}
    <p class="field-hint">Sources: ${sourceRef(p.sources, ctx.sources)}</p>`;
  return `<div class="studio-card"><h4>${escapeHtml(p.title)}</h4>
    <p>${escapeHtml(presetLine(p))}</p>
    ${cost ? `<p><strong>${renew ? 'Upper bound \u2014 on recorded holdings:' : 'Cost if applied:'}</strong> ${cost}. <span class="field-hint">Modelled.</span></p>` : ''}
    ${verdict}
    ${disclosure(more, 'Details')}
    <div class="studio-actions"><button type="button" class="btn btn-primary" data-preset="${escapeHtml(p.id)}" aria-label="Apply ${escapeHtml(p.title)} (replaces the current steps)"${p.ops.length ? '' : ' disabled'}>Apply</button></div></div>`;
}

function formHtml(data, names, preNote) {
  const f = state.form;
  const bandOpts = data.bands.map((b) => `<option value="${escapeHtml(b.id)}"${b.id === f.band ? ' selected' : ''}>${escapeHtml(b.id)} MHz (${escapeHtml(b.band3gpp)}, ${escapeHtml(b.duplex)})</option>`).join('');
  const opOpts = (sel) => OPERATORS.map((id) => `<option value="${id}"${id === sel ? ' selected' : ''}>${escapeHtml(opName(names, id))}</option>`).join('');
  const unit = priceUnit(data, f.type, f.band);
  return `<form id="op-form" novalidate class="studio-form" aria-label="Add a step">
    <label>Step<select name="type"><option value="win"${f.type === 'win' ? ' selected' : ''}>Win spectrum</option><option value="swap"${f.type === 'swap' ? ' selected' : ''}>Swap between operators</option><option value="renew"${f.type === 'renew' ? ' selected' : ''}>Renew at a price</option></select></label>
    <label>Band<select name="band">${bandOpts}</select></label>
    <label data-for="win renew">Operator<select name="operator">${opOpts(f.operator)}</select></label>
    <label data-for="swap">Gives (operator A)<select name="a">${opOpts(f.a)}</select></label>
    <label data-for="swap">Receives (operator B)<select name="b">${opOpts(f.b)}</select></label>
    <label data-for="win swap">MHz (per direction if FDD)<input name="mhz" inputmode="decimal" autocomplete="off" value="${escapeHtml(f.mhz)}"></label>
    <label data-for="win renew"><span id="price-label">Price (${escapeHtml(unit)} per MHz${f.type === 'win' ? ', optional' : ''})</span><input name="price" inputmode="decimal" autocomplete="off" value="${escapeHtml(f.price)}"></label>
    <div class="studio-actions"><button type="submit" class="btn btn-primary">Add step</button></div></form>
    <div id="form-msg" role="alert">${state.formMsg.errors.map((e) => `<p class="field-error">\u2715 ${escapeHtml(e)}</p>`).join('')}${state.formMsg.hints.map((h) => `<p class="field-hint">\u25b2 ${escapeHtml(h)}</p>`).join('')}</div>
    ${preNote ? `<p class="field-hint">${escapeHtml(preNote)}</p>` : ''}
    <p class="field-hint pop-actions">Win price is optional: leave it empty to use the sourced base price for the band (or the block tiers for extended 900). Renew needs a price.</p>`;
}

function comparisonTables(cmp, selected, ctx) {
  const delta = (n) => (n === 0 ? '0' : `${n > 0 ? '+' : '\u2212'}${fmt(Math.abs(n))}`);
  const up = (c, side) => (c[side === 'before' ? 'upToBefore' : 'upToAfter'] ? 'up to ' : '');
  const carrierCell = (k, t) => `${up(k, 'before')}${k[`${t}Before`]} \u2192 ${up(k, 'after')}${k[`${t}After`]} carriers<br>widest ${up(k, 'before')}${fmt(k[`${t}WidestBefore`])} \u2192 ${up(k, 'after')}${fmt(k[`${t}WidestAfter`])} MHz<br>total ${up(k, 'before')}${fmt(k[`${t}MHzBefore`])} \u2192 ${up(k, 'after')}${fmt(k[`${t}MHzAfter`])} MHz`;
  const allRows = cmp.map((c) => {
    const changed = c.bands.filter((b) => b.delta !== 0).map((b) => `${escapeHtml(b.band)}: ${mhzLabel(b.before, b.duplex)} \u2192 ${mhzLabel(b.after, b.duplex)}`).join('<br>') || '<span class="soft">no change</span>';
    const caps = c.caps.map((k) => `${escapeHtml(k.band)}: ${fmt(k.headroomBefore)} \u2192 ${fmt(k.headroomAfter)} MHz${k.headroomAfter < 0 ? ' <strong>\u2715 over cap</strong>' : ''}`).join('<br>') || '<span class="soft">no cap in force</span>';
    return `<tr><td><span class="reg-op ${opClass(c.id)}"><i class="swatch"></i>${escapeHtml(c.name)}</span></td>
      <td class="num">${fmt(c.total.before)} \u2192 ${fmt(c.total.after)}</td><td class="num">${delta(c.total.after - c.total.before)}</td>
      <td>${changed}</td><td>${caps}</td>
      <td>${carrierCell(c.carriers, 'lte')}</td>
      <td>${carrierCell(c.carriers, 'nr')}</td></tr>`;
  }).join('');
  const c = cmp.find((x) => x.id === selected);
  const cont = (x) => (!x ? '<span class="soft">\u2014 not held</span>' : x.status === 'known' ? `${fmt(x.largestKnown)} MHz largest block, position public` : `\u2264 ${fmt(x.amount)} MHz if contiguous, position not public`);
  const detail = c ? c.bands.map((b) => `<tr${b.delta !== 0 ? ' class="is-modelled"' : ''}><td>${escapeHtml(b.band)} MHz <span class="soft">${escapeHtml(b.duplex)}</span></td>
      <td class="num">${mhzLabel(b.before, b.duplex)}</td><td class="num">${mhzLabel(b.after, b.duplex)}</td><td class="num">${delta(b.delta)} MHz${b.delta !== 0 ? ' <span class="stamp-mini">modelled</span>' : ''}</td>
      <td>${cont(c.contiguity[b.band].before)}</td><td>${cont(c.contiguity[b.band].after)}</td></tr>`).join('') : '';
  const carrierRows = c ? c.carriers.bands.map((b) => `<tr><td>${escapeHtml(b.band)} MHz</td><td>${escapeHtml(carrierText(b.lte.before))}</td><td>${escapeHtml(carrierText(b.lte.after))}</td><td>${escapeHtml(carrierText(b.nr.before))}</td><td>${escapeHtml(carrierText(b.nr.after))}</td></tr>`).join('') : '';
  const capLines = c ? c.caps.map((k) => `<li>${escapeHtml(k.band)} MHz cap in force on ${escapeHtml(ctx.data.meta.asOf)}: ${fmt(k.cap)} MHz per operator (rule ${escapeHtml(k.ruleId)}). Held ${fmt(k.heldBefore)} \u2192 ${fmt(k.heldAfter)} MHz; headroom ${fmt(k.headroomBefore)} \u2192 ${fmt(k.headroomAfter)} MHz${k.headroomAfter < 0 ? ' \u2014 <strong>\u2715 over the cap</strong>' : ''}.</li>`).join('') : '';
  return `<p class="kpi-note">MHz per direction for FDD, MHz for TDD; Total adds the two, as the Overview does. Cap headroom = cap in force minus MHz held in the capped band. Carriers = the Carrier planner\u2019s largest-first fill (LTE and NR standalone), over all the operator\u2019s bands: count, widest single carrier and total carrier MHz. \u201cUp to\u201d where a position is not public: the fill then assumes the holding is one contiguous block, which no public source confirms.</p>
    <p class="scroll-hint">Scroll sideways to see all columns &rarr;</p>
    <div class="scroll-wrap"><div class="sheet-scroll"><table class="register studio-table"><thead><tr><th scope="col">Operator</th><th scope="col">Total MHz</th><th scope="col">Change</th><th scope="col">Bands changed</th><th scope="col">Cap headroom (MHz)</th><th scope="col">LTE carriers (count, widest, total MHz)</th><th scope="col">NR carriers (count, widest, total MHz)</th></tr></thead><tbody>${allRows}</tbody></table></div></div>
    <h3>${c ? escapeHtml(c.name) : ''}: before \u2192 after by band</h3>
    <p class="scroll-hint">Scroll sideways to see all columns &rarr;</p>
    <div class="scroll-wrap"><div class="sheet-scroll"><table class="register studio-table"><thead><tr><th scope="col">Band</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th><th scope="col">Contiguity before</th><th scope="col">Contiguity after</th></tr></thead><tbody>${detail || '<tr><td colspan="6"><span class="no-data">no data</span></td></tr>'}</tbody></table></div></div>
    ${capLines ? `<ul class="method">${capLines}</ul>` : ''}
    <h3>${c ? escapeHtml(c.name) : ''}: carrier fill of the changed bands <span class="stamp-mini">modelled</span></h3>
    <div class="scroll-wrap"><div class="sheet-scroll"><table class="register studio-table"><thead><tr><th scope="col">Band</th><th scope="col">LTE before</th><th scope="col">LTE after</th><th scope="col">NR before</th><th scope="col">NR after</th></tr></thead><tbody>${carrierRows || '<tr><td colspan="5"><span class="soft">no change in any carrier fill</span></td></tr>'}</tbody></table></div></div>`;
}

function changedTable(cmp) {
  const delta = (n) => (n === 0 ? '0' : `${n > 0 ? '+' : '\u2212'}${fmt(Math.abs(n))}`);
  const u = (f) => (f && f.count ? `${f.upTo ? 'up to ' : ''}${f.count}` : 'none');
  const w = (f) => (f && f.count ? `${f.upTo ? 'up to ' : ''}${fmt(f.widest)}` : '\u2014');
  const cell = (pair) => (pair ? `${u(pair.before)} \u2192 ${u(pair.after)} carriers<br>widest ${w(pair.before)} \u2192 ${w(pair.after)} MHz` : '<span class="soft">no change</span>');
  const rows = cmp.flatMap((c) => c.bands.filter((b) => b.delta !== 0).map((b) => {
    const cb = c.carriers.bands.find((x) => x.band === b.band);
    return `<tr class="is-modelled"><td><span class="reg-op ${opClass(c.id)}"><i class="swatch"></i>${escapeHtml(c.name)}</span></td><td>${escapeHtml(b.band)} MHz <span class="soft">${escapeHtml(b.duplex)}</span></td>
      <td class="num">${mhzLabel(b.before, b.duplex)} \u2192 ${mhzLabel(b.after, b.duplex)}</td><td class="num">${delta(b.delta)} MHz <span class="stamp-mini">modelled</span></td>
      <td>${cell(cb?.lte)}</td><td>${cell(cb?.nr)}</td></tr>`;
  })).join('');
  return `<h3>Bands that changed: before \u2192 after</h3>
    <p class="scroll-hint">Scroll sideways to see all columns &rarr;</p>
    <div class="scroll-wrap"><div class="sheet-scroll"><table class="register studio-table"><caption class="vh">Changed bands, before and after</caption><thead><tr><th scope="col">Operator</th><th scope="col">Band</th><th scope="col">Holding (2\u00d7N for FDD)</th><th scope="col">Change</th><th scope="col">LTE carriers</th><th scope="col">NR carriers</th></tr></thead><tbody>${rows || '<tr><td colspan="6"><span class="soft">No band changed. See the rule checks: a step may have been skipped.</span></td></tr>'}</tbody></table></div></div>`;
}

function costSection(data, ops, names, ctx) {
  const priced = priceOps(data, ops);
  if (!ops.length) return '';
  const pop = data.meta.population;
  const rows = priced.lines.map((l) => {
    const step = `${escapeHtml(describeOp(ops[l.index], names))}`;
    if (l.skipped) return `<tr><td>${step}</td><td colspan="7"><strong>\u2715 skipped \u2014 ${escapeHtml(l.skipped)}</strong> It is not applied and not costed.</td></tr>`;
    const priceTxt = l.price === null ? '<span class="no-data">price not set</span>' : `${money(l.price)} ${escapeHtml(l.unit)}${l.segments ? `<br><span class="soft">${l.segments.map((s) => `${fmt(s.mhz)} MHz at ${s.price}`).join(' + ')}</span>` : ''}`;
    const total = l.total === null ? (l.priced ? '<span class="no-data">not priced</span>' : '<span class="no-data">not priced (swap)</span>') : `${money(l.total)} ${escapeHtml(l.currency)}`;
    const pmp = l.perMHzPop === null ? '<span class="no-data">no data</span>' : escapeHtml(perPopText(l, l.fdd));
    const term = l.termYears ? `${l.termYears} years` : (l.priced ? 'term not public' : '\u2014');
    const py = l.perYear !== null ? `${money(l.perYear)} ${escapeHtml(l.currency)} per year` : (l.priced && l.total !== null ? 'term not public' : '\u2014');
    const notes = [...(l.basis ? [escapeHtml(l.basis)] : []), ...l.notes.map(escapeHtml)].join('<br>');
    const main = `<tr><td>${step}</td><td class="num">${l.mhz === null ? '\u2014' : `${fmt(l.mhz)} MHz`}</td><td>${priceTxt}</td><td class="num">${total}</td><td>${pmp}</td><td>${term}</td><td class="num">${py}</td><td>${notes} ${sourceRef(l.sources, ctx.sources)}</td></tr>`;
    if (!l.previous) return main;
    const diff = l.total !== null ? l.total - l.previous.total : null;
    return `${main}<tr><td colspan="8"><span class="soft">Previous period (${escapeHtml(l.previous.ruleId)}):</span> ${money(l.previous.price)} ${escapeHtml(l.unit)} \u2192 ${money(l.previous.total)} ${escapeHtml(l.currency)} on the same ${fmt(l.mhz)} MHz; previous term not public. ${diff === null ? '' : `Proposed minus previous: ${diff >= 0 ? '+' : '\u2212'}${money(Math.abs(diff))} ${escapeHtml(l.currency)}.`}</td></tr>`;
  }).join('');
  const sums = Object.entries(priced.sums).map(([cur, v]) => `<strong>${money(v)} ${escapeHtml(cur)}</strong>`).join(' and ') || 'no priced step';
  const hasRenew = ops.some((o) => o.type === 'renew');
  const cav = hasRenew ? renewalCaveat(data) : null;
  return `<p><span class="stamp-mini">modelled</span> <span class="kpi-note">Total = MHz \u00d7 price per MHz in the regulator\u2019s currency, never converted or added across currencies. Price basis and the per MHz-pop method: see How this is calculated.</span></p>
    <p class="scroll-hint">Scroll sideways to see all columns &rarr;</p>
    <div class="scroll-wrap"><div class="sheet-scroll"><table class="register studio-table"><thead><tr><th scope="col">Step</th><th scope="col">MHz</th><th scope="col">Price</th><th scope="col">Total</th><th scope="col">Per MHz-pop</th><th scope="col">Licence term</th><th scope="col">Per year</th><th scope="col">Basis and sources</th></tr></thead><tbody>${rows}</tbody></table></div></div>
    <p>Sum of priced steps: ${sums}.</p>
    ${cav ? `<div class="notice" role="note"><strong>Renewal caveat \u2014 amounts due are not confirmed.</strong> The renewal steps price every recorded 900, 1800 and 2100 MHz holding of the operator, but only part of each holding falls due in November 2026, and reports disagree on how much per operator. ${escapeHtml(cav.sideA.claim)} ${sourceRef(cav.sideA.sources, ctx.sources)} ${escapeHtml(cav.sideB.claim)} ${sourceRef(cav.sideB.sources, ctx.sources)} ${escapeHtml(cav.treatment)} Treat renewal totals as an upper bound on the recorded holding, not the amount due.</div>` : ''}`;
}

function headlineFor(data, cmp, priced, result, ops) {
  const sm = scenarioHeadline(cmp, priced, result);
  const sign = (n) => (n === 0 ? '0' : `${n > 0 ? '+' : '\u2212'}${fmt(Math.abs(n))}`);
  const hasRenew = ops.some((o) => o.type === 'renew');
  const side = (x) => (!x || (x.before === 0 && x.after === 0) ? 'none' : `${x.upBefore ? 'up to ' : ''}${x.before ? fmt(x.before) : 'none'} \u2192 ${x.upAfter ? 'up to ' : ''}${x.after ? fmt(x.after) : 'none'}`);
  const short = (n) => String(n).split(' ')[0];
  const one = sm.changes.length <= 1;
  const mhzTile = one
    ? { label: 'Change in spectrum', value: sign(sm.dMHz), unit: 'MHz', note: sm.changes.length ? `${sm.changes[0].name} (FDD per direction)` : 'no band changed' }
    : { label: 'Change in spectrum (MHz)', value: sm.changes.map((c) => `${short(c.name)} ${sign(c.delta)}`).join(' \u00b7 '), note: 'FDD per direction' };
  const lines = sm.widestByOp.map((w) => `<span class="wline">${escapeHtml(one ? '' : `${short(w.operator)}: `)}LTE ${escapeHtml(side(w.lte))} \u00b7 NR ${escapeHtml(side(w.nr))}</span>`).join('');
  return headlineStrip([
    { label: 'Rule checks', value: `${sm.verdict.mark} ${sm.verdict.kind}`, note: `${sm.verdict.text}${sm.verdict.more ? ` (+${sm.verdict.more} more)` : ''}` },
    mhzTile,
    { label: 'Cost (modelled)', valueHtml: sm.cost.length ? sm.cost.map((c) => `${escapeHtml(money(c.value))} <small>${escapeHtml(c.currency)}</small>`).join(' + ') : 'not priced', note: hasRenew ? 'Upper bound \u2014 on recorded holdings' : 'not an auction outcome' },
    { label: 'Widest carrier in changed bands (MHz)', valueHtml: lines || 'no change', note: one ? (sm.widestByOp[0] ? sm.widestByOp[0].operator : '') : 'before \u2192 after, per operator' },
  ], 'Scenario headline');
}

export function render(el, ctx) {
  const data = ctx.data;
  const ops = ctx.scenario ?? [];
  const names = Object.fromEntries(data.operators.map((o) => [o.id, o.name]));
  const base = baselineOf(data);
  const plan = blockPlan(data);
  const enc = encodeScenario(ops);
  if (enc !== state.lastEnc) { state.hist.reset(ops); state.lastEnc = enc; state.pending = null; }
  if (ctx.preselect && state.preCtx !== ctx) {
    const h = (ctx.view.holdings ?? []).find((x) => x.id === ctx.preselect);
    if (h) {
      state.form.band = h.band;
      if (OPERATORS.includes(h.operator)) state.op = h.operator;
      if (OPERATORS.includes(h.operator)) { state.form.operator = h.operator; state.form.a = h.operator; }
      state.preNote = `Preselected from the Band plan: ${h.band} MHz band${OPERATORS.includes(h.operator) ? `, ${opName(names, h.operator)}` : `, ${h.operator} spectrum (choose an operator)`}.`;
    }
  }
  state.preCtx = ctx;
  const preNote = state.preNote; state.preNote = ''; // shown for this render only
  if (!guardInstalled) {
    guardInstalled = true;
    window.addEventListener('beforeunload', (e) => { if (state.guard) { e.preventDefault(); e.returnValue = ''; } });
  }

  const persist = (next) => {
    const res = ctx.store.set(KEY, next.length ? encodeScenario(next) : '');
    state.save = res;
    state.guard = ctx.imported ? false : needsGuard(res, next);
    const ind = document.getElementById('save-ind');
    if (ind) ind.textContent = res.saved ? '' : res.message;
  };
  // Make the change. save=false keeps the saved scenario untouched (autosave paused).
  const apply = (next, { undo = false, save = true } = {}) => {
    if (undo) state.hist.undo(); else state.hist.push(next);
    state.lastEnc = encodeScenario(next);
    state.shareUrl = null; state.shareMsg = ''; state.pending = null;
    if (save && !state.paused) persist(next);
    const before = location.hash;
    ctx.setScenario(next);
    if (location.hash === before) render(el, ctx);
  };
  // Ask first (inline, non-blocking) before an edit would replace, or a reset would erase, a different saved scenario.
  const change = (next, opts = {}) => {
    const saved = ctx.store.get(KEY);
    const savedOps = saved ? decodeScenario(saved) : null;
    const hasSaved = !!(savedOps && savedOps.length);
    if (!state.paused && hasSaved && (opts.reset || needsReplaceConfirm(enc, saved))) {
      state.pending = { next, opts, kind: opts.reset ? 'reset' : 'replace' };
      render(el, ctx);
      return;
    }
    apply(next, opts);
  };

  const isScn = ops.length > 0;
  const offer = !isScn ? restoreOffer(ctx.hasScenarioParam ? '' : null, ctx.store.get(KEY)) : null;
  const result = checkRules(base, data.rules, ops);
  const cmp = compareOperators(data, base, ctx.view);
  const presets = buildPresets(data, state.op);
  const pendingHtml = () => (!state.pending ? '' : state.pending.kind === 'reset'
    ? '<div class="notice" role="alert"><strong>Clear your saved scenario too?</strong> Reset shows the baseline. You also have a scenario saved in this browser. <span class="studio-actions"><button type="button" class="btn" id="pend-replace">Reset and clear saved</button> <button type="button" class="btn" id="pend-keep">Reset, keep saved</button> <button type="button" class="btn" id="pend-cancel">Cancel</button></span></div>'
    : '<div class="notice" role="alert"><strong>Replace your saved scenario?</strong> A different scenario is saved in this browser. Saving this change would overwrite it. <span class="studio-actions"><button type="button" class="btn" id="pend-replace">Replace saved scenario</button> <button type="button" class="btn" id="pend-keep">Edit without saving</button> <button type="button" class="btn" id="pend-cancel">Cancel</button></span></div>');
  const saveText = state.paused ? 'Autosave paused: your saved scenario is kept.' : state.save ? (state.save.saved ? 'Autosaved in this browser (this device only).' : state.save.message) : (isScn ? 'Edits autosave in this browser; not saved yet.' : 'Nothing to save yet.');

  const priced = priceOps(data, ops);
  const cost = isScn ? costSection(data, ops, names, ctx) : '';
  const presetBlock = `<div class="reg-tools"><label>Operator for presets and detail<select id="st-op">${OPERATORS.map((id) => `<option value="${id}"${id === state.op ? ' selected' : ''}>${escapeHtml(opName(names, id))}</option>`).join('')}</select></label></div>
    <div class="studio-grid">${presets.map((p) => presetCard(p, data, ctx, names, base)).join('')}</div>
    <p class="kpi-note">Apply replaces the current steps.</p>`;
  // With a scenario active the answer leads and the presets fold away; with none, the presets lead.
  const resultBlock = isScn ? `${headlineFor(data, cmp, priced, result, ops)}
    ${changedTable(cmp)}
    <h3>Rule checks <span class="stamp-mini">modelled</span></h3>
    ${checkList(result, true)}
    <div class="pop-actions">${disclosure(presetBlock, 'Presets (apply another)')}</div>` : `<div class="pop-actions">${presetBlock}</div>
    <p class="field-hint">No steps yet. Apply a preset or add a step to see the headline, the bands that change, rule checks and cost.</p>`;
  el.innerHTML = `<section class="sheet" aria-label="Scenario studio">
    <div class="sheet-head"><h2>Scenario studio</h2><span class="sheet-no">As of ${escapeHtml(data.meta.asOf)}${isScn ? ' \u00b7 modelled' : ' \u00b7 baseline'}</span></div>
    <p class="kpi-note">Win, swap or renew spectrum on the recorded holdings. Modelled, not a forecast and not real.</p>
    ${pendingHtml()}
    ${resultBlock}
    <h3 class="pop-actions">Your steps</h3>
    ${offer ? `<div class="notice" role="status">A scenario saved earlier in this browser is available (${offer.length} step${offer.length === 1 ? '' : 's'}). <button type="button" class="btn" id="restore">Restore saved scenario</button></div>` : ''}
    ${isScn ? `<ol class="ops-list">${ops.map((o, i) => `<li><span>${i + 1}. ${escapeHtml(describeOp(o, names))}</span><button type="button" class="btn" data-remove="${i}" aria-label="Remove step ${i + 1}: ${escapeHtml(describeOp(o, names))}">Remove</button></li>`).join('')}</ol>` : '<p class="field-hint">No steps. The baseline is shown.</p>'}
    <div class="studio-actions">
      <button type="button" class="btn" id="undo"${state.hist.canUndo() ? '' : ' disabled'}>Undo last change</button>
      <button type="button" class="btn" id="reset"${isScn ? '' : ' disabled'}>Reset to baseline</button>
      <button type="button" class="btn" id="share"${isScn && !ctx.imported ? '' : ' disabled'}>Copy share link</button>
      <span class="save-line" id="studio-save" role="status">${escapeHtml(saveText)}</span></div>
    ${ctx.imported ? '<p class="field-hint" id="share-off">Share link is off while imported data is loaded: other people do not have your data, so the link would not show them what you see.</p>' : ''}
    <div id="share-out" role="status">${state.shareUrl ? `<label>Share link (copy it)<input class="share-field" id="share-url" readonly value="${escapeHtml(state.shareUrl)}"></label>` : ''}${state.shareMsg ? `<p class="field-hint">${escapeHtml(state.shareMsg)}</p>` : ''}</div>
    <h3 class="pop-actions">Custom step</h3>
    ${formHtml(data, names, preNote)}
    ${isScn ? disclosure(comparisonTables(cmp, state.op, ctx), 'Before \u2192 after, all operators') : ''}
    ${cost ? disclosure(cost, 'Cost breakdown') : ''}
    ${disclosure(assumptionsBody(data, plan, ctx), 'How this is calculated')}
  </section>`;

  const q = (s) => el.querySelector(s);
  q('#st-op').addEventListener('change', (e) => { state.op = e.target.value; render(el, ctx); });
  el.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
    const p = presets.find((x) => x.id === b.dataset.preset);
    if (p && p.ops.length) { state.formMsg = { errors: [], hints: [] }; change(p.ops); }
  }));
  el.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => change(ops.filter((_, i) => i !== Number(b.dataset.remove)))));
  q('#undo').addEventListener('click', () => {
    if (!state.hist.canUndo()) return;
    change(state.hist.previous(), { undo: true });
  });
  q('#reset').addEventListener('click', () => change([], { reset: true }));
  const restore = q('#restore');
  if (restore) restore.addEventListener('click', () => { state.paused = false; apply(offer); });
  const pend = state.pending;
  if (pend) {
    const on = (id, fn) => { const n = q(id); if (n) n.addEventListener('click', fn); };
    on('#pend-replace', () => { state.paused = false; apply(pend.next, pend.opts); });
    on('#pend-keep', () => { if (pend.kind === 'replace') state.paused = true; apply(pend.next, { ...pend.opts, save: false }); });
    on('#pend-cancel', () => { state.pending = null; render(el, ctx); });
    const first = q('#pend-cancel'); if (first) first.focus();
  }

  const share = q('#share');
  share.addEventListener('click', async () => {
    const url = shareUrl(location.href, 'scenarios', ops);
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(url);
      state.shareUrl = null; state.shareMsg = 'Share link copied to the clipboard.';
    } catch {
      state.shareUrl = url; state.shareMsg = 'Could not copy automatically. Select the link below and copy it.';
    }
    render(el, ctx);
    const f = el.querySelector('#share-url');
    if (f) { f.focus(); f.select(); }
  });

  const form = q('#op-form');
  const read = () => { for (const [k, v] of new FormData(form)) state.form[k] = v; };
  const sync = () => {
    read();
    form.querySelectorAll('[data-for]').forEach((l) => { l.hidden = !l.dataset.for.split(' ').includes(state.form.type); });
    q('#price-label').textContent = `Price (${priceUnit(data, state.form.type, state.form.band)} per MHz${state.form.type === 'win' ? ', optional' : ''})`;
  };
  form.addEventListener('input', read);
  form.addEventListener('change', sync);
  sync();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    read();
    const v = validateOp(state.form, data, ctx.view);
    state.formMsg = { errors: v.errors, hints: v.hints };
    if (!v.ok) { render(el, ctx); const m = el.querySelector('#form-msg'); if (m) m.scrollIntoView({ block: 'nearest' }); return; }
    state.form.mhz = ''; state.form.price = '';
    change([...ops, v.op]);
  });
}
