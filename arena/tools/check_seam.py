"""Checks for the light-seam buttons (words on a line of light, glass rising on hover).
Usage: python3 -I tools/check_seam.py <dist>
Home and Command Center run in their no-WebGL fallback (fast); the tournament runs in ?test mode so the gate is shown."""
import sys, time, subprocess, socket
from playwright.sync_api import sync_playwright

dist = sys.argv[1]
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
ROOT = f'http://127.0.0.1:{port}/'
results = []


def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail else ''), flush=True)


def open_page(b, path, w, h, mobile=False, reduced=False, ready=False):
    ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mobile, has_touch=mobile,
                        reduced_motion='reduce' if reduced else 'no-preference')
    ctx.set_default_timeout(240000)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.on('console', lambda c: c.type == 'error' and errs.append(c.text[:200]))
    pg.goto(ROOT + path, wait_until='load')
    if ready:
        pg.wait_for_function("window.__hrReady === true || document.documentElement.classList.contains('no-gl')")
    pg.wait_for_timeout(700)
    return ctx, pg, errs


VISIBLE = "[...document.querySelectorAll(SEL)].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== 'hidden')"
DECOR = """(sel) => { const SEL = sel; const els = %s;
  return { n: els.length, bad: els.filter((e) => !e.querySelector(':scope > .seam-glass') || !e.querySelector(':scope > svg.seam-line path.arc')).map((e) => e.textContent.trim().slice(0, 30)) }; }""" % VISIBLE
GLASS = "(sel) => { const e = document.querySelector(sel); const g = e && e.querySelector(':scope > .seam-glass'); if (!g) return null; const cs = getComputedStyle(g); const arc = e.querySelector('svg.seam-line path.arc'); return { op: +cs.opacity, tf: cs.transform, r: parseFloat(cs.borderTopLeftRadius), arc: arc ? +getComputedStyle(arc).opacity : -1 }; }"


def hover_glass(pg, sel):
    pg.hover(sel, force=True)
    pg.wait_for_timeout(450)
    return pg.evaluate(GLASS, sel)


try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                              args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'])
        # ---------- home, PC ----------
        ctx, pg, errs = open_page(b, 'index.html?nowalk', 1920, 1080)
        d = pg.evaluate(DECOR, '.btn, .menu a')
        check('home: every visible button and menu link has glass + line', d['n'] >= 5 and not d['bad'], d)
        g = pg.evaluate(GLASS, '.hero .btn.ghost')
        check('home: secondary button has no glass at rest', g and g['op'] < 0.05, g)
        g = pg.evaluate(GLASS, '.hero .btn.hot')
        check('home: main action keeps a faint pane at rest', g and g['op'] >= 0.25, g)
        check('home: glass corners are not pill ends', g and g['r'] < 40, g)
        g = hover_glass(pg, '.hero .btn.ghost')
        check('home: hover raises the glass and arcs the line', g and g['op'] > 0.9 and g['arc'] > 0.9 and g['tf'] in ('none', 'matrix(1, 0, 0, 1, 0, 0)'), g)
        links = pg.evaluate("[...document.querySelectorAll('.menu a')].filter((e) => e.offsetParent).length")
        ok = True; det = []
        for i in range(min(links, 2)):
            pg.hover(f'.menu a >> nth={i}', force=True)
            pg.wait_for_timeout(600)
            m = pg.evaluate(f"(() => {{ const a = [...document.querySelectorAll('.menu a')].filter((e) => e.offsetParent)[{i}]; const p = document.querySelector('.menu-pill'); if (!p) return null; const ra = a.getBoundingClientRect(), rp = p.getBoundingClientRect(); return {{ dl: Math.abs(ra.left - rp.left), dw: Math.abs(ra.width - rp.width), op: +getComputedStyle(p, '::before').opacity }}; }})()")
            det.append(m)
            ok = ok and m and m['dl'] < 2 and m['dw'] < 2 and m['op'] > 0.9
        check('home: one glass pane glides to each menu item under the pointer', ok, det)
        pg.mouse.move(960, 700); pg.wait_for_timeout(600)
        op = pg.evaluate("+getComputedStyle(document.querySelector('.menu-pill'), '::before').opacity")
        check('home: the menu pane leaves with the pointer', op < 0.05, op)
        check('home: no page errors', not errs, errs)
        ctx.close()
        # ---------- home, phone ----------
        ctx, pg, errs = open_page(b, 'index.html?nowalk', 390, 844, mobile=True)
        d = pg.evaluate(DECOR, '.btn, .menu a')
        check('phone: buttons decorated', d['n'] >= 3 and not d['bad'], d)
        ov = pg.evaluate('document.documentElement.scrollWidth - innerWidth')
        check('phone: nothing sticks out sideways', ov <= 0, ov)
        pill = pg.evaluate("(() => { const p = document.querySelector('.menu-pill'); return p ? getComputedStyle(p).display : 'none'; })()")
        check('phone: no gliding menu pane', pill == 'none', pill)
        check('phone: no page errors', not errs, errs)
        ctx.close()
        # ---------- reduced motion ----------
        ctx, pg, errs = open_page(b, 'index.html?nowalk', 1366, 768, reduced=True)
        g = pg.evaluate(GLASS, '.hero .btn.ghost')
        check('reduced motion: glass never scales', g and g['tf'] in ('none', 'matrix(1, 0, 0, 1, 0, 0)'), g)
        ctx.close()
        # ---------- tournament ----------
        ctx, pg, errs = open_page(b, 'tournament.html?test&msaa=0&dpr=0.35', 1366, 768, ready=True)
        d = pg.evaluate(DECOR, '.btn, .menu a')
        check('tournament: visible buttons decorated', d['n'] >= 2 and not d['bad'], d)
        g = pg.evaluate(GLASS, '.gate .btn.primary')
        check('tournament: Enter the stage keeps a faint pane at rest', g and g['op'] >= 0.25, g)
        pos = pg.evaluate("(() => { const e = document.querySelector('.skip-dive'); return e ? getComputedStyle(e).position + '|' + !!e.querySelector('.seam-glass') : 'missing'; })()")
        check('tournament: Skip keeps its corner position and is decorated', pos == 'absolute|true', pos)
        check('tournament: no page errors', not errs, errs)
        ctx.close()
        # ---------- command center ----------
        ctx, pg, errs = open_page(b, 'command.html', 1366, 768)
        d = pg.evaluate(DECOR, '.btn, .menu a')
        check('command: visible buttons decorated', d['n'] >= 5 and not d['bad'], d)
        g = hover_glass(pg, '.cc-desks .btn')
        check('command: desk button raises its glass on hover', g and g['op'] > 0.9, g)
        check('command: no page errors', not errs, errs)
        ctx.close()
        b.close()
finally:
    srv.terminate()
print(f'{sum(results)}/{len(results)} passed')
