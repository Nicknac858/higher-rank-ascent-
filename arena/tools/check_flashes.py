"""Does the walk-in flash? Measures a film the way broadcast rules do (ITU-R BT.1702 / WCAG 2.3.1, simplified).
usage: python3 tools/check_flashes.py <film.mp4>
A flash is a pair of opposite changes in relative luminance of 0.1 or more where the darker one is below 0.8.
The picture is cut into 32 x 18 cells. More than three flashes inside any one second, going the same way at the
same time over more than a quarter of the picture, fails. Prints the worst second."""
import subprocess, sys
import numpy as np
W, H = 32, 18
f = sys.argv[1]
fps = eval(subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', f], text=True).strip().strip(','))
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'scale={W}:{H}:flags=area,format=rgb24', '-f', 'rawvideo', '-'], capture_output=True).stdout
v = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3) / 255.0
v = np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
lum = v @ np.array([0.2126, 0.7152, 0.0722])
n = len(lum)
up = np.zeros((n, H, W), bool); down = np.zeros((n, H, W), bool)
# per cell: walk the peaks and troughs, mark a transition where the swing reaches 0.1
for y in range(H):
    for x in range(W):
        s = lum[:, y, x]; ext = s[0]; d = 0
        for i in range(1, n):
            if d >= 0 and s[i] > ext or d <= 0 and s[i] < ext:
                ext = s[i] if d else ext
            if d <= 0 and s[i] - ext >= 0.1 and ext < 0.8: up[i, y, x] = True; d = 1; ext = s[i]
            elif d >= 0 and ext - s[i] >= 0.1 and s[i] < 0.8: down[i, y, x] = True; d = -1; ext = s[i]
win = max(1, round(fps / 15)) # changes this close together count as one
area = lambda m: np.array([m[max(0, i - win):i + 1].any(0).mean() for i in range(n)])
def events(a, limit):
    out, i = [], 0
    while i < n:
        if a[i] > limit: out.append(i); i += win * 2
        else: i += 1
    return out
u, d = events(area(up), 0.25), events(area(down), 0.25)
sec = int(fps)
worst = max((min(sum(i <= e < i + sec for e in u), sum(i <= e < i + sec for e in d)) for i in range(n)), default=0)
print('  brightening at', [round(e / fps, 2) for e in u], 'darkening at', [round(e / fps, 2) for e in d])
print(f'{f}: {n} frames at {fps:g}; largest area brightening together {area(up).max():.0%}, darkening {area(down).max():.0%}; wide flashes in the worst second: {worst}')
print('PASS' if worst <= 3 else 'FAIL', 'no more than three wide flashes in any second')
sys.exit(worst > 3)
