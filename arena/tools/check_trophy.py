"""Checks for the trophy: renders it from the stage, a team close-up and at the drop-in burst.
Usage: python3 -I tools/check_trophy.py <dist> [shots-dir] [full]"""
import sys, time, subprocess, socket, base64, io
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


# brightness of the region round the trophy (the middle of the frame): mean, and share of pure white
REGION = """((x0, y0, x1, y1) => { const c = document.getElementById('gl'); const W = 320, H = 180; const t = document.createElement('canvas'); t.width = W; t.height = H;
  const g = t.getContext('2d'); g.drawImage(c, 0, 0, W, H); const d = g.getImageData(Math.round(x0 * W), Math.round(y0 * H), Math.round((x1 - x0) * W), Math.round((y1 - y0) * H)).data;
  let s = 0, white = 0; for (let i = 0; i < d.length; i += 4) { s += d[i] + d[i + 1] + d[i + 2]; if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250) white++; }
  const n = d.length / 4; return { mean: s / n / 765, white: white / n }; })"""


def run(b, q, label):
    ctx = b.new_context(viewport={'width': 1280, 'height': 720})
    ctx.set_default_timeout(300000)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.on('console', lambda c: c.type == 'error' and errs.append(c.text[:200]))
    pg.goto(f'http://127.0.0.1:{port}/tournament.html?test&msaa=0&dpr=0.45{q}', wait_until='load')
    pg.wait_for_function('window.__hrReady === true')
    tris = pg.evaluate('__hr.trophy ? __hr.trophy().tris : -1')
    budget = 40000 if label == 'full' else 20000
    check(f'{label}: trophy within its triangle budget', 0 < tris < budget, f'{tris} < {budget}')
    pg.evaluate('__hr.renderAt({ seq: 8, frames: 3 })')
    r = pg.evaluate(REGION + '(0.38, 0.1, 0.62, 0.62)')
    if shots: pg.screenshot(path=f'{shots}/trophy-{label}-stage.png')
    check(f'{label}: trophy from the stage neither black nor blown out', r['mean'] > 0.04 and r['white'] < 0.15, r)
    pg.evaluate("__hr.view('team', 0.3); __hr.renderAt({ seq: 10, frames: 3 })")
    if shots: pg.screenshot(path=f'{shots}/trophy-{label}-team.png')
    r = pg.evaluate(REGION + '(0.0, 0.0, 1.0, 1.0)')
    check(f'{label}: team close-up renders', r['mean'] > 0.04 and r['white'] < 0.15, r)
    # the burst peaks about 0.9 s after the click (the click lands at about seq 10)
    pg.evaluate("__hr.drop(); __hr.renderAt({ seq: 10.5, frames: 2 })")
    pg.evaluate("__hr.renderAt({ seq: 10.9, frames: 3 })")
    if shots: pg.screenshot(path=f'{shots}/trophy-{label}-drop.png')
    r = pg.evaluate(REGION + '(0.3, 0.05, 0.7, 0.75)')
    check(f'{label}: drop-in burst neither black nor blown out', r['mean'] > 0.04 and r['white'] < 0.15, r)
    check(f'{label}: no page errors', not errs, errs)
    ctx.close()


try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                              args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'])
        run(b, '', 'full')
        if len(sys.argv) < 4 or sys.argv[3] != 'full': run(b, '&q=light', 'light')
        b.close()
finally:
    srv.terminate()
print(f'{sum(results)}/{len(results)} passed')
