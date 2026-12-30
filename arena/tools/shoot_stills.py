"""The stills each page shows when a device cannot run 3D, shot from the page itself.
usage: python3 -I tools/shoot_stills.py <dist> <out>  (then copy the ones you want over src/*.jpg)"""
import sys, os, time, subprocess, socket
from playwright.sync_api import sync_playwright
dist, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
HIDE = 'main, .nav, .veil, .shade, .cc-shade, .cc-markers { visibility: hidden !important; animation: none !important; } main * { visibility: hidden !important; }'
SHOTS = [
    ('command-pc', 'command.html?test&msaa=0', (1920, 1080), 1, "window.__hr.renderAt({ t: 6, frames: 3 })"),
    ('command-phone', 'command.html?test&msaa=0&dpr=2', (390, 844), 2, "window.__hr.renderAt({ t: 6, frames: 3 })"),
    ('tournament-pc', 'tournament.html?test&nopics', (1920, 1080), 1, "window.__hr.renderAt({ seq: 7, warm: 0, frames: 2 })"),
    ('tournament-phone', 'tournament.html?test&nopics', (390, 844), 2, "window.__hr.renderAt({ seq: 7, warm: 0, frames: 2 })"),
]
only = sys.argv[3].split(',') if len(sys.argv) > 3 else None
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for name, url, (w, h), scale, js in SHOTS:
            if only and name not in only: continue
            pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale, is_mobile=w < 500, has_touch=w < 500).new_page()
            pg.set_default_timeout(400000)
            pg.goto(f'http://127.0.0.1:{port}/{url}', wait_until='load')
            pg.wait_for_function('window.__hrReady === true')
            pg.add_style_tag(content=HIDE)
            pg.evaluate(js); pg.wait_for_timeout(1200); pg.evaluate(js)
            pg.screenshot(path=f'{out}/{name}.jpg', type='jpeg', quality=82, timeout=400000)
            print(name, os.path.getsize(f'{out}/{name}.jpg')); pg.close()
        b.close()
finally:
    srv.terminate()
