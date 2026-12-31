"""Checks for the Command Center desks (click a workstation, get the brief).
Usage: python3 -I tools/check_desks.py <dist> <phase: 1|2|3>   (each phase includes the ones before)
Runs the built page in headless Chrome (SwiftShader) in ?test mode; prints PASS/FAIL per check."""
import sys, time, subprocess, socket, json
from playwright.sync_api import sync_playwright

dist, phase = sys.argv[1], int(sys.argv[2])
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
BASE = f'http://127.0.0.1:{port}/command.html'
results = []


def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail else ''), flush=True)


def page(b, w, h, query='?test&msaa=0&dpr=0.35', mobile=False, reduced=False):
    ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mobile, has_touch=mobile, reduced_motion='reduce' if reduced else 'no-preference')
    ctx.set_default_timeout(240000)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.on('console', lambda c: c.type == 'error' and errs.append(c.text[:200]))
    pg.goto(BASE + query, wait_until='load')
    pg.wait_for_function("window.__hrReady === true || document.documentElement.classList.contains('no-gl')")
    return ctx, pg, errs


try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                              args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'])
        ctx, pg, errs = page(b, 1366, 768)
        # ---------- phase 1: the desks in 3D ----------
        n = pg.evaluate('window.__hr.desks ? window.__hr.desks.desks.length : -1')
        check('three desks built', n == 3, n)
        if n == 3:
            for key in ['live-content', 'marketing', 'logistics']:
                p_ = pg.evaluate(f"__hr.project('{key}')")
                hit = pg.evaluate(f'__hr.hitAt({p_[0]}, {p_[1]})')
                check(f'ray through the {key} anchor hits {key}', hit == key, f'ndc {p_} -> {hit}')
            hit = pg.evaluate('__hr.hitAt(0, 0.45)')
            check('ray through the centre glass hits no desk', hit is None, hit)
            for key in ['live-content', 'marketing', 'logistics']:
                pg.evaluate(f"__hr.hover('{key}'); __hr.renderAt({{ t: 8, frames: 30 }})")
                g = pg.evaluate(f"__hr.desks.glow('{key}')")
                sc = pg.evaluate('__hr.scan()')
                check(f'{key} glows on hover, no bad pixels', g > 0.9 and sc['bad'] == 0, f"glow {g:.2f}, bad {sc['bad']}")
            pg.evaluate("__hr.hover(null); __hr.renderAt({ t: 8, frames: 60 })")
            g = max(pg.evaluate(f"__hr.desks.glow('{k}')") for k in ['live-content', 'marketing', 'logistics'])
            check('glow fades when the pointer leaves', g < 0.05, f'{g:.3f}')
        check('no page errors (phase 1)', not errs, errs)
        # ---------- phase 2: the camera glides to a desk and back ----------
        if phase >= 2:
            dist = "((a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))"
            has = pg.evaluate('typeof __hr.open === "function" && typeof __hr.cameraState === "function"')
            check('camera hooks exist', has)
            if has:
                for key in ['live-content', 'marketing', 'logistics']:
                    pg.evaluate(f"__hr.open('{key}', {{ instant: true }}); __hr.renderAt({{ t: 20, frames: 3 }})")
                    st = pg.evaluate('__hr.cameraState()')
                    d = pg.evaluate(f"{dist}(__hr.cameraState().eye, __hr.cameraState().target)")
                    sc = pg.evaluate('__hr.scan()')
                    check(f'open {key} puts the camera at its pose, no bad pixels', st['open'] == key and d < 0.12 and sc['bad'] == 0, f"open {st['open']} d {d:.3f} bad {sc['bad']}")
                pg.evaluate("__hr.close({ instant: true }); __hr.renderAt({ t: 30, frames: 3 })")
                # glide, then change your mind a third of a second in
                pg.evaluate("__hr.open('live-content'); __hr.renderAt({ t: 30.05, frames: 1 }); __hr.renderAt({ t: 30.33, frames: 1 })")
                mid = pg.evaluate('__hr.cameraState()')
                check('a glide is under way after 0.3 s', 0.05 < mid['k'] < 0.6, f"k {mid['k']:.2f}")
                before = pg.evaluate('__hr.cameraState().eye')
                pg.evaluate("__hr.open('marketing'); __hr.renderAt({ t: 30.35, frames: 1 })")
                after = pg.evaluate('__hr.cameraState().eye')
                jump = pg.evaluate(f'{dist}({json.dumps(before)}, {json.dumps(after)})')
                check('changing desk mid-glide does not jump', jump < 0.08, f'{jump:.3f} m in one frame')
                pg.evaluate("__hr.renderAt({ t: 32.5, frames: 1 })")
                st = pg.evaluate('__hr.cameraState()')
                d = pg.evaluate(f"{dist}(__hr.cameraState().eye, __hr.cameraState().target)")
                check('the glide ends at the new desk', st['open'] == 'marketing' and st['k'] >= 1 and d < 0.12, f"open {st['open']} k {st['k']} d {d:.3f}")
                ev = pg.evaluate("window.__lastDesk = 'none'; addEventListener('cc-desk', (e) => { window.__lastDesk = e.detail.key; }); __hr.close(); __hr.renderAt({ t: 33, frames: 1 }); __hr.renderAt({ t: 35.2, frames: 1 }); window.__lastDesk")
                st = pg.evaluate('__hr.cameraState()')
                d = pg.evaluate(f"{dist}(__hr.cameraState().eye, __hr.cameraState().target)")
                check('close glides back to the overview and tells the page', st['open'] is None and d < 0.25 and ev is None, f"open {st['open']} d {d:.3f} event {ev}")
                pg.evaluate("dispatchEvent(new CustomEvent('cc-desk-request', { detail: { key: 'logistics', instant: true } })); __hr.renderAt({ t: 36, frames: 2 })")
                check('the page can ask for a desk', pg.evaluate('__hr.cameraState().open') == 'logistics')
                pg.evaluate("__hr.close({ instant: true }); __hr.renderAt({ t: 37, frames: 2 })")
            # the glide itself: even speed, no sudden turns (sampled frame by frame at 60 fps)
            if has:
                for key in ['live-content', 'logistics']:
                    pg.evaluate(f"__hr.close({{ instant: true }}); __hr.renderAt({{ t: 50, frames: 1 }}); __hr.open('{key}')")
                    samples = pg.evaluate('''(() => { const out = []; const keep = __hr.composer.render, noR = window.__noRefl; __hr.composer.render = () => {}; window.__noRefl = true; const fu = __hr.feeds.update; __hr.feeds.update = (t, o) => fu(t, { ...o, budget: 0 }); for (let i = 0; i <= 120; i++) { __hr.renderAt({ t: 51 + i / 60, frames: 1 }); const s = __hr.cameraState(); out.push([s.eye, s.quat, s.k]); } __hr.composer.render = keep; window.__noRefl = noR; __hr.feeds.update = fu; return out; })()''')
                    import math
                    steps, turns = [], []
                    for a, b_ in zip(samples, samples[1:]):
                        steps.append(math.dist(a[0], b_[0]))
                        dot = abs(sum(x * y for x, y in zip(a[1], b_[1])))
                        turns.append(math.degrees(2 * math.acos(min(1.0, dot))))
                    jerk = max(abs(t2 - t1) for t1, t2 in zip(turns, turns[1:]))
                    check(f'glide to {key}: camera moves at most 6.5 cm a frame', max(steps) <= 0.065, f'{max(steps):.3f} m')
                    check(f'glide to {key}: turns at most 1.6 degrees a frame, smoothly', max(turns) <= 1.6 and jerk <= 0.15, f'max {max(turns):.2f} deg, change {jerk:.3f}')
                    ys = [smp[0][1] for smp in samples if smp[2] < 1]  # during the glide (after it, the slow breath takes over)
                    rises = sum(1 for a, b_ in zip(ys, ys[1:]) if b_ > a + 1e-5)
                    falls = sum(1 for a, b_ in zip(ys, ys[1:]) if b_ < a - 1e-5)
                    check(f'glide to {key}: height changes one way only (no bob)', rises == 0 or falls == 0, f'{rises} frames up, {falls} down')
                pg.evaluate("__hr.close({ instant: true }); __hr.renderAt({ t: 60, frames: 1 })")
                # at a desk the view holds still while you move the mouse to read or click the brief
                pg.evaluate("__hr.pointer(0.5, -0.6); __hr.open('logistics', { instant: true }); __hr.renderAt({ t: 61, frames: 1 })")
                a = pg.evaluate('__hr.cameraState()')
                pg.evaluate("__hr.pointer(-0.85, 0.3); __hr.renderAt({ t: 61.0, frames: 1 })")
                b2 = pg.evaluate('__hr.cameraState()')
                import math
                turn = math.degrees(2 * math.acos(min(1.0, abs(sum(x * y for x, y in zip(a['quat'], b2['quat']))))))
                move = math.dist(a['eye'], b2['eye'])
                check('at a desk, moving the mouse does not move the camera', turn < 0.05 and move < 0.001, f'{turn:.3f} deg, {move * 1000:.1f} mm')
                pg.evaluate("__hr.pointer(0, 0); __hr.close({ instant: true }); __hr.renderAt({ t: 62, frames: 1 })")
        check('no page errors (phase 2)', not errs, errs)
        ctx.close()
        if phase >= 2:
            # reduced motion: no glide, the camera cuts
            ctx, pg, errs = page(b, 1366, 768, reduced=True)
            pg.evaluate("__hr.open('marketing'); __hr.renderAt({ t: 9, frames: 1 })")
            k = pg.evaluate('__hr.cameraState().k')
            check('reduced motion cuts straight to the desk', k >= 1, k)
            ctx.close()
            # a phone: the desk sits in the top half, above the brief
            ctx, pg, errs = page(b, 390, 844, mobile=True)
            for key in ['live-content', 'marketing', 'logistics']:
                pg.evaluate(f"__hr.open('{key}', {{ instant: true }}); __hr.renderAt({{ t: 12, frames: 3 }})")
                y = pg.evaluate(f"__hr.project('{key}')[1]")
                x = pg.evaluate(f"__hr.project('{key}')[0]")
                check(f'phone: {key} sits in the top half of the frame', y > -0.1 and abs(x) < 0.9, f'ndc x {x:.2f} y {y:.2f}')
            check('no page errors (phone)', not errs, errs)
            ctx.close()
        # ---------- phase 3: the briefs on the page ----------
        if phase >= 3:
            VIS = "(sel) => { const el = document.querySelector(sel); if (!el || el.hidden) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; }"
            ctx, pg, errs = page(b, 1366, 768)
            n = pg.evaluate("document.querySelectorAll('.cc-desks button[data-desk]').length")
            check('three desk buttons under the heading', n == 3, n)
            pg.evaluate("__hr.renderAt({ t: 8, frames: 1 })")
            # v2: look-around and walking the room with the wheel / keys
            import math
            def yaw_of(q):
                x, y, z, w = q
                return math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x))
            pg.evaluate("__hr.pointer(0, 0); __hr.renderAt({ t: 7.0, frames: 2 })")
            y0 = yaw_of(pg.evaluate("__hr.cameraState().quat"))
            pg.evaluate("__hr.pointer(1, 0); __hr.renderAt({ t: 7.0, frames: 2 })")
            y1 = yaw_of(pg.evaluate("__hr.cameraState().quat"))
            pg.evaluate("__hr.pointer(0, 0); __hr.renderAt({ t: 7.0, frames: 2 })")
            check('v2: the view turns with the pointer (10 to 18 degrees at the edge)', 10 < abs(math.degrees(y1 - y0)) < 18, round(math.degrees(y1 - y0), 2))
            seen = []
            for dy in (120, 120, 120, 120, -120, -120, -120, -120):
                pg.mouse.move(800, 450); pg.mouse.wheel(0, dy); pg.wait_for_timeout(1050)
                seen.append(pg.evaluate("__hr.cameraState().open"))
            check('v2: the wheel walks overview -> three desks and back, stopping at both ends', seen == ['live-content', 'marketing', 'logistics', 'logistics', 'marketing', 'live-content', None, None], seen)
            # one long flick (inertia: many events over ~1.6 s, ending with a few backwards) = exactly one stop
            for i in range(40):
                pg.mouse.wheel(0, 60 if i < 34 else -8); pg.wait_for_timeout(40)
            pg.wait_for_timeout(1100)
            flick = pg.evaluate("__hr.cameraState().open")
            check('v2: one long flick of the wheel moves exactly one stop and stays there', flick == 'live-content', flick)
            pg.wait_for_timeout(300); pg.mouse.wheel(0, -120); pg.wait_for_timeout(1050)
            check('v2: the next separate scroll goes back', pg.evaluate("__hr.cameraState().open") is None)
            pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(1050)
            k1 = pg.evaluate("__hr.cameraState().open")
            pg.keyboard.press('ArrowUp'); pg.wait_for_timeout(1050)
            k2 = pg.evaluate("__hr.cameraState().open")
            check('v2: arrow keys walk the room too', k1 == 'live-content' and k2 is None, [k1, k2])
            check('v2: the hint goes away after the first step', pg.evaluate("document.documentElement.classList.contains('cc-toured')"))
            pg.mouse.move(1200, 130)
            pg.evaluate("__hr.open('logistics', { instant: true }); __hr.close({ instant: true }); __hr.hover(null); __hr.pointer(0, 0); __hr.renderAt({ t: 7.9, frames: 2 })")
            ON = "[...document.querySelectorAll('.cc-markers .cc-marker')].filter((m) => m.classList.contains('is-on')).map((m) => m.dataset.desk)"
            mk = pg.evaluate(ON)
            check('v2: no desk labels in the room at rest', mk == [], mk)
            pg.evaluate("__hr.hover('marketing'); __hr.renderAt({ t: 8.1, frames: 1 })")
            mk = pg.evaluate(ON)
            check('v2: pointing at a desk shows only its label', mk == ['marketing'], mk)
            pg.evaluate("__hr.hover(null); __hr.renderAt({ t: 8.2, frames: 1 })")
            check('v2: no preview tag, no services pitch, one heading', pg.evaluate("!document.querySelector('.cc-preview') && !document.querySelector('.cc-turn') && !/discuss your project/i.test(document.body.innerText) && document.querySelectorAll('h1').length === 1"))
            words = pg.evaluate("[...document.querySelectorAll('.cc-brief')].map((b) => b.innerText.trim().split(/\\s+/).length)")
            check('v2: each brief is short (75 words or fewer; the sponsors brief also lists the five slots)', len(words) == 3 and max(words) <= 75, words)
            slots = pg.evaluate("[...document.querySelectorAll('#brief-marketing .cc-slots li')].map((l) => l.innerText.replace(/\\s+/g, ' ').trim())")
            check('v2: sponsors brief lists five slots, Higher Rank presenting, no invented names', len(slots) == 5 and 'Higher Rank' in slots[0] and all(('announced' in x.lower() or 'open' in x.lower()) for x in slots[1:]), slots)
            if n == 3:
                pg.click(".cc-desks button[data-desk='marketing']"); pg.evaluate("__hr.renderAt({ t: 9, frames: 1 })")
                st = pg.evaluate(f"({{ vis: ({VIS})('#brief-marketing'), open: document.documentElement.classList.contains('cc-open'), focus: !!document.activeElement.closest('#brief-marketing'), cam: __hr.cameraState().open }})")
                check('the Marketing button opens its brief, moves focus there, moves the camera', st['vis'] and st['open'] and st['focus'] and st['cam'] == 'marketing', st)
                r = pg.evaluate("document.querySelector('#brief-marketing').getBoundingClientRect().toJSON()")
                check('marketing brief sits on the left (its desk is on the right)', r['right'] < 1366 / 2 + 40, r)
                mk = pg.evaluate("[...document.querySelectorAll('.cc-markers .cc-marker')].filter((m) => !m.hidden && getComputedStyle(m).opacity !== '0').length")
                check('markers step aside while a brief is open', mk == 0, mk)
                pg.keyboard.press('Escape'); pg.evaluate("__hr.renderAt({ t: 10, frames: 1 })")
                st = pg.evaluate(f"({{ vis: ({VIS})('#brief-marketing'), open: document.documentElement.classList.contains('cc-open'), focus: document.activeElement.dataset.desk || null, cam: __hr.cameraState().open }})")
                check('Esc closes it and gives focus back to the button', not st['vis'] and not st['open'] and st['focus'] == 'marketing' and st['cam'] is None, st)
                pg.click(".cc-desks button[data-desk='live-content']"); pg.evaluate("__hr.renderAt({ t: 11, frames: 1 })")
                r = pg.evaluate("document.querySelector('#brief-live-content').getBoundingClientRect().toJSON()")
                check('live content brief sits on the right (its desk is on the left)', r['left'] > 1366 / 2 - 40, r)
                pg.click('#brief-live-content .cc-next'); pg.evaluate("__hr.renderAt({ t: 12, frames: 1 })")
                st = pg.evaluate(f"({{ a: ({VIS})('#brief-live-content'), b: ({VIS})('#brief-marketing'), cam: __hr.cameraState().open }})")
                check('Next desk steps to Marketing', not st['a'] and st['b'] and st['cam'] == 'marketing', st)
                pg.click('#brief-marketing .cc-back'); pg.evaluate("__hr.renderAt({ t: 13, frames: 1 })")
                st = pg.evaluate("({ open: document.documentElement.classList.contains('cc-open'), cam: __hr.cameraState().open })")
                check('Back to the booth closes it', not st['open'] and st['cam'] is None, st)
                pg.evaluate("__hr.open('logistics', { instant: true }); __hr.renderAt({ t: 14, frames: 1 })")
                check('a desk clicked in the room opens its brief too', pg.evaluate(f"({VIS})('#brief-logistics')"))
                cta = pg.evaluate("[...document.querySelectorAll('.cc-brief a.btn')].map((a) => a.getAttribute('href'))")
                check('v2: brief links stay on this site (sponsors to contact, run of show to the teams)', cta == ['./index.html#contact', './tournament.html#enter'], cta)
                txt = pg.evaluate("document.querySelector('#brief-logistics').innerText")
                check('logistics copy is in place', '20 players in 10 teams' in txt, txt[:120])
                bf = pg.evaluate("getComputedStyle(document.querySelector('#brief-logistics')).backdropFilter")
                check('the brief panel has no live blur behind it (it costs frames while the camera moves)', bf in ('none', ''), bf)
            check('no page errors (phase 3, desktop)', not errs, errs)
            ctx.close()
            for h, want in [('#logistics', 'logistics'), ('#nope', None)]:
                ctx, pg, errs = page(b, 1366, 768, query='?test&msaa=0&dpr=0.35' + h)
                pg.wait_for_timeout(400); pg.evaluate("__hr.renderAt({ t: 8, frames: 1 })")
                st = pg.evaluate("({ cam: __hr.cameraState().open, vis: [...document.querySelectorAll('.cc-brief')].filter((e) => !e.hidden).map((e) => e.id) })")
                ok = st['cam'] == want and (st['vis'] == ([f'brief-{want}'] if want else []))
                check(f'deep link {h} opens {want}', ok, st)
                ctx.close()
            ctx, pg, errs = page(b, 1366, 768, query='?nogl')
            pg.click(".cc-desks button[data-desk='marketing']")
            check('without WebGL the buttons still open the briefs', pg.evaluate(f"({VIS})('#brief-marketing')"))
            check('no page errors (no WebGL)', not errs, errs)
            ctx.close()
            ctx, pg, errs = page(b, 360, 780, mobile=True)
            nav = pg.evaluate("[...document.querySelectorAll('header .brand, header .menu > a')].filter((a) => a.offsetParent).map((a) => { const r = a.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; })")
            check('small phone: top bar still fits', all(0 <= l and r <= 360 for l, r in nav), nav)
            btn = pg.evaluate("[...document.querySelectorAll('.cc-desks button')].map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.top), Math.round(r.bottom), Math.round(r.height)]; })")
            check('small phone: desk buttons on screen and finger-sized', len(btn) == 3 and all(0 <= b_[0] and b_[1] <= 360 and b_[3] <= 780 and b_[4] >= 40 for b_ in btn), btn)
            pg.tap(".cc-desks button[data-desk='live-content']"); pg.evaluate("__hr.renderAt({ t: 9, frames: 1 })")
            r = pg.evaluate("document.querySelector('#brief-live-content').getBoundingClientRect().toJSON()")
            check('small phone: the brief comes up from the bottom', r['bottom'] >= 780 - 2 and r['top'] > 780 * 0.35, r)
            pg.set_viewport_size({'width': 1366, 'height': 768}); pg.wait_for_timeout(400); pg.evaluate("__hr.renderAt({ t: 10, frames: 1 })")
            r = pg.evaluate("document.querySelector('#brief-live-content').getBoundingClientRect().toJSON()")
            check('turned to landscape with a brief open: it becomes a side panel', r['left'] > 1366 / 2 - 40 and r['bottom'] < 768 - 10, r)
            check('no page errors (phone)', not errs, errs)
            ctx.close()
        b.close()
finally:
    srv.terminate()
print(f"{sum(results)}/{len(results)} passed")
sys.exit(0 if results and all(results) else 1)
