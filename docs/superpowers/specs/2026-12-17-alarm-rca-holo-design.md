# alarm-rca — "Holo Glass" redesign

Status: draft for owner approval · 2026-12-17
Builds on: `2026-12-17-alarm-rca-design.md` (approved). The engine, the data method, the views' content
and every test stay; this changes the look, the motion and adds one 3D view of an existing feature.

## 1. Intent

The demo works, but it looks like a plain dashboard. The owner wants it to feel like a **real engineering
tool with a sci-fi edge**: a holographic command centre where a genius engineer works through a live
network fault. It should solve a real problem, show the owner's design creativity, and pull a recruiter
in during the first few seconds. The style must be original. It must not name or copy any film, character
or studio interface.

## 2. Goals, non-goals, anti-goals

**Goals**
- One original visual language, **Holo Glass**, as the owner picked from the mockups:
  - deep navy page with a faint blueprint grid;
  - translucent glass panels with cyan edges and bracketed corners, plus a subtle scan line;
  - monospaced readouts and uppercase micro-labels.
- Depth: panels sit on a 3D stage and lean slightly; they straighten on hover or focus.
- **3D incident cascade** as the centrepiece (three.js). It shows the tool's real incident drill-down:
  the ROOT on top, then SECONDARY and AUXILIARY alarms in layers below, spread along a time axis, with
  light pulses running down the links in time order.
- Small "instrument" touches drawn from real engine output:
  - a status line reading `ENGINE · <n> ROUNDS · CONVERGED`;
  - the top pattern's four score factors shown as gauges;
  - a radar sweep on the Anomaly Radar header.
- All six views restyled: Overview, Pattern Validator, Anomaly Radar, Report, Ask, How it works.
- The style lives in `shared/` so later telecom demos can reuse it.

**Non-goals**
- Any new tool feature. The cascade draws incident trees the engine already builds.
- A map. No map data existed in the real tool, and the owner chose against one.
- 3D charts. Bar, line, band and ring charts stay flat and readable, per the dataviz rules.

**Anti-goals (failure even if it works)**
- A slow or broken first view on a phone, or a blank centre when WebGL or the CDN fails.
- Motion that makes reading hard, or that ignores the reduced-motion setting.
- Text contrast that drops below readable on glass.
- Anything resembling a specific film's interface, logo or wording.

## 3. Constraints

- Every CLAUDE.md rule still applies.
  - Static files on GitHub Pages under `/portfolio-demos/`: relative URLs only, exact-case file names.
  - No tracking. Works offline after load.
  - External scripts only from pinned CDN versions.
- **Change from the first spec:** that spec said "no external scripts". This redesign allows exactly one:
  three.js **0.187.0** from jsDelivr, pinned, with an SRI `integrity` hash, loaded only by the cascade.
  No web fonts; the system mono and sans stacks stay.
- The page never fails because of three.js. If the import fails, WebGL is missing, or a timeout passes,
  the cascade shows a flat SVG tree built from the same data instead.
- Data under 2 MB in total. Today it is 131.5 KB; this adds a few KB.
- 1440 px and 390 px both work. On touch or narrow screens the panels do not tilt, and the cascade turns
  by swipe or not at all.

## 4. Approaches considered

1. **CSS and SVG only.** Everything is CSS 3D transforms and SVG animation.
   - Lightest and zero-risk.
   - It has no true 3D scene, so the centrepiece cannot be explored.
2. **three.js everywhere.** A full WebGL scene behind the whole app.
   - The most spectacular option.
   - Heavy and fragile on phones; text inside WebGL is poor for reading and accessibility.
3. **Hybrid: CSS and SVG for the shell, three.js only for the cascade** ← **owner's choice.**
   - Gives the wow where it explains the method (how alarms cascade), with a flat fallback.
   - Costs one pinned dependency and a WebGL path to test.

## 5. What the owner decided

- Direction **A · Holo Glass** (cyan), from three mockups (A Holo Glass, B Ops Bridge, C Signal Noir).
- Approach 3, the hybrid.
- The 3D centrepiece is the **incident cascade**, not a network map. The real tool had no map data, and the
  rule "show only what the real tool did" holds.

## 6. Design

### 6.1 Shared layer
- **`shared/holo.css`** (new) is the theme layer, loaded after `tokens.css`. It holds:
  - page background (navy with grid);
  - glass panel (`.holo-panel`): translucent fill, cyan hairline border, corner brackets made with
    pseudo-elements, scan line;
  - stage perspective (`.holo-stage`) and lean classes;
  - HUD micro-label and readout styles;
  - glowing focus rings;
  - the animations: pulse, sweep, flow, boot.
  All motion sits inside `@media (prefers-reduced-motion: no-preference)`, and tilt also needs
  `(hover: hover) and (min-width: 900px)`.
- **`tokens.css`** gains the holo tokens: page, glass, edge, glow and HUD text.
  - Domain and status colours do not change.
  - **Re-run the palette validator against the new chart surface** (the darkest glass over navy, about
    `#0c1622`). Snap any slot that fails to a passing step, and record the result in a comment.
- **`shared/cascade3d.js`** (new) exports
  `mountCascade(el, tree, opts) → { destroy(), replay() }`.
  - It loads three.js dynamically, so other pages never pay for it.
  - It reads the `tree` rows already in the data (`name, domain, t, parent, tier, lagSec`).
  - The fallback is `shared/svg.js`'s new `tree()`: a flat SVG of the same tree. This flat view is also
    the accessible one.

### 6.2 The cascade scene
- **Layout.**
  - Y axis = tier: ROOT at the top, SECONDARY below it, AUXILIARY at the bottom.
  - X axis = time from the incident start (log-ish, so 3 s and 155 s both read).
  - Z axis spreads siblings, so they do not overlap.
- **Nodes and links.**
  - Each alarm is a glowing node in its domain colour, sized by tier.
  - Each parent→child link is a thin line.
- **Labels.** Node labels are HTML overlays positioned from the 3D projection. They stay crisp and
  selectable and use the text colour, never the series colour.
- **Motion.**
  - On first view, the scene "boots": nodes appear in time order, and a pulse runs down each link at its
    real lag.
  - The camera then drifts slowly. Drag or swipe orbits it; "Replay" re-runs the boot sequence.
  - With reduced motion: a static frame, no drift, Replay disabled.
- **Clock-skew case.** The secondary alarm arrived 3 s before its root. It is shown with its negative
  lag and a short note, because that case is why root scoring runs in rounds.
- **Hover and focus.** Hovering or focusing a node shows name, domain, tier and lag. A visually hidden
  list mirrors the nodes for screen readers.

### 6.3 Where it appears
- **Overview hero.** The view is wrapped in this layout:
  - left: the top confident root (name, score ring, incidents, sites, chain);
  - centre: the cascade for an example incident of that root;
  - right: the critical anomaly card with the radar sweep;
  - under the hero: the four factor gauges, then the existing KPI and chart panels in glass.
- **Incident picker.** A small picker above the cascade switches between one example incident per
  confident root. The real tool let engineers drill into any incident.
- **How it works.** The "tiering" step uses the same cascade, for the walkthrough's traced incident.
- **Other views** get the glass panels, HUD headers and status line. Their content and interactions are
  unchanged, including the Keep and Remove buttons, filters, acknowledge, CSV export and Ask.

### 6.4 Data change (generator)
- `scripts/gen-alarm-rca.mjs` writes a new **`data/incidents.json`**: for each confident root, one example
  incident with its `tree` rows, site and start time.
- The example is chosen deterministically: the incident with the most alarms whose ROOT is that root,
  ties broken by the earliest start.
- Same rounding and seed. `app.js` adds the file to `FILES`.

### 6.5 Shell
- Header becomes a HUD bar: `◢ ALARM ROOT-CAUSE ENGINE` with tabs as segmented glass buttons.
  - "← Portfolio" and the "Demo · invented data" badge stay visible.
  - The engine status line sits on the right.
- A short boot sequence (≤ 1.2 s, skippable, skipped with reduced motion) fades the panels in.
  Content never waits on it.

## 7. Verification
- All existing tests stay green.
- New unit tests:
  - `incidents.json`: one entry per confident root, ROOT tier present, deterministic choice;
  - `svg.tree()`: one mark per node, labels escaped;
  - the cascade layout function: pure positions from a tree, kept out of three.js so it is testable.
- Screenshot run at 1440 and 390 px, still failing on console errors, overflow or NaN.
  - Add a run with the CDN blocked: the fallback SVG tree must appear with no console error.
  - Add a run with reduced motion.
  - WebGL in headless Chrome uses SwiftShader.
- Contrast: every text token on the glass surface ≥ 4.5:1. The palette validator passes on the new
  surface.
- Privacy scan `--all` passes. Commit only after the owner looks; push only when asked.

## 8. Left to the builder
- Exact glass opacities, glow radii, animation timings and the camera path, within the mockup's look.
- Whether node shapes are spheres or octahedra, and how to batch draw calls.
- Phone layout: the hero stacks root panel → cascade → anomaly; the cascade is at least 260 px tall.
