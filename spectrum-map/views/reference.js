// Reference: the dataset's bands in the context of the whole radio spectrum (log scale), 2G to 6G generations,
// and a live band-occupancy strip from the (possibly scenario) view. Reference facts are cited in data/reference.json.
import { escapeHtml, sourceRef, headlineStrip, detailsToggle, isDetailed, disclosure } from '../ui.js';
import { opClass, labelTier, ABBR } from '../lib/layout.js';
import { logX, occupancy, bandSpanHz } from '../lib/reference.js';

export const title = 'Reference';

const SEGS = ['gp', 'robi', 'bl', 'tt'];

function spectrumStrip(ref, bands) {
  const W = 900; const X0 = 14; const X1 = 886; const Y = 54; const H = 26;
  const tickLabel = (hz) => (hz >= 1e12 ? `${hz / 1e12} THz` : hz >= 1e9 ? `${hz / 1e9} GHz` : hz >= 1e6 ? `${hz / 1e6} MHz` : `${hz / 1e3} kHz`);
  const rects = ref.itu.map((r, i) => {
    const x = logX(r.loHz, X0, X1); const w = logX(r.hiHz, X0, X1) - x;
    const hit = r.id === 'UHF' || r.id === 'SHF';
    return `<g><title>${escapeHtml(`${r.name}: ${r.label}`)}</title><rect x="${x}" y="${Y}" width="${w}" height="${H}" fill="${i % 2 ? 'var(--paper)' : 'var(--hair)'}" stroke="var(--ink)" stroke-width="1"/>
      <text x="${x + w / 2}" y="${Y + 17}" text-anchor="middle" font-weight="${hit ? 700 : 400}">${escapeHtml(r.id)}</text>
      <text class="soft" x="${x + w / 2}" y="${Y + H + 32}" text-anchor="middle" style="font-size:11px">${escapeHtml(r.label)}</text></g>`;
  }).join('');
  const edges = [ref.itu[0].loHz, ...ref.itu.map((r) => r.hiHz)].map((hz) => `<line class="tick" x1="${logX(hz, X0, X1)}" x2="${logX(hz, X0, X1)}" y1="${Y + H}" y2="${Y + H + 5}"/><text class="soft mono" x="${logX(hz, X0, X1)}" y="${Y + H + 16}" text-anchor="middle" style="font-size:11px">${tickLabel(hz)}</text>`).join('');
  const spans = bands.map(bandSpanHz);
  const lo = Math.min(...spans.map((s) => s[0])); const hi = Math.max(...spans.map((s) => s[1]));
  const bx = logX(lo, X0, X1); const bw = logX(hi, X0, X1) - bx;
  const marks = bands.map((b, i) => `<line x1="${logX(spans[i][0], X0, X1)}" x2="${logX(spans[i][0], X0, X1)}" y1="${Y - 14}" y2="${Y}" stroke="var(--ink)" stroke-width="1"><title>${escapeHtml(`${b.id} MHz band`)}</title></line>`).join('');
  return `<svg class="chart-svg ref-svg" style="min-width:900px" viewBox="0 0 ${W} 128" role="img" aria-label="Radio spectrum from 3 kHz to 3 THz on a logarithmic scale; the dataset bands from 700 to 3500 MHz lie in the UHF and SHF ranges">
    <text x="${X0}" y="12" style="font-size:11px">Log scale; marks: the seven dataset bands</text>
    <rect x="${bx}" y="${Y - 16}" width="${bw}" height="2" fill="var(--ink)"/>${marks}
    <text x="${bx + bw / 2}" y="${Y - 22}" text-anchor="middle" style="font-size:11px">700–3500 MHz bands</text>${rects}${edges}</svg>`;
}

function generations(ref, view, ctx, detailed) {
  const byId = Object.fromEntries(view.bands.map((b) => [b.id, b]));
  const rows = ref.generations.map((g) => {
    const desig = g.tech === 'lte' ? g.bands.map((id) => byId[id].band3gpp.split('/')[0]) : g.tech === 'nr' ? g.bands.map((id) => byId[id].band3gpp.split('/').at(-1)) : g.designations;
    const main = `<tr class="${g.tech === 'future' ? 'is-future' : ''}"><th scope="row">${escapeHtml(g.id)}</th><td class="mono">${g.bands.length ? `${escapeHtml(g.bands.join(', '))} MHz` : 'none'}</td><td>${escapeHtml(g.name)}<br><span class="soft">${escapeHtml(g.status)}</span></td><td class="mono">${desig.length ? escapeHtml(desig.join(', ')) : 'none yet'}</td><td>${sourceRef(g.sources, ctx.sources)}</td></tr>`;
    return detailed ? `${main}<tr class="sub-row"><td colspan="5">${escapeHtml(g.description)}</td></tr>` : main;
  }).join('');
  return `<p class="scroll-hint">Scroll sideways to see all columns &rarr;</p><div class="scroll-wrap"><div class="sheet-scroll"><table class="register ref-gen"><caption class="vh">Mobile generations, 2G to 6G</caption><thead><tr><th scope="col">Gen.</th><th scope="col">Dataset bands</th><th scope="col">Name and status</th><th scope="col">3GPP/standard names</th><th scope="col">Sources</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function occupancyStrip(view) {
  const L = 92; const W = 340; const rowH = 44;
  const names = Object.fromEntries(view.operators.map((o) => [o.id, o.name.split(' ')[0]]));
  const nameOf = (id) => (id === 'unassigned' ? 'Unassigned' : id === 'disputed' ? 'Disputed' : names[id] ?? id);
  const occ = occupancy(view);
  const rows = occ.map((o, i) => {
    const y = i * rowH; const k = (W - L) / o.width; let x = L;
    const segs = o.segs.map((s) => {
      const w = s.mhz * k; const rx = x + 1; const rw = Math.max(0.5, w - 2);
      const cls = opClass(s.id);
      const rect = s.id === 'disputed' ? `<rect x="${rx}" y="${y + 6}" width="${rw}" height="12" fill="url(#ref-hatch)" stroke="var(--ink)"/>`
        : s.id === 'unassigned' ? `<rect x="${rx}" y="${y + 6}" width="${rw}" height="12" fill="var(--paper)" stroke="var(--ink)"/>`
          : `<rect x="${rx}" y="${y + 6}" width="${rw}" height="12" style="fill:var(--c)"/>`;
      const t = labelTier({ name: nameOf(s.id), abbr: ABBR[s.id] ?? s.id, mhz: s.mhz }, w, 6.8, 2);
      const lab = t && t.length * 6.8 + 2 <= w ? `<text style="font-size:11px" x="${x + w / 2}" y="${y + 32}" text-anchor="middle">${escapeHtml(t)}</text>` : '';
      x += w;
      return `<g class="${escapeHtml(cls)}"><title>${escapeHtml(`${nameOf(s.id)}: ${+s.mhz.toFixed(3)} MHz in ${o.band}`)}</title>${rect}${lab}</g>`;
    }).join('');
    const track = `<rect x="${L}" y="${y + 6}" width="${W - L}" height="12" fill="none" stroke="var(--hair)" stroke-dasharray="3 3"/>`;
    const pilot = o.pilotOnly ? `<text class="soft" style="font-size:11px" x="${L + 4}" y="${y + 16}">pilot, outside totals</text>` : '';
    return `<text x="0" y="${y + 17}" class="mono" style="font-size:11px">${escapeHtml(o.band)} · ${escapeHtml(String(+o.width.toFixed(1)))}</text>${track}${segs}${pilot}`;
  }).join('');
  return `<h3>Band occupancy</h3>
    <div class="legend" aria-label="Legend">${SEGS.map((id) => `<span class="${opClass(id)}"><i class="swatch"></i>${escapeHtml(names[id] ?? id)}</span>`).join('')}<span><i class="swatch is-paper"></i>Unassigned</span><span><i class="swatch is-hatch"></i>Disputed</span></div>
    <svg class="chart-svg snap-svg" style="min-width:340px" viewBox="0 0 ${W} ${occ.length * rowH}" role="img" aria-label="Held, unassigned and disputed MHz in each band, by operator">
    <defs><pattern id="ref-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" style="stroke:var(--hatch-stroke);stroke-width:var(--hatch-width)"/></pattern></defs>${rows}</svg>`;
}

export function render(el, ctx) {
  const ref = ctx.data.reference;
  const view = ctx.view;
  const detailed = isDetailed(ctx, 'reference');
  const scn = view.holdings.some((h) => h.scenario);
  const head = headlineStrip([
    { label: 'Dataset bands', value: String(view.bands.length), note: '700 to 3500 MHz' },
    { label: 'Radio ranges', value: 'UHF, SHF', note: 'ITU designations' },
    { label: 'Generations', value: '2G to 6G', note: '6G is research only' },
  ]);
  const fine = `<ul>
    <li>ITU band designations ${sourceRef(ref.itu[0].sources, ctx.sources)}. Every dataset band lies between 700 MHz and 3.8 GHz, in the UHF and SHF ranges. The strip is on a log scale; marks show the seven dataset bands.</li>
    <li>Band occupancy (Show details): each row spans the band's width in one direction (MHz after the band name). Held, unassigned and disputed MHz, from the current view${scn ? ' including modelled scenario holdings' : ''}.</li>
    <li>Show details adds a one-line description of each generation. Reference facts are cited in the Sources column.</li>
  </ul>`;
  el.innerHTML = `<section class="sheet" aria-label="Reference">
    <div class="sheet-head"><h2>Reference</h2><span class="sheet-no">Context, cited</span></div>
    ${head}
    <h3>Where the dataset sits in the radio spectrum <span class="soft">${sourceRef(ref.itu[0].sources, ctx.sources)}</span></h3>
    <p class="scroll-hint">Scroll sideways to see the whole strip &rarr;</p>
    <div class="scroll-wrap"><div class="sheet-scroll">${spectrumStrip(ref, view.bands)}</div></div>
    <div class="view-head" style="margin-top:14px"><h3>Generations, 2G to 6G</h3>${detailsToggle('reference', detailed, 'ref-body')}</div>
    <div id="ref-body">${generations(ref, view, ctx, detailed)}
    ${detailed ? occupancyStrip(view) : ''}</div>
    ${disclosure(fine)}</section>`;
  // Narrow screens: bring the dataset marks (UHF/SHF) into view inside the scroller.
  const sc = el.querySelector('.sheet-scroll');
  const mk = sc && sc.querySelector('.ref-svg line[stroke]');
  if (sc && mk && sc.scrollWidth > sc.clientWidth) sc.scrollLeft = Math.max(0, mk.getBoundingClientRect().left - sc.getBoundingClientRect().left - 60);
}
