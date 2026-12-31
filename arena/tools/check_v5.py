"""Version 5: the fixes from the 2026-12-29 audit, checked in a browser on the built site.
usage: python3 -I tools/check_v5.py <dist>"""
import sys, os, re, time, json, threading, http.server, functools
from playwright.sync_api import sync_playwright
dist = os.path.abspath(sys.argv[1])
ok = True
def check(name, cond, detail=''):
    global ok
    ok = ok and bool(cond)
    print(('PASS ' if cond else 'FAIL ') + name, detail if not cond else '', flush=True)

# a host that takes the form (or refuses it), and can let the intro video dry up partway
class Host(http.server.SimpleHTTPRequestHandler):
    mode, got, stall = 'ok', [], None
    def log_message(self, *a): pass
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get('content-length', 0)))
        if self.path != '/api/contact' or Host.mode == 'none': return self.send_error(404)
        Host.got.append(json.loads(body))
        out = json.dumps({'ok': Host.mode == 'ok'}).encode()
        self.send_response(200 if Host.mode == 'ok' else 502); self.send_header('content-type', 'application/json'); self.send_header('content-length', str(len(out))); self.end_headers(); self.wfile.write(out)
    def do_GET(self):
        if not (self.path.endswith('.mp4') and Host.stall is not None): return super().do_GET()
        data = open(dist + self.path, 'rb').read(); m = re.match(r'bytes=(\d+)-(\d*)', self.headers.get('range') or ''); a = int(m[1]) if m else 0
        self.send_response(206 if m else 200); self.send_header('content-type', 'video/mp4'); self.send_header('accept-ranges', 'bytes'); self.send_header('content-length', str(len(data) - a))
        if m: self.send_header('content-range', f'bytes {a}-{len(data) - 1}/{len(data)}')
        self.end_headers()
        try:
            # the index at the very end of the file still arrives; the picture stops after `stall` bytes
            self.wfile.write(data[a:max(a, Host.stall)] if a < len(data) * 0.95 else data[a:]); self.wfile.flush()
            time.sleep(60)
        except OSError: pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Host, directory=dist)); srv.daemon_threads = True
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{srv.server_port}'
VIS = "(s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 4 && r.height > 4 && c.visibility === 'visible' && c.display !== 'none' && r.top >= 0 && r.bottom <= innerHeight; }"
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
        for label, view in (('PC', dict(viewport={'width': 1280, 'height': 720})), ('phone', dict(viewport={'width': 360, 'height': 740}, is_mobile=True, has_touch=True))):
            ctx = b.new_context(**view); pg = ctx.new_page(); pg.set_default_timeout(20000)
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            # the invite is offered on the stage and at every desk with a free seat
            pg.goto(f'{base}/tournament.html?nogl', wait_until='load'); pg.wait_for_selector('.tba a')
            pg.evaluate("document.querySelector('.tba a').click()"); pg.wait_for_timeout(400)
            check(f'{label}: the stage line opens the invite form', pg.evaluate("document.querySelector('dialog.contact').open && document.querySelector('[name=kind]:checked').value") == 'player')
            seat = pg.evaluate("(() => { const v = document.querySelector('.team-view'); const d = (s) => getComputedStyle(v.querySelector(s)).display !== 'none'; const r = []; for (const c of ['', 'open-seat']) { v.classList.toggle('open-seat', !!c); r.push([d('.seat'), d('.lean')]); } return r; })()")
            check(f'{label}: a taken desk offers Lean in, an open one the invite too (instead, on a phone)', seat == [[False, True], [True, label == 'PC']], seat)
            # Drop in, with the 3D page's own styles (the bug only showed there)
            pg.goto(f'{base}/tournament.html?nogl', wait_until='load'); pg.wait_for_selector('.open-grid')
            pg.evaluate("document.documentElement.classList.remove('no-gl')")
            pg.evaluate("document.querySelector('.drop').click()"); pg.wait_for_timeout(900)
            check(f'{label}: Drop in says "duos take the stage"', pg.evaluate(VIS, '.drop-view .words'))
            check(f'{label}: Drop in offers an invite', pg.evaluate(VIS, '.drop-view .ask'))
            pg.click('.drop-view .ask'); pg.wait_for_timeout(500); pg.wait_for_timeout(500)
            check(f'{label}: it opens the form as a player', pg.evaluate("document.querySelector('dialog.contact').open && document.querySelector('[name=kind]:checked').value") == 'player')
            check(f'{label}: the form fits the screen, nothing sideways', pg.evaluate("(() => { const d = document.querySelector('dialog.contact'), r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight + 1 && d.scrollWidth <= d.clientWidth; })()"))
            pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
            check(f'{label}: Escape closes only the form, not Drop in', pg.evaluate("!document.querySelector('dialog.contact').open && !document.querySelector('.drop-view').hidden"))
            txt = pg.evaluate("document.body.innerText") + pg.content()
            check(f'{label}: no "going out soon", no "ZB Pro"', not re.search(r'going out soon|ZB Pro', txt, re.I))
            check(f'{label}: the count comes from the team list', 'Four teams are confirmed, six spots are open.' in pg.content())
            # sending
            Host.mode = 'ok'; Host.got.clear()
            pg.click('.menu [data-contact]'); pg.click('.contact-send >> nth=0'); pg.wait_for_timeout(150)
            check(f'{label}: an empty form says what is missing', pg.evaluate("[...document.querySelectorAll('.contact-error')].map((e) => e.textContent).join('|')") == 'Add your name.|Add your email so we can reply.' and not Host.got)
            pg.fill('[name=name]', 'Sam'); pg.fill('[name=email]', 'sam@example.com'); pg.fill('[name=message]', 'Hi'); pg.click('.contact-form .contact-send'); pg.wait_for_selector('.contact-done:not([hidden])')
            check(f'{label}: a good one is sent and confirmed', len(Host.got) == 1 and Host.got[0]['email'] == 'sam@example.com' and 'sam@example.com' in pg.inner_text('.contact-done'), Host.got)
            pg.click('.contact-done button')
            Host.mode = 'none'
            pg.click('.menu [data-contact]'); pg.fill('[name=name]', 'Sam'); pg.fill('[name=email]', 'sam@example.com'); pg.fill('[name=message]', 'Keep me'); pg.click('.contact-form .contact-send'); pg.wait_for_selector('.contact-status a')
            check(f'{label}: when it cannot send, the words are kept and ready to email', pg.input_value('[name=message]') == 'Keep me' and 'Keep%20me' in pg.get_attribute('.contact-status a', 'href'))
            # the other pages
            pg.goto(f'{base}/command.html?nogl', wait_until='load'); pg.wait_for_selector('.cc-desks .btn'); pg.wait_for_timeout(500)
            check(f'{label}: Command Center without 3D shows the room', 'still-' in pg.evaluate("getComputedStyle(document.body).backgroundImage"))
            pg.click('.cc-desks [data-desk=marketing]'); pg.click('.cc-brief:not([hidden]) [data-contact]')
            check(f'{label}: its sponsor button opens the form as a brand', pg.evaluate("document.querySelector('dialog.contact').open && document.querySelector('[name=kind]:checked').value") == 'sponsor')
            pg.goto(f'{base}/index.html?nogl&nowalk', wait_until='load'); pg.wait_for_timeout(500)
            pg.evaluate("document.querySelector('.close [data-contact=player]').click()")
            check(f'{label}: home page button opens the form without scrolling away', pg.evaluate("document.querySelector('dialog.contact').open"))
            check(f'{label}: no errors on any page', not errs, errs)
            ctx.close()
        # keyboard
        pg = b.new_context(viewport={'width': 1280, 'height': 720}).new_page(); pg.set_default_timeout(20000)
        for page in ('index.html?nogl&nowalk', 'tournament.html?nogl', 'command.html?nogl'):
            pg.goto(f'{base}/{page}', wait_until='load'); pg.wait_for_timeout(300); pg.keyboard.press('Tab')
            check(f'keyboard: first Tab on {page.split("?")[0]} is "Skip to content"', pg.evaluate("document.activeElement.className") == 'skip')
        pg.goto(f'{base}/index.html?nogl&nowalk', wait_until='load'); pg.wait_for_timeout(300)
        bad = []
        for _ in range(16):
            pg.keyboard.press('Tab'); pg.wait_for_timeout(2300)
            r = pg.evaluate("""() => { const e = document.activeElement; if (!e || e === document.body) return null; const r = e.getBoundingClientRect(); let o = 1; for (let n = e; n instanceof Element; n = n.parentElement) o *= +getComputedStyle(n).opacity; return { t: e.innerText || e.getAttribute('aria-label'), seen: o > 0.5 && r.top >= 0 && r.bottom <= innerHeight, o, top: r.top }; }""")
            if r and not r['seen']: bad.append(r)
        check('keyboard: every link on the home page can be seen when it is reached', not bad, bad)
        # search basics
        for f, path in (('index.html', '/'), ('tournament.html', '/tournament'), ('command.html', '/command')):
            h = open(f'{dist}/{f}').read()
            check(f'{f}: new address, one title, description, one h1', 'vercel.app' not in h and f'rel="canonical" href="https://tournament.higherrankmedia.com{path}"' in h and h.count('<title>') == 1 and 'name="description"' in h and len(re.findall('<h1[ >]', h)) == 1)
        check('robots.txt, sitemap, icon', all(os.path.getsize(f'{dist}/{f}') > 50 for f in ('robots.txt', 'sitemap.xml', 'icon-512.png')))
        # the intro comes in three codecs: the light ones only where a chip plays them, the plain one everywhere else;
        # a PC with no video chip at all gets the plain one with fewer dots
        SAY = "navigator.mediaCapabilities.decodingInfo = (c) => { const k = c.video.contentType; %s; };"
        yes = lambda codec: SAY % f"return Promise.resolve({{ supported: true, smooth: true, powerEfficient: k.includes('{codec}') }})"
        for view, cut in ((dict(viewport={'width': 1280, 'height': 720}), 'pc'), (dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True), 'phone')):
            for label, say, want in (('AV1 chip', yes('av01'), 'av1'), ('HEVC chip', yes('hvc1'), 'hevc'), ('ordinary chip', yes('avc1'), ''), ('no chip', yes('none'), '720' if cut == 'pc' else ''), ('browser refuses to say', SAY % "return Promise.reject(new TypeError('no'))", ''), ('browser never answers', SAY % 'return new Promise(() => {})', '')):
                cx = b.new_context(**view); cx.add_init_script(say); pg = cx.new_page(); films = []
                pg.on('request', lambda r: '.mp4' in r.url and films.append(r.url))
                pg.goto(f'{base}/index.html?nogl&walk', wait_until='domcontentloaded')
                try: pg.wait_for_function("document.querySelector('.wo-video')?.currentTime > 1", timeout=20000); moved = True
                except Exception: moved = False
                src = films[0] if films else ''
                check(f'intro, {cut}, {label}: gets the {want or "plain"} film', re.search(rf'walkout-{cut}{"[.]" + want if want else "-"}', src) and (want or not re.search('av1|hevc', src)), src)
                # this test browser has no HEVC player, so that one also shows the way back to the plain film
                check(f'intro, {cut}, {label}: ' + ('falls back to the plain film and plays' if want == 'hevc' else 'it plays'), moved and (want != 'hevc' or not re.search('av1|hevc', films[-1])), films)
                cx.close()
        # the intro on a line that dies
        for label, stall in (('never starts', 0), ('dies partway', 1_500_000)):
            Host.stall = stall
            pg = b.new_context(viewport={'width': 1280, 'height': 720}).new_page()
            pg.goto(f'{base}/index.html?nogl&walk', wait_until='domcontentloaded')
            t0 = time.time(); far = 0; left = None
            while time.time() - t0 < 24:
                s = pg.evaluate("(() => { const v = document.querySelector('.wo-video'); return v ? v.currentTime : -1; })()")
                if s < 0: left = time.time() - t0; break
                far = max(far, s); time.sleep(0.25)
            check(f'intro: video that {label} lets you in by itself', left is not None and (far < 9), f'after {left}, reached {far:.1f}s')
            print(f'     let in after {left and round(left, 1)} s, picture had reached {far:.1f} s')
            pg.close()
        b.close()
finally:
    srv.shutdown()
sys.exit(0 if ok else 1)
