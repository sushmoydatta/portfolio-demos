# Alarm Root-Cause Engine

**Live demo:** https://sushmoydatta.github.io/portfolio-demos/alarm-rca/

A clickable showcase of a multi-domain alarm correlation and root-cause engine I designed for mobile
network operations. It runs on **invented data**: Northwind Mobile, an operator in the fictional
country of Valdoria, with 247 made-up sites and four weeks of generated alarms.

![Pattern Validator](screenshots/validator-1440.png)

## The problem

When a cell site loses mains power, the network does not raise one alarm: it raises a burst. Power
alarms are followed by battery alarms, then the site drops off the network, then every cell on it goes
out of service. A transport fault looks the same from the radio side. A network operations centre
sees dozens of separate alarms across power, transport, core and radio teams for what is really one
fault, and the first question is always: *which alarm is the cause, and which are symptoms?*

## What the tool does

1. **Learns cause → effect from history, not from hand-written rules.** It finds which alarms start
   incidents and which follow them, across domains (power, transport, core, radio, performance).
2. **Lets engineers teach it.** Every learned link can be kept or removed; decisions change the
   rankings and are kept in an audit log.
3. **Flags what is abnormal right now.** Each alarm's count in each hour is compared with the same hour
   on every other day.
4. **Answers questions** ("why is this a root?", "what usually follows it?") from its results, using
   fixed rules rather than a chatbot.

## Method

| Stage | What happens |
|---|---|
| Domains | Each alarm gets a domain: name rules for power and noise first (a door alarm is noise whatever its source), then the export's network-layer column, then names learned earlier. Noise is dropped. |
| Incidents | Per site, alarms join one incident while each arrives within 4 minutes of the previous one. Repeats of the same alarm are collapsed and counted (flap suppression). |
| Root scoring | Round 1 guesses the earliest alarm as each incident's root. Then every alarm name gets a root score (how often it starts an incident), roots are re-picked by score, and this repeats until nothing changes. |
| Cause trees | Each alarm hangs from the nearest earlier alarm that is more root-like. Near-ties lean towards power, then transport/core, then radio. |
| Pattern scoring | Every parent → child link gets **confidence** (Wilson lower bound) × **lift** × **lag consistency** × **site breadth**. One weak factor sinks the score. |
| Validation | Keep adds 0.2 to a link's weight (up to 1.6); Remove sets it to 0. Shown score = score × weight. |
| Anomaly radar | Hourly counts against the min–max of that hour on all *other* days. Breach at 2.5×, critical at 4×, with minimum-history guards. |

(Thresholds here are the demo's own.)

## Planted signals and what the engine finds

The generator hides these in the invented alarm log. The engine is not told about them; the tests in
`tests/alarm-rca/` check that it finds each one from the raw alarms alone.

| # | Planted | Result in this data |
|---|---|---|
| 1 | Mains loss → battery low → site unreachable → LTE/NR cells out, at 60 sites | Top confident root: **AC Supply Lost** (POWER) with RADIO children; its top link ranks #1 |
| 2 | Backhaul down → site unreachable → cells out, at 50 sites | Second confident root: **Backhaul Link Down** (TRANSPORT → RADIO) |
| 3 | Clock sync lost → throughput degraded, at 15 sites | Mid-ranked (#10), below the power and backhaul links |
| 4 | A "counter gap" alarm scattered into 40% of all incidents | High raw confidence, but lift factor 0; never above rank #16 |
| 5 | A pair that always co-occurs but with a random delay | Lag consistency 0.15 (vs 0.61 for the power chain); rank #13 |
| 6 | A strong pair repeated 40+ times at one site only | Breadth 0.12; rank #11, listed as uncertain |
| 7 | One alarm flapping 6–15 times a minute | Collapsed to one entry with a repeat count |
| 8 | Floods of door-open, licence and heartbeat alarms | Classified as noise and excluded from every incident |
| 9 | Battery alarm stamped seconds before the mains alarm in some events | Round 1 picks the wrong root; iteration corrects all of them |
| 10 | One hour at 5× its normal maximum | Critical anomaly |
| 11 | One hour at 3× | Breach |
| 12 | One hour at 2× (near miss) | No anomaly |

The radar also flags short bursts from the flapping site. That is correct behaviour on raw counts, and
each card shows how many sites the spike came from, so a one-site burst is easy to tell apart.

## Screens

Overview (command-centre hero: top root cause, a 3D incident cascade, the critical spike and the four score
factors) · Pattern Validator · Anomaly Radar · Root-cause report (with a CSV of the latest day's roots)
· Ask the engine (demo) · How it works (one incident traced through every stage) · Backend (a clickable map
of the real backend: scheduled runner, the eight engine stages and the serving layer, each with what it does,
reads, writes and how it stays safe to re-run).

The 3D cascade is the real tool's incident drill-down drawn in depth: the root on top, the alarms it caused
in layers below, time running left to right. `data/incidents.json` holds one example incident per confident
root.

## Stack

**The real tool:** Python, SQLite, a Flask API, a plain HTML/JS dashboard, pipeline runs on a schedule,
and a rule-based question layer with an optional local language model that was off by default.

**This demo:** a static site. `scripts/gen-alarm-rca.mjs` invents the data with a seeded generator and
runs the engine stages (re-implemented in Node under `scripts/alarm-rca/engine/`), writing JSON to
`data/`. The page only reads that JSON, as the real dashboard read the engine's database. Plain HTML,
CSS and JavaScript in an original "Holo Glass" theme (`shared/holo.css`), with hand-drawn flat SVG charts.
The 3D cascade uses three.js 0.187.0 from a pinned, integrity-checked CDN URL; if it cannot load, or the
device has no WebGL, the same tree is drawn flat in SVG. No tracking.

```
node scripts/gen-alarm-rca.mjs      # regenerate data/ (same seed → identical files)
npm test                            # engine finds every planted signal, data checks, UI logic
node scripts/serve.mjs              # http://localhost:8080/portfolio-demos/alarm-rca/
```

## Credits

I designed the tool and directed its build, working with AI coding assistants. This demo was built the
same way. All names, sites, alarms and numbers here are invented.
