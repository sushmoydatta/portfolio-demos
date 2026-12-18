// Presentation mode (not a sheet): a scripted, edit-locked briefing. Each step draws one of the real sheets with a
// caption whose figures come from lib/present.js. Keys: left / right arrows move, Esc leaves for the step's sheet.
import { escapeHtml } from '../ui.js';
import { buildSteps, clampStep } from '../lib/present.js';
import { encodeScenario } from '../lib/scenario.js';

export const title = 'Presentation';

let off = () => {};
let lastAct = null; // which on-screen button was used last, so focus stays where the reader is

/** Remove the listeners installed by the last render (the shell calls this on every route change). */
export function stop() { off(); off = () => {}; }

/** Take the edit controls out of a drawn sheet and drop headings left with nothing under them. */
function lock(stage) {
  stage.querySelectorAll('form, button, input, select, textarea, .reg-tools, .studio-actions, #share-out, .pop-actions, .scroll-hint').forEach((x) => x.remove());
  // Locked blocks are not controls any more: no tab stop, no button role.
  stage.querySelectorAll('.blk').forEach((b) => { b.removeAttribute('tabindex'); b.removeAttribute('role'); });
  stage.querySelectorAll('h3').forEach((h) => {
    const next = h.nextElementSibling;
    if (!next || next.tagName === 'H3') h.remove();
  });
}

export function render(el, ctx) {
  stop();
  let steps = [];
  try { steps = buildSteps(ctx.data, ctx.scenario); } catch { steps = []; }
  const userS = ctx.hasScenarioParam && ctx.scenario.length ? `?s=${encodeScenario(ctx.scenario)}` : '';
  if (!steps.length) {
    el.innerHTML = `<div class="notice notice--error" role="alert">This dataset is not complete enough for the scripted briefing. <a href="#/overview${userS}">Back to the sheets</a></div>`;
    return;
  }
  const N = steps.length;
  const n = clampStep(ctx.step, N);
  const step = steps[n - 1];
  const sheet = ctx.sheets.find((s) => s.id === step.route);
  const sSuffix = userS ? `&${userS.slice(1)}` : '';
  const exitHash = `#/${step.route}${step.ops ? `?s=${encodeScenario(step.ops)}` : userS}`;
  const to = (k) => `#/present?step=${k}${sSuffix}`;
  // Read the step from the address bar each time, so quick key repeats before a redraw never skip or repeat a step.
  const now = () => clampStep(new URLSearchParams((location.hash.split('?')[1] ?? '')).get('step'), N);
  const go = (k, act) => { lastAct = act; ctx.go(to(clampStep(k, N))); };

  el.innerHTML = `<div class="title-block"><div>${escapeHtml(sheet.mod.title)}<small>Presentation · Spectrum Planner — Bangladesh</small></div><div>Step ${n} / ${N}</div><div>${escapeHtml(ctx.stamp)}</div></div>
  <section class="present" aria-label="Presentation, edits locked">
    <div class="present-top">
      <div class="present-bar">
        <span class="present-count" id="present-count">Step ${n} / ${N}</span>
        <button type="button" class="btn" data-act="prev"${n === 1 ? ' disabled' : ''}>&larr; Previous</button>
        <button type="button" class="btn btn-primary" data-act="next"${n === N ? ' disabled' : ''}>Next &rarr;</button>
        <button type="button" class="btn" data-act="exit">Exit to this sheet (Esc)</button>
        <span class="present-hint">Edits are locked. Keys: &larr; &rarr; move, Esc exits.</span>
      </div>
      <div class="present-caption" id="present-caption"><h2>${escapeHtml(step.title)}</h2><p>${escapeHtml(step.caption)}</p></div>
    </div>
    ${step.ops ? '<div class="scenario-banner" role="status">Modelled scenario — not real</div>' : ''}
    <div class="present-stage" id="present-stage"><div id="stage"></div></div>
  </section>`;

  const stage = el.querySelector('#stage');
  try { sheet.mod.render(stage, ctx.forOps(step.ops)); } catch (e) { stage.innerHTML = `<div class="notice notice--error">This step failed to draw: ${escapeHtml(e.message)}</div>`; }
  lock(stage);

  // Locked: clicks on band blocks and in-page links do nothing; links to public sources still open.
  const wrap = el.querySelector('#present-stage');
  const block = (e) => {
    const a = e.target.closest?.('a');
    if (a && a.target === '_blank' && /^https?:/.test(a.href)) return;
    if (e.target.closest?.('summary')) return; // the fine print can still be opened
    e.preventDefault(); e.stopPropagation();
  };
  wrap.addEventListener('click', block, true);
  wrap.addEventListener('submit', block, true);
  wrap.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !(e.target.closest?.('a') && e.target.closest('a').target === '_blank') && !e.target.closest?.('summary')) { e.preventDefault(); e.stopPropagation(); } }, true);

  const exit = () => ctx.go(exitHash);
  el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.act === 'prev' && now() > 1) go(now() - 1, 'prev');
    else if (b.dataset.act === 'next' && now() < N) go(now() + 1, 'next');
    else if (b.dataset.act === 'exit') exit();
  }));
  const onKey = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return;
    if (e.target.closest?.('input, select, textarea')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); if (now() < N) go(now() + 1, null); } else if (e.key === 'ArrowLeft') { e.preventDefault(); if (now() > 1) go(now() - 1, null); } else if (e.key === 'Escape') { e.preventDefault(); exit(); }
  };
  document.addEventListener('keydown', onKey, true);
  off = () => document.removeEventListener('keydown', onKey, true);

  // One persistent live region (outside the redrawn area) announces the step; focus only returns to the button just used.
  const live = document.getElementById('live-note');
  if (live) { live.textContent = ''; setTimeout(() => { live.textContent = `Step ${n} of ${N}. ${step.title}. ${step.caption}`; }, 50); }
  const btn = lastAct && el.querySelector(`[data-act="${lastAct}"]:not(:disabled)`);
  if (btn) btn.focus({ preventScroll: true });
  lastAct = null;
  if (step.scrollTo === 'results') {
    const h = [...stage.querySelectorAll('h3')].find((x) => /Spectrum.*results/i.test(x.textContent));
    if (h) h.scrollIntoView({ block: 'start' });
  } else window.scrollTo(0, 0);
}
