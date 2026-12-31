"""Takes the lineup's ten pictures and the arrival stills from the real 3D stage.
Run after changing teams.js, the desks, the trophy or the stage light:
  npx vite build --outDir /tmp/b && python3 -I tools/bake_pictures.py /tmp/b src/tournament && npm run build"""
import sys, io, os, json, base64, time, subprocess, socket
from PIL import Image
from playwright.sync_api import sync_playwright
dist, out = sys.argv[1:3]
os.makedirs(f'{out}/pictures', exist_ok=True)
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
png = lambda url: Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGB')
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        def page(url, **kw):
            pg = b.new_context(**kw).new_page(); pg.set_default_timeout(600000)
            pg.goto(f'http://127.0.0.1:{port}/tournament.html?{url}', wait_until='load'); pg.wait_for_function('window.__hrReady===true'); return pg
        if 'stills' not in sys.argv:
            pg = page('test&q=high&bake', viewport={'width': 1280, 'height': 720})
            for i, u in enumerate(pg.evaluate('window.__baked')):
                png(u).save(f'{out}/pictures/{i + 1:02d}.webp', quality=86, method=6)
            json.dump({'teams': pg.evaluate('window.__teams')}, open(f'{out}/pictures/stamp.json', 'w'))
            pg.close()
        # what the page shows while it loads: the very view the camera starts from
        for name, kw in (('gate', dict(viewport={'width': 1920, 'height': 1080})), ('gate-phone', dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2))):
            pg = page('test&q=high&nopics', **kw)
            pg.evaluate('__hr.renderAt({ seq: -1, frames: 24 })')
            png(pg.evaluate("document.getElementById('gl').toDataURL('image/png')")).resize((1920, 1080) if name == 'gate' else (780, 1688), Image.LANCZOS).save(f'{out}/{name}.webp', quality=84, method=6)
            pg.close()
        b.close()
finally:
    srv.terminate()
