# Command Center Desks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Click a workstation in the Command Center, the camera glides to it and a short brief opens (Live content, Marketing, Logistics).

**Architecture:** A new `desks.js` owns the three desks in 3D (camera poses, marker anchors, hover glow, hit boxes). A new `briefs.js` owns the page side (desk buttons, markers, brief panels, open/close, Esc, deep links). `main.js` blends the camera between the overview and the open desk and wires pointer hover/click through `desks.hitTest`. Briefs are plain HTML in `command.html`, so they work without WebGL.

**Tech Stack:** three.js r18x, postprocessing, Vite multi-page build; checks with Playwright + headless Chrome (SwiftShader) like the existing harnesses.

**Spec:** `docs/superpowers/specs/2026-12-11-command-center-desks-design.md`

## Global Constraints
- Branch `claude/arena-desks` (from live a70924f); change only `arena/command.html`, `arena/src/command/*`. Production deploy only on owner OK.
- No new render passes, lights, feeds or render targets. No backdrop-filter when `html.lite`.
- Every shader `pow()` input clamped with `max(..., 0.0)`.
- Reduced motion: camera cuts instead of gliding; no pulsing markers.
- Copy facts only: Zero Build duos, invite only, 10 teams of 2, 20 invitations, date/prize/rules to be announced, Higher Rank produces and sponsors, from 2027. No invented clients, results, numbers or testimonials.
- Primary action label: "Discuss your project" → `./index.html#contact`.
- Site de-tell rules: no numbered labels, no arrows on buttons, sentence case.

## Review Focus
- Clicking a desk while a glide is in progress (another desk, or Back): the camera retargets smoothly from where it is, no jump. Test: open live-content, immediately open marketing, final pose = marketing pose.
- Window resized or phone rotated with a brief open: the camera re-frames for the new aspect and the panel layout switches (side panel ↔ bottom sheet). Test: open at 1366x768, resize to 390x844, panel is a bottom sheet and desk anchor projects into the top 55% of the screen.
- Keyboard only: Tab reaches the desk buttons, Enter opens, focus lands in the panel, Esc closes and focus returns to the button that opened it. Test in desks_check.
- No WebGL / software fallback: desk buttons still open the briefs (no camera). Test with `?nogl`.
- Deep link `#marketing` on load opens that desk once the room is ready; unknown hash does nothing. Test both.

---

### Task 1: Desks in 3D (`desks.js`)

**Files:**
- Create: `arena/src/command/desks.js`
- Modify: `arena/src/command/main.js` (build after stations, before `mergeStatic`; glow meshes must stay out of the merge: `userData.dynamic = true`)

**Interfaces:**
- Produces: `export const DESK_KEYS = ['live-content', 'marketing', 'logistics']`
- Produces: `export function buildDesks({ room, quality, accent }) -> { desks, pose(key, tall) -> { eye: Vector3 (room), look: Vector3 (room), fov }, anchorWorld(key, out: Vector3) -> Vector3, hitTest(raycaster) -> key|null, update({ dt, hover: key|null, open: key|null }) }`
- Desk layout: live-content = left wing (`wing(-1, …)` area, s 0.1–0.95), marketing = right wing, logistics = producer desk on the tier (x −1.2…2.0, z tierZ…tierZ+0.8).
- Glow: one additive plane per desk on the desk top (radial falloff, accent colour, `depthWrite:false`, renderOrder 2, y + 0.004), intensity damped to 1 on hover, 0.45 when open, 0 otherwise.
- Hit boxes: invisible meshes covering desk + monitors.

- [ ] Step 1: Check script `tools/check_desks.py` (Playwright, `?test`): asserts `__hr.desks.desks.length === 3`, `__hr.desks.hitTest` returns `'live-content'` for a ray through the left desk anchor and `null` for the centre glass, and `scan().bad === 0` after `renderAt` with every glow at 1.
- [ ] Step 2: Run it: fails (`__hr.desks` undefined).
- [ ] Step 3: Implement `desks.js`; expose `desks` on `__hr`.
- [ ] Step 4: Run it: passes. Screenshot PC overview with all glows forced on; nothing looks wrong.
- [ ] Step 5: Commit.

### Task 2: Camera glide (`main.js`)

**Interfaces:**
- Consumes: `desks.pose`, `desks.anchorWorld`, `desks.hitTest`, `desks.update`.
- Produces on `__hr`: `open(key, { instant })`, `close({ instant })`, `cameraState() -> { eye:[x,y,z], open:key|null, k }`.
- Produces for the page: `window.dispatchEvent(new CustomEvent('cc-desk', { detail: { key|null } }))` when the open desk changes; listens for `cc-desk-request` `{ key|null }` from `briefs.js`.
- Blend: snapshot of the current eye/look/fov at each request → target pose (live, with drift × 0.3 at a desk), eased `easeInOutCubic` over 1.3 s, +0.15 m crane lift at mid-way; reduced motion → instant. Pointer parallax × 0.3 at a desk. Heading tilt unchanged.
- Hover: pointer over the canvas → `hitTest` once per frame when the pointer moved; `cursor: pointer` on hit; click on a desk opens it, click on the room with a desk open closes it.

- [ ] Step 1: Extend the check: `open('marketing', {instant:true})` then `cameraState().open === 'marketing'` and eye within 0.05 m of `pose('marketing')`; open live-content then marketing 0.3 s later → after 2 s, eye at the marketing pose; `close()` → back to overview pose; `scan().bad === 0` at each desk.
- [ ] Step 2: Run: fails.
- [ ] Step 3: Implement.
- [ ] Step 4: Run: passes. Screenshots of each desk at 1920x1080, 1366x768 (`&q=light`), 390x844; tune poses until each desk fills the frame on the side opposite its panel.
- [ ] Step 5: Commit (save point).

### Task 3: Briefs on the page (`command.html`, `briefs.js`, `style.css`)

**Interfaces:**
- Consumes: `cc-desk` event; emits `cc-desk-request`.
- Markup: in `.cc-head` after `.cc-sub`, `<nav class="cc-desks" aria-label="Desks">` with three `<button data-desk="…">`; `<div class="cc-markers" aria-hidden="true">` with one `.cc-marker` per desk (positioned by main.js each frame from `anchorWorld`, hidden when off screen or a desk is open); one `<section class="cc-brief" id="brief-<key>" hidden aria-labelledby="brief-<key>-title">` per desk with `h2`, lead `p`, `ul` of three, closing `p`, actions: `a.btn.primary` "Discuss your project", `button.cc-next` "Next desk: <name>", `button.cc-back` "Back to the booth".
- `briefs.js`: `initBriefs({ gl: boolean })`; html classes `cc-open`, `cc-open-left` / `cc-open-right` (panel side: live-content → right, marketing and logistics → left); focus to the panel heading on open, back to the opener on close; Esc closes; `#<key>` deep link (replaceState in try/catch); without WebGL it opens panels directly.
- Panel: PC side panel 400 px max, vertically centred; phones (`max-aspect-ratio: 9/10` or ≤760 px) bottom sheet, max 58svh, scrollable; heading/eyebrow/preview fade out while open; laptop screen undimmed while open.

Copy (exact):
- Live content — lead "Every camera, replay and graphic that reaches the stream is cut here, live." · "Five cameras on the stage, the rig and the crowd, switched by hand as each round plays out." · "Graphics, lower thirds and replays made for the tournament and run on cue." · "A clean feed for the stream and a recording of everything for clips after the show." · close "We produce live content for brands and events too."
- Marketing — lead "The stream is the shop window. This desk makes sure people find it, watch it and come back." · "The build-up before round one: announcements, player reveals, clips for Discord and social." · "During the show: chat, overlays and sponsor moments placed where they are seen." · "After the final: highlights out while people still care." · close "We market brands that never step on a stage too."
- Logistics — lead "The run of show lives on this desk: who plays when, what goes on air next, and who needs to hear it." · "Invitations and check-in for 20 players in 10 duos." · "A minute-by-minute run of show the whole crew works from." · "Talkback to stage, cameras and stream, so a change reaches everyone at once." · close "We plan and run events from the first invite to the last clip."

- [ ] Step 1: Extend the check: click desk button "Marketing" → `#brief-marketing` visible, `html.cc-open`, focused element inside the panel; Esc → hidden, focus back on the button; "Next desk" cycles; `#logistics` on load opens logistics; `#nope` opens nothing; `?nogl` button opens the brief; 360x780 nav still fits; no page errors.
- [ ] Step 2: Run: fails.
- [ ] Step 3: Implement.
- [ ] Step 4: Run: passes; screenshots PC/light/phone with each brief open.
- [ ] Step 5: Commit (save point).

### Task 4: Verify and hand over
- [ ] Regression: existing harnesses (scan bad 0, cccheck p360/nogl/reduced, frame cost on `&q=light` within noise of a70924f).
- [ ] Build, republish the review artifact (slug 065d0ac7-221a-40ff-9cee-ddd1e3dd9467, mode replace), update `claude/DESIGN-command-center.md`.
- [ ] Report to owner with screenshots; ask before any production deploy.
