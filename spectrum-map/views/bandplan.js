// Band plan: every band on a true MHz axis. Public positions are drawn at their frequencies;
// holdings whose position is not public are drawn as amount-only blocks in a dashed frame.
// Hover or focus previews a block's sources; a click, tap or Enter/Space pins the popover, whose
// "Edit as scenario" button is the only thing that navigates.
import { escapeHtml, fmtMHz, sourceRef, headlineStrip, detailsToggle, isDetailed, disclosure, markRef, markerNote } from '../ui.js';
import { axisOf, makeScale, planBand, placeAmounts, opClass, labelTier, ABBR, bandRemainders, overviewFigures } from '../lib/layout.js';
import { encodeScenario } from '../lib/scenario.js';

export const title = 'Band plan';

const W = 640; const X0 = 56; const X1 = 628; const LANE = 20; const GAP = 2;
const OPS = ['gp', 'robi', 'bl', 'tt'];
const CONF = { A: 'A, regulator or operator filing', B: 'B, two or more agreeing reports', C: 'C, single or derived report', D: 'D, derived remainder' };
let detach = () => {};

function niceStep(span) {
  return [1, 2, 5, 10, 20, 25, 50, 100, 200].find((s) => span / s <= 8) ?? 200;
}

function ticks(domain) {
  const [lo, hi] = domain;
  const step = niceStep(hi - lo);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(3));
  const m = (hi - lo) * 0.07;
  return [lo, ...out.filter((v) => v - lo >= m && hi - v >= m), hi];
}

function ident(h, names) {
  if (h.operator === 'unassigned') return 'Unassigned';
  if (h.operator === 'disputed') return 'Disputed';
  return names[h.operator] ?? h.operator;
}
const abbrOf = (h) => ABBR[h.operator] ?? h.operator;

function fill(h, x, y, w, hgt, pat) {
  const rx = x + GAP / 2; const rw = Math.max(1, w - GAP);
  if (h.operator === 'disputed') return `<rect x="${rx}" y="${y}" width="${rw}" height="${hgt}" fill="url(#${pat})" stroke="var(--ink)" stroke-width="1"/>`;
  if (h.operator === 'unassigned') return `<rect class="ink-outline" x="${rx}" y="${y}" width="${rw}" height="${hgt}"/>`;
  return `<rect class="fill" x="${rx}" y="${y}" width="${rw}" height="${hgt}"/>`;
}

function label(h, names, x, w, y) {
  const t = labelTier({ name: ident(h, names), abbr: abbrOf(h), mhz: h.mhz }, w);
  return t ? `<text x="${x + w / 2}" y="${y}" text-anchor="middle">${escapeHtml(t)}</text>` : '';
}

function block(h, inner, aria) {
  const cls = opClass(h.operator) || h.operator;
  return `<g class="blk ${escapeHtml(cls)}" tabindex="0" role="button" data-h="${escapeHtml(h.id)}" aria-label="${escapeHtml(aria)}">${inner}</g>`;
}

function bandSvg(b, holdings, names, pat) {
  const { positioned, amountOnly } = planBand(holdings, b);
  const domain = axisOf(b);
  const lanes = b.duplex === 'FDD' ? [['UL', b.ul, 'ul'], ['DL', b.dl, 'dl']] : [['TDD', b.tdd, 'tdd']];
  let y = 4; let g = '';
  lanes.forEach(([name, dom, key], li) => {
    const ly = li === 0 ? y + 20 : y + 2;
    const sx = makeScale(dom, X0, X1);
    g += `<text class="soft mono" x="0" y="${ly + 15}">${name}</text>`;
    g += `<rect class="axis" x="${X0}" y="${ly}" width="${X1 - X0}" height="${LANE}"/>`;
    for (const t of ticks(dom)) g += `<line class="tick" x1="${sx(t)}" x2="${sx(t)}" y1="${ly + LANE}" y2="${ly + LANE + 4}"/><text class="soft mono" x="${sx(t)}" y="${ly + LANE + 18}" text-anchor="middle">${t}</text>`;
    for (const p of positioned) {
      const r = p[key]; if (!r) continue;
      const bx = sx(r[0]); const bw = sx(r[1]) - bx;
      const aria = `${ident(p.h, names)}, ${fmtMHz(p.h.mhz)}, ${r[0]} to ${r[1]} MHz. Press Enter for sources.`;
      g += block(p.h, `${fill(p.h, bx, ly + 1, bw, LANE - 2, pat)}<rect class="focus-ring" x="${bx}" y="${ly - 1}" width="${bw}" height="${LANE + 2}"/>`, aria);
      if (li === 0) g += label(p.h, names, bx, bw, y + 14);
    }
    y = ly + LANE + 26;
  });
  if (!positioned.length) g += `<text class="soft" x="${X0 + 6}" y="${4 + 20 + 15}">no public positions in this band</text>`;
  let h = y;
  if (amountOnly.length) {
    const span = domain[1] - domain[0];
    const fy = y + 4; const by = fy + 26;
    g += `<rect class="np-frame" x="${X0 - 4}" y="${fy}" width="${X1 - X0 + 8}" height="72"/>`;
    g += `<text class="soft" x="${X0 + 2}" y="${fy + 17}">position not public</text>`;
    for (const p of placeAmounts(amountOnly, span, X0, X1)) {
      const pilot = p.h.note === 'pilot';
      const aria = `${ident(p.h, names)}, ${fmtMHz(p.h.mhz)}, position not public${pilot ? ', pilot outside totals' : ''}. Press Enter for sources.`;
      g += block(p.h, `${fill(p.h, p.x, by, p.w, LANE, pat)}<rect class="focus-ring" x="${p.x}" y="${by - 2}" width="${p.w}" height="${LANE + 4}"/>`, aria);
      const ly = by + LANE + 17;
      g += pilot ? `<text x="${p.x}" y="${ly}">${escapeHtml(`Teletalk pilot, outside totals ${+p.h.mhz.toFixed(3)} MHz`)}</text>` : label(p.h, names, p.x, p.w, ly);
    }
    h = fy + 76;
  }
  return `<svg class="chart-svg bp-svg" viewBox="0 0 ${W} ${h + 2}" role="group" aria-label="${escapeHtml(`${b.id} MHz band plan`)}">${g}</svg>`;
}

function popoverHtml(h, ctx, names) {
  const pos = h.position && h.positionStatus === 'public'
    ? [h.position.ul && `UL ${h.position.ul[0]}\u2013${h.position.ul[1]} MHz`, h.position.dl && `DL ${h.position.dl[0]}\u2013${h.position.dl[1]} MHz`, h.position.tdd && `${h.position.tdd[0]}\u2013${h.position.tdd[1]} MHz`].filter(Boolean).map((t) => `<span class="nw">${escapeHtml(t)}</span>`).join('<br>')
    : 'not public';
  const pilot = h.note === 'pilot' ? '<div class="row"><span>Status</span><span>pilot, outside totals</span></div>' : '';
  return `<strong>${escapeHtml(ident(h, names))}, ${escapeHtml(h.band)} MHz</strong>
    <div class="row"><span>Amount</span><span>${escapeHtml(fmtMHz(h.mhz))}</span></div>
    <div class="row"><span>Position</span><span>${pos}</span></div>
    <div class="row"><span>Confidence</span><span>${escapeHtml(CONF[h.confidence] ?? 'no data')}</span></div>${pilot}
    <div class="row"><span>Sources</span><span>${(h.sources ?? []).length ? sourceRef(h.sources, ctx.sources) : (h.scenario ? 'modelled scenario, no public source' : '<span class="no-data">no data</span>')}</span></div>`;
}

const FOCUSABLE = 'a[href], button:not([disabled])';

export function render(el, ctx) {
  detach();
  const view = ctx.view;
  const names = Object.fromEntries(view.operators.map((o) => [o.id, o.name.split(' ')[0]]));
  const pat = 'bp-hatch';
  const byId = new Map(view.holdings.map((h) => [h.id, h]));
  const rem = Object.fromEntries(bandRemainders(view).map((r) => [r.band, r]));
  const detailed = isDetailed(ctx, 'bandplan');
  const remLine = (r, fdd) => (r && r.width !== null ? `<p class="bp-meta bp-rem">Band width ${escapeHtml(String(r.width))} MHz: held by the four operators ${escapeHtml(String(r.held))}, unassigned ${escapeHtml(String(r.unassigned))}, disputed ${escapeHtml(String(r.disputed))}, <strong>not recorded as offered or held ${escapeHtml(String(r.notRecorded))} MHz</strong> (pilot excluded${fdd ? '; per direction' : ''}).</p>` : '');
  const bands = view.bands.map((b) => {
    const r = rem[b.id]; const flag = r && r.notRecorded > 0;
    return `<div class="bp-band"><h3>${escapeHtml(b.id)} MHz${flag ? markRef() : ''}</h3><p class="bp-meta">${escapeHtml(b.band3gpp)} \u00b7 ${escapeHtml(b.duplex)} \u00b7 ${escapeHtml(b.role)} \u00b7 ${escapeHtml(String(axisOf(b)[0]))}\u2013${escapeHtml(String(axisOf(b)[1]))} MHz${b.duplex === 'FDD' ? ' uplink' : ''}</p>${detailed ? remLine(r, b.duplex === 'FDD') : ''}${bandSvg(b, view.holdings, names, pat)}</div>`;
  }).join('');
  const f = overviewFigures(view);
  let drawn = 0; let all = 0;
  for (const b of view.bands) { const p = planBand(view.holdings.filter((h) => h.note !== 'pilot'), b); drawn += p.positioned.length; all += p.positioned.length + p.amountOnly.length; }
  const ids = view.bands.map((b) => Number(b.id)).filter((n) => Number.isFinite(n));
  const head = headlineStrip([
    { label: 'Bands on the plan', value: String(view.bands.length), note: ids.length ? `${Math.min(...ids)} to ${Math.max(...ids)} MHz` : '' },
    { label: 'Public frequencies', value: `${drawn} of ${all}`, unit: 'holdings', note: 'the rest are amount-only' },
    { label: 'Unassigned', valueHtml: `${+f.unassignedMHz.toFixed(1)}`, unit: 'MHz', note: 'offered or free' },
    { label: 'Not recorded', valueHtml: `${+f.notRecordedMHz.toFixed(1)}`, unit: 'MHz', note: 'neither offered nor held' },
  ]);
  const hasFlag = Object.values(rem).some((r) => r.notRecorded > 0);
  const fine = `<ul>
    <li>FDD figures are per direction (paired, 2\u00d7N MHz). Blocks are drawn at their frequency only where a public source gives it; for the rest the bar length uses the axis scale, but its placement is not a frequency.</li>
    <li>Hover or focus a block to preview its sources; click, tap or press Enter to pin them, then use "Edit as scenario" to open the block in the scenario studio. The baseline is locked.</li>
    <li>Band width = the uplink span (FDD) or the TDD span. Not recorded = band width minus what the four operators hold, what is unassigned and what is disputed (pilot excluded; per direction for FDD). Show details lists these figures band by band.</li>
  </ul>`;
  el.innerHTML = `<section class="sheet" aria-label="Band plan">
    <div class="sheet-head"><h2>Band plan</h2><span class="sheet-no">Select a block for sources and scenario edit</span></div>
    ${head}
    <div class="view-head"><div class="legend" aria-label="Legend">${OPS.map((id) => `<span class="${opClass(id)}"><i class="swatch"></i>${escapeHtml(names[id] ?? id)}</span>`).join('')}<span><i class="swatch is-paper"></i>Unassigned</span><span><i class="swatch is-hatch"></i>Disputed</span><span><i class="swatch is-dashed"></i>Position not public</span></div>${detailsToggle('bandplan', detailed)}</div>
    <p class="scroll-hint">Scroll sideways to see the full band &rarr;</p>
    <div class="scroll-wrap"><div class="sheet-scroll"><div class="bp-sheet"><svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><pattern id="${pat}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" style="stroke:var(--hatch-stroke);stroke-width:var(--hatch-width)"/></pattern></defs></svg>${bands}</div></div></div>
    ${hasFlag ? markerNote(detailed ? 'Part of this band width is not recorded as offered or held (figures shown per band).' : 'Part of this band width is not recorded as offered or held (Show details gives the figures).') : ''}
    <div class="popover" id="bp-pop" role="tooltip" tabindex="-1" hidden></div>
    ${disclosure(fine)}</section>`;

  const pop = el.querySelector('#bp-pop');
  const root = el.querySelector('.bp-sheet');
  let timer = null; let current = null; let pinned = null;
  const place = (g) => {
    const r = g.getBoundingClientRect(); const pw = pop.offsetWidth; const ph = pop.offsetHeight;
    const left = Math.max(6, Math.min(window.innerWidth - pw - 6, r.left + r.width / 2 - pw / 2));
    const top = r.bottom + 6 + ph > window.innerHeight ? Math.max(6, r.top - ph - 6) : r.bottom + 6;
    pop.style.left = `${left}px`; pop.style.top = `${top}px`;
  };
  const hide = () => {
    pop.hidden = true; pinned = null;
    if (current) current.removeAttribute('aria-describedby');
    current = null;
  };
  const show = (g, isPinned) => {
    clearTimeout(timer);
    const h = byId.get(g.dataset.h); if (!h) return;
    if (current && current !== g) current.removeAttribute('aria-describedby');
    current = g;
    const actions = isPinned ? '<div class="pop-actions"><button type="button" class="btn btn-primary" data-act="edit">Edit as scenario &rarr;</button><button type="button" class="btn" data-act="close">Close</button></div>' : '';
    pop.innerHTML = popoverHtml(h, ctx, names) + actions;
    if (isPinned) {
      pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', `${ident(h, names)} ${h.band} MHz, details`);
      g.removeAttribute('aria-describedby'); pinned = g;
    } else {
      pop.setAttribute('role', 'tooltip'); pop.removeAttribute('aria-label');
      g.setAttribute('aria-describedby', 'bp-pop');
    }
    pop.hidden = false; place(g);
    if (isPinned) pop.focus();
  };
  let quiet = false;
  const unpin = (refocus) => { const g = pinned; hide(); if (refocus && g) { quiet = true; g.focus(); quiet = false; } };
  const later = () => { clearTimeout(timer); if (!pinned) timer = setTimeout(() => { if (!pinned) hide(); }, 160); };
  const edit = (id) => {
    const s = ctx.scenario && ctx.scenario.length ? `&s=${encodeScenario(ctx.scenario)}` : '';
    ctx.go(`#/scenarios?h=${encodeURIComponent(id)}${s}`);
  };
  const target = (e) => e.target.closest?.('.blk');
  root.addEventListener('mouseover', (e) => { const g = target(e); if (g && !pinned) show(g, false); });
  root.addEventListener('mouseout', (e) => { if (target(e)) later(); });
  root.addEventListener('focusin', (e) => { const g = target(e); if (g && !pinned && !quiet) show(g, false); });
  root.addEventListener('focusout', (e) => { if (target(e) && !pinned) hide(); });
  el.addEventListener('click', (e) => {
    const g = target(e);
    if (g) { show(g, true); return; }
    const act = e.target.closest?.('[data-act]');
    if (act && pinned) { if (act.dataset.act === 'edit') edit(pinned.dataset.h); else unpin(true); return; }
    if (pinned && !pop.contains(e.target)) unpin(false);
  });
  el.addEventListener('keydown', (e) => {
    const g = target(e);
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(g, true); return; }
    if (e.key === 'Escape' && !pop.hidden) { e.preventDefault(); if (pinned) unpin(true); else hide(); return; }
    if (e.key === 'Tab' && pinned && pop.contains(document.activeElement)) {
      const f = [...pop.querySelectorAll(FOCUSABLE)];
      if (!f.length) { e.preventDefault(); return; }
      const first = f[0]; const last = f.at(-1);
      if (e.shiftKey && (document.activeElement === first || document.activeElement === pop)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  pop.addEventListener('mouseenter', () => clearTimeout(timer));
  pop.addEventListener('mouseleave', later);
  const onScroll = () => { if (pinned) place(pinned); else if (!pop.hidden) hide(); };
  const scrollers = [...el.querySelectorAll('.sheet-scroll')];
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  scrollers.forEach((s) => s.addEventListener('scroll', onScroll, { passive: true }));
  detach = () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); clearTimeout(timer); detach = () => {}; };
}
