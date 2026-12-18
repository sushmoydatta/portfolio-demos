// Spectrum Planner shell: loads the data once, routes by hash, draws header, nav and banners.
import { deepFreeze, encodeScenario, decodeScenario } from './lib/scenario.js';
import { safeView, scenarioSummary, allStepsSkipped } from './lib/studio.js';
import { makeStore } from './lib/storage.js';
import { escapeHtml, detailsOn, setDetails, wireMenus } from './ui.js';
import { checkSize, readImport, applyImport, exportTemplate, undrawnNotice } from './lib/dataio.js';
import * as present from './views/present.js';
import * as overview from './views/overview.js';
import * as bandplan from './views/bandplan.js';
import * as compare from './views/compare.js';
import * as timeline from './views/timeline.js';
import * as register from './views/register.js';
import * as reference from './views/reference.js';
import * as carriers from './views/carriers.js';
import * as scenarios from './views/scenarios.js';
import * as sources from './views/sources.js';

const VIEWS = [
  { id: 'overview', mod: overview, group: 'Original' }, { id: 'bandplan', mod: bandplan, group: 'Original' },
  { id: 'compare', mod: compare, group: 'Original' }, { id: 'timeline', mod: timeline, group: 'Original' },
  { id: 'register', mod: register, group: 'Original' }, { id: 'reference', mod: reference, group: 'Original' },
  { id: 'carriers', mod: carriers, group: 'Extended' }, { id: 'scenarios', mod: scenarios, group: 'Extended' },
  { id: 'sources', mod: sources, group: 'Extended' },
];
const FILES = ['meta', 'sources', 'bands', 'operators', 'holdings', 'events', 'rules', 'discrepancies', 'outcomes', 'reference'];
const el = document.getElementById('view');
const banners = document.getElementById('banners');

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [route, query = ''] = h.split('?');
  const found = VIEWS.find((v) => v.id === route);
  const q = new URLSearchParams(query);
  const isPresent = route === 'present';
  return { route: isPresent ? 'present' : found ? found.id : 'overview', s: q.get('s'), h: q.get('h'), step: q.get('step') };
}

async function load() {
  const out = {};
  for (const f of FILES) {
    try {
      const r = await fetch(`data/${f}.json`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      out[f] = await r.json();
    } catch (e) {
      throw new Error(`${f}.json: ${e.message}`);
    }
  }
  return deepFreeze(out);
}

function buildNav() {
  const nav = document.getElementById('nav');
  const SHORT = { overview: 'Overview', bandplan: 'Band plan', compare: 'Comparison', timeline: 'Timeline', register: 'Register',
    reference: 'Reference', carriers: 'Carriers', scenarios: 'Scenarios', sources: 'Sources' };
  nav.innerHTML = `<div class="tabs">${VIEWS.map((v, i) =>
    `<a href="#/${v.id}" data-route="${v.id}" title="${escapeHtml(v.mod.title)}">${i + 1}. ${escapeHtml(SHORT[v.id] || v.mod.title)}</a>`).join('')}</div>`;
}

async function main() {
  let publicData;
  try {
    publicData = await load();
  } catch (e) {
    el.innerHTML = `<div class="notice notice--error"><strong>Could not load the data.</strong> ${escapeHtml(e.message)}. Check your connection and reload the page. If you saved this page to your computer, open it from its web address instead, because the data files cannot be read from a local file.</div>`;
    return;
  }
  // Merely reading window.localStorage can throw when storage is blocked; the store then reports 'not saved'.
  let backend;
  try { backend = window.localStorage; } catch { backend = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }; }
  const store = makeStore(backend);
  let data = publicData;
  let imported = false;
  const stamp = document.getElementById('rev-stamp');
  const setStamp = () => { stamp.textContent = imported ? 'Imported' : `As of ${publicData.meta.asOf} · R${publicData.meta.revision}`; };
  setStamp();
  const ind = document.getElementById('save-ind');
  const note = store.set('spm.visited', publicData.meta.asOf);
  ind.textContent = note.saved ? '' : note.message;
  buildNav();

  // Imported data is never stored: scenarios built on it are not autosaved, and a saved public scenario is not offered.
  const memStore = { get: () => null, set: () => ({ saved: false, message: 'not saved (imported data is never stored)' }) };
  const baselineOf = () => ({ meta: data.meta, bands: data.bands, operators: data.operators, holdings: data.holdings, events: data.events });
  const none = () => {};
  const sheetsList = VIEWS.map((v) => ({ id: v.id, mod: v.mod }));
  // Context for drawing a sheet with the given scenario steps (a read-only one for the presentation and print pack).
  const ctxFor = (ops, extra = {}) => {
    const safe = safeView(baselineOf(), ops);
    return { data, view: safe.view, scenario: safe.ops, sources: data.sources, store: imported ? memStore : store, preselect: null, hasScenarioParam: safe.ops.length > 0, imported, go: none, setScenario: none, ...extra };
  };
  const titleBlock = (idx) => `<div class="title-block"><div>${escapeHtml(VIEWS[idx].mod.title)}<small>Spectrum Planner — Bangladesh</small></div><div>Sheet ${idx + 1} / 9</div><div>${escapeHtml(stamp.textContent)}</div></div>`;
  const bannerHtml = (bad, ops, skipped = false) => (bad ? '<div class="notice" role="status">Shared scenario link could not be read — showing the baseline.</div>' : '')
    + (skipped ? '<div class="notice" role="status">Shared scenario link: none of its steps could be applied (for example an operator or band that is not in the data), so the figures shown are the baseline.</div>' : '')
    + (ops.length ? '<div class="scenario-banner" role="status">Modelled scenario — not real</div>' : '')
    + (imported && undrawnNotice(data) ? `<div class="notice" role="status">${escapeHtml(undrawnNotice(data))}</div>` : '')
    + (imported ? '<div class="scenario-banner import-banner" role="status">Imported data — not the public baseline <button type="button" class="btn" id="return-public">Return to public data</button></div>' : '');
  let current = { idx: 0, ops: [], bad: false, skipped: false };

  const render = () => {
    present.stop();
    const { route, s, h, step } = parseHash();
    const isPresent = route === 'present';
    document.body.classList.toggle('is-present', isPresent);
    const idx = isPresent ? 0 : VIEWS.findIndex((v) => v.id === route);
    let ops = [];
    let bad = false;
    if (s !== null) {
      const d = decodeScenario(s);
      if (d === null) bad = true; else ops = d;
    }
    // A scenario that fails to apply shows the same notice and the baseline, never a blank page.
    const safe = safeView(baselineOf(), ops);
    if (safe.failed) bad = true;
    ops = safe.ops;
    const skipped = allStepsSkipped(baselineOf(), ops);
    const view = safe.view;
    const ctx = {
      data, view, scenario: ops, sources: data.sources, store: imported ? memStore : store, preselect: h, hasScenarioParam: s !== null,
      imported, sheets: sheetsList, step, stamp: stamp.textContent, forOps: (o) => (o ? ctxFor(o) : ctxFor(ops)),
      go: (hash) => { location.hash = hash; },
      setScenario: (next) => {
        const q = next && next.length ? `?s=${encodeScenario(next)}` : '';
        location.hash = `#/${parseHash().route}${q}`;
      },
    };
    const pl = document.getElementById('present-link');
    if (pl) pl.setAttribute('href', `#/present?step=1${s !== null && !bad ? `&s=${s}` : ''}`);
    current = { idx, ops, bad: bad && !isPresent, skipped: skipped && !isPresent };
    document.querySelectorAll('#nav a').forEach((a) => {
      if (a.dataset.route === route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      a.setAttribute('href', `#/${a.dataset.route}${s !== null && !bad ? `?s=${s}` : ''}`);
    });
    // Phone width: bring the open sheet's tab into view inside its own strip (no page jump).
    const reveal = () => {
      const cur = document.querySelector('#nav a[aria-current="page"]');
      const strip = cur && cur.closest('.tabs');
      if (strip) strip.scrollLeft = Math.max(0, cur.offsetLeft - (strip.clientWidth - cur.offsetWidth) / 2);
    };
    reveal();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(reveal);
    banners.innerHTML = bannerHtml(bad, ops, skipped);
    const rp = document.getElementById('return-public');
    if (rp) rp.addEventListener('click', returnToPublic);
    document.title = `${isPresent ? 'Presentation' : VIEWS[idx].mod.title} · Spectrum Planner — Bangladesh`;
    if (isPresent) {
      try { present.render(el, ctx); } catch (e) { el.innerHTML = `<div class="notice notice--error">The presentation failed to draw: ${escapeHtml(e.message)}</div>`; }
      return;
    }
    el.innerHTML = `${titleBlock(idx)}<div id="sheet"></div>`;
    try {
      VIEWS[idx].mod.render(el.querySelector('#sheet'), ctx);
    } catch (e) {
      el.querySelector('#sheet').innerHTML = `<div class="notice notice--error">This view failed to draw: ${escapeHtml(e.message)}</div>`;
    }
  };

  // ---- Import, template download, return to public data ----
  const dlg = document.getElementById('import-dlg');
  const result = document.getElementById('imp-result');
  const fileIn = document.getElementById('imp-file');
  const rerender = () => { present.stop(); render(); };
  const live = (msg) => { const n = document.getElementById('live-note'); if (n) n.textContent = msg; };
  function returnToPublic() {
    data = publicData; imported = false; setStamp();
    const { route } = parseHash();
    location.hash = `#/${route === 'present' ? 'overview' : route}`;
    rerender();
    live('Returned to the public data.');
  }
  const report = (errors, head) => {
    const shown = errors.slice(0, 200);
    result.innerHTML = `<div class="notice notice--error" role="alert"><strong>${escapeHtml(head)}</strong> ${errors.length} problem${errors.length === 1 ? '' : 's'} found. Your current data is unchanged.</div>
      <div class="scroll-wrap"><div class="sheet-scroll"><table class="register imp-report"><caption class="vh">Import problems</caption><thead><tr><th scope="col">Row</th><th scope="col">Field</th><th scope="col">Problem</th></tr></thead><tbody>${
  shown.map((e) => `<tr><td>${escapeHtml(e.row ?? '—')}</td><td>${escapeHtml(e.field)}</td><td>${escapeHtml(e.message)}</td></tr>`).join('')}</tbody></table></div></div>${errors.length > shown.length ? `<p class="field-hint">${errors.length - shown.length} more not shown.</p>` : ''}`;
  };
  document.getElementById('import-btn').addEventListener('click', () => { result.innerHTML = ''; fileIn.value = ''; dlg.showModal(); fileIn.focus(); });
  document.getElementById('imp-close').addEventListener('click', () => dlg.close());
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files && fileIn.files[0];
    if (!f) return;
    result.innerHTML = '<p role="status">Reading the file…</p>';
    const sz = checkSize(f.size);
    if (!sz.ok) { report(sz.errors, 'The file was not read.'); return; }
    let text;
    try { text = await f.text(); } catch { report([{ row: null, field: 'file', message: 'The file could not be read.' }], 'The file was not read.'); return; }
    const r = readImport(text);
    if (!r.ok) { report(r.errors, 'The file was not imported.'); return; }
    data = applyImport(r.json, publicData); imported = true; setStamp();
    dlg.close();
    const { route } = parseHash();
    location.hash = `#/${route === 'present' ? 'overview' : route}`;
    rerender();
    live(`Imported ${f.name}: ${data.holdings.length} holdings. This is not the public baseline.`);
  });
  const download = () => {
    const blob = new Blob([exportTemplate(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = imported ? 'spectrum-data-imported.json' : 'spectrum-data-template.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  document.getElementById('template-btn').addEventListener('click', download);
  document.getElementById('imp-template').addEventListener('click', download);

  // ---- Print: the sheets are drawn into one container with a repeating title block and footer, one sheet per page ----
  const pack = document.getElementById('print-pack');
  const FOOT = 'https://sushmoydatta.github.io/portfolio-demos/spectrum-map/';
  function buildPack(mode) {
    const idxs = mode === 'all' ? VIEWS.map((_, i) => i) : mode === 'summary' ? [0, 1, 2, 3] : [current.idx];
    const ops = current.ops;
    document.body.classList.add('pack-active');
    el.textContent = ''; // no duplicate ids with the live sheet while the pack is drawn
    const banner = bannerHtml(current.bad, ops, current.skipped).replace(/<button[\s\S]*?<\/button>/g, '');
    pack.innerHTML = idxs.map((i) => `<table class="print-frame"><thead><tr><td>${titleBlock(i)}${banner}</td></tr></thead>
      <tbody><tr><td><div class="print-body" data-i="${i}"></div></td></tr></tbody>
      <tfoot><tr><td class="print-foot">Spectrum Planner — Bangladesh · ${FOOT} · Sources: sheet 9 · ${imported ? 'Imported data, not the public baseline' : `Public data as of ${escapeHtml(publicData.meta.asOf)}`}</td></tr></tfoot></table>`).join('');
    const sum = mode === 'summary' ? scenarioSummary(data, ops) : null;
    if (sum) {
      const li = (xs) => xs.map((x) => `<li>${escapeHtml(x)}</li>`).join('');
      pack.insertAdjacentHTML('beforeend', `<table class="print-frame"><thead><tr><td><div class="title-block"><div>Scenario summary<small>Spectrum Planner — Bangladesh</small></div><div>Modelled</div><div>${escapeHtml(stamp.textContent)}</div></div>${banner}</td></tr></thead><tbody><tr><td><section class="sheet scn-summary" aria-label="Scenario summary"><div class="sheet-head"><h2>Scenario summary</h2><span class="sheet-no">modelled, not real</span></div><h3>Steps</h3><ol>${li(sum.steps)}</ol><h3>Rule checks</h3><ul class="checks">${sum.checks.map((c) => `<li class="${c.tag === 'Fail' ? 'is-fail' : c.tag === 'Warning' ? 'is-warn' : 'is-pass'}"><span class="check-tag">${c.tag === 'Fail' ? '\u2715 ' : c.tag === 'Warning' ? '\u25b2 ' : '\u2713 '}${c.tag}</span>${escapeHtml(c.text)}</li>`).join('')}</ul><h3>Cost at published base or proposed prices (regulator's currency, not converted)</h3><ul>${li(sum.cost.map((c) => c.text))}</ul>${sum.sums.length ? `<p>Sum of priced steps: ${escapeHtml(sum.sums.join(' and '))}.</p>` : ''}<p class="kpi-note">Full before-and-after, carrier-planner change and assumptions are on sheet 8, the Scenario studio.</p></section></td></tr></tbody><tfoot><tr><td class="print-foot">Spectrum Planner — Bangladesh · ${FOOT} · Sources: sheet 9 · ${imported ? 'Imported data, not the public baseline' : `Public data as of ${escapeHtml(publicData.meta.asOf)}`}</td></tr></tfoot></table>`);
    }
    pack.querySelectorAll('.print-body').forEach((b) => {
      const i = Number(b.dataset.i);
      try { VIEWS[i].mod.render(b, ctxFor(ops, { hasScenarioParam: ops.length > 0, details: true })); } catch (e) { b.innerHTML = `<div class="notice notice--error">This view failed to draw: ${escapeHtml(e.message)}</div>`; }
    });
    openFinePrint(); // printed paper cannot expand: the fine print is always open in the packs
  }
  function openFinePrint() { pack.querySelectorAll('details').forEach((d) => { d.open = true; }); }
  function clearPack() {
    if (!document.body.classList.contains('pack-active')) return;
    pack.textContent = ''; document.body.classList.remove('pack-active');
    rerender();
  }
  const printNow = (mode) => {
    if (parseHash().route === 'present') { location.hash = '#/overview'; rerender(); }
    buildPack(mode); window.print();
  };
  document.getElementById('print-btn').addEventListener('click', () => printNow('current'));
  document.getElementById('print-summary-btn').addEventListener('click', () => printNow('summary'));
  document.getElementById('print-all-btn').addEventListener('click', () => printNow('all'));
  window.addEventListener('beforeprint', () => { if (!document.body.classList.contains('pack-active') && parseHash().route !== 'present') buildPack('current'); });
  window.addEventListener('afterprint', clearPack);

  // "Show details": state is kept per sheet for the session; the sheet redraws and focus stays on the button.
  el.addEventListener('click', (e) => {
    const t = e.target.closest?.('[data-details]');
    if (!t || document.body.classList.contains('is-present')) return;
    const sheet = t.dataset.details;
    const open = [...el.querySelectorAll('details.fineprint')].map((d) => d.open);
    setDetails(sheet, !detailsOn(sheet));
    render();
    el.querySelectorAll('details.fineprint').forEach((d, i) => { d.open = open[i] === true; });
    el.querySelector(`[data-details="${sheet}"]`)?.focus({ preventScroll: true });
  });
  wireMenus();
  window.addEventListener('hashchange', render);
  render();
}

main();
