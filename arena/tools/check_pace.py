"""A machine with no graphics card walks through the site. It must get a sharp still, quickly, that scrolls smoothly,
on every page; the choice must follow it from page to page; and nothing on the page may stop working.
usage: python3 -I tools/check_pace.py <dist> [folder for pictures]"""
import sys, time, subprocess, socket
from playwright.sync_api import sync_playwright
dist = sys.argv[1]; shots = sys.argv[2] if len(sys.argv) > 2 else None
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8); ok = True
def check(name, cond, detail=''):
    global ok
    ok = ok and bool(cond); print(('PASS ' if cond else 'FAIL ') + name, detail if not cond else '')
INIT = '''(() => { const R = window.__R = []; let l = performance.now(); const f = () => { const n = performance.now(); R.push([n, n - l]); l = n; requestAnimationFrame(f); }; requestAnimationFrame(f); })()'''
fps = lambda pg, s: pg.evaluate("(a) => { const n = performance.now(); return __R.filter((x) => x[0] > n - a).length / (a / 1000); }", s * 1000)
SHOWN = "document.documentElement.classList.contains('no-gl') && !document.documentElement.classList.contains('wo')"
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for size, kw in (('PC', dict(viewport={'width': 1280, 'height': 720})), ('phone', dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True))):
            c = b.new_context(**kw); c.add_init_script(INIT); pg = c.new_page(); pg.set_default_timeout(60000); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(f'http://127.0.0.1:{port}/index.html?force&nowalk', wait_until='commit'); pg.wait_for_function(SHOWN)
            t = pg.evaluate('performance.now()')
            check(f'{size}: the first page is up within 3 s', t < 3000, t)
            for y in range(0, 2400, 120): pg.evaluate(f'window.scrollTo(0, {y})'); pg.wait_for_timeout(60)
            check(f'{size}: it scrolls smoothly', fps(pg, 1.2) > 40, fps(pg, 1.2))
            check(f'{size}: the picture of the arena is there', pg.evaluate("getComputedStyle(document.querySelector('.poster')).display === 'block'"))
            pg.evaluate('window.scrollTo(0, 0)'); pg.wait_for_timeout(1500)
            if shots: pg.screenshot(path=f'{shots}/pace-{size}-home.png')
            check(f'{size}: "Try the full 3D" is offered', pg.evaluate("getComputedStyle(document.querySelector('.try-3d')).display !== 'none'"))
            pg.goto(f'http://127.0.0.1:{port}/tournament.html?force#enter', wait_until='commit'); pg.wait_for_function(SHOWN); t = pg.evaluate('performance.now()')
            check(f'{size}: the arena follows at once', t < 2000, t)
            pg.wait_for_timeout(1200)
            if shots: pg.screenshot(path=f'{shots}/pace-{size}-arena.png')
            pg.click('.open-grid'); pg.wait_for_timeout(1200)
            check(f'{size}: the lineup opens', pg.evaluate("document.querySelectorAll('.grid li').length === 10 && document.querySelector('.grid li').getBoundingClientRect().height > 40"))
            pg.goto(f'http://127.0.0.1:{port}/command.html?force', wait_until='commit'); pg.wait_for_function(SHOWN); t = pg.evaluate('performance.now()'); pg.wait_for_timeout(1200)
            check(f'{size}: so does the Command Center, smoothly', t < 2000 and fps(pg, 1) > 40, (t, fps(pg, 1)))
            if shots: pg.screenshot(path=f'{shots}/pace-{size}-command.png')
            check(f'{size}: no page errors', not errs, errs); c.close()
        # with the film: it plays, and the page behind it is ready when it ends
        c = b.new_context(viewport={'width': 1280, 'height': 720}); c.add_init_script(INIT); pg = c.new_page(); pg.set_default_timeout(60000)
        pg.goto(f'http://127.0.0.1:{port}/index.html?force&walk', wait_until='commit'); pg.wait_for_function("document.documentElement.classList.contains('wo-playing')")
        pg.wait_for_function(SHOWN); check('after the film the page is there at once', pg.evaluate('performance.now()') < 16000, pg.evaluate('performance.now()'))
        check('the film never fights a 3D build on such a machine', pg.evaluate("document.documentElement.dataset.fallback") == 'too-slow')
        b.close()
except Exception as e:
    check('ran to the end', False, repr(e)[:400])
finally:
    srv.terminate()
sys.exit(0 if ok else 1)
