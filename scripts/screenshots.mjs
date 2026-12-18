#!/usr/bin/env node
// Headless check of a demo, served the way GitHub Pages serves it (under /portfolio-demos/).
// Opens every route at desktop and phone width, clicks a few controls, saves screenshots to
// <demo>/screenshots/, and exits 1 on any console error, page error, failed request, or a page
// that shows "NaN" / "undefined". Where a 3D cascade is on the page it waits for it to settle; Overview at
// desktop width must reach real 3D (WebGL). Two extra Overview passes prove the
// fallbacks: one with the CDN blocked (must show the flat tree, with no errors beyond the blocked
// request itself) and one with reduced motion.
//   node scripts/screenshots.mjs alarm-rca
//   node scripts/screenshots.mjs spectrum-map   (all 9 views; the 3D and CDN passes are alarm-rca only)
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

const demo = process.argv[2] || 'alarm-rca';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ROUTES = {
  'alarm-rca': [
    ['overview', ''],
    ['validator', '#/validator?focus=top&hint=keep', async (p) => { await p.click('.child .btn.keep'); }],
    ['radar', '#/radar?focus=critical'],
    ['report', '#/report'],
    ['ask', '#/ask', async (p) => { await p.click('.examples button:nth-child(4)'); await p.fill('#q', 'why is AC suply lst a root'); await p.click('.ask-box .btn'); }],
    ['how', '#/how', async (p) => { for (let i = 0; i < 4; i++) await p.click('#next'); }],
    ['backend', '#/backend?stage=incidents'],
  ],
};
const ALL_VIEWS = ['overview', 'bandplan', 'compare', 'timeline', 'register', 'reference', 'carriers', 'scenarios', 'sources'];
ROUTES['spectrum-map'] = ALL_VIEWS.map((v) => [v, `#/${v}`]);
// Scenario studio: one shot with the extended-900 two-block preset active, one with a failing rule (700 cap, operator already at 10 MHz).
ROUTES['spectrum-map'] = ROUTES['spectrum-map'].flatMap(([n, h, a]) => (n === 'scenarios' ? [
  [n, h, async (p) => { await p.click('[data-preset="ext900-2"]'); await p.waitForSelector('.scenario-banner'); }],
  ['scenarios-fail', h, async (p) => { await p.click('[data-preset="b700-remaining"]'); await p.waitForTimeout(200); if (await p.$('#pend-replace')) await p.click('#pend-replace'); await p.waitForSelector('.checks .is-fail'); }],
] : [[n, h, a]]));
// Presentation mode (first step, and the modelled-scenario step) and the import dialog showing a validation report for a bad file.
const BAD_IMPORT = '{"bands":[],"operators":[],"holdings":[{"id":"h1","band":"zz","operator":"","mhz":-1,"sources":[]}],"rules":[],"events":[],"sources":[]}';
ROUTES['spectrum-map'].push(
  ['present', '#/present?step=1'],
  ['present-scenario', '#/present?step=6'],
  ['menus', '#/timeline', async (p) => { await p.click('#menu-print-btn'); }],
  ['import', '#/overview', async (p) => {
    await p.click('#menu-data-btn');
    await p.click('#import-btn');
    await p.setInputFiles('#imp-file', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(BAD_IMPORT) });
    await p.waitForSelector('.imp-report');
  }],
);
const SIZES = [[1440, 900], [390, 844]];
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => existsSync(p));

const out = join(ROOT, demo, 'screenshots');
mkdirSync(out, { recursive: true });
const server = await startServer(8090);
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const problems = [];
const CDN = /cdn\.jsdelivr\.net/;
let shots = 0;

async function shoot(ctx, w, name, hash, act, { file = `${name}-${w}.png`, expectMode = null, cdnBlocked = false } = {}) {
  const page = await ctx.newPage();
  const started = Date.now();
  const tag = `${file.replace('.png', '')}`;
  const blockedNoise = (t) => cdnBlocked && (CDN.test(t) || /net::ERR_FAILED|Failed to fetch dynamically imported module/.test(t));
  page.on('console', (m) => { if (m.type() === 'error' && !blockedNoise(m.text() + (m.location()?.url || ''))) problems.push(`${tag} console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${tag} page error: ${e.message}`));
  page.on('requestfailed', (r) => { if (!(cdnBlocked && CDN.test(r.url()))) problems.push(`${tag} request failed: ${r.url()}`); });
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${tag} HTTP ${r.status()}: ${r.url()}`); });
  await page.goto(`${server.url}${demo}/${hash}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#view > :not(.loading)');
  if (act) await act(page);
  if (await page.$('.c3d')) {
    // A cold CDN can be slow: wait for the mode we need (3d), or for any settled mode.
    const want = expectMode ? `.c3d[data-mode="${expectMode}"]` : '.c3d[data-mode]';
    try { await page.waitForSelector(want, { state: 'attached', timeout: 60000 }); }
    catch { problems.push(`${tag}: cascade never reached ${expectMode || 'a settled mode'} (now: ${await page.getAttribute('.c3d', 'data-mode')})`); }
    await page.waitForTimeout(expectMode === '3d' ? 3500 : 300); // let the boot sequence play out
  }
  await page.addStyleTag({ content: '.top{position:static}' }); // sticky header would repeat mid-page in a full-page shot
  await page.waitForTimeout(150);
  const text = await page.innerText('body');
  if (/\bNaN\b|\bundefined\b/.test(text)) problems.push(`${tag}: page text contains NaN or undefined`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 2) problems.push(`${tag}: page is ${overflow}px wider than the viewport`);
  // Capture only: stop the 3D render loop on its current frame (software WebGL redrawing every frame makes a
  // full-page capture time out). The page itself is unchanged.
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  await page.waitForTimeout(100);
  await page.screenshot({ path: join(out, file), fullPage: true, animations: 'disabled', timeout: 120000 });
  shots++;
  console.log(`  shot ${file} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  await page.close();
}

try {
  for (const [w, h] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    for (const [name, hash, act] of ROUTES[demo]) {
      await shoot(ctx, w, name, hash, act, { expectMode: demo === 'alarm-rca' && name === 'overview' && w === 1440 ? '3d' : null });
    }
    await ctx.close();
  }
  if (demo === 'alarm-rca') {
    const blocked = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    await blocked.route(CDN, (r) => r.abort());
    await shoot(blocked, 1440, 'overview', '', null, { file: 'overview-fallback-1440.png', expectMode: 'flat', cdnBlocked: true });
    await blocked.close();
    const calm = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await shoot(calm, 1440, 'overview', '', null, { file: 'overview-reduced-1440.png' });
    await calm.close();
  }
} finally {
  await browser.close();
  await server.close();
}
if (problems.length) { console.error(`${problems.length} problem(s):\n  - ${problems.join('\n  - ')}`); process.exit(1); }
console.log(`OK: ${shots} screenshots in ${out}, no console errors, no failed requests.`);
