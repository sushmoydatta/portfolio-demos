# alarm-rca Holo Glass Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the alarm-rca demo into the "Holo Glass" command-centre look and add a 3D incident cascade (three.js, flat SVG fallback), without changing the engine or what the views show.

**Architecture:** The theme layer goes in `shared/holo.css`, on top of `shared/tokens.css`. The cascade is split into a pure, tested layout function (`shared/cascade-layout.js`) and a thin three.js renderer (`shared/cascade3d.js`). The renderer lazy-loads three.js from a pinned CDN through an import map and falls back to `svg.tree()`. The generator adds `incidents.json`: one example incident tree per confident root.

**Tech Stack:**
- Plain HTML, CSS and ES modules.
- three.js 0.187.0 from jsDelivr, with SRI.
- Node 22 `node:test`.
- playwright-core 1.66.0 driving installed Chrome.

**Spec:** `docs/superpowers/specs/2026-12-17-alarm-rca-holo-design.md` (approved 2026-12-17), building on `docs/superpowers/specs/2026-12-17-alarm-rca-design.md`.

## Global Constraints

- CLAUDE.md privacy rules: invented data only, no real names or figures. Run `node scripts/privacy-scan.mjs --all` before showing the owner.
- No commit or push without the owner's explicit go-ahead. The branch is unborn, so progress is kept in the ledger only.
- Relative URLs only, exact-case file names, no tracking, works offline after load.
- Exactly one external script: three.js **0.187.0**, from `https://cdn.jsdelivr.net/npm/three@0.187.0/…`, with an `integrity` hash. No web fonts.
- The page never fails because of three.js. On import error, no WebGL, or a 4 s timeout, show the flat SVG tree with no console error.
- All motion sits inside `prefers-reduced-motion: no-preference`. Tilt also needs `(hover: hover) and (min-width: 900px)`.
- Charts stay flat. Domain and status colours stay as they are; the palette is re-validated on the new chart surface.
- The original style must not name or imitate any film, character or studio UI.
- Data stays under 2 MB. All 85 existing tests stay green.
- Name the 3D component's classes with the `c3d` prefix. `.cascade` already belongs to the validator's `<details>`.

## Review Focus

1. **CDN blocked, or WebGL missing.** Expected: the fallback tree, no console error, no blank hero. Covered by the screenshot run's blocked-CDN pass (Task 8).
2. **Fast route changes away from Overview while three.js is loading.** Expected: no errors, no leaked animation loop. `mountCascade` returns `destroy()`, and the router calls the previous view's cleanup (Task 5).
3. **Reduced motion.** Expected: no drift, no boot animation, and Replay disabled. Covered by the screenshot run's reduced-motion pass (Task 8).
4. **Text contrast on glass.** Expected: every text token is at least 4.5:1 against the glass surface. Covered by `tests/shared/contrast.test.mjs` (Task 3).
5. **A tree with one node, or siblings at the same time.** Expected: no NaN positions and no overlapping nodes. Covered by the `layoutCascade` tests (Task 2).

---

### Task 1: `incidents.json` from the generator

**Files:**
- Modify: `scripts/gen-alarm-rca.mjs`, after the walkthrough block and in the return map.
- Modify: `tests/alarm-rca/data.test.mjs`: add `'incidents.json'` to `FILES`, add tests.
- Modify: `alarm-rca/app.js`: add `'incidents'` to `FILES`.

**Interfaces:**
- Produces: `incidents.json` is an array, one entry per `roots.confident`, in the same order:
  `{ root, domain, id, site, region, vendor, start, tree: [{name, domain, t, parent, tier, lagSec}] }`.

- [ ] **Step 1:** Write the failing tests in `data.test.mjs`:
  - `'incidents: one example per confident root, same order'`: `load('incidents.json').map(x=>x.root)` deep-equals `load('roots.json').confident.map(r=>r.name)`.
  - `'incidents: tree starts with the ROOT of that root'`: for each entry, `tree[0].tier === 'ROOT'`, `tree[0].name === root`, and `tree.length >= 2`.
  - `'incidents: chosen deterministically (most alarms, then earliest)'`: recompute with `engineRun()` and compare ids.
  - The existing "six files" test becomes "seven".
- [ ] **Step 2:** Run `node --test tests/alarm-rca/data.test.mjs`. Expected: FAIL (file missing).
- [ ] **Step 3:** Implement in `buildData()`.
  - For each confident root, take the `multi` incidents whose `E.rootScores.rootOf.get(i.id) === root` and that have a tree.
  - Choose the one whose tree length is largest; break ties by earliest `start`, then by `id`.
  - Emit the fields listed under Interfaces.
- [ ] **Step 4:** Run `npm test`. Expected: all pass. Then `npm run gen:alarm-rca` (writes 7 files).
- [ ] **Step 5:** Append to the ledger.

### Task 2: Pure cascade layout

**Files:**
- Create: `shared/cascade-layout.js`
- Test: `tests/shared/cascade-layout.test.mjs`

**Interfaces:**
- Produces: `layoutCascade(tree) → { nodes: [{...row, x, y, z, order}], links: [{from, to, delayMs}], span: {x, y, z} }`.
  - `y`: ROOT = 1, SECONDARY = 0, AUXILIARY = −1.
  - `x = sign(Δt)·log1p(|Δt|)` relative to the ROOT's `t`, normalised to [−1, 1] over the tree's range. A single node gets 0.
  - `z`: nodes in the same tier and same rounded `x` are spread evenly in [−0.6, 0.6].
  - `order`: index by `t`.
  - `delayMs`: the child's order × 350.

- [ ] **Step 1: Write the failing tests**
  - `ROOT is highest and alone at y=1`.
  - `earlier-than-root secondary gets negative x` (use the walkthrough tree from `alarm-rca/data/walkthrough.json`).
  - `one-node tree has finite coordinates`.
  - `siblings at the same time get different z`.
  - `one link per non-root node, parent named`.
  - `all coordinates finite and within [-1,1]`.
- [ ] **Step 2:** Run `node --test tests/shared/cascade-layout.test.mjs`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement as described under Interfaces. No DOM, no three.js.
- [ ] **Step 4:** Run the same command. Expected: PASS. Then run `npm test` and confirm it is green.

### Task 3: Holo theme tokens and contrast

**Files:**
- Modify: `shared/tokens.css`: add holo tokens.
  - `--holo-page:#050b14`, `--holo-glass:rgba(12,26,40,.72)`, `--holo-glass-solid:#0c1622`.
  - `--holo-edge:rgba(64,220,255,.38)`, `--holo-glow:#40dcff`.
  - `--holo-hud:#7fe9ff`, `--holo-dim:#5d7d8f`.
  - Keep the existing tokens. Point `--surface-1` at `#0c1622` only if the validator passes.
- Create: `shared/holo.css`.
- Test: `tests/shared/contrast.test.mjs`.

**Interfaces:**
- Produces the classes later tasks use:
  - Layout: `.holo-page`, `.holo-panel` (with `.lean-l` / `.lean-r`), `.holo-stage`.
  - Text: `.hud-label`, `.hud-read`, `.hud-status`.
  - Effects: `.scan`, `.sweep` (radar).
  - Controls: `.gauge`, `.seg-tabs`.

- [ ] **Step 1:** Write `contrast.test.mjs`.
  - Parse the hex values of `--text-primary`, `--text-secondary`, `--text-muted`, `--holo-hud` and `--holo-dim` from `shared/tokens.css`.
  - Compute the WCAG ratio against `--holo-glass-solid`.
  - Assert ≥ 4.5 for primary, secondary and hud, and ≥ 3 for muted and dim (used only for large or secondary labels).
- [ ] **Step 2:** Run it. Expected: FAIL (the holo tokens are missing).
- [ ] **Step 3:** Add the tokens and adjust any text ink that fails. Write `holo.css` following the approved mockup: `.superpowers/brainstorm/1873-1797492359/content/visual-style.html`, option A.
- [ ] **Step 4:** Run the contrast test. Expected: PASS.
- [ ] **Step 5:** Run the palette validator from the dataviz skill on surface `#0c1622`:
  ```
  node <dataviz>/scripts/validate_palette.js "#338ced,#e76624,#00a888,#d28e05,#e24d8b,#0aac23" --mode dark --surface "#0c1622"
  ```
  Expected: no FAIL. Snap any failing slot to a passing step and note the result in a comment in `tokens.css`.

### Task 4: Flat fallback tree `svg.tree()`

**Files:**
- Modify: `shared/svg.js`: add `tree`.
- Test: `tests/alarm-rca/svg.test.mjs`: add tests.

**Interfaces:**
- Consumes: `layoutCascade` (Task 2).
- Produces: `tree(rows, { width=640, height=300, color=(d)=>string, label }) → svg string`.
  - One `<circle>` and one `<text>` per node, each with a `<title>` giving name, tier and lag.
  - One `<path>` per link.

- [ ] **Step 1:** Add the failing tests.
  - `tree: one circle per node`.
  - `tree: escapes names` (a name containing `<b>`).
  - `tree: one path per link`.
- [ ] **Step 2:** Run `node --test tests/alarm-rca/svg.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement. Project the layout's `x` and `y` onto the box and ignore `z`.
- [ ] **Step 4:** Run the same command. Expected: PASS.

### Task 5: 3D renderer `mountCascade` and router cleanup

**Files:**
- Create: `shared/cascade3d.js`
- Modify: `alarm-rca/index.html`: add an import map for `three`:
  - URL `https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.min.js`;
  - an `integrity` entry for it and for `three.core.min.js`;
  - compute both SRI values with `curl -s <url> | openssl dgst -sha384 -binary | openssl base64 -A`.
- Modify: `alarm-rca/app.js`. If a view's `render` returns a function, store it and call it before the next render.

**Interfaces:**
- Consumes: `layoutCascade`, `svg.tree`.
- Produces: `mountCascade(el, tree, { color:(domain)=>cssColor, label, onReady?(mode) }) → { destroy(), replay() }`.
  - `mode` is `'3d'` or `'flat'`.
  - Sets `el.dataset.mode` to the same value, so the screenshot run can wait on it.

Behaviour:
- **Flat first.** Render the flat SVG and the screen-reader list straight away.
- **Upgrade to 3D** only if WebGL is available and `import('three')` resolves within 4 s; otherwise keep flat.
  - Catch every failure. Do not log errors; use one `console.info`.
- **Scene.**
  - Nodes: an emissive mesh per alarm, with a size per tier.
  - Links: lines between parent and child, with a travelling pulse per link that starts after `delayMs`.
  - Faint grid floor and fog. Resolve CSS colours through `getComputedStyle`.
- **Labels:** absolutely positioned HTML in an overlay, updated every frame from `Vector3.project`.
- **Interaction:**
  - Pointer drag orbits, clamped.
  - Idle drift only when `prefers-reduced-motion: no-preference`.
  - Hover or focus on a label shows a tooltip with name, domain, tier and lag.
- **`destroy()`** cancels the RAF, disposes the renderer, geometries and materials, and removes listeners.
  It is safe to call before three.js has loaded.
- **`replay()`** restarts the boot sequence. It does nothing with reduced motion.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** Verify with a scratch page served by `npm run serve`, through playwright.
  - Expected: `data-mode="3d"` with SwiftShader.
  - Expected: `data-mode="flat"` when `cdn.jsdelivr.net` is routed to abort, with no console errors.
  - Task 8 makes both checks permanent.

### Task 6: HUD shell

**Files:**
- Modify: `alarm-rca/index.html`:
  - link `../shared/holo.css`;
  - HUD header: brand `◢ ALARM ROOT-CAUSE ENGINE`, segmented tabs, `#hud-status`;
  - keep "← Portfolio", the demo badge and the start-here strip.
- Modify: `alarm-rca/styles.css`:
  - restyle `.card` as a glass panel, plus `.kpi`, `.tabs`, `.btn`, tables, `.acard`, `.cascade` (validator), `.steps-nav` and the ask box;
  - add the background grid and scan line;
  - phone rules.
- Modify: `alarm-rca/app.js`:
  - fill `#hud-status` with `ENGINE · ${db.walkthrough.rootRounds.at(-1).round} ROUNDS · CONVERGED · ${n(meta.sites.length)} SITES`;
  - add a body class `booted` after the first render (CSS fade-in, skipped with reduced motion).

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** Run `node scripts/screenshots.mjs alarm-rca`. Expected: `OK`.
- [ ] **Step 3:** Look at all 12 PNGs.

### Task 7: Overview hero and How-it-works cascade

**Files:**
- Modify: `alarm-rca/views/overview.js`.
- Modify: `alarm-rca/views/how.js`.
- Modify: `alarm-rca/README.md`:
  - the stack and "This demo" now mention three.js for the cascade;
  - add `incidents.json` to the data list.

**Interfaces:**
- Consumes: `db.incidents` (Task 1), `mountCascade` (Task 5), `ring` from `svg.js`, and `db.patterns` (fields `wilson`, `liftFactor`, `lagFactor`, `breadthFactor`, `score`).

**Overview hero:** a `.holo-stage` grid above the existing content, which stays.
- **Left panel** (`.lean-l`), the top confident root:
  - name and domain badge;
  - `ring(rootScore)`;
  - incidents and sites;
  - its children as a chain.
  - Links to `#/validator?focus=top`.
- **Centre panel:**
  - a `<select id="inc-pick">` with one option per `db.incidents` entry: `root · site · local time`;
  - `mountCascade` on the selected tree;
  - a Replay button.
  - Changing the select destroys the cascade and mounts a new one.
- **Right panel** (`.lean-r`), the first critical anomaly card:
  - name, multiple, sites;
  - a radar sweep decoration (`aria-hidden`);
  - a link to `#/radar?focus=critical`.
- **Gauge row:** the four factors of `db.patterns[0]`, with the score.
- `render` returns a cleanup function that destroys the cascade.

**How it works:**
- Step 5 ("Cause tree") mounts the cascade on `w.tree` in place of `treeHtml`.
- Keep the text list under it as the readable version.
- Destroy the cascade when the step changes or the view unmounts.
- "This demo" text: say three.js draws the cascade, with a flat fallback.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** Run `npm test` and `node scripts/screenshots.mjs alarm-rca`. Expected: green and OK.

### Task 8: Screenshot run covers 3D, fallback and reduced motion

**Files:**
- Modify: `scripts/screenshots.mjs`.

Changes:
- Launch with `args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']`.
- When `.c3d` is present, wait for `[data-mode]` before the shot.
- Assert that Overview at 1440 reaches `data-mode="3d"`.
- Add an extra pass with `context.route('**/cdn.jsdelivr.net/**', r => r.abort())` on Overview:
  - assert `data-mode="flat"`;
  - aborted CDN requests are expected, so exclude them from the request-failed check for that pass only;
  - save `overview-fallback-1440.png`.
- Add an extra pass with `reducedMotion: 'reduce'` on Overview: save `overview-reduced-1440.png` with no errors.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** Run `node scripts/screenshots.mjs alarm-rca`. Expected: `OK` with 14 screenshots.
- [ ] **Step 3:** Review every PNG at both widths.
- [ ] **Step 4:** Final checks:
  - `npm test`: all green.
  - `node scripts/privacy-scan.mjs --all`: clean.
  - The data total is under 2 MB.
- [ ] **Step 5:** Run the final self-review, then show the owner. No commit.
