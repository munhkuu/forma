"""Draw a probe's garment (front, side and back views) over the body outline with Pillow. usage: view.py in.json out.png"""
import json, sys
from PIL import Image, ImageDraw
d = json.load(open(sys.argv[1]))
P, T, S, BT = d["P"], d["tris"], d["skin"], d["btris"]
zs = [p[2] for p in P]
z0, z1 = (float(sys.argv[3]), float(sys.argv[4])) if len(sys.argv) > 4 else (min(zs) - 0.25, max(zs) + 0.1)
SP = float(sys.argv[5]) if len(sys.argv) > 5 else 0.6
W, H = 520, int(520 * (z1 - z0) / SP)
img = Image.new("RGB", (W * 3, H), "white")
dr = ImageDraw.Draw(img)
def view(k, ax, sign, depth, dsign):
    def xy(p):
        return (k * W + W / 2 + sign * p[ax] * W / SP, H - (p[2] - z0) / (z1 - z0) * H)
    items = []
    for tris, V, col in ((BT, S, None), (T, P, (40, 40, 60))):
        for a, b, c in tris:
            pa, pb, pc = V[a], V[b], V[c]
            if not (z0 < pa[2] < z1):
                continue
            ux, uy, uz = (pb[i] - pa[i] for i in range(3)); vx, vy, vz = (pc[i] - pa[i] for i in range(3))
            n = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
            ln = (n[0] ** 2 + n[1] ** 2 + n[2] ** 2) ** 0.5 or 1
            f = dsign * n[depth] / ln
            if f <= 0:
                if col is None:
                    continue
                f = -f
            g = int(120 + 120 * f)
            c_ = (g, int(g * 0.85), int(g * 0.75)) if col is None else tuple(int(x + 90 * f) for x in col)
            items.append((dsign * (pa[depth] + pb[depth] + pc[depth]) - (0 if col is None else -0.004), [xy(pa), xy(pb), xy(pc)], c_))
    for _d, poly, c_ in sorted(items, key=lambda t: t[0]):
        dr.polygon(poly, fill=c_)
view(0, 0, 1, 1, -1)   # front: looking along +y, sees faces with normal -y
view(1, 1, 1, 0, 1)    # side from +x
view(2, 0, -1, 1, 1)   # back
img.save(sys.argv[2])
