# Realism test (booth overview)
Film-quality (Blender Cycles) render of the Command Center room from the live overview camera, composited
over the live arena frame, with the live screens pasted back through a mask.
1. `npm run build`
2. `python3 -I tools/lab/realism/export_room.py dist <out>` -> room.glb, meta.json, today.png, arena.png (uses the test hook `__hr.exportRoom()`)
3. `python -m venv bl && bl/bin/pip install bpy` then `bl/bin/python tools/lab/realism/render_room.py <out> 1600 900 400` (about 3.5 min on 2 CPU cores)
4. `bl/bin/python tools/lab/realism/exr2npy.py <out>/room_1600.exr <out>/mask_1600.exr`
5. `python3 tools/lab/realism/compose.py <out> 1600 1.7` -> film_1600.png
