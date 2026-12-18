# Spectrum Planner — declutter pass (design addendum, 2026-12-18)

Owner direction: "it became congested, it should be smooth and easy to understand" — "make sure it will
maintain real spectrum engineering but in an easy to use and understanding manner, overall tool has to be
like this, no unnecessary irrelevant things."

## Intent
Keep every real engineering fact, unit, rule and source; change how much is on screen at once. A spectrum
manager should get each sheet's answer in five seconds and find any caveat in one click.

## Rules (apply to all nine sheets, presentation and print)
1. **Answer first.** Each sheet opens with a headline strip of 2-4 figures or verdicts in plain words
   (e.g. "+3.4 MHz · 727.6 BDT crore · ✓ Pass · widest LTE carrier up to 5 → 10 MHz").
2. **One main view.** One primary table or chart per sheet. Default columns are the ones a planner reads
   first; the rest sit behind a "Show details" toggle (state kept per sheet in the session).
3. **Fine print folded.** Long "How to read / assumptions" boxes become one disclosure line
   "How this is calculated ▸" (native `<details>`), placed after the main view. Caveats are stated once per
   sheet, never repeated per row; per-row notes become a short marker (e.g. "†") explained in that one place.
4. **Cut what answers no planning question.** Remove duplicated text, repeated notes, decorative captions,
   restated legends and prose that repeats a table. Nothing factual is lost: if text holds a fact, a unit, an
   assumption or a source, it moves into the disclosure rather than disappearing.
5. **Header controls grouped.** Present stays a button; "Data ▾" (Import, Download template) and
   "Print ▾" (This sheet, Summary pack, Full pack) become two small menus.
6. **Plain words, correct terms.** Short labels with engineering terms kept (2×N MHz, B3/n3, LTE/NR carrier,
   contiguous, cap). Sentences under ~20 words in visible text.
7. **Sources stay visible** as small global [n] references; the full list stays on sheet 9.

## Unchanged
Data, calculations, rules, tests' meaning, theme (paper/ink, IBM Plex, operator tokens), 11 px floor,
390 px no sideways scroll, status never colour alone, escaping, banners ("Modelled scenario — not real",
import banner), print page rules.

## Split (subagent tasks, each reviewed with a "first-time manager" lens)
- D1: shared pieces (headline strip, details toggle, disclosure, header menus) + Overview, Band plan,
  Operator comparison.
- D2: Timeline, Register, Reference, Sources & verification.
- D3: Carrier planner, Scenario studio, Presentation captions, print packs.
Each: before/after screenshots at 1440 and 390; tests updated only where markup assertions change.
