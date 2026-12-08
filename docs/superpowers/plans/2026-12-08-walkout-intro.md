# Walkout Intro Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A pre-rendered ~6.5 s title-fight walkout video (PC landscape + phone portrait) that ends on the live site's opening frame and hands over without a visible seam.

**Architecture:** The walkout is rendered offline from the real arena: `src/walkout.js` holds the tunnel geometry, the walk camera path and the light-cue timeline; `main.js` exposes a `?test` hook `__hr.walkAt(t)` that draws one frame of it; `tools/render_walkout.py` steps that hook in headless Chrome, screenshots each frame, and ffmpeg encodes MP4. A later task plays the video on the page over the loading arena and crossfades to the live canvas.

**Tech Stack:** Three.js 0.187 + postprocessing (existing), Playwright + headless Chrome (SwiftShader), ffmpeg.

**Spec:** Project doc `claude/DESIGN-walkout-intro.md` (approved 2026-12-08).

## Global Constraints
- Branch `claude/arena-walkout` from 73bd97e; the public build stays untouched until the owner OKs.
- Video ends exactly on `placeCamera(camera, 0, ...)` (desktop keys for landscape, mobile keys for portrait).
- No rapid full-screen flashing (no more than 3 full-frame flashes per second).
- Arena changes (tunnel, wider aisle, barrier gap) must not appear in the desktop hero frame.
- Save point (commit + SAVEPOINT-walkout.md) after each task.

## Review Focus
- Phone portrait framing: the tunnel mouth IS visible in the mobile hero frame, so it must look intentional.
- Last video frame vs live first frame: camera identical; lights at full power in both.
- Sound blocked until a tap: the "Walk out" button starts video with sound.
- Reduced motion: no walkout video, short fade.
- Slow connection: arena and site still usable if the video hasn't loaded (Skip always works).

---

### Task 1: Walkout scene and 2 s test render
**Files:** Create `arena/src/walkout.js`, `arena/tools/render_walkout.py`. Modify `arena/src/arena.js` (aisle gap, barrier gap, beam lock-on), `arena/src/main.js` (test hook, `q=film`), `arena/src/quality.js` (film tier), `arena/src/style.css` (`.render` hides DOM).
**Interfaces (produces):** `buildTunnel(M): THREE.Group`; `walkCamera(camera, t, {mobile}): number` (focus distance); `walkPower(t): power`; `WALK_END: number`; `window.__hr.walkAt({t, mobile})`.
- [ ] Build; render frames t=0..2 s at 30 fps for desktop and phone; encode; look at frames 0, 15, 30, 59.
- [ ] Commit; send test clip to owner.

### Task 2: Full walkout render (after owner OKs the test)
- [ ] Extend cue timeline to the crane-up and halo ignition; verify last frame equals hero render (pixel diff of camera-only render < small threshold).
- [ ] Placeholder crowd/bass audio mixed with ffmpeg; encode MP4 (H.264, ~4-6 MB each).

### Task 3: Play it on the page
- [ ] Opening poster frame + "Walk out" + Skip; video over the loading arena; crossfade to live; title lands; session skip; reduced-motion fade; fallback if video fails.
- [ ] Walkthrough on desktop 1600x900 and phone 390x844; redeploy review link.
