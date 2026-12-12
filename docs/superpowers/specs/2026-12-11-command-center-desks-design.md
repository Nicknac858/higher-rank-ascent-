# Command Center desks: click a workstation, get the brief (design, approved 2026-12-11)

## Intent
The Command Center looks alive but there is nothing to do in it. Owner (2026-12-11): "we need something to do in the command center not just look around. Click on work stations? Zoom in and give brief on marketing, logistics, live content." He approved the proposal below with "go for it, let's see what you got."

The whole site is a showcase of ability and attention to detail; Higher Rank keeps some mystery; Tournament stays the top focus. The briefs show what Higher Rank can do through the way it runs this tournament, then point to the client in one line.

## Goals
- Three clickable workstations, each with a camera move in and a short brief:
  - Live content: the video desk (left wing: switcher, camera control, shading/router monitors).
  - Marketing: the streaming desk (right wing: stream monitor, clean feed, broadcast mic, stream deck).
  - Logistics: the producer's desk (tier: run of show, programme/preview, laptop, talkback).
- Obvious what can be clicked: on PC a marker and label at each desk, and the desk glows under the pointer; on every size a row of three desk buttons under the heading (also the keyboard and no-3D way in).
- Brief panel: title, one lead line, three short lines, a closing line that turns to the client ("We ... for brands and events too"), "Discuss your project" (to the contact section on the main site), "Next desk", "Back to the booth". Esc, Back, or a click on the room outside the panel returns to the full view.
- No slowdown: camera moves and HTML panels only; the screens and feeds keep running as now.

## Non-goals (this step)
- The clean marketing/strategy site and the portal into it (separate project, later).
- New 3D equipment (data wall, phone rack, sound board) and sound.
- Linking the Command Center from the main site (owner OK needed).

## Anti-goals
- A services page stuck inside the room (long text, cards, sales copy).
- Anything that lowers the frame rate or makes screen text blurry.
- Invented clients, results, numbers or testimonials.

## Constraints
- Performance standard: work PC (Intel built-in graphics, 'light' profile) and gaming PCs; good newer phones. No extra 3D render passes, lights or feeds.
- Shaders: clamp pow() inputs (NaN + bloom = black frame).
- No backdrop-filter over the live canvas on the light profile.
- Reduced motion: no camera glide (cut instead), no pulsing.
- Copy facts only from what is already public on the site: Zero Build duos, invite only, 10 teams of 2, 20 invitations, date/prize/rules to be announced, Higher Rank produces and sponsors, from 2027.
- Work on branch `claude/arena-desks` (from live a70924f): only Command Center files change. Review in the owner's Claude review link; production only on OK.

## Approaches considered
1. HTML panels over the live 3D, camera glides to each desk (CHOSEN): cheap, text stays sharp, works without WebGL.
2. Briefs drawn on the booth's own 3D monitors (diegetic): immersive, but small text on 3D screens is hard to read on phones and work-PC resolution, and long copy doesn't fit.
3. Separate pages per desk: simplest, but loses the "inside the booth" feeling and reloads the heavy scene.

## Design (decided in the conversation)
- Desk to subject mapping as above (proposed by Claude, approved).
- Story: how Higher Rank runs this tournament, with one closing line pointing at the visitor's own brand or event (proposed by Claude, approved with "go for it"; owner did not choose an audience explicitly).
- Phones: desk buttons along the bottom; the brief comes up from the bottom; the camera frames the desk above it.

## Left to the builder
- Exact camera poses and timing (about 1.3 s glide, slight crane lift), marker style, glow look, panel styling within the site's system, deep links (#live-content, #marketing, #logistics), exact copy within the constraints.
