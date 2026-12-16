# Accessibility Conformance Report

**Product:** Cuneiform Capitalism: A Game of Risk and Reward (interactive teaching webtool)
**Version / files:** `index.html`, `style.css`, `game.js`, `assets/`
**Report date:** 2026-07-09 (last revised 2026-12-10 for buyer risk and the Final Ledger)
**Evaluator:** Eric McKee, Paul and Virginia Engler College of Business, West Texas A&M University
**Standards evaluated:**
- **WCAG 2.2 Level AA** (primary; the current W3C Recommendation)
- **WCAG 2.1 Level AA**, including **4.1.1 Parsing** (the standard adopted by the U.S. Department of Justice's 2024 ADA Title II rule)

**Evaluation methods:**
- Manual source-code review of all HTML/CSS/JS against the W3C WCAG 2.1 and 2.2 Recommendations.
- Keyboard-only walkthrough of the full multi-screen flow (setup → 10 rounds → outcome → debrief), including the custom radio groups (arrow keys, Enter/Space, roving tabindex) and screen transitions.
- Programmatic contrast-ratio calculation (WCAG relative-luminance formula) for every text/background and non-text/background pair.
- Screen-reader semantics review of the rendered accessibility tree (landmarks, custom `radiogroup`/`radio` widgets, `role="img"` sparklines with data-driven labels, the `role="status"` outcome banner, focus movement on screen changes).

**Conformance result:** The webtool **conforms to WCAG 2.2 Level AA** and **conforms to WCAG 2.1 Level AA** (including 4.1.1 Parsing).

Status values: **Supports** = meets the criterion · **Partially Supports** = meets with minor exceptions · **Does Not Support** = fails · **Not Applicable** = no relevant content.

---

## Table 1 — WCAG 2.1 Level A & AA criteria relevant to this tool

| SC | Name | Level | Status | Notes |
|----|------|-------|--------|-------|
| 1.1.1 | Non-text Content | A | Supports | University seal has descriptive `alt`; decorative emoji/glyphs (cuneiform logo, option icons, outcome icon) are `aria-hidden="true"`; Bazaar and Corporate portraits are active. The portrait slot is inside an `aria-hidden` wrapper with `alt=""`, because the buyer type is named in adjacent text and the buyer's reaction is announced in the outcome banner; each profit sparkline is `role="img"` with a data-driven `aria-label` enumerating each round's profit, so no meaning is image-only. |
| 1.3.1 | Info and Relationships | A | Supports | Semantic landmarks (`header[role=banner]`, `main#main`, `footer`); ledger and strategy tables use `<thead>`/`<th>`; the market/philosophy/QA selectors are `role="radiogroup"` with per-option `role="radio"` and `aria-checked`. |
| 1.3.5 | Identify Input Purpose | AA | Not Applicable | No fields collect personal user information; all inputs are game choices. |
| 1.4.1 | Use of Color | A | Supports | Title text and an icon convey the outcome. Text identifies the reputation tier, buyer type, refund range, and penalty odds. Amounts include +/− signs, and sparklines have a text `aria-label`. |
| 1.4.3 | Contrast (Minimum) | AA | Supports | All text pairs computed ≥ 4.5:1 after darkening the accent from `#b5722c` to `#9a5e1f` (white button text now **5.26:1**). Lowest remaining: muted text `#6f5a40` on the page background = **4.70:1**; lesson title `#7f4a15` and body muted text all clear 4.5:1. See Appendix A. |
| 1.4.4 | Resize Text | AA | Supports | Fully fluid layout; `rem`/`%` sizing; single-column max-width card. No loss of content at 200% zoom. |
| 1.4.10 | Reflow | AA | Supports | Single-column card (`max-width:620px`); grids collapse on narrow screens; no horizontal scroll at 320 CSS px. |
| 1.4.11 | Non-text Contrast | AA | Supports | The option-card (custom radio) boundary was darkened to `#9e7e44` = **3.54:1**; the focus ring `#7f4a15`, selected-state accent border and progress/reputation bars all exceed 3:1. See Appendix A. |
| 2.1.1 | Keyboard | A | Supports | The div-based radio groups implement full keyboard operability: arrow keys move (with roving `tabindex`), Enter/Space select, and selection follows focus; all buttons are native. |
| 2.1.2 | No Keyboard Trap | A | Supports | Standard tab order; nothing captures focus. |
| 2.4.1 | Bypass Blocks | A | Supports | ARIA landmarks present **and** a "Skip to main content" link (first focusable element, revealed on focus) targets `#main`. |
| 2.4.3 | Focus Order | A | Supports | On each screen transition, focus is moved into the newly shown screen so keyboard/AT users are not stranded on a now-hidden control. |
| 2.4.6 | Headings and Labels | AA | Supports | Each screen has descriptive headings. Option names include the choice and its effect through `aria-label` or `aria-labelledby`. |
| 2.4.7 | Focus Visible | AA | Supports | `:focus-visible` gives a 3px `#7f4a15` ring on buttons, option cards and the skip link. |
| 3.1.1 | Language of Page | A | Supports | `<html lang="en">`. |
| 3.2.1 / 3.2.2 | On Focus / On Input | A | Supports | Selecting an option updates the in-place preview; navigation between screens is only on explicit button activation. |
| 3.3.1 / 3.3.2 | Error Identification / Labels or Instructions | A | Supports | No free-text entry; every choice is a labelled radio with a visible cost/effect summary. |
| 4.1.1 | Parsing | A | Supports | Valid HTML5, unique `id`s, well-formed nesting. Per the W3C 2.1 erratum this SC "should be considered as always satisfied for any content using HTML or XML." Retained here because WCAG 2.1 includes it. |
| 4.1.2 | Name, Role, Value | A | Supports | Custom radios expose `role="radio"` + `aria-checked` kept in sync in JS; buttons are native; the outcome banner exposes `role="status"`. |
| 4.1.3 | Status Messages | AA | Supports | The round-outcome banner is `role="status" aria-live="polite" aria-atomic="true"`, announcing the shipment result without moving focus. |

---

## Table 2 — New in WCAG 2.2 (delta over 2.1)

| SC | Name | Level | Status | Notes |
|----|------|-------|--------|-------|
| 2.4.11 | Focus Not Obscured (Minimum) | AA | Supports | No sticky/overlapping UI; a focused element is never hidden by author content. |
| 2.4.12 | Focus Not Obscured (Enhanced) | AAA | Supports | (Beyond AA target) — same basis as 2.4.11. |
| 2.4.13 | Focus Appearance | AAA | Supports | (Beyond AA target) — 3px solid ring with 2px offset. |
| 2.5.7 | Dragging Movements | AA | Supports | No dragging-based operation exists; every action is a single click/tap or key press. |
| 2.5.8 | Target Size (Minimum) | AA | Supports | Full-width buttons and card-sized option targets far exceed 24×24 CSS px. |
| 3.2.6 | Consistent Help | A | Not Applicable | Single-page tool with no help/contact mechanism to keep consistent across pages. |
| 3.3.7 | Redundant Entry | A | Not Applicable | No information must be re-entered within the flow. |
| 3.3.8 | Accessible Authentication (Minimum) | AA | Not Applicable | No login or authentication. Game progress is kept in the browser's own `localStorage` on the student's device. |
| 3.3.9 | Accessible Authentication (Enhanced) | AAA | Not Applicable | No authentication. |
| 4.1.1 | Parsing | — | *Removed in 2.2* | Removed from WCAG 2.2. Still evaluated above for WCAG 2.1 (Supports). |

---

## Remediation applied in this audit

The tool had already been through an accessibility pass (skip link, keyboard-operable custom radios, `role="img"` sparklines, `role="status"` outcome banner, darkened muted/amber text tokens). The 2.2 audit added:

1. **Contrast (1.4.3).** Darkened the accent from `#b5722c` to `#9a5e1f` (and hover to `#7f4a15`), fixing white text on the primary button (was 3.88:1 → 5.26:1) and the secondary button/skip-link backgrounds in one token change.
2. **Non-text contrast (1.4.11).** Darkened the option-card (radio) boundary from `#d4b896` (1.76:1) to `#9e7e44` (3.54:1).
3. **Focus order (2.4.3).** Moved focus into each newly shown screen on transition, so keyboard/AT users follow the view change.

No changes were made to the tool's game logic, economics model, layout, or institutional branding.

---

## Revision 2026-09-27: buyer types and portrait slots

Each round now names a buyer type (Palace, Temple, Merchant, or Foreign in the Bazaar; Government, Regulated, Networked, or One-off in Corporate) that changes how a defect is penalized. Accessibility review of the change:

- **1.1.1 / 1.4.1.** The buyer type is shown as a text badge with a one-line description before the QA choice. The icon is `aria-hidden`, and the portrait slot is decorative (`alt=""`) because it repeats the adjacent label. The active Ancient Bazaar portraits remain supplementary: the expression (warm, concerned, firm) also appears as text in the outcome banner. At this revision, Modern Corporate retained lettered placeholders.
- **4.1.3.** The buyer's reaction line ("The steward reports you to the palace…") is the outcome banner's subtitle, so it is announced by the existing `role="status"` live region.
- **1.4.10.** At widths up to 600px the buyer card stacks the portrait above the text; no horizontal scroll at 375px (verified in the preview).
- **1.4.3.** New text pairs are in Appendix A; all pass.

Conformance result is unchanged: WCAG 2.2 AA and WCAG 2.1 AA (including 4.1.1).

---

## Revision 2026-09-28: Ancient Bazaar portrait activation

All 16 Ancient Bazaar buyer portraits are active: four buyer types with neutral, warm, concerned, and firm expressions. The portraits add no image-only information. The buyer type remains visible as text before the QA choice, and the buyer's reaction remains text in the outcome banner's `role="status"` region. Portrait images retain decorative `alt=""` inside the existing `aria-hidden` wrapper. At this revision, Modern Corporate still used lettered placeholders. The portraits were checked at their 96 px and 56 px display sizes, and the responsive buyer card still presents the type and reaction in text.

Conformance result is unchanged: WCAG 2.2 AA and WCAG 2.1 AA (including 4.1.1).

---

## Revision 2026-09-30: Modern Corporate portrait activation

All 16 Modern Corporate portraits are active. Buyer names and reactions remain in text; portraits retain decorative `alt=""` inside the `aria-hidden` wrapper. Complete playthroughs at desktop and 375 px phone widths covered all four buyers and all three outcome expressions at 96 px and 56 px. Every file decoded without missing requests, console errors, or mobile horizontal overflow.

Conformance result is unchanged: WCAG 2.2 AA and WCAG 2.1 AA (including 4.1.1).

---

## Revision 2026-12-08: student-feedback build

Changes made in response to the Summer and Fall 2026 student surveys and public-repo issues #3, #5, #10 and #11: a "Why this happened" list on each round result, a High/Medium/Low reputation tag on the round and result screens, relabelled shipment preview with the defect chance, a "What each QA level trades off" disclosure, saved games (resume and view the last finished ledger per market), two trend charts and a fuller Key Lesson on the final ledger. Review:

- **1.1.1 / 1.4.1.** Each trend chart is an SVG with `role="img"` and an `aria-label` listing every value, so its data is available without sight; the reputation tier is a text tag, so the tag's colour is supplementary.
- **1.3.1 / 2.4.6.** The explanation list is a `section` with an `h3` heading and a `ul`; the charts are `figure` elements with `figcaption` titles; the primer is a native `details`/`summary`.
- **2.1.1 / 2.4.3 / 2.4.7.** Keyboard-only pass (Haiku agent in the browser pane, 2026-12-08): market choice, Begin Trading, opening and closing the primer, QA choice with arrow keys, Send Shipment and Next Round all worked without a mouse, each with a visible 2.4px outline. After Send Shipment, focus lands on the outcome screen container, so the explanation list is read in order after the banner.
- **1.4.3.** New pairs are in Appendix A; all pass.
- **1.4.10.** `scripts/verify_feedback_build.py` found no horizontal overflow on the round, outcome and final-ledger screens at 375 px and 1280 px; the two charts stack at phone width.
- **2.5.8.** New buttons (Resume game, View … ledger) are at least 36 px tall; the primer summary is at least 24 px.

Conformance result is unchanged: WCAG 2.2 AA and WCAG 2.1 AA (including 4.1.1).

---

## Revision 2026-12-10 — buyer risk and the Final Ledger

- **1.3.1 / 2.4.6.** A heading and two list items identify what follows a defective shipment. The buyer's refund range and penalty probability appear together. The QA preview gives the separate chance of shipping a defect. The Bazaar option uses the visible title and description as its accessible name. The Final Ledger distinguishes averages with fresh rolls from comparisons using the same rolls.
- **1.4.1 / 1.4.3.** Text conveys the refund and penalty probability. Buyer terms use the existing dark brown text on the tan buyer card (11.07:1).
- **1.4.10 / 2.1.1 / 2.4.3.** Chromium checks at 375 and 1280 CSS pixels found no horizontal overflow. Keyboard checks covered opening and closing the reputation help, reaching and changing QA, and copying the ledger. The rendered accessibility tree exposes the buyer terms in reading order before the QA controls and shipment preview.

The revised controls and text preserve the reported WCAG 2.2 AA and WCAG 2.1 AA conformance.

---

## ADA statement

The U.S. Department of Justice's April 2024 final rule under **ADA Title II** adopts **WCAG 2.1 Level AA** as the technical standard for web content of state and local government entities. This webtool meets WCAG 2.1 Level AA and the current **WCAG 2.2 Level AA** superset, and therefore satisfies that technical standard. This report may be retained as the accessibility compliance record for the tool.

## Appendix A — Measured contrast ratios (AA threshold 4.5:1 text, 3:1 non-text)

| Element | Foreground | Background | Ratio | Result |
|---------|-----------|-----------|-------|--------|
| Body text | `#3d2b1f` | `#fdf6e8` | 12.49 | Pass |
| Muted text (on card) | `#6f5a40` | `#fdf6e8` | 6.08 | Pass |
| Muted text (on page bg) | `#6f5a40` | `#e8d9bf` | 4.70 | Pass |
| Primary button text | `#ffffff` | `#9a5e1f` | 5.26 | Pass |
| Secondary button / accent text | `#9a5e1f` | `#fdf6e8` | 4.89 | Pass |
| QA meta amber | `#8a4e13` | `#fdf6e8` | 6.14 | Pass |
| Buyer risk heading and details | `#3d2b1f` | `#f2e8d8` | 11.07 | Pass |
| Positive amount | `#2d6a4f` | `#fdf6e8` | 5.94 | Pass |
| Negative amount | `#b91c1c` | `#fdf6e8` | 6.02 | Pass |
| Outcome subtitle (good) | `#6f5a40` | `#d1fae5` | 5.76 | Pass |
| Counterfactual heading | `#1e40af` | `#eff6ff` | 8.01 | Pass |
| Lesson title | `#7f4a15` | `#f5f0e8` | ≥5.4 | Pass |
| Option-card border (non-text) | `#9e7e44` | `#fdf6e8` | 3.54 | Pass (≥3:1) |
| Accent/selected border (non-text) | `#9a5e1f` | `#fdf6e8` | 4.89 | Pass (≥3:1) |
| Focus ring (non-text) | `#7f4a15` | `#fdf6e8` | ≥5.4 | Pass (≥3:1) |
| Buyer badge / description text | `#3d2b1f` | `#f2e8d8` | 11.07 | Pass |
| Fallback placeholder letter, Merchant (decorative, `aria-hidden`) | `#9a5e1f` | `#e8d9bf` | 3.78 | Informational (lowest of the four; others 4.87 to 7.00) |
| Buyer accent stripe (decorative) | `#9a5e1f` (lowest) | `#f2e8d8` | 4.33 | Informational |
| Reputation tier tag (Medium) | `#92400e` | `#fef3c7` | 6.37 | Pass |
| Reputation tier tag (Low) | `#991b1b` | `#fee2e2` | 6.80 | Pass |
| Preview "Chance of a defect" | `#6f5a40` | `#f2e8d8` | 5.39 | Pass |
| Preview low-reputation note | `#b91c1c` | `#f2e8d8` | 5.33 | Pass |
| Trend chart axis labels | `#6f5a40` | `#fdf6e8` | 6.08 | Pass |
| Trend chart line (non-text) | `#9a5e1f` | `#fdf6e8` | 4.89 | Pass (≥3:1) |
