import sys, bpy, numpy as np
for p in sys.argv[1:]:
    im = bpy.data.images.load(p); w, h = im.size
    a = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(a)
    np.save(p[:-4] + '.npy', a.reshape(h, w, 4)[::-1])  # top row first, RGBA
