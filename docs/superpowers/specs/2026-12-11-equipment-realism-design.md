# Equipment realism upgrade (design, written while the owner is away — 2026-12-11 evening)

## Request (owner, 2026-12-11 18:17, leaving for the night)
"I would like all equipment to look a little more real and sharp, all looks a little too generic or animated. Not just in
command center but the chairs and monitors on the stage, let's upgrade everything to look really good, use inspirations of
real gamer chairs, gamer monitors and keyboards and mouse, make them different per team if necessary. I love everything else
but let's do some small quality improvements. Save progress along the way. Keep working and I will look at what you did in
the morning."

Reading taken (owner unavailable to ask): upgrade the hardware models and their materials on all three pages; keep layouts,
lighting, colours of the stage glow, copy and interactions as they are; per-team variety on the tournament stage through
the hardware's own colours. Nothing goes to production until he OKs it; he reviews in the review links.

## Goals
- Gaming chairs that read as real racing-style chairs: two-tone bucket seat and backrest with shoulder wings and harness
  slots, side bolsters, contrast stitching, neck and lumbar pillows, 4D armrests, gas lift with sleeve, 5-star base with
  dual-wheel casters.
- Gaming monitors: thin three-side bezels with a chin, angular back housing with vents, an RGB ring on the back,
  height-adjustable column on a V-shaped base.
- Keyboards with real keycaps (TKL layout) over a lit plate, so the backlight shows between the keys; an ergonomic mouse
  with a scroll wheel and a rear light; a stitched desk mat.
- Tournament duo desks: thinner top, steel leg frames instead of solid side boxes; keep the front plate and strip.
- Per team (tournament): each station's RGB (stitching, monitor ring, keyboard underglow, mouse light) and chair panels in
  that team's colour; keycap colour varies. Stage strips/slots/plates keep the site accent.
- Command Center: keycap keyboards, ergonomic mice, thinner-bezel desk monitors on real stands.

## Non-goals
- New layouts, lighting changes, new animations, copy changes, people.
- Linking the Command Center from the main site; production deploys.

## Constraints
- Performance standard: work PC (Intel graphics, light profile) and gaming PCs; good newer phones. Phones get lower detail.
  No new lights or render passes. Measure frame cost before/after on each page.
- Clamp pow() inputs in any shader; check for NaN/black frames.
- Station power-up/hover animation keeps working (screens, piping glow, keyboard backlight).
- Save points: commit + push after each page; review links updated.

## Approach
Shared builders in arena/src/gear/esports.js return geometry lists per material (same pattern as the existing chair() and
deskSet()), so the main site's merged team desks, the tournament's instanced duo stations and the booth can all use them.
Smooth shapes come from extruded outlines with bevels, bent for the bucket shape; small parts are low-poly. Procedural
leather-grain normal map for the chair leather.

## Left to the builder
Exact shapes, team palette, detail levels, material values.
