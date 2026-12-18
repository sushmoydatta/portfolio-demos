// Sources & verification (extended sheet 9): every source, the discrepancy list, the method, and original-vs-new.
import { escapeHtml, sourceRef, headlineStrip, disclosure } from '../ui.js';
import { sourcesModel } from '../lib/sources.js';

export const title = 'Sources & verification';

const METHOD = [
  ['Source', 'Every figure is re-gathered from a public page: a regulator notice, an operator filing, a standards document or the financial press. Each carries its link, its published date (where the page gives one) and the date it was read. The number in square brackets is the source number used on every sheet.'],
  ['Reconcile', 'Figures are rebuilt from the auction chain and checked against reported totals. Where sources agree the figure keeps a higher confidence grade; a lone or derived figure is graded lower.'],
  ['Flag, don\'t guess', 'Where sources disagree, or a position is not public, the page says so and lists both sides below. Nothing is filled in by inference, and missing data is shown as missing.'],
];

export function render(el, ctx) {
  const m = sourcesModel(ctx.data);
  const srcCell = (ids) => sourceRef(ids, ctx.sources);
  const groups = m.groups.map((g) => `<h3>${escapeHtml(g.label)} <span class="soft">(${g.sources.length})</span></h3>
    <p class="scroll-hint">Scroll sideways to see all columns &rarr;</p><div class="scroll-wrap"><div class="sheet-scroll"><table class="register"><thead><tr><th scope="col">No.</th><th scope="col">Source</th><th scope="col">Publisher</th><th scope="col">Published</th><th scope="col">Accessed</th></tr></thead><tbody>${
      g.sources.map((s) => `<tr id="src-${s.n}"><td class="num">[${s.n}]</td><td><a href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.title)}</a>${s.primaryDocument ? ' <span class="stamp-mini">primary</span>' : ''}</td><td>${escapeHtml(s.publisher)}</td><td>${s.publishedKnown === false ? `<span class="soft">date not given; access date shown: ${escapeHtml(s.published)}</span>` : escapeHtml(s.published)}</td><td>${escapeHtml(s.accessed)}</td></tr>`).join('')}</tbody></table></div></div>`).join('');
  const disc = m.discrepancies.map((d) => `<tr><td>${escapeHtml(d.topic)}</td><td>${escapeHtml(d.sideA)} ${srcCell(d.sourcesA)}</td><td>${escapeHtml(d.sideB)} ${srcCell(d.sourcesB)}</td><td>${escapeHtml(d.treatment)}</td></tr>`).join('');
  const changes = m.changes.map((r) => `<tr><td>${r.kind === 'original' ? 'Original' : '<span class="stamp-mini">New</span>'}</td><td>${escapeHtml(r.item)}</td><td>${escapeHtml(r.note)}</td></tr>`).join('');
  const head = headlineStrip([
    { label: 'Public sources', value: String(m.total), note: 'numbered [n] on every sheet' },
    { label: 'Discrepancies', value: String(m.discrepancies.length), note: 'both sides shown' },
    { label: 'Method', value: '3 steps', note: 'source, reconcile, flag; no guessing' },
  ]);
  const fine = `<ol class="method">${METHOD.map(([h, t]) => `<li><strong>${escapeHtml(h)}.</strong> ${escapeHtml(t)}</li>`).join('')}</ol>
    <p>Rebuilt from a spectrum holdings dashboard the owner built at work, using public data only, and extended with new parts.</p>`;
  el.innerHTML = `<section class="sheet" aria-label="${escapeHtml(title)}">
    <div class="sheet-head"><h2>${escapeHtml(title)}</h2><span class="sheet-no">${m.total} sources \u00b7 As of ${escapeHtml(ctx.data.meta.asOf)}</span></div>
    ${head}
    ${disclosure(fine, 'How this is checked')}
    <h3>Sources</h3>${groups}
    <h3>Discrepancies <span class="soft">(${m.discrepancies.length})</span></h3>
    <p class="scroll-hint">Scroll sideways to see all columns &rarr;</p><div class="scroll-wrap"><div class="sheet-scroll"><table class="register disc"><thead><tr><th scope="col">Topic</th><th scope="col">Side A</th><th scope="col">Side B</th><th scope="col">Treatment</th></tr></thead><tbody>${disc}</tbody></table></div></div>
    <h3>Rebuilt and extended</h3>
    <div class="scroll-wrap"><div class="sheet-scroll"><table class="register compact"><thead><tr><th scope="col">Origin</th><th scope="col">Item</th><th scope="col">What it does</th></tr></thead><tbody>${changes}</tbody></table></div></div>
  </section>`;
}
