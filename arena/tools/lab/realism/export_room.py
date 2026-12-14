"""Export the booth (overview camera) for an offline render, plus matching browser frames.
usage: python3 -I export_room.py <dist> <out_dir> [WxH]"""
import sys, os, time, json, base64, subprocess, socket
from playwright.sync_api import sync_playwright
dist, out = sys.argv[1], sys.argv[2]
W, H = (int(v) for v in (sys.argv[3] if len(sys.argv) > 3 else '1600x900').split('x'))
os.makedirs(out, exist_ok=True)
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'])
        pg = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1).new_page()
        pg.set_default_timeout(600000)
        pg.on('pageerror', lambda e: print('PAGEERROR', e))
        pg.goto(f'http://127.0.0.1:{port}/command.html?test&msaa=0', wait_until='load')
        pg.wait_for_function('window.__hrReady === true')
        pg.add_style_tag(content='header.nav, main, .cc-shade { display: none !important; }')
        pg.evaluate('__hr.renderAt({t: 12, frames: 3})'); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{out}/today.png')
        r = pg.evaluate('__hr.exportRoom()')
        open(f'{out}/room.glb', 'wb').write(base64.b64decode(r['glb']))
        json.dump(r['meta'], open(f'{out}/meta.json', 'w'), indent=1)
        pg.evaluate('__hr.roomVisible(false); __hr.renderAt({t: 12, frames: 3})'); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{out}/arena.png')
        b.close()
finally:
    srv.terminate()
print(os.path.getsize(f'{out}/room.glb'), 'bytes glb')
