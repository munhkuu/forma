"""Body-only slider preview: front + side of the base, every slider at +-1 and a few combos, as one contact sheet.

Run: blender -b -P blender/preview_sliders.py -- female /tmp/out   (~30 s; writes sheet_<sex>.png)
Env: TORSO=1 (torso close-up), ONLY=base,hips+,... (pick tiles), COLS=n.
"""
import bpy, sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_avatar as B
from bl_ext.user_default.mpfb.services.humanservice import HumanService

OUT = sys.argv[sys.argv.index('--') + 2]
B.clear_scene()
bm = HumanService.create_human(macro_detail_dict=json.loads(json.dumps(B.MACRO)))
B.load_slider_targets(bm)
rig = HumanService.add_builtin_rig(bm, 'game_engine')
base = np.array(B.mix_coords(bm)).reshape(-1, 3)
var = {}
for s, (plus, minus) in B.SLIDERS.items():
    for sign, r in (('+', plus), ('-', minus)):
        B.apply_recipe(bm, r, True); co = B.mix_coords(bm)
        if 'blend' in r: co = B.blend(bm, base.ravel().tolist(), co, *r['blend'])
        var[s + sign] = np.array(co).reshape(-1, 3) - base; B.apply_recipe(bm, r, False)

# measurements, the same way the build does
body = B.garments.Body(bm, rig, base.ravel().tolist())
body_idx = [int(i) for i in body.isbody.nonzero()[0]]
trunk = set(int(i) for i in (body.isbody & ~np.isin(body.part, B.garments.ARMS + (B.garments.HAND,))).nonzero()[0])
faces = [vs for vs in body.polys if all(i in trunk for i in vs)]
ng = bm.vertex_groups['nipple'].index
nip = [v.index for v in bm.data.vertices if any(g.group == ng and g.weight > 0.5 for g in v.groups)]
mb = B.measure(base.ravel().tolist(), faces, body_idx, nip)
print('[pv] base', {k: round(mb[k] * 100, 1) for k in ('height', 'chest', 'waist', 'hips')})
for k, d in var.items():
    m = B.measure((base + d).ravel().tolist(), faces, body_idx, nip)
    print('[pv]', k.ljust(11), {q: round((m[q] - mb[q]) * 100, 1) for q in ('chest', 'waist', 'hips')})

keep = np.array([i in set(body_idx) for i in range(len(base))])
COMBOS = [('base', {})] + [(k, {k: 1}) for k in var] + [
    ('screenshot', {'chest+': 1, 'waist-': 0.88, 'hips+': 0.58, 'shoulders-': 0.48}),
    ('all+', {'weight+': 1, 'shoulders+': 1, 'chest+': 1, 'waist+': 1, 'hips+': 1}),
    ('all-', {'weight-': 1, 'shoulders-': 1, 'chest-': 1, 'waist-': 1, 'hips-': 1}),
]
# body-only mesh to render
faces_all = [p for p in body.polys if all(keep[i] for i in p)]
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'SINGLE'
sc.display.shading.single_color = (0.75, 0.62, 0.55); RW, RH = (360, 420) if os.environ.get('TORSO') else (300, 420)
sc.render.resolution_x, sc.render.resolution_y = RW, RH
sc.display.shading.show_cavity = True
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 0.95 if os.environ.get('TORSO') else 2.0; sc.camera = cam
me = bpy.data.meshes.new('b'); me.from_pydata(base.tolist(), [], faces_all); me.update()
for p in me.polygons: p.use_smooth = True
ob = bpy.data.objects.new('b', me); sc.collection.objects.link(ob)
lo_, hi_ = base[keep, 2].min(), base[keep, 2].max()
zc = lo_ + (0.6 * (hi_ - lo_) if os.environ.get('TORSO') else (hi_ - lo_) / 2)
tiles = []
for name, mix in COMBOS:
    co = base + sum((w * var[k] for k, w in mix.items()), np.zeros_like(base))
    me.vertices.foreach_set('co', co.ravel()); me.update()
    row = []
    for view, loc, rot in (('front', (0, -6, zc), (1.5708, 0, 0)), ('side', (6, 0, zc), (1.5708, 0, 1.5708))):
        cam.location = loc; cam.rotation_euler = rot
        sc.render.filepath = os.path.join(OUT, 'tmp.png'); bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(os.path.join(OUT, 'tmp.png')); a = np.array(img.pixels[:]).reshape(RH, RW, 4); bpy.data.images.remove(img)
        row.append(a)
    tiles.append((name, np.concatenate(row, 1)))
ONLY = os.environ.get('ONLY')
if ONLY: tiles = [t for t in tiles if t[0] in ONLY.split(',')]
print('[pv] order', [n for n, _ in tiles])
cols = int(os.environ.get('COLS', 5)); h, w = tiles[0][1].shape[:2]; rows = (len(tiles) + cols - 1) // cols
sheet = np.ones((rows * h, cols * w, 4))
for i, (n, t) in enumerate(tiles):
    r, c = divmod(i, cols); sheet[(rows - 1 - r) * h:(rows - r) * h, c * w:(c + 1) * w] = t
im = bpy.data.images.new('sheet', cols * w, rows * h, alpha=True); im.pixels = sheet.ravel().tolist()
im.filepath_raw = os.path.join(OUT, 'sheet_%s.png' % B.SEX); im.file_format = 'PNG'; im.save()
print('[pv] saved', im.filepath_raw)
