"""Render the walkout intro frame by frame with headless Chrome (SwiftShader) and save PNGs.

usage: python3 -I tools/render_walkout.py <dist_dir> <out_dir> <desktop|phone> <t_start> <t_end> [fps] [supersample] [warm]
Frames are rendered at supersample x the output size; encode with ffmpeg (lanczos down-scale).
Output sizes: desktop 1920x1080, phone 1080x2340 (390x845 CSS at 2.77x).
"""
import sys, os, time, base64, subprocess, socket
from playwright.sync_api import sync_playwright

dist, out, which = sys.argv[1], sys.argv[2], sys.argv[3]
t0, t1 = float(sys.argv[4]), float(sys.argv[5])
fps = int(sys.argv[6]) if len(sys.argv) > 6 else 30
ss = float(sys.argv[7]) if len(sys.argv) > 7 else 1.5
warm = int(sys.argv[8]) if len(sys.argv) > 8 else 2  # 0 when frames are taken in order, three times quicker
os.makedirs(out, exist_ok=True)

if which == 'desktop':
    css = (1920, 1080); dpr = 1.0 * ss; ctx_args = dict(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
else:
    css = (390, 845); dpr = (1080 / 390) * ss
    ctx_args = dict(viewport={'width': 390, 'height': 845}, device_scale_factor=1, is_mobile=True, has_touch=True)

def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p

port = free_port()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', dist],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl']
log = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=args, headless=True)
        ctx = b.new_context(**ctx_args)
        page = ctx.new_page()
        page.on('console', lambda m: log.append(f'{m.type}: {m.text}'))
        page.on('pageerror', lambda e: log.append(f'PAGEERROR: {e}'))
        page.goto(f'http://127.0.0.1:{port}/index.html?test&poster&q=film&dpr={dpr:.4f}', wait_until='load')
        page.wait_for_function('window.__hrReady === true || document.documentElement.classList.contains("no-gl")', timeout=600000)
        if page.evaluate('document.documentElement.classList.contains("no-gl")'):
            raise SystemExit('fell back: ' + str(page.evaluate('document.documentElement.dataset.fallback')) + '\n' + '\n'.join(log))
        n0, n1 = round(t0 * fps), round(t1 * fps)
        for n in range(n0, n1 + 1):
            path = f'{out}/f{n:04d}.png'
            if os.path.exists(path):
                continue  # resumable: keep frames already rendered
            ts = time.time()
            page.evaluate(f'window.__hr.walkAt({{t: {n / fps}, fps: {fps}, warm: {warm}}})')
            data = page.evaluate('document.getElementById("gl").toDataURL("image/png")')
            with open(path + '.tmp', 'wb') as f:
                f.write(base64.b64decode(data.split(',', 1)[1]))
            os.replace(path + '.tmp', path)
            print(f'{which} frame {n} t={n / fps:.3f} {time.time() - ts:.1f}s', flush=True)
        ctx.close(); b.close()
finally:
    srv.terminate()
print('\n'.join(l for l in log if 'PAGEERROR' in l or 'error' in l.lower())[-3000:])
