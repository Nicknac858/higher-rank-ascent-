"""Starts without a hitch: the opening film moves before the 3D is built, nothing is built once the live arena has
taken over, the arena page covers its wait with a still, and the ready-made pictures match today's teams.
usage: python3 -I tools/check_smooth.py <dist>"""
import sys, time, subprocess, socket, json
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
# the film runs slowed down so a machine without a graphics card can still be ready in time to take over from it
INIT = '''(() => { const E = window.__E = []; const at = (n) => E.push([performance.now(), n]);
const f = WebGL2RenderingContext.prototype.linkProgram; WebGL2RenderingContext.prototype.linkProgram = function (p) { at('build'); return f.call(this, p); };
document.addEventListener('DOMContentLoaded', () => { const v = document.querySelector('.wo-video'); if (v) v.addEventListener('playing', () => { at('film'); v.playbackRate = 0.12; }); });
document.addEventListener('hr-walkout', (e) => { if (typeof e.detail === 'object') at('live'); }); })()'''
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for name, kw, q in (('PC', dict(viewport={'width': 960, 'height': 540}), '&q=high'), ('phone', dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True), '')):
            pg = b.new_context(**kw).new_page(); pg.set_default_timeout(240000); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e))); pg.add_init_script(INIT)
            pg.goto(f'http://127.0.0.1:{port}/index.html?force&pace=0&walk{q}', wait_until='commit')
            pg.wait_for_function("document.documentElement.classList.contains('wo-live')")
            pg.wait_for_function("!document.getElementById('walkout')"); pg.wait_for_timeout(5000)
            E = pg.evaluate('__E'); first = lambda n: next((t for t, k in E if k == n), None)
            check(f'{name}: the film moves before the 3D is built', first('film') < first('build'), E[:3])
            late = [t for t, k in E if k == 'build' and t > first('live')]
            check(f'{name}: nothing is built after the live arena takes over', not late, len(late))
            check(f'{name}: the arena page is fetched ahead of the click', pg.evaluate("[...document.querySelectorAll('link[rel=prefetch]')].some((l) => /tournament-/.test(l.href))"))
            check(f'{name}: no page errors', not errs, errs)
            pg.close()
        pg = b.new_page(viewport={'width': 1280, 'height': 720}); pg.route('**/*.js', lambda r: r.abort())
        pg.goto(f'http://127.0.0.1:{port}/tournament.html#enter', wait_until='load')
        check('the arena shows a still while it loads', pg.evaluate("getComputedStyle(document.querySelector('.still')).backgroundImage.includes('gate') && getComputedStyle(document.querySelector('.gate')).display === 'none'"))
        pg.close()
        pg = b.new_page(); pg.set_default_timeout(240000)
        pg.goto(f'http://127.0.0.1:{port}/tournament.html?test&q=light', wait_until='load'); pg.wait_for_function('window.__hrReady === true')
        check("the lineup's ready-made pictures match today's teams (else run tools/bake_pictures.py)", pg.evaluate('__hr.picturesFit && __hr.pictures() === 10'))
        b.close()
finally:
    srv.terminate()
sys.exit(0 if ok else 1)
