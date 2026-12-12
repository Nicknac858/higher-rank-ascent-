# Organic pass, step 1: buttons, trophy, lightning

Approved by the owner 2026-12-12 14:31 PT ("approved !! go!"), after the proposal (project doc
DESIGN-organic-pass.md) and the button choice at 13:29 ("C but lets add a Glass over lay on mouse over").

## Intent
The site reads as computer-made because every edge is razor sharp, light is flat and even, and
surfaces are too clean. Step 1 fixes the three things visitors notice most. Goal: "very real and
organic", "mind blown". Anti-goals: losing what the owner likes (trophy rotation, colours, diamond
glints; the lightning's energy; the approved walkout intro), slowing the work PC (Intel graphics,
light profile) or newer phones.

## 1. Buttons: light seam + glass on hover (all pages)
- At rest: words on a line of light (blue -> violet -> magenta, fading at both ends), like the
  stage's LED lip. No box, no pill.
- Hover (pointer devices): a pane of frosted glass rises out of the line (~0.2 s, grows upward),
  blurs the arena behind, catches the line's glow on its bottom edge; one highlight sweeps across its
  top edge; the line arcs up slightly and brightens.
- Press: pane pushes in 1 px, light flares.
- Glass corners: soft squircle (CSS corner-shape where supported, plain rounded elsewhere); never
  full pill ends.
- Main actions (.btn.primary, .btn.hot) keep a faint pane at rest.
- Top menu: no bar. One glass pane glides to the item under the pointer; the section you are in
  keeps a lit line; Tournament keeps its live dot and a colour-cycling line.
- Phones: pane shows while the finger is down. Keyboard: pane with the focus ring. Reduced motion:
  pane appears without the rise, no sweep, no colour cycling. Light profile: no live blur (tint only).
- Out of scope: the walkout intro button and Skip intro (approved), the "Enter the arena" ticket tab,
  the team grid cards.
- Covers: main site nav + hero + contact, tournament nav/gate/deck/back buttons/skip, Command Center
  nav/desk buttons/brief actions, the 404 page (CSS-only version).

## 2. Trophy (src/tournament/trophy.js)
- Keep: rotation and speeds, rise/ignite/surge choreography, pulse shockwave, name collar and its
  face-the-camera turn, overall silhouette and size, palette.
- Crystal: more facets (a cut gem); single-pass shader that fakes looking inside the stone: refract
  into the gem, bounce off quantised back facets, exit per colour channel with slightly different
  bend (dispersion = coloured fire at facet edges), sample a procedural arena-light environment;
  colour through the depth: near-black violet core -> ultraviolet -> magenta -> pale lilac tip;
  a slow soft rising light instead of stripes. No transmission render pass.
- Chevron collars: same chevron path but smooth (rounded corners and peaks), swept rounded profile,
  polished silver (physical material, low roughness, thin-film sheen), a thin light line set along
  the outer face instead of glowing slabs.
- Plinth: one turned profile with fillets and a coved neck, black lacquer with a metal band, light
  rings set in grooves where the old seams were.
- The accent fill light moves inside the crystal so its colour falls on the collars and plinth.

## 3. Lightning (src/tournament/sparks.js)
- Keep: where arcs strike (beside monitors, chairs, desks), sparks that fall and bounce, the few
  moving lights, comfort rules (no strobing, nothing with reduced motion), budgets for lite.
- Shape: fractal midpoint displacement (big kinks + fine crackle) instead of a uniform random walk.
- 1-3 branches forking from the main channel, thinner, shorter, fading sooner.
- Width tapers from source to tip; colour runs white-violet core -> magenta -> blue at the tips.
- Each strike re-strikes 2-4 times in ~0.2 s with a new shape each time, then a faint afterglow.
- Light pulses follow the flicker. Some arcs crawl along a desk edge.

## Checks
Page sweeps at PC/laptop/phone sizes (no script errors, no black frames), Command Center desk checks,
copy check, close-up renders of trophy and lightning, frame cost light/full vs. the live build.
Preview link first; production only on the owner's OK.
