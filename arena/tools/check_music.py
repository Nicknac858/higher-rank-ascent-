"""The first page's music: silent until the first tap, no enter button, one icon to turn it off, choice remembered.
usage: python3 -I tools/check_music.py <dist> [folder for pictures]"""
import sys, time, subprocess, socket
from playwright.sync_api import sync_playwright
dist = sys.argv[1]; shots = sys.argv[2] if len(sys.argv) > 2 else None
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8); ok = True
def check(name, cond, detail=''):
    global ok
    ok = ok and bool(cond); print(('PASS ' if cond else 'FAIL ') + name, detail if not cond else '')
# listen in on what reaches the speakers
INIT = '''(() => { const C = window.AudioContext; window.__ctx = null; window.AudioContext = class extends C { constructor(...a) { super(...a); window.__ctx = this; const an = this.createAnalyser(); an.fftSize = 32768; an.connect(super.destination); this.__an = an; } get destination() { return this.__an || super.destination; } };
window.__loud = () => { if (!window.__ctx || __ctx.state !== 'running') return 0; const d = new Float32Array(32768); __ctx.__an.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((a, x) => a + x * x, 0) / d.length); }; })()'''
BASE = f'http://127.0.0.1:{port}/index.html'
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--autoplay-policy=document-user-activation-required'])
        for name, kw in (('PC', dict(viewport={'width': 1280, 'height': 720})), ('phone', dict(viewport={'width': 360, 'height': 780}, is_mobile=True, has_touch=True, device_scale_factor=2))):
            ctx = b.new_context(**kw); pg = ctx.new_page(); errs = []; got = []
            pg.add_init_script(INIT); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('request', lambda r: got.append(r.url) if '.mp3' in r.url else None)
            tap = lambda x, y: pg.touchscreen.tap(x, y) if name == 'phone' else pg.mouse.click(x, y)
            pg.goto(BASE + '?nowalk', wait_until='load'); pg.wait_for_timeout(1500)
            check(f'{name}: silent, and nothing downloaded, before a tap', not got and not pg.evaluate('__ctx') and pg.get_attribute('.music', 'aria-pressed') == 'false')
            box = pg.evaluate("(() => { const r = document.querySelector('.music').getBoundingClientRect(); const o = [...document.querySelectorAll('.nav a')].filter((a) => a.offsetParent).map((a) => a.getBoundingClientRect()); return { w: r.width, h: r.height, right: r.right, iw: innerWidth, hit: o.some((q) => q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom && q.bottom > r.top), sw: document.documentElement.scrollWidth }; })()")
            check(f'{name}: the icon is big enough to tap, on screen, on top of nothing', box['w'] >= 44 and box['h'] >= 44 and box['right'] <= box['iw'] and not box['hit'] and box['sw'] <= box['iw'], box)
            if shots: pg.screenshot(path=f'{shots}/music-{name}-off.png')
            tap(kw['viewport']['width'] * 0.5, 250); pg.wait_for_function('__loud() > 0.004', timeout=15000)
            check(f'{name}: the first tap anywhere starts it', pg.get_attribute('.music', 'aria-pressed') == 'true')
            if shots: pg.wait_for_timeout(500); pg.screenshot(path=f'{shots}/music-{name}-on.png')
            c = pg.locator('.music').bounding_box(); tap(c['x'] + 22, c['y'] + 22); pg.wait_for_timeout(1200)
            check(f'{name}: the icon turns it off', pg.evaluate('__loud()') == 0 and pg.get_attribute('.music', 'aria-pressed') == 'false')
            pg.reload(wait_until='load'); pg.wait_for_timeout(800); tap(200, 250); pg.wait_for_timeout(1200)
            check(f'{name}: turned off stays off on the next visit', not pg.evaluate('__ctx'))
            c = pg.locator('.music').bounding_box(); tap(c['x'] + 22, c['y'] + 22); pg.wait_for_function('__loud() > 0.004', timeout=15000)
            check(f'{name}: the icon turns it back on', pg.get_attribute('.music', 'aria-pressed') == 'true')
            check(f'{name}: no page errors', not errs, errs); ctx.close()
            # Skip intro counts as the first tap, and the walk-in itself stays silent
            ctx = b.new_context(**kw); pg = ctx.new_page(); pg.add_init_script(INIT); pg.goto(BASE + '?walk', wait_until='load')
            pg.wait_for_function("(document.querySelector('.wo-video')?.currentTime || 0) > 0.5", timeout=30000)
            tap(kw['viewport']['width'] * 0.5, 400); pg.wait_for_timeout(1500)
            check(f'{name}: a tap during the walk-in makes no sound yet', pg.evaluate("document.documentElement.classList.contains('wo') && __loud() === 0"))
            pg.click('.wo-skip'); pg.wait_for_function('__loud() > 0.004', timeout=15000)
            check(f'{name}: the music is there as the page arrives', True); ctx.close()
        b.close()
except Exception as e:
    check('ran to the end', False, repr(e)[:400])
finally:
    srv.terminate()
sys.exit(0 if ok else 1)
