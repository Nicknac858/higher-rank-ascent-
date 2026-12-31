"""The sharp stills the home and tournament pages show when a machine cannot draw them live: today's 3D at twice the
size, every edge built up over many frames. The home ones are taken at the moment the opening film ends (30.2). Slow without a graphics card (about 5 minutes a picture).
usage: python3 -I tools/shoot_posters.py <dist> <out folder> [home,tournament,home-phone,tournament-phone]"""
import sys, os, io, time, base64, subprocess, socket
from PIL import Image
from playwright.sync_api import sync_playwright
dist, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
only = sys.argv[3].split(',') if len(sys.argv) > 3 else None
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
PC, PHONE = dict(viewport={'width': 1280, 'height': 720}), dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=3)
SHOTS = [('home', 'index.html?test&q=high&dpr=2', PC, '{ T: 0, time: 29.9, elapsed: 30, frames: N }', 18, (2560, 1440)),
         ('tournament', 'tournament.html?test&q=high&nopics&dpr=2', PC, '{ seq: 9, frames: N }', 18, (2560, 1440)),
         ('home-phone', 'index.html?test&dpr=4', PHONE, '{ T: 0, time: 30.15, elapsed: 30, frames: N }', 3, (1170, 2532)),
         ('tournament-phone', 'tournament.html?test&nopics&dpr=4', PHONE, '{ seq: 9, frames: N }', 3, (1170, 2532))]
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for name, url, kw, arg, n, size in SHOTS:
            if only and name not in only: continue
            pg = b.new_context(**kw).new_page(); pg.set_default_timeout(1500000)
            pg.goto(f'http://127.0.0.1:{port}/{url}', wait_until='load'); pg.wait_for_function('window.__hrReady === true')
            url64 = pg.evaluate(f"() => {{ if (location.pathname.includes('tournament')) for (const seq of [3.5, 5, 7]) __hr.renderAt({{ seq, frames: 1 }}); __hr.renderAt({arg.replace('N', str(n))}); return document.getElementById('gl').toDataURL('image/png'); }}")
            im = Image.open(io.BytesIO(base64.b64decode(url64.split(',')[1]))).convert('RGB'); print(name, im.size, flush=True)
            im.save(f'{out}/{name}.png'); im.resize(size, Image.LANCZOS).save(f'{out}/{name}.webp', quality=82, method=6)
            print(os.path.getsize(f'{out}/{name}.webp'), flush=True); pg.close()
        b.close()
finally:
    srv.terminate()
