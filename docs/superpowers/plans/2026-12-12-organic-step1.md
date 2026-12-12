# Organic pass step 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace pill buttons with light-seam + glass buttons on every page, rebuild the tournament trophy with rounded silver and a deep gem, and make the stage lightning branch, taper, change colour and re-strike.

**Architecture:** One shared module `arena/src/seam.js` decorates buttons/menu links with a glass span and a line SVG; styles live in `arena/src/style.css` (shared by all pages). Trophy and lightning stay in their own modules with the same exported interfaces, so `tournament/main.js` changes only for test hooks.

**Tech Stack:** three r187, postprocessing 6, Vite 8, plain CSS; checks in Python + Playwright headless Chrome (SwiftShader).

**Spec:** docs/superpowers/specs/2026-12-12-organic-step1-design.md

## Global Constraints
- Keep: trophy rotation/speeds, rise/ignite/surge, shockwave, name collar; lightning strike places, sparks, comfort rules; walkout intro button, Skip intro, arena ticket tab, team grid cards untouched.
- Performance: light profile (html.lite, Intel graphics) and phones get no live blur behind buttons; trophy adds no render pass; lightning keeps its MAX budgets (lite 420 sparks).
- Reduced motion: no glass rise, no sweep, no colour cycling; lightning off as today.
- Every shader `pow()` input clamped (NaN + bloom = black frame).
- Production deploy only on the owner's explicit OK.

## Review Focus
1. Touch devices: :hover sticks after a tap -> hover rules only under `(hover: hover)`; tap feedback via :active.
2. Backdrop root: ancestors with opacity/transform transitions (gate, deck, brief) can stop the blur -> glass must still read as tinted glass without the blur.
3. Absolute-positioned buttons (`.skip-dive`) must keep their position after decoration.
4. Menu on phones (<=760 px) shows only Tournament + Contact; no gliding pane there.
5. Trophy seen from a team close-up (camera near the base) and at the drop-in surge (bloom peak) must not blow out to white or go black.

---

### Task 1: Light seam + glass buttons

**Files:**
- Create: `arena/src/seam.js`
- Modify: `arena/src/style.css` (replace the glass/gloss/pill button and menu rules), `arena/src/tournament/style.css` (drop the purple filled primary, restyle `.skip-dive`), `arena/src/command/style.css` (markers to squircle), `arena/src/main.js` (menu pill no longer marks the section; call `seamAll()`), `arena/src/tournament/main.js`, `arena/src/command/main.js` (call `seamAll()`), `arena/public/404.html` (CSS-only seam)
- Test: `arena/tools/check_seam.py`

**Interfaces:**
- Produces: `export function seam(el: Element): void` (idempotent; adds class `seam`, `span.seam-glass`, `svg.seam-line` with `path.flat` + `path.arc`); `export function seamAll(root = document): void` (decorates `.btn, .menu a, .skip-dive, .cc-back` and sets up the gliding `.menu-pill` pane on `(hover: hover)` devices).

- [ ] Step 1: write `check_seam.py` (home, tournament, command at 1920x1080 and 390x844, `?test`/`?force`): every `.btn` and `.menu a` visible has `.seam-glass` and `.seam-line`; at rest ghost glass opacity < 0.05, primary/hot >= 0.25; after hover glass opacity > 0.9 and arc path opacity > 0.9; glass border-radius < 40 px; hovering two menu items moves `.menu-pill` to each item's left within 2 px; `.skip-dive` computed position stays `absolute`; with reduced motion the glass transform is `none`; no page errors; no horizontal overflow.
- [ ] Step 2: run it on the current build -> FAIL (no `.seam`).
- [ ] Step 3: implement seam.js + CSS (values from spec: line #5b8dff -> #c04bff -> #ff2bd6 fading at both ends; glass rise 0.22 s from scaleY(0.25), squircle radius 15 px; faint pane at rest opacity 0.4 for primary/hot; Tournament line hue cycles 4 s; lite: no backdrop blur).
- [ ] Step 4: run -> PASS; screenshot hover states at both sizes and look at them.
- [ ] Step 5: commit.

### Task 2: Lightning

**Files:** Modify `arena/src/tournament/sparks.js`; test hooks in `arena/src/tournament/main.js`; Test: `arena/tools/check_lightning.py`

**Interfaces:**
- Keeps: `buildSparks({ accent, pods, lite }) -> { root, update(...), ...same members as today }`.
- Produces test hook `sparks.stats(): { live: number, branches: number, restrikes: number, maxWidthRatio: number }` exposed as `__hr.sparks()` under `?test`.

- [ ] Step 1: `check_lightning.py`: force strikes via `__hr.strike()` (existing hook if present, else add), then stats show branches >= 1 on at least half the strikes, restrikes in 2..4 per strike, width at source / width at tip >= 2; render a close-up frame; no page errors; frame not black.
- [ ] Step 2: run -> FAIL.
- [ ] Step 3: implement: midpoint displacement (6 levels, roughness 0.55), branch slots sharing the arc mesh, per-vertex `aT` (0 source -> 1 tip) and `aWidth`, colour core white-violet -> magenta -> blue by `aT`, re-strike scheduler (new jag each time, 40-70 ms apart), afterglow at 15% for 0.35 s, light pulse per re-strike, occasional desk-edge crawl.
- [ ] Step 4: run -> PASS; look at close-ups.
- [ ] Step 5: commit.

### Task 3: Trophy

**Files:** Modify `arena/src/tournament/trophy.js`; Test: `arena/tools/check_trophy.py`

**Interfaces:** Keeps `buildTrophy({ accent, accentCss }) -> { root, top, pulse(time), faceName(camera, dt, motion), update({ time, dt, rise, ignite, surge, motion }) }`.

- [ ] Step 1: `check_trophy.py`: render tournament stage view, team close-up and drop-in surge (`__hr.view(...)`, `__hr.drop()`); trophy pixel region not black (mean luminance > 0.04) and not blown (< 15% pure white pixels); trophy triangle count < 40k (full) / 20k (light); no page errors.
- [ ] Step 2: run on current build -> record baseline (black/white checks pass today; triangle check is the budget guard).
- [ ] Step 3: implement crystal (more facets, single-pass gem shader with quantised back facets, per-channel IOR 1.95/2.0/2.06, procedural environment, depth colour ramp, soft rising light), smooth chevron sweep with rounded profile in polished silver + iridescence and a light line, lathe plinth with fillets and groove light rings, accent light inside the crystal.
- [ ] Step 4: run -> PASS at full and light profiles; look at close-ups.
- [ ] Step 5: commit.

### Then
Sweep (sweep.py), check_desks phase 1, copycheck, frame cost vs. live (perfpages.py), save-point doc, republish the full-site review artifact, report to the owner.
