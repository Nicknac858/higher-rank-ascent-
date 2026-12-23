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
        check('neighbours of Team 1 round the stage are Team 10 and Team 2', labels == ['Team 10', 'Team 2'], labels)
        pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(800)
        check('right arrow goes to Team 2', name() == 'Team 2', name())
        pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(800); pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(800)
        check('left arrow twice wraps round to Team 10', name() == 'Team 10', name())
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
        # one scroll path: from the stage, scrolling on goes back in to the desk visited last
        last = name(); pg.wait_for_timeout(400); pg.mouse.move(700, 450); pg.mouse.wheel(0, 120); pg.wait_for_timeout(500)
        check('scrolling on the stage opens the last desk again', shown() and name() == last, [shown(), name(), last])
        pg.click('.stop:nth-child(7)'); pg.wait_for_timeout(300)
        check('the rail jumps straight to Team 7', name() == 'Team 7' and pg.evaluate("document.querySelector('.stop[aria-current]').textContent") == '7', name())
        pg.click('.team-view .lean'); pg.wait_for_timeout(200)
        lab = lambda: pg.evaluate("document.querySelector('.team-view .lean').textContent.trim()")
        check('Lean in turns into Step back', lab() == 'Step back', lab())
        pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(500)
        check('the next desk keeps you leaning in', name() == 'Team 8' and lab() == 'Step back', [name(), lab()])
        check('no page errors', not errs, errs)
        # with the 3D running: the wheel starts at the entrance, desks are clickable, Escape goes back one level at a time
        p2 = b.new_context(viewport={'width': 640, 'height': 360}).new_page(); p2.set_default_timeout(280000)
        e2 = []; p2.on('pageerror', lambda e: e2.append(str(e)))
        p2.goto(f'http://127.0.0.1:{port}/tournament.html?test&q=light')
        p2.wait_for_function('window.__hrReady === true')
        check('all ten cards have their picture', p2.evaluate("document.querySelectorAll('.card.has-pic').length") == 10)
        p2.mouse.move(320, 180); p2.mouse.wheel(0, 120); p2.wait_for_timeout(300)
        check('scrolling at the entrance goes in', p2.evaluate("__hr.state.mode") in ('dive', 'stage'), p2.evaluate("__hr.state.mode"))
        p2.evaluate("__hr.renderAt({ seq: 8, frames: 2 })")
        spot = p2.evaluate("(() => { for (let y = 60; y < 340; y += 6) for (let x = 140; x < 500; x += 6) if (__hr.under(x, y) === 5 && document.elementFromPoint(x, y).id === 'gl') return [x, y]; return null; })()")
        check("Team 6's desk can be found on the stage", spot, spot)
        p2.mouse.click(*spot); p2.wait_for_timeout(200)
        check('clicking the desk itself opens Team 6', p2.evaluate("__hr.state.mode + __hr.state.team") == 'team5', p2.evaluate("__hr.state.mode + __hr.state.team"))
        p2.evaluate("__hr.lean(true)"); p2.keyboard.press('Escape')
        check('Escape first steps back from the keyboard', p2.evaluate("__hr.state.mode === 'team' && !__hr.state.lean"))
        p2.keyboard.press('Escape')
        check('then Escape returns to all teams', p2.evaluate("__hr.state.mode") == 'stage')
        check('no page errors in 3D', not e2, e2)
        b.close()
finally:
    srv.terminate()
sys.exit(0 if ok else 1)
