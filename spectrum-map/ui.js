// Pure display helpers shared by the views (no DOM, so Node can test them).
import { sheetOrder } from './lib/sources.js';

const numbered = new WeakMap();
function numbersFor(sources) {
  if (!numbered.has(sources)) numbered.set(sources, new Map(sheetOrder(sources).map((s, i) => [s.id, i + 1])));
  return numbered.get(sources);
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** "137.4 MHz"; a missing value reads "no data", never "0". */
export function fmtMHz(n) {
  if (n === null || n === undefined || typeof n !== 'number' || Number.isNaN(n)) return 'no data';
  return `${+n.toFixed(3)} MHz`;
}

/** Small numbered links to the public sources behind a figure. The number is the source's order on sheet 9 (global). Returns escaped HTML. */
export function sourceRef(ids, sources) {
  const list = Array.isArray(sources) ? sources : [];
  const byId = new Map(list.map((s) => [s.id, s]));
  const nums = numbersFor(list);
  return (ids ?? []).map((id) => {
    const s = byId.get(id);
    if (!s || !/^https?:\/\//i.test(String(s.url ?? ''))) return `<span class="src-ref src-missing">[source missing]</span>`;
    const title = escapeHtml(`${s.publisher} ${s.published ?? ''}`.trim());
    return `<a class="src-ref" href="${escapeHtml(s.url)}" target="_blank" rel="noopener" title="${title}">[${nums.get(id)}]</a>`;
  }).join(' ');
}

// ---------------------------------------------------------------------------------------------
// Declutter helpers: headline strip, "Show details" state, fine-print disclosure, row marker, header menus.
// ---------------------------------------------------------------------------------------------

/** A sheet's answer in 2-4 figures. items: { label, value | valueHtml (trusted), unit?, note? }. Reuses the .kpi look. */
export function headlineStrip(items, label = 'Headline figures') {
  const cells = (items ?? []).filter(Boolean).slice(0, 4).map((i) => `<div class="kpi" role="listitem"><div class="kpi-label">${escapeHtml(i.label)}</div><div class="kpi-value">${i.valueHtml ?? escapeHtml(i.value)}${i.unit ? ` <small>${escapeHtml(i.unit)}</small>` : ''}</div>${i.note ? `<div class="kpi-note">${escapeHtml(i.note)}</div>` : ''}</div>`).join('');
  return `<div class="kpis headline" role="list" aria-label="${escapeHtml(label)}">${cells}</div>`;
}

// "Show details" is kept per sheet for the session (in memory only).
const detailState = new Map();
export function detailsOn(sheet) { return detailState.get(sheet) === true; }
export function setDetails(sheet, on) { detailState.set(sheet, on === true); }
/** A context may force the state (presentation); otherwise the session state for the sheet applies. */
export function isDetailed(ctx, sheet) { return typeof ctx?.details === 'boolean' ? ctx.details : detailsOn(sheet); }
/** The toggle button. The label never changes; aria-expanded carries the state. The shell wires clicks by data-details. */
export function detailsToggle(sheet, on, controls) {
  return `<button type="button" class="btn details-toggle" data-details="${escapeHtml(sheet)}" aria-expanded="${on ? 'true' : 'false'}"${controls ? ` aria-controls="${escapeHtml(controls)}"` : ''}>Show details</button>`;
}

/** Native disclosure for the fine print. bodyHtml is trusted (callers escape). */
export function disclosure(bodyHtml, label = 'How this is calculated') {
  return `<details class="fineprint"><summary>${escapeHtml(label)} <span class="chev" aria-hidden="true">\u25b8</span></summary><div class="fineprint-body">${bodyHtml}</div></details>`;
}

/** Per-row marker; the one explanation per sheet is markerNote(). */
export const MARK = '\u2020';
export function markRef() { return `<sup class="mk"><span aria-hidden="true">${MARK}</span><span class="vh"> see note</span></sup>`; }
export function markerNote(text) { return `<p class="marker-note"><sup class="mk" aria-hidden="true">${MARK}</sup> ${escapeHtml(text)}</p>`; }

/** Arrow-key movement inside an open menu. Returns the next item index, or null when the key is not a movement key. */
export function menuStep(i, n, key) {
  if (!(n > 0)) return null;
  if (key === 'ArrowDown') return i < 0 ? 0 : (i + 1) % n;
  if (key === 'ArrowUp') return i < 0 ? n - 1 : (i - 1 + n) % n;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return null;
}

/** Header menus: <div data-menu> holds a trigger button[aria-expanded] and a .menu-list of real buttons.
 *  Enter/Space/click toggle, ArrowDown opens onto the first item, Esc closes and returns focus to the trigger,
 *  a click or Tab outside closes, choosing an item closes. Browser only. */
export function wireMenus(root = document) {
  const menus = [...root.querySelectorAll('[data-menu]')];
  const trig = (m) => m.querySelector('[aria-expanded]');
  const list = (m) => m.querySelector('.menu-list');
  const items = (m) => [...list(m).querySelectorAll('button:not([disabled])')];
  const isOpen = (m) => trig(m).getAttribute('aria-expanded') === 'true';
  const close = (m, refocus) => { trig(m).setAttribute('aria-expanded', 'false'); list(m).hidden = true; if (refocus) trig(m).focus(); };
  const open = (m, at) => {
    menus.forEach((o) => { if (o !== m && isOpen(o)) close(o, false); });
    trig(m).setAttribute('aria-expanded', 'true'); list(m).hidden = false;
    if (at !== undefined) { const it = items(m); (at === 'last' ? it.at(-1) : it[0])?.focus(); }
  };
  menus.forEach((m) => {
    trig(m).addEventListener('click', () => (isOpen(m) ? close(m, false) : open(m)));
    m.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen(m)) { e.preventDefault(); e.stopPropagation(); close(m, true); return; }
      if (e.target === trig(m) && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); open(m, e.key === 'ArrowUp' ? 'last' : 'first'); return; }
      if (isOpen(m) && e.target !== trig(m)) {
        const it = items(m); const next = menuStep(it.indexOf(document.activeElement), it.length, e.key);
        if (next !== null) { e.preventDefault(); it[next].focus(); }
      }
    });
    list(m).addEventListener('click', (e) => { if (e.target.closest('button')) close(m, false); });
    m.addEventListener('focusout', (e) => { if (isOpen(m) && e.relatedTarget && !m.contains(e.relatedTarget)) close(m, false); });
  });
  document.addEventListener('click', (e) => menus.forEach((m) => { if (isOpen(m) && !m.contains(e.target)) close(m, false); }));
}

/** MHz per million subscribers: one rule everywhere, two decimals. Missing reads "no data". */
export function fmtPerM(n) {
  if (n === null || n === undefined || typeof n !== 'number' || Number.isNaN(n)) return 'no data';
  return n.toFixed(2);
}

/** "2026-12-21" -> "21 Dec 2026"; anything else is returned unchanged. */
export function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return String(iso ?? '');
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1];
  return mon ? `${Number(m[3])} ${mon} ${m[1]}` : String(iso);
}
