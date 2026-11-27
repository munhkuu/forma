"""Probe: base body only, drape the briefs, report where skin pokes through and how the hem lies."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from mathutils.bvhtree import BVHTree
import build_avatar as B
import garments as G

B.SLIDERS = {}
B.LOOKS = {}
NAME = os.environ.get("PROBE_GARMENT", "under_briefs")
HERE = os.path.dirname(os.path.abspath(__file__))


class Done(Exception):
    pass


def probe(body, shapes, rig, assets, fem):
    sp = G.specs(body, fem)[NAME]
    t = G.make_template(NAME, sp, body)
    var = G.Variant(body, shapes["base"])
    P, lift = G.place(t, var, 0.0, [])
    print("[probe] verts", len(P), "crotch", round(body.crotch, 4), "legs cut", round(sp.get("legs", 0), 4), "s", round(body.s, 3))
    names = {G.TORSO: "torso", G.LEG_L: "legL", G.LEG_R: "legR"}
    tris = []
    for f in t.faces:
        for k in range(1, len(f) - 1):
            tris.append((f[0], f[k], f[k + 1]))
    gb = BVHTree.FromPolygons([tuple(p) for p in P], tris)
    skin = var.skin
    sb = var.surface(True)
    # 1. garment sample points under the skin
    T = np.array(tris)
    pts = [P, P[T].mean(1)]
    for a, b in ((0, 1), (1, 2), (2, 0)):
        pts.append((P[T[:, a]] + P[T[:, b]]) / 2)
    Q = np.concatenate(pts)
    d = G.standoff(sb, Q)
    bad = d < 0.0003
    print("[probe] garment samples under/at skin (<0.3mm):", int(bad.sum()), "of", len(Q), " min", round(float(d.min()) * 1000, 2), "mm")
    for q, dd in sorted(zip(Q[bad].tolist(), d[bad].tolist()), key=lambda x: x[1])[:25]:
        print("   x %.3f y %.3f z %.3f  d %.2f mm  (z-crotch %.1f mm)" % (q[0], q[1], q[2], dd * 1000, (q[2] - body.crotch) * 1000))
    # 2. skin vertices outside the garment
    out = []
    for i in np.nonzero(body.isbody)[0]:
        loc, nrm, fi, dist = gb.find_nearest(skin[i], 0.02)
        if loc is None:
            continue
        v = skin[i] - np.array(loc)
        sd = float(v @ np.array(nrm))
        if sd > 0.0 and abs(sd) > 0.9 * np.linalg.norm(v):
            out.append((sd, i))
    print("[probe] skin verts outside the garment:", len(out))
    for sd, i in sorted(out, reverse=True)[:30]:
        print("   v%d x %.3f y %.3f z %.3f out %.2f mm part %s (z-crotch %.1f mm)" % (i, *skin[i], sd * 1000, names.get(body.part[i], body.part[i]), (skin[i, 2] - body.crotch) * 1000))
    # 3. the hem: rim vertices below the crotch + 3 cm
    rim = G.rim(t)
    low = rim & (P[:, 2] < body.crotch + 0.03)
    idx = np.nonzero(low)[0]
    print("[probe] leg hem rim verts", len(idx), "P0 z min/max", t.P0[idx, 2].min().round(4), t.P0[idx, 2].max().round(4),
          " placed z min/max", P[idx, 2].min().round(4), P[idx, 2].max().round(4))
    mv = np.linalg.norm(P[idx] - t.S0[idx], axis=1)
    for i in idx[np.argsort(-mv)][:15]:
        print("   rim v%d S0 (%.3f %.3f %.3f) -> P (%.3f %.3f %.3f) moved %.1f mm part %s" % (i, *t.S0[i], *P[i], np.linalg.norm(P[i] - t.S0[i]) * 1000, names.get(t.part[i], t.part[i])))
    print("[probe] hem parts:", {names.get(k, k): int((t.part[idx] == k).sum()) for k in np.unique(t.part[idx])})
    import json
    keep = body.isbody[body.tris].all(1)
    json.dump(dict(P=P.tolist(), tris=T.tolist(), skin=skin.tolist(), btris=body.tris[keep].tolist()),
              open(os.path.join(HERE, NAME + "-" + B.SEX + ".json"), "w"))
    raise Done()


G.build = probe
try:
    B.build()
except Done:
    print("[probe] done")
