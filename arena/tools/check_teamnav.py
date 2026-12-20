"""Team-to-team navigation on the tournament page. usage: python3 -I tools/check_teamnav.py <dist>"""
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
        pg = b.new_context(viewport={'width': 1440, 'height': 900}).new_page()
        pg.set_default_timeout(120000)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(f'http://127.0.0.1:{port}/tournament.html?nogl#enter', wait_until='load')
        pg.wait_for_selector('.card', state='attached')
        pg.evaluate("document.querySelectorAll('.card')[0].click()")
        name = lambda: pg.evaluate("document.querySelector('.team-view h3').textContent")
        shown = lambda: pg.evaluate("!document.querySelector('.team-view').hidden")
        check('picking a card opens Team 1', shown() and name() == 'Team 1', name())
        labels = pg.evaluate("[...document.querySelectorAll('.team-nav-name')].map((e) => e.textContent)")
        check('neighbours of Team 1 round the stage are Team 6 and Team 2', labels == ['Team 6', 'Team 2'], labels)
        pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(800)
        check('right arrow goes to Team 2', name() == 'Team 2', name())
        pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(800); pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(800)
        check('left arrow twice wraps round to Team 6', name() == 'Team 6', name())
        pg.click('.team-next'); pg.wait_for_timeout(800)
        check('the next button steps on (Team 1)', name() == 'Team 1', name())
        pg.mouse.move(700, 450)
        for i in range(30):
            pg.mouse.wheel(0, 60 if i < 26 else -8); pg.wait_for_timeout(40)
        pg.wait_for_timeout(900)
        check('one long wheel flick moves exactly one team (Team 2)', name() == 'Team 2', name())
        seen = [name()]
        for _ in range(10):
            pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(760); seen.append(name())
        check('ten steps go all the way round and return', seen[-1] == seen[0] and len(set(seen[:-1])) == 10, seen)
        pg.click('.team-view .back-grid'); pg.wait_for_timeout(300)
        check('Back to the grid closes the team view', not shown())
        pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(300)
        check('arrows do nothing once back at the grid', not shown())
        check('no page errors', not errs, errs)
        b.close()
finally:
    srv.terminate()
sys.exit(0 if ok else 1)
