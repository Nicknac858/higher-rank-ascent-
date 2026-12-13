"""Renders each Reactor take (stage view, trophy close-up, Drop in peak) for review.
Usage: python3 -I tools/shoot_reactors.py <dist> <out-dir> [variants e.g. 1,2,3,4] [extra query]"""
import sys, time, subprocess, socket
from playwright.sync_api import sync_playwright

dist, out = sys.argv[1], sys.argv[2]
variants = [int(v) for v in (sys.argv[3] if len(sys.argv) > 3 else '1,2,3,4').split(',')]
extra = sys.argv[4] if len(sys.argv) > 4 else ''
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                              args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'])
        for v in variants:
            ctx = b.new_context(viewport={'width': 1280, 'height': 720})
            ctx.set_default_timeout(300000)
            pg = ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
            pg.on('console', lambda c: c.type == 'error' and errs.append(c.text[:200]))
            pg.goto(f'http://127.0.0.1:{port}/tournament.html?test&msaa=0&dpr=0.55&reactor={v}{extra}', wait_until='load')
            pg.wait_for_function('window.__hrReady === true')
            tris = pg.evaluate('__hr.trophy().tris')
            pg.evaluate('__hr.renderAt({ seq: 8, frames: 3 })')
            pg.screenshot(path=f'{out}/r{v}-stage.png')
            pg.evaluate("__hr.view('trophy'); __hr.renderAt({ seq: 9.2, frames: 3 })")
            pg.screenshot(path=f'{out}/r{v}-close.png')
            pg.evaluate("__hr.drop(); __hr.renderAt({ seq: 9.8, frames: 2 })")
            pg.evaluate("__hr.renderAt({ seq: 10.1, frames: 3 })")
            pg.screenshot(path=f'{out}/r{v}-drop.png')
            print(v, 'tris', tris, 'errors', errs, flush=True)
            ctx.close()
        b.close()
finally:
    srv.terminate()
