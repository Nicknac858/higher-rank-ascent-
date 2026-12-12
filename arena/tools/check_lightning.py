"""Checks for the stage lightning: branching, re-striking, tapering arcs.
Usage: python3 -I tools/check_lightning.py <dist> [shots-dir]"""
import sys, time, subprocess, socket
from playwright.sync_api import sync_playwright

dist = sys.argv[1]
shots = sys.argv[2] if len(sys.argv) > 2 else None
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
results = []


def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail else ''), flush=True)


try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                              args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 720})
        ctx.set_default_timeout(300000)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.on('console', lambda c: c.type == 'error' and errs.append(c.text[:200]))
        pg.goto(f'http://127.0.0.1:{port}/tournament.html?test&msaa=0&dpr=0.5', wait_until='load')
        pg.wait_for_function('window.__hrReady === true')
        has = pg.evaluate("typeof __hr.sparks === 'function' && typeof __hr.strike === 'function'")
        check('lightning test hooks exist', has)
        if has:
            pg.evaluate("for (let i = 0; i < 40; i++) { __hr.strike(i); __hr.stepSparks(0.6); }")
            st = pg.evaluate('__hr.sparks()')
            per = st['flashes'] / max(1, st['strikes'])
            check('enough strikes ran', st['strikes'] >= 25, st)
            check('each strike flashes 2-4 times on average', 2 <= per <= 4, f'{per:.2f}')
            check('strikes fork into branches (>= 0.5 per strike)', st['branches'] / max(1, st['strikes']) >= 0.5, st)
            check('some arcs crawl along a desk edge', st['crawls'] >= 1, st)
            check('channels taper: source at least twice as wide as the tip', st['taper'] >= 2, st)
            pg.evaluate("__hr.view('team', 0.3); __hr.renderAt({ frames: 2 })")
            pg.evaluate("for (let i = 0; i < 10; i++) __hr.strike(i); __hr.stepSparks(0.02)")
            pg.evaluate("__hr.renderAt({ frames: 1 })")
            if shots: pg.screenshot(path=f'{shots}/bolt-flash.png')
            lum = pg.evaluate("(() => { const c = document.getElementById('gl'); const t = document.createElement('canvas'); t.width = 160; t.height = 90; const g = t.getContext('2d'); g.drawImage(c, 0, 0, 160, 90); const d = g.getImageData(0, 0, 160, 90).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4) / 765; })()")
            check('frame renders (not black)', lum > 0.04, f'{lum:.3f}')
            pg.evaluate("__hr.stepSparks(0.22); __hr.renderAt({ frames: 1 })")
            if shots: pg.screenshot(path=f'{shots}/bolt-after.png')
        check('no page errors', not errs, errs)
        b.close()
finally:
    srv.terminate()
print(f'{sum(results)}/{len(results)} passed')
