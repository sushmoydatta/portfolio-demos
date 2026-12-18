# Spectrum Planner — Bangladesh

**Live demo:** https://sushmoydatta.github.io/portfolio-demos/spectrum-map/

A clickable spectrum planner for Bangladesh mobile spectrum, built on **real, public data**: regulator
notices as reported, operator investor-relations filings, standards documents and financial press. It is
**rebuilt and extended** from a spectrum holdings dashboard the owner built at work. The data here is
public and re-gathered for this page; nothing internal to the employer is used.

## The problem

Who holds how much spectrum, in which band, and what would change if an auction went a certain way?
The answers are scattered across auction reports, operator filings and press stories that sometimes
disagree. A planner needs one view that shows the holdings, says how sure it is of each figure, and lets
a scenario be tried without touching the facts.

## Data

Public and cited: 50 sources, each with its link, published date and accessed date. The data set is as
of 2026-12-17. Every figure carries a confidence grade (A regulator or operator filing, B two or more
agreeing reports, C single source, D derived remainder). Positions inside a band are drawn only where a
public document states them; otherwise the amount is drawn inside a dashed "position not public" frame.
Modelled scenarios are always labelled "Modelled scenario — not real".

## Method

Source, reconcile, flag, don't guess. Per-band holdings are rebuilt from the auction chain and checked
against the reported totals, which sum exactly to 406.6 MHz across the four operators. Where sources
conflict, the page keeps both sides and the treatment in a discrepancy list (16 entries) rather than
choosing silently. Calculations are pure functions covered by tests.

## What it finds

- Total, unassigned and disputed spectrum, and each operator's MHz per million subscribers.
- Coverage (sub-1 GHz) versus capacity mix per operator.
- Delivered 4G download speed, call-drop rate and 5G speed drawn beside spectrum per subscriber, each
  metric on its own with its publisher, period and method; no combined score.
- Which conflicts between sources exist and how each was treated.

## Rebuilt and extended

Original (rebuilt): Overview, Band plan, Operator comparison, Timeline, Register, Reference.

New in this version:

- **Carrier planner** (sheet 7): largest contiguous block, carrier widths that fit (a largest-first fill, not an
  optimiser), candidate carrier-aggregation combinations in 3GPP notation (definitions and device support are not
  checked), 5G readiness.
- **Scenario studio** (sheet 8): auction wins, swaps and renewals checked against the published rules, with
  failures shown; cost per MHz and per MHz-pop at published base or proposed prices (not auction outcomes), in the
  regulator's currency with no conversion. Scenario autosave (this browser only), undo and an unsaved-changes guard.
- **Sources & verification** (sheet 9), the **Spectrum to results** panel and the **Horizon lane** on the timeline.
- **Presentation mode** (`#/present`, the Present button): a scripted, edit-locked briefing across the sheets with
  captions drawn from the data; arrow keys and Esc. It is not a tenth sheet.
- **Data import**: load your own dataset from a JSON file (up to 2 MB and 5000 holdings). Every row is checked; a file with any error
  is refused with a row-by-row report and the current data is kept. An accepted file stays in memory only (never
  stored, never uploaded), is labelled "Imported data — not the public baseline", and "Return to public data" restores
  the baseline. "Download data template" gives the file layout.
- **Share link**: the scenario is carried in the address; it is switched off while imported data is loaded.
- **Print and board pack**: print the open sheet, a summary pack (sheets 1 to 4, plus the Scenario studio when a
  scenario is active) or all nine sheets, in landscape A4. Each sheet starts on a new page, and the title block,
  stamp, any scenario or import banner and a footer with the address and "Sources: sheet 9" repeat on every page.
  The Overview and Band plan each fit one page, in small type; long tables (Register, Carrier planner, Sources) run to
  several pages. Print is verified in Chromium only.

## Stack

Plain HTML, CSS and JavaScript ES modules, no build step, no server, no sign-in, no tracking. Tests with
`node:test`; screenshot and console checks with `playwright-core`; IBM Plex via Google Fonts.

## Credit

The owner designed and directed this tool and builds it with AI coding assistants.
