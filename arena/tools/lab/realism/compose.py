"""Composite the Cycles room over the browser's arena frame. usage: python3 compose.py <dir> <W> [exposure]"""
import sys, os
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
import cv2, numpy as np
d, W = sys.argv[1], int(sys.argv[2]); EXPO = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
room = np.load(f'{d}/room_{W}.npy')[..., [2, 1, 0, 3]]  # to BGR + alpha
mask = np.load(f'{d}/mask_{W}.npy')[..., 0]
H = room.shape[0]
today = cv2.resize(cv2.imread(f'{d}/today.png'), (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
arena = cv2.resize(cv2.imread(f'{d}/arena.png'), (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
rgb, a = room[..., :3] * EXPO, np.clip(room[..., 3:4], 0, 1)
# bloom on the linear picture (quarter size), like the site's lens
small = cv2.resize(np.clip(rgb - 1.0, 0, 40), (W // 4, H // 4), interpolation=cv2.INTER_AREA)
glow = cv2.resize(cv2.GaussianBlur(small, (0, 0), W / 160) + 0.5 * cv2.GaussianBlur(small, (0, 0), W / 40), (W, H), interpolation=cv2.INTER_LINEAR)
rgb = rgb + 0.35 * glow
def aces(x):  # the site's filmic curve (fitted)
    x = x * 0.6
    return np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)
srgb = np.power(aces(rgb), 1 / 2.2)
out = arena * (1 - a) + srgb  # the render is premultiplied
m = np.clip(mask, 0, 1)[..., None]
out = out * (1 - m) + today * m  # the live screens, cut by whatever stands in front of them
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
r = np.hypot((xx / W - 0.5), (yy / H - 0.5)) / 0.7071
out *= (1 - 0.32 * np.clip((r - 0.45) / 0.55, 0, 1) ** 2)[..., None]
cv2.imwrite(f'{d}/film_{W}.png', np.clip(out * 255, 0, 255).astype(np.uint8))
cv2.imwrite(f'{d}/today_{W}.png', (today * 255).astype(np.uint8))
print('alpha mean', float(a.mean()), 'mask mean', float(m.mean()), 'room mean lin', float(rgb.mean()))
