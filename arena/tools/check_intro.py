"""The walkout intro starts by itself, silent, with no button, and hands over to the page.
usage: python3 -I tools/check_intro.py <dist>"""
import sys, time, subprocess, socket
from playwright.sync_api import sync_playwright
dist = sys.argv[1]
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
ok = True
def check(name, cond, detail=''):
    global ok
    ok = ok and bool(cond)
    print(('PASS ' if cond else 'FAIL ') + name, detail if not cond else '')
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'])
        pg = b.new_context(viewport={'width': 1280, 'height': 720}).new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(f'http://127.0.0.1:{port}/?walk', wait_until='load')
        check('no Enter button and no sound hint', pg.evaluate("!document.querySelector('.wo-go') && !document.querySelector('.wo-hint') && !/enter the arena/i.test(document.querySelector('#walkout')?.innerText || '')"))
        pg.wait_for_function("document.documentElement.classList.contains('wo-playing')", timeout=20000)
        pg.wait_for_function("(() => { const v = document.querySelector('.wo-video'); return !v || v.currentTime > 0.3; })()", timeout=30000)
        st = pg.evaluate("(() => { const v = document.querySelector('.wo-video'); return v ? { muted: v.muted, t: v.currentTime, paused: v.paused } : null; })()")
        check('video plays by itself, muted', st and st['muted'] and not st['paused'], st)
        check('Skip intro is offered', pg.evaluate("!!document.querySelector('.wo-skip')"))
        pg.wait_for_function("!document.getElementById('walkout')", timeout=60000)
        check('intro hands over to the page', pg.evaluate("!document.documentElement.classList.contains('wo') && !document.querySelector('main').inert"))
        check('no page errors', not errs, errs)
        b.close()
finally:
    srv.terminate()
sys.exit(0 if ok else 1)
