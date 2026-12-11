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


def page(b, w, h, query='?test&msaa=0', mobile=False, reduced=False):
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
        ctx.close()
        b.close()
finally:
    srv.terminate()
print(f"{sum(results)}/{len(results)} passed")
sys.exit(0 if results and all(results) else 1)
