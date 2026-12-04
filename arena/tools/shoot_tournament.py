"""Screenshot the tournament page with headless Chrome + SwiftShader.

usage: python3 -I tools/shoot_tournament.py <dist_dir> <out_dir> <desktop|mobile|both> <shots> [query]
shots: list separated by |. "g" = gate, a number = seconds after entering, "js:<expr>@<seq>" runs page JS first.
"""
import sys, os, time, json, subprocess, socket
from playwright.sync_api import sync_playwright

dist, out, which = sys.argv[1], sys.argv[2], sys.argv[3]
items = sys.argv[4].split('|')
extra = sys.argv[5] if len(sys.argv) > 5 else ''
os.makedirs(out, exist_ok=True)
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl']
log = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=args, headless=True)
        configs = []
        vw, vh = (int(v) for v in os.environ.get('VIEW', '1600x900').split('x'))
        if which in ('desktop', 'both'):
            configs.append(('desktop', dict(viewport={'width': vw, 'height': vh}, device_scale_factor=1)))
        if which in ('mobile', 'both'):
            configs.append(('mobile', dict(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)))
        for name, cfg in configs:
            page = b.new_context(**cfg).new_page()
            page.on('console', lambda m, n=name: log.append(f'[{n}] {m.type}: {m.text}') if m.type in ('error', 'warning') else None)
            page.on('pageerror', lambda e, n=name: log.append(f'[{n}] PAGEERROR: {e}'))
            page.goto(f'http://127.0.0.1:{port}/tournament.html?test{extra}', wait_until='load')
            page.wait_for_function('window.__hrReady === true || document.documentElement.classList.contains("no-gl")', timeout=240000)
            if page.evaluate('document.documentElement.classList.contains("no-gl")'):
                log.append(f'[{name}] fallback ' + page.evaluate('document.documentElement.dataset.fallback'))
                page.wait_for_timeout(1500)
                page.screenshot(path=f'{out}/{name}-fallback.png'); continue
            for i, item in enumerate(items):
                js = None
                if item.startswith('js:'):
                    js, item = item[3:].rsplit('@', 1)
                    page.evaluate(js)
                seq = -1 if item == 'g' else float(item)
                calls = page.evaluate(f'window.__hr.renderAt({{seq: {seq}, warm: 24}})')
                page.wait_for_timeout(1100)  # let CSS transitions finish
                if seq >= 0:
                    page.evaluate(f'window.__hr.renderAt({{seq: {seq}, warm: 24, frames: 4}})')
                page.screenshot(path=f'{out}/{name}-{i}-{"gate" if seq < 0 else item}.png')
                log.append(f'[{name}] {item}: {calls} draw calls (last pass)')
        b.close()
finally:
    srv.terminate()
print('\n'.join(log[-40:]))
