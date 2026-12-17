// Backend: how the real tool's backend was built. A clickable map of the scheduled runner, the eight
// engine stages and the serving layer; each stage opens what it does, reads, writes and how it stays
// safe to re-run. Content lives in ../architecture.js.
import { BANDS, findStage } from '../architecture.js';
import { esc } from '../ui.js';

export function render(el, db, ctx) {
  let current = findStage(ctx.params.get('stage')).id;

  const card = (s, k, band) => `
    <button type="button" class="stage" data-id="${s.id}" aria-pressed="false">
      ${band === 'engine' ? `<span class="stage-no">${s.id === 'dashtables' ? '+' : String(k + 1).padStart(2, '0')}</span>` : ''}
      <span class="stage-name">${esc(s.name)}</span>
      <span class="stage-tech">${esc(s.tech)}</span>
    </button>`;

  const band = (b) => `
    <section class="band band-${b.id}" aria-labelledby="band-${b.id}">
      <header class="band-head"><h3 id="band-${b.id}">${esc(b.title)}</h3><span>${esc(b.kicker)}</span></header>
      <div class="stage-row">${b.stages.map((s, k) => card(s, k, b.id)).join('')}</div>
    </section>`;

  el.innerHTML = `
    <div class="view-head"><h2>Backend</h2><p>How the real tool's backend was put together: a scheduled runner drives an eight-stage engine, each stage owns its tables, and a small web API serves the dashboard and the question box. Pick any stage.</p></div>
    <div class="arch">
      <div class="arch-map card">
        ${band(BANDS[0])}
        <div class="band-link" aria-hidden="true"><span>runs the pipeline</span></div>
        ${band(BANDS[1])}
        <div class="band-link" aria-hidden="true"><span>tables read by</span></div>
        ${band(BANDS[2])}
      </div>
      <aside class="arch-detail card" id="arch-detail" aria-live="polite"></aside>
    </div>
    <div class="grid g2" style="margin-top:16px">
      <div class="card"><h3>Design rules the backend kept</h3>
        <ul class="rules">
          <li><b>Stable backbone.</b> The eight engine stages stay fixed; the dashboard, question box, scheduler and anomaly work were added around them without changing an engine table.</li>
          <li><b>Incremental = full rebuild.</b> Watermarks and saved open state mean a short incremental cycle and a from-scratch rebuild give the same tables.</li>
          <li><b>Crash-safe.</b> Durable work queues, a run lock and deferred half-written files let a cut-short cycle simply resume.</li>
          <li><b>Humans win.</b> Engineer decisions are stored apart from learned scores and survive every recompute.</li>
        </ul></div>
      <div class="card"><h3>In this demo</h3>
        <p class="muted small" style="margin-top:0">The engine stages from file intake to the report are re-written in Node and run once by a seeded generator on invented alarms; their results are saved as JSON that this page reads in place of the web API. The scheduler, locks and queues are described here, not simulated.</p></div>
    </div>`;

  const detail = el.querySelector('#arch-detail');
  const show = (id, { scroll = false } = {}) => {
    const s = findStage(id);
    current = s.id;
    const b = BANDS.find((x) => x.id === s.band);
    el.querySelectorAll('.stage').forEach((btn) => {
      const on = btn.dataset.id === s.id;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    detail.innerHTML = `
      <p class="detail-kicker">${esc(b.title)}</p>
      <h3 class="detail-name">${esc(s.name)}</h3>
      <p class="detail-tech">${esc(s.tech)}</p>
      <dl class="detail-list">
        <dt>What it does</dt><dd>${esc(s.does)}</dd>
        <dt>Reads</dt><dd>${esc(s.reads)}</dd>
        <dt>Writes</dt><dd>${esc(s.writes)}</dd>
        <dt>Safe to re-run</dt><dd>${esc(s.safe)}</dd>
      </dl>`;
    if (scroll && matchMedia('(max-width: 900px)').matches) {
      const smooth = matchMedia('(prefers-reduced-motion: no-preference)').matches;
      detail.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'nearest' });
    }
  };

  el.querySelector('.arch-map').addEventListener('click', (e) => {
    const btn = e.target.closest('.stage');
    if (btn) show(btn.dataset.id, { scroll: true });
  });
  show(current);
}
