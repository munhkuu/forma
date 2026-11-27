"""Garments for the FORMA avatar, made from the MakeHuman body (imported by build_avatar.py).

A garment starts as a template cut out of the base body: the faces it covers, trimmed by cut functions at the
neckline, hems and cuffs. Skirts and dresses continue below the hips as a tube. Every surface vertex is tied to the
body (closest triangle + barycentric weights), so the garment can be rebuilt on each slider variant:

1. put every vertex back on the variant's skin and push it out along the normal by the garment's offset;
2. drape: around the torso, each horizontal slice is made convex (fabric bridges the hollow between the breasts and
   the small of the back) and may only come in slowly going down (it hangs from the bust, shoulder blades and seat;
   `taper` is that slope in m/m, negative flares out). Legs and sleeves do the same around their bone axis;
3. layering: what is worn underneath (built first) is part of the shape the fabric drapes over.

The shape keys are those variants, plus "ease": the garment EASE_KEY bigger round, which the app mixes in per size,
and for tops and outerwear "over": the garment over the layers under it sized up a key, mixed in as much as they are.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

EASE_KEY = 0.10  # girth the "ease" shape key adds (m)
DZ = 0.01        # field row height (m)
NT = 96          # field angle bins
GAP = 0.005      # clearance over a layer underneath (m)
GAP_UNDER = 0.002  # over underwear, which is thin and hugs the skin: a full GAP shows its hem as a step
REACH = 0.02     # how far (on the skin) a layer underneath still counts
CENTER_ROWS = 15  # field rows the torso centre line is averaged over (odd); 41 stood a slip dress 2 cm further off the back

TORSO, LEG_L, LEG_R, ARM_L, ARM_R, HAND, HEAD, FOOT = range(8)
LEGS = (LEG_L, LEG_R)
ARMS = (ARM_L, ARM_R)
TUBE = -1  # template vertex that hangs on the torso field (skirts) instead of following the skin
LTUBE = {LEG_L: -2, LEG_R: -3}  # ... or below a leg (trousers longer than the leg skin, which ends above the ankle)
CROTCH_ROOM = 0.006  # extra offset right at the crotch for anything with legs, so it clears the crease


def bone_part(name):
    if name in ("thigh_l", "calf_l"):
        return LEG_L
    if name in ("thigh_r", "calf_r"):
        return LEG_R
    if name in ("upperarm_l", "lowerarm_l"):
        return ARM_L
    if name in ("upperarm_r", "lowerarm_r"):
        return ARM_R
    if name.startswith(("hand", "index", "middle", "ring", "pinky", "thumb")):
        return HAND
    if name in ("neck_01", "head"):
        return HEAD
    if name.startswith(("foot", "ball")):
        return FOOT
    return TORSO


def smooth01(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- body

class Body:
    """The base body: skin triangles, bone weights, body parts and landmarks (Blender axes: z up, front is -y)."""

    def __init__(self, obj, rig, coords):
        me = obj.data
        n = len(me.vertices)
        self.bones = [b.name for b in rig.data.bones]
        bidx = {name: i for i, name in enumerate(self.bones)}
        g2b = {vg.index: bidx[vg.name] for vg in obj.vertex_groups if vg.name in bidx}
        body_g = obj.vertex_groups["body"].index
        jnames = {vg.index: vg.name for vg in obj.vertex_groups if vg.name.startswith("joint-")}
        nip_g = obj.vertex_groups["nipple"].index
        W = np.zeros((n, len(self.bones)), np.float32)
        isbody = np.zeros(n, bool)
        nipple = np.zeros(n, bool)
        joints = {}
        for v in me.vertices:
            for g in v.groups:
                b = g2b.get(g.group)
                if b is not None:
                    W[v.index, b] = g.weight
                elif g.group == body_g and g.weight > 0.5:
                    isbody[v.index] = True
                elif g.group in jnames and g.weight > 0.5:
                    joints.setdefault(jnames[g.group], []).append(v.index)
                if g.group == nip_g and g.weight > 0.1:
                    nipple[v.index] = True
        self.W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
        self.part = np.array([bone_part(self.bones[i]) for i in W.argmax(1)])
        self.isbody = isbody
        self.joint_idx = {k: np.array(v) for k, v in joints.items()}
        self.polys = [tuple(p.vertices) for p in me.polygons if all(isbody[i] for i in p.vertices)]
        tris = []
        for vs in self.polys:
            for k in range(1, len(vs) - 1):
                tris.append((vs[0], vs[k], vs[k + 1]))
        self.tris = np.array(tris)
        self.V = np.asarray(coords, float).reshape(-1, 3)
        self.bvh = BVHTree.FromPolygons([tuple(c) for c in self.V], self.tris.tolist())
        self.nipple = nipple
        nb = [set() for _ in range(n)]
        for vs in self.polys:
            for k in range(len(vs)):
                nb[vs[k]].add(vs[k - 1])
                nb[vs[k - 1]].add(vs[k])
        self.adj = [np.array(sorted(x), int) for x in nb]

    def landmarks(self, measures):
        V, isbody = self.V, self.isbody
        zb = V[isbody, 2]
        self.ground, self.H = zb.min(), zb.max() - zb.min()
        self.s = self.H / 1.7  # landmark offsets below are for a 1.7 m body
        self.chest = measures["chestZ"] + self.ground
        self.waist = measures["waistZ"] + self.ground
        self.hips = measures["hipsZ"] + self.ground
        mid = isbody & (np.abs(V[:, 0]) < 0.015) & (self.part == TORSO) & (V[:, 2] < self.hips)
        self.crotch = V[mid, 2].min()
        # round the hip joints MakeHuman gives skin above the crotch to the thighs; for clothes that is torso
        self.part[np.isin(self.part, LEGS) & (V[:, 2] > self.crotch + 0.01)] = TORSO
        j = self.joints(V)
        self.neck = j["neck"][2]
        self.shoulder = j["shoulder_l"][2]
        self.armpit = self.shoulder - 0.095 * self.s
        # likewise the side of the chest below the armpit is weighted to the upper arm: for clothes it is torso,
        # or the torso's hull and the sleeve's field meet in a crease across the bust
        for arm in ARMS:
            lm = limbs(j)[arm]
            sel = np.nonzero(isbody & (self.part == arm) & (V[:, 2] < self.armpit))[0]
            t = lm.coords(V[sel])[0]
            self.part[sel[t < 0.06 * self.s]] = TORSO
        self.knee = j["knee_l"][2]
        self.ankle = j["ankle_l"][2]
        self.center = torso_center(self, V)
        # skin details flattened (on the exported body too) so they don't print through clothes: the nipples,
        # and the front of the crotch
        y_c = self.center(V[:, 2])
        crotch = (isbody & (self.part == TORSO) & (np.abs(V[:, 0]) < 0.06 * self.s) & (V[:, 1] < y_c)
                  & (V[:, 2] < self.hips + 0.05 * self.s) & (V[:, 2] > self.crotch - 0.02))
        self.soften_idx = np.nonzero((self.nipple | crotch) & isbody)[0]
        self.soften_nb = [self.adj[i] for i in self.soften_idx]

    def drape_skin(self, V, passes=12):
        """The body smoothed (Taubin: shrink, then grow back) for clothes to drape over: ribs, abs, knees and the
        like don't print through fabric. Head, hands and feet are left alone."""
        if not hasattr(self, "_drape_idx"):
            idx = np.nonzero(self.isbody & ~np.isin(self.part, (HEAD, HAND, FOOT)))[0]
            self._drape_idx = idx
            self._drape_nb = [self.adj[i] for i in idx]
            self._drape_flat = np.concatenate(self._drape_nb)
            self._drape_ptr = np.cumsum([0] + [len(a) for a in self._drape_nb])[:-1]
            self._drape_cnt = np.array([len(a) for a in self._drape_nb])[:, None]
        V = V.copy()
        idx = self._drape_idx
        for _ in range(passes):
            for lam in (0.5, -0.53):
                mean = np.add.reduceat(V[self._drape_flat], self._drape_ptr, axis=0) / self._drape_cnt
                V[idx] += lam * (mean - V[idx])
        return V

    def soften(self, V):
        """Stretch the skin flat over the softened patches like a membrane held at their rim."""
        V = np.asarray(V, float).reshape(-1, 3).copy()
        idx, nbs = self.soften_idx, self.soften_nb
        for _ in range(120):
            V[idx] = np.array([V[a].mean(0) for a in nbs])
        return V

    def joints(self, V):
        """Joint centres (from MakeHuman's joint helper cubes), so limbs follow every body shape."""
        c = lambda name: V[self.joint_idx[name]].mean(0)
        out = {"neck": c("joint-neck")}
        for s in ("l", "r"):
            out["shoulder_" + s] = c("joint-%s-shoulder" % s)
            out["elbow_" + s] = c("joint-%s-elbow" % s)
            out["wrist_" + s] = c("joint-%s-hand" % s)
            out["hip_" + s] = c("joint-%s-upper-leg" % s)
            out["knee_" + s] = c("joint-%s-knee" % s)
            out["ankle_" + s] = c("joint-%s-ankle" % s)
        return out

    def weights_at(self, tri, bary):
        return (self.W[self.tris[tri]] * bary[:, :, None]).sum(1)


def torso_center(body, V):
    """Centre line of the torso (and of both legs together below the crotch): y per field row, x = 0."""
    keep = body.isbody & np.isin(body.part, (TORSO, LEG_L, LEG_R))
    z, y = V[keep, 2], V[keep, 1]
    rows = int(math.ceil((V[:, 2].max() - body.ground) / DZ)) + 2
    zi = np.clip(((z - body.ground) / DZ).astype(int), 0, rows - 1)
    lo = np.full(rows, np.inf)
    hi = np.full(rows, -np.inf)
    np.minimum.at(lo, zi, y)
    np.maximum.at(hi, zi, y)
    ok = np.isfinite(lo)
    mid = np.where(ok, (lo + hi) / 2, 0)
    idx = np.arange(rows)
    mid = np.interp(idx, idx[ok], mid[ok])
    # smoothed over ~15 cm: the bust (and the seat) move the front (back) out by several cm over a few rows, and a
    # centre that followed them would move with them, so "come in at most taper going down" measured from it let the
    # fabric drop into the fold under the bust and under the seat
    mid = np.convolve(np.pad(mid, CENTER_ROWS // 2, mode="edge"), np.ones(CENTER_ROWS) / CENTER_ROWS, mode="valid")
    ground = body.ground
    return lambda zz: np.interp((np.asarray(zz) - ground) / DZ, idx, mid)


def vertex_normals(V, tris):
    a, b, c = V[tris[:, 0]], V[tris[:, 1]], V[tris[:, 2]]
    fn = np.cross(b - a, c - a)
    N = np.zeros_like(V)
    for k in range(3):
        np.add.at(N, tris[:, k], fn)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


# ---------------------------------------------------------------- limb frames

class Limb:
    """A two-bone limb axis (hip-knee-ankle or shoulder-elbow-wrist) with cylinder coordinates round it.

    t is the length along the axis from the top joint; phi = 0 faces `outward`, so the UV seam (phi = +-pi) is on the
    inside of the leg and the underside of the arm."""

    def __init__(self, a, b, c, outward):
        self.J = [np.asarray(a), np.asarray(b), np.asarray(c)]
        self.L = [np.linalg.norm(self.J[1] - self.J[0]), np.linalg.norm(self.J[2] - self.J[1])]
        self.ax, self.o, self.f = [], [], []
        for k in range(2):
            ax = (self.J[k + 1] - self.J[k]) / self.L[k]
            o = outward - ax * np.dot(outward, ax)
            o /= np.linalg.norm(o)
            self.ax.append(ax)
            self.o.append(o)
            self.f.append(np.cross(ax, o))

    def coords(self, P):
        """(t, phi, r, segment, u) for points P."""
        best = None
        for k in range(2):
            d = P - self.J[k]
            u = np.clip(d @ self.ax[k], -0.3 if k == 0 else 0, self.L[k] if k == 0 else self.L[k] + 0.3)
            rad = d - np.outer(u, self.ax[k])
            dist = np.linalg.norm(rad, axis=1)
            if best is None:
                best = [np.full(len(P), k), u, rad, dist]
            else:
                closer = dist < best[3]
                best[0][closer] = k
                best[1][closer] = u[closer]
                best[2][closer] = rad[closer]
                best[3][closer] = dist[closer]
        seg, u, rad, r = best
        o = np.where(seg[:, None] == 0, self.o[0], self.o[1])
        f = np.where(seg[:, None] == 0, self.f[0], self.f[1])
        phi = np.arctan2((rad * f).sum(1), (rad * o).sum(1))
        t = np.where(seg == 0, u, self.L[0] + u)
        return t, phi, r, seg, u

    def point(self, seg, u, phi, r):
        J = np.where(seg[:, None] == 0, self.J[0], self.J[1])
        ax = np.where(seg[:, None] == 0, self.ax[0], self.ax[1])
        o = np.where(seg[:, None] == 0, self.o[0], self.o[1])
        f = np.where(seg[:, None] == 0, self.f[0], self.f[1])
        return J + ax * u[:, None] + (o * np.cos(phi)[:, None] + f * np.sin(phi)[:, None]) * r[:, None]


def limbs(j):
    out = {}
    for side, sign, leg, arm in (("l", 1.0, LEG_L, ARM_L), ("r", -1.0, LEG_R, ARM_R)):
        out[leg] = Limb(j["hip_" + side], j["knee_" + side], j["ankle_" + side], np.array([sign, 0, 0.0]))
        out[arm] = Limb(j["shoulder_" + side], j["elbow_" + side], j["wrist_" + side], np.array([sign * 0.3, 0, 1.0]))
    return out


# ---------------------------------------------------------------- the fabric field

def convex_hull(pts):
    order = np.lexsort((pts[:, 1], pts[:, 0]))
    P = pts[order]

    def half(seq):
        h = []
        for i in seq:
            while len(h) >= 2:
                o, a = P[h[-2]], P[h[-1]]
                if (a[0] - o[0]) * (P[i][1] - o[1]) - (a[1] - o[1]) * (P[i][0] - o[0]) <= 0:
                    h.pop()
                else:
                    break
            h.append(i)
        return h

    lo = half(range(len(P)))
    up = half(range(len(P) - 1, -1, -1))
    return P[lo[:-1] + up[:-1]]


def hull_radius(R, cos, sin):
    """Radius of the convex hull of the row's points along each bin direction."""
    pts = np.stack([R * cos, R * sin], 1)
    H = convex_hull(pts)
    if len(H) < 3:
        return R
    E = np.roll(H, -1, 0) - H
    det = -cos[:, None] * E[None, :, 1] + sin[:, None] * E[None, :, 0]
    with np.errstate(divide="ignore", invalid="ignore"):
        s = (-H[None, :, 0] * E[None, :, 1] + H[None, :, 1] * E[None, :, 0]) / det
        u = (cos[:, None] * H[None, :, 1] - sin[:, None] * H[None, :, 0]) / det
    ok = (u >= -1e-9) & (u <= 1 + 1e-9) & (s > 0) & np.isfinite(s)
    s = np.where(ok, s, np.inf).min(1)
    return np.where(np.isfinite(s), s, R)


class Field:
    """Fabric radius on a (row, angle) grid round an axis. Rows run downwards with spacing `step` (m)."""

    def __init__(self, rows, step, nt=NT):
        self.R = np.zeros((rows, nt))
        self.step = step
        self.nt = nt
        self.th = -math.pi + (np.arange(nt) + 0.5) * (2 * math.pi / nt)

    def add(self, row, phi, r):
        ri = np.round(row).astype(int)
        ti = np.floor((phi + math.pi) / (2 * math.pi) * self.nt).astype(int) % self.nt
        ok = (ri >= 0) & (ri < len(self.R))
        np.maximum.at(self.R, (ri[ok], ti[ok]), r[ok])

    def solve(self, hull, slope, up=None):
        """Fill gaps round each row, make rows convex, then let every row come in at most slope[row] * step.
        With `up`, rows also come in at most up[row] * step going upwards (stiff cloth bridges hollows above a
        high point, like the upper chest above the bust)."""
        R = self.R
        real = R > 0
        cos, sin = np.cos(self.th), np.sin(self.th)
        for i in range(len(R)):
            has = R[i] > 0
            if has.sum() >= 3 and not has.all():
                R[i] = np.interp(self.th, self.th[has], R[i][has], period=2 * math.pi)
            if hull and has.sum() >= 3:
                R[i] = np.maximum(R[i], hull_radius(R[i], cos, sin))
        # only cloth hangs on: a cell filled in round its row (above a slip dress's low back, where the row only has
        # the front) is no fabric, and carried down it stood the back 4 cm off the body
        hold = real.copy()
        for i in range(1, len(R)):
            prev = np.where(hold[i - 1], R[i - 1], 0.0)
            floor = prev - slope[i] * self.step
            hold[i] |= (prev > 0) & (floor > R[i])
            R[i] = np.where(prev > 0, np.maximum(R[i], floor), R[i])
        if up is not None:
            hold = real.copy()
            for i in range(len(R) - 2, -1, -1):
                below = np.where(hold[i + 1], R[i + 1], 0.0)
                ceil = below - up[i] * self.step
                hold[i] |= (below > 0) & (R[i] > 0) & (ceil > R[i])
                R[i] = np.where((below > 0) & (R[i] > 0), np.maximum(R[i], ceil), R[i])

    def bridge(self, i0):
        """From row i0 down, each angle's hollows are filled level with the lower of the high points above and below
        them: cloth falls straight down from the belly onto the thighs rather than into the hollow between. (A
        straight line from one high point to the next instead ran from the waist to a flared hem: a cone.)"""
        R = self.R[i0:]
        above = np.maximum.accumulate(R, 0)
        below = np.maximum.accumulate(R[::-1], 0)[::-1]
        R[:] = np.where(R > 0, np.maximum(R, np.minimum(above, below)), R)

    def blurred(self, passes=3):
        """A copy with the grid's steps taken out: as a floor under smoothed cloth the raw cells show as facets."""
        out = Field(len(self.R), self.step, self.nt)
        R = self.R.copy()
        for _ in range(passes):
            R = (np.roll(R, 1, 1) + R + np.roll(R, -1, 1)) / 3
            E = np.pad(R, ((1, 1), (0, 0)), mode="edge")
            R = (E[:-2] + E[1:-1] + E[2:]) / 3
        out.R = R
        return out

    def sample(self, row, phi):
        R = self.R
        rf = np.clip(row, 0, len(R) - 1)
        r0 = np.floor(rf).astype(int)
        r1 = np.minimum(r0 + 1, len(R) - 1)
        a = rf - r0
        tf = (phi + math.pi) / (2 * math.pi) * self.nt - 0.5
        t0 = np.floor(tf).astype(int)
        b = tf - t0
        t0 %= self.nt
        t1 = (t0 + 1) % self.nt
        top = R[r0, t0] * (1 - b) + R[r0, t1] * b
        bot = R[r1, t0] * (1 - b) + R[r1, t1] * b
        return top * (1 - a) + bot * a


# ---------------------------------------------------------------- templates

class Template:
    """A garment's mesh on the base body, and how each of its vertices follows the body."""

    def __init__(self, name, spec, body, bm, tube, ribbon=()):
        self.name, self.spec = name, spec
        bm.verts.index_update()
        n = len(bm.verts)
        self.P0 = np.array([v.co[:] for v in bm.verts])
        self.faces = [[v.index for v in f.verts] for f in bm.faces]
        self.edges = np.array([[e.verts[0].index, e.verts[1].index] for e in bm.edges])
        self.tri = np.zeros(n, int)
        self.bary = np.zeros((n, 3))
        self.part = np.zeros(n, int)
        self.tube_th = np.zeros(n)
        self.tube_z = np.zeros(n)
        self.parent = np.arange(n)  # leg tube vertices: the leg vertex they hang from
        self.ribbon = np.array([v in ribbon for v in bm.verts], bool)  # straps: offset from the skin, no drape
        tube = tube or {}
        for v in bm.verts:
            i = v.index
            if v in tube:
                code, th, z, par = tube[v]
                self.part[i] = code
                self.tube_th[i], self.tube_z[i] = th, z
                if par is not None:
                    self.parent[i] = par.index
                continue
            loc, _nrm, fi, _d = body.bvh.find_nearest(v.co)
            self.tri[i] = fi
            self.bary[i] = barycentric(np.array(loc), body.V[body.tris[fi]])
        surf = self.part >= 0
        dom = body.tris[self.tri[surf], np.argmax(self.bary[surf], 1)]
        p = body.part[dom]
        # the foot bones' skin reaches up the shin (higher on the man than the 6 % the leg hems allow for): on a
        # trouser leg that is leg, not torso. As torso it was draped round the body's centre line: a step and
        # torn faces above the ankle of the man's leggings
        foot = (p == FOOT) & (self.P0[surf, 2] < body.knee)
        p[foot] = np.where(self.P0[surf, 0][foot] > 0, LEG_L, LEG_R)
        p[np.isin(p, (HEAD, HAND, FOOT))] = TORSO
        self.part[surf] = p
        self.neighbors = [np.array(a, int) for a in adjacency(n, self.edges)]
        self.surf_nb = [a[self.part[a] >= 0] for a in self.neighbors]
        self.S0 = (body.V[body.tris[self.tri]] * self.bary[:, :, None]).sum(1)
        self.under_map = {}
        self.offsets(body)

    def map_under(self, other):
        """For each of my skin points, the nearest skin point of a garment underneath (and whether it's near)."""
        if other.name not in self.under_map:
            surf = np.nonzero(other.part >= 0)[0]
            kd = KDTree(len(surf))
            for k, i in enumerate(surf):
                kd.insert(other.S0[i], k)
            kd.balance()
            idx = np.zeros(len(self.P0), int)
            ok = np.zeros(len(self.P0), bool)
            for i in np.nonzero(self.part >= 0)[0]:
                _co, k, d = kd.find(self.S0[i])
                idx[i], ok[i] = surf[k], d < REACH
            self.under_map[other.name] = (idx, ok)
        return self.under_map[other.name]

    def offsets(self, body):
        """Offset of every surface vertex from the skin (m)."""
        sp = self.spec
        off = np.full(len(self.P0), float(sp["off"]))
        self.cuff = np.zeros(len(self.P0))  # 1 at a long sleeve's rib cuff, which hugs the wrist
        if sp.get("sleeve"):
            for arm, lm in limbs(body.joints(body.V)).items():
                sel = self.part == arm
                if sel.any():
                    t = lm.coords(self.P0[sel])[0]
                    end = sleeve_length(lm, sp["sleeve"])
                    off[sel] = sp.get("sleeve_off", sp["off"]) + sp.get("sleeve_flare", 0) * np.clip(t / end, 0, 1)
                    if sp["sleeve"] > 1.5:
                        c = smooth01(end - 0.09 * body.s, end - 0.03 * body.s, t)
                        off[sel] = off[sel] * (1 - c) + min(off[sel].min(), 0.004) * c
                        self.cuff[sel] = c
        if "leg_off" in sp:
            off[np.isin(self.part, LEGS)] = sp["leg_off"]
        if "legs" in sp:
            c = np.array([0, float(body.center(body.crotch)), body.crotch])
            off += CROTCH_ROOM * np.exp(-(np.linalg.norm(self.P0 - c, axis=1) / 0.04) ** 2)
        self.off = off

    def tube_weights(self, body):
        """Skirts and dress hems: pelvis at the hips, then more and more of the nearer thigh."""
        bi = {b: i for i, b in enumerate(body.bones)}
        sel = self.part == TUBE
        Wt = np.zeros((sel.sum(), len(body.bones)), np.float32)
        z = self.tube_z[sel]
        top, hem = self.spec["join"], self.spec["hem"]
        # already part thigh at the join, like the skin there, or a striding thigh pushes through; a narrow
        # tube has nowhere to go but with the legs (all the way by the knee: the slip dress, at 0.6, let the back
        # leg in a stride through from mid-thigh down), a flared one swings free of them
        narrow = self.spec.get("flare", 0) <= 0.12
        kmax = 1.0 if narrow else 0.6
        end = max(body.knee, hem) if narrow else hem
        k = 0.3 + (kmax - 0.3) * np.clip((top - z) / max(top - end, 1e-6), 0, 1) ** 0.6
        wl = np.clip(0.5 + np.sin(self.tube_th[sel]) / 0.9, 0, 1)
        # behind, below the knee, part calf: a bent knee (the back leg in a stride) swung the calf out through the
        # hem, which only followed the thigh
        # Eased in from the knee down to the hem: at the knee it followed the crease behind it, which pinched the
        # back of a narrow dress into a flap
        wc = (0.8 if narrow else 0.5) * smooth01(body.knee + 0.02 * body.s, min(hem, body.knee - 0.06 * body.s), z) \
            * smooth01(0.45 * math.pi, 0.85 * math.pi, np.abs(self.tube_th[sel]))
        Wt[:, bi["pelvis"]] = 1 - k
        Wt[:, bi["thigh_l"]] = k * wl * (1 - wc)
        Wt[:, bi["thigh_r"]] = k * (1 - wl) * (1 - wc)
        Wt[:, bi["calf_l"]] = k * wl * wc
        Wt[:, bi["calf_r"]] = k * (1 - wl) * wc
        return Wt


def sleeve_length(lm, sleeve):
    """'sleeve' is in bones: 0.4 = 40 % of the upper arm, 1.97 = almost to the wrist."""
    return sleeve * lm.L[0] if sleeve <= 1 else lm.L[0] + (sleeve - 1) * lm.L[1]


def barycentric(p, tri):
    a, b, c = tri
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11 = v0 @ v0, v0 @ v1, v1 @ v1
    d20, d21 = v2 @ v0, v2 @ v1
    den = d00 * d11 - d01 * d01
    if abs(den) < 1e-18:
        return np.array([1.0, 0, 0])
    v = (d11 * d20 - d01 * d21) / den
    w = (d00 * d21 - d01 * d20) / den
    return np.array([1 - v - w, v, w])


def adjacency(n, edges):
    nb = [[] for _ in range(n)]
    for a, b in edges:
        nb[a].append(b)
        nb[b].append(a)
    return nb


def cut(bm, f):
    """Keep the part of the mesh where f(co) <= 0; edges crossing zero are split exactly on it."""
    val = {v: f(v.co) for v in bm.verts}
    for e in list(bm.edges):
        a, b = e.verts
        fa, fb = val[a], val[b]
        if (fa < 0 < fb) or (fb < 0 < fa):
            _e, nv = bmesh.utils.edge_split(e, a, fa / (fa - fb))
            val[nv] = 0.0
    eps = 1e-9
    for _ in range(4):  # split every face that has vertices on both sides through two of its zero vertices
        mixed = [fc for fc in bm.faces if any(val[v] > eps for v in fc.verts) and any(val[v] < -eps for v in fc.verts)]
        if not mixed:
            break
        for fc in mixed:
            vs = list(fc.verts)
            zs = [i for i, v in enumerate(vs) if abs(val[v]) <= eps]
            for i in zs:
                for k in zs:
                    if k > i + 1 and not (i == 0 and k == len(vs) - 1):
                        side = [val[vs[m]] for m in range(i + 1, k)]
                        if all(x > eps for x in side) or all(x < -eps for x in side):
                            bmesh.utils.face_split(fc, vs[i], vs[k])
                            break
                else:
                    continue
                break
    kill = [fc for fc in bm.faces if any(val[v] > eps for v in fc.verts)]
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")


def from_body(body, keep_face):
    bm = bmesh.new()
    made = {}
    for vs in body.polys:
        if keep_face(vs):
            for i in vs:
                if i not in made:
                    made[i] = bm.verts.new(body.V[i])
            try:
                bm.faces.new([made[i] for i in vs])
            except ValueError:
                pass
    return bm


def boundary_loops(bm):
    """Every boundary loop, walked against the faces' own winding so new faces below a loop wind the same way."""
    nxt = {}
    for e in bm.edges:
        if e.is_boundary:
            for lp in e.link_faces[0].loops:
                if lp.edge == e:
                    nxt[lp.link_loop_next.vert] = lp.vert
    loops, seen = [], set()
    for start in nxt:
        if start in seen:
            continue
        loop, v = [], start
        while v in nxt and v not in seen:
            seen.add(v)
            loop.append(v)
            v = nxt[v]
        if v is start and len(loop) > 8:
            loops.append(loop)
    return loops


def mean_co(loop, k):
    return sum(v.co[k] for v in loop) / len(loop)


def add_tube(bm, loop, rows, angle, code, parented):
    """Rows of vertices below the loop (one per loop vertex); returns {vert: (code, theta, z, parent)}."""
    th = [angle(v.co) for v in loop]
    tube = {}
    prev = loop
    n = len(loop)
    for z in rows:
        row = []
        for v, t in zip(loop, th):
            nv = bm.verts.new((v.co.x, v.co.y, z))
            tube[nv] = (code, t, z, v if parented else None)
            row.append(nv)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([prev[i], prev[j], row[j], row[i]])
        prev = row
    return tube


def tube_rows(top, bottom, step):
    n = max(3, int(round((top - bottom) / step)))
    return [top - (top - bottom) * (k + 1) / n for k in range(n)]


# ---------------------------------------------------------------- garment specs

def specs(b, fem):
    """Garment shapes on body b, from its landmarks."""
    s = b.s
    rise = lambda k: b.hips + k * (b.waist - b.hips)
    above = lambda k: b.crotch + k * (b.waist - b.crotch)
    crew = (b.neck - 0.035 * s, b.neck + 0.03 * s)
    knee = b.knee
    out = {
        # up to about where jeans sit: at 0.15 the top of the cleft showed above them from behind (a man's higher still)
        "under_briefs": dict(layer="under", top=("z", rise(0.15)), legs=b.crotch - 0.012 * s, off=0.002, taper=6, hull=False),
        # the locked base layer's briefs (src/data/baseLayer.ts), always worn when no briefs are chosen: the same
        # skin-tight brief, mid-rise so it covers the whole seat from behind on both bodies (the product's low rise
        # shows the top of the cleft). Nothing is draped over it (BASE): it sits inside what the briefs leave room for
        "under_base": dict(layer="under", top=("z", rise(float(os.environ.get("FORMA_BASE_RISE", 0.5 if fem else 0.6)))),
                           legs=b.crotch - 0.012 * s, off=0.002, taper=6, hull=False),
        "tee": dict(layer="top", top=("neck",) + crew, hem=above(0.42), sleeve=0.42, sleeve_off=0.007, sleeve_flare=0.012,
                    off=0.006, taper=0.2),
        "longsleeve": dict(layer="top", top=("neck",) + crew, hem=above(0.48), sleeve=1.96, sleeve_off=0.003, off=0.0035,
                           taper=0.7),
        "sweater": dict(layer="top", top=("neck", b.neck - 0.03 * s, b.neck + 0.035 * s), hem=above(0.4), sleeve=1.95,
                        sleeve_off=0.012, sleeve_flare=0.006, off=0.012, taper=0.12, stiff=8),
        "hoodie": dict(layer="top", top=("neck", b.neck - 0.02 * s, b.neck + 0.04 * s), hem=above(0.36), sleeve=1.95,
                       sleeve_off=0.016, sleeve_flare=0.006, off=0.016, taper=0.08, stiff=14),
        "jacket": dict(layer="outer", top=("neck", b.neck - 0.045 * s, b.neck + 0.035 * s), hem=above(0.72), sleeve=1.97,
                       sleeve_off=0.012, off=0.012, taper=0.2, stiff=30, sleeve_slope=0.6),
        "jeans": dict(layer="bottom", top=("z", rise(0.42)), legs=b.ankle - 0.005 * s, off=0.004, leg_off=0.004,
                      leg_slope=0.14, taper=0.5),
        "trousers": dict(layer="bottom", top=("z", rise(0.95)), legs=b.ground + 0.012 * s, off=0.006, leg_off=0.006,
                         leg_slope=0.0, taper=0.8, wide=True),
        "shorts": dict(layer="bottom", top=("z", rise(0.42)), legs=b.crotch - 0.11 * s, off=0.006, leg_off=0.01,
                       leg_slope=0.2, taper=0.6),
        # high-waisted, second-skin leggings: they follow the skin like the briefs
        "leggings": dict(layer="bottom", top=("z", rise(1.0)), legs=b.ankle + 0.01 * s, off=0.002, leg_off=0.002,
                         taper=4, hull=False),
        "skirt": dict(layer="bottom", top=("z", rise(0.9)), join=b.crotch + 0.06 * s, hem=knee - 0.13 * s, off=0.005,
                      taper=0.6, flare=0.2, pleats=(32, 0.01)),
        "slipdress": dict(layer="dress", top=("scoop", b.chest + 0.065 * s, b.armpit - 0.015 * s, b.armpit - 0.045 * s),
                          join=b.crotch + 0.06 * s, hem=knee - 0.2 * s, off=0.004, taper=0.15, flare=0.1, straps=True),
        "knitdress": dict(layer="dress", top=("neck",) + crew, join=b.crotch + 0.06 * s, hem=knee - 0.1 * s, sleeve=1.96,
                          sleeve_off=0.0035, off=0.004, taper=0.5, flare=0.03),
    }
    if fem:
        # a small bra: the top edge well down the upper chest, under the arms and across the back
        out["under_bra"] = dict(layer="under", top=("scoop", b.chest + 0.03 * s, b.chest - 0.005 * s, b.chest - 0.05 * s),
                                # the band sits on the ribcage, low enough that the fullest cup (Chest +) still ends
                                # inside it (just: ~1.5 cm below its fold): a hem across the breast shows as a ledge in
                                # every top over it
                                # gently in under the bust, as a bandeau holds it: at taper 4 (and still at 1.2) it wrapped each breast
                                # into the fold under it, a ball with a ring round its underside. A few smoothing passes
                                # (stiff) take out the crease its drape left down from the fullest point
                                hem=b.chest - 0.095 * s, off=0.0015, taper=0.6, stiff=8)
        # a scoop-neck sports bra / crop top on straps, ending on the ribs, and a one-piece swimsuit cut like it on
        # top, with a high-cut leg (`leg_high`: the hem climbs from the gusset to above the hip line at the side).
        # Both cling.
        out["sportsbra"] = dict(layer="top", top=("scoop", b.chest + 0.075 * s, b.armpit - 0.015 * s, b.armpit - 0.03 * s),
                                hem=b.chest - 0.12 * s, off=0.003, taper=2.0, straps=True)
        out["swimsuit"] = dict(layer="dress", top=("scoop", b.chest + 0.07 * s, b.armpit - 0.015 * s, b.armpit - 0.06 * s),
                               legs=b.crotch - 0.004 * s, leg_high=rise(0.3), off=0.002, taper=6, hull=False, straps=True)
    only = os.environ.get("FORMA_GARMENTS")  # "leggings,swimsuit": build just these (and the underwear) to try a new cut
    if only:
        out = {k: v for k, v in out.items() if k in only.split(",") or v["layer"] == "under"}
    return out


UNDER = {  # the layers each layer drapes over
    "under": (),
    "bottom": ("under",),
    "dress": ("under",),
    "top": ("under", "bottom"),
    "outer": ("under", "bottom", "dress", "top"),
}
# Not draped over: bulky or shaped garments would leave their shape (a hood's bulk, a neckline across the bust) in
# everything worn over them, worn with them or not. The app sizes the outer layer up over them instead ("over").
BULKY = ("sweater", "hoodie", "slipdress")
# never draped over either: the base briefs are worn only when nothing else covers them
BASE = ("under_base",)


def make_template(name, sp, body):
    """Cut the garment's faces out of the base body."""
    V, part = body.V, body.part
    lm = limbs(body.joints(V))
    top = sp["top"]
    z_top = top[1] if top[0] == "z" else max(top[1:]) + 0.01
    z_low = sp.get("legs", sp.get("join", sp.get("hem")))
    sleeve = sp.get("sleeve", 0)
    allowed = {TORSO, HEAD}
    if sleeve:
        allowed |= set(ARMS)
    if "legs" in sp or z_low < body.crotch + 0.02:
        allowed |= set(LEGS)
    if "legs" in sp:
        # the lower shin is weighted to the foot bones (well above the ankle on the man): left out, a trouser leg
        # ended in a ragged edge up the shin, with no clean loop to hang its tube from
        allowed.add(FOOT)
    end = {arm: sleeve_length(lm[arm], sleeve) for arm in ARMS} if sleeve else {}

    def keep(vs):
        for i in vs:
            p = part[i]
            if p not in allowed:
                return False
            z = V[i, 2]
            if z > z_top + 0.04 or z < z_low - 0.04:
                return False
            if p in ARMS and lm[p].coords(V[i:i + 1])[0][0] > end[p] + 0.04:
                return False
            if p == HEAD and z < body.neck - 0.08:
                return False
        return True

    bm = from_body(body, keep)

    # neckline / top edge: z = a + b cos(th) + c cos(2 th) through the front, side and back heights
    if top[0] == "z":
        cut(bm, lambda co: co.z - z_top)
    else:
        if top[0] == "neck":
            zf, zb = top[1], top[2]
            zs = (zf + zb) / 2
        else:
            zf, zs, zb = top[1], top[2], top[3]
        bb = (zf - zb) / 2
        aa = ((zf + zb) / 2 + zs) / 2
        cc = ((zf + zb) / 2 - zs) / 2

        def neckline(co):
            th = math.atan2(co.x, -(co.y - float(body.center(co.z))))
            return co.z - (aa + bb * math.cos(th) + cc * math.cos(2 * th))
        cut(bm, neckline)

    # cuffs
    for arm in end:
        sign = 1 if arm == ARM_L else -1

        def cuff(co, arm=arm, sign=sign):
            if co.x * sign < 0.12 * body.s:
                return -1.0
            t, _phi, r, _s, _u = lm[arm].coords(np.array([co[:]]))
            return float(t[0] - end[arm]) if r[0] < 0.12 else -1.0
        cut(bm, cuff)

    # hems
    tube = None
    if "legs" in sp:
        # the leg skin ends above the ankle (the foot bones take the rest), so longer legs continue as tubes
        zl = sp["legs"]
        # skin-tight legs (leggings) follow the skin all the way down instead
        zc = max(zl, body.ankle + 0.06 * body.s) if sp.get("hull", True) else zl
        # the plain height, never a constant above some line: cut() splits an edge where the value crosses zero
        # by interpolating its ends, and "-1 above the crotch" put the split 99 % of the way down every edge that
        # crossed both lines (a sawtooth hem on the briefs, spikes 1 cm below the cut)
        high = sp.get("leg_high")
        if high is None:
            cut(bm, lambda co: zc - co.z)
        else:
            # a high-cut leg (swimwear): the hem runs from the gusset between the legs up to `high` at the side of
            # the hip. In front it climbs straight along the groin; behind it stays low over the seat and climbs
            # late, so the seat is covered.
            x0 = 0.03 * body.s
            band = body.isbody & (part == TORSO) & (np.abs(V[:, 2] - high) < 0.02 * body.s)
            x1 = 0.96 * float(np.abs(V[band, 0]).max())

            def leg_line(co):
                u = min(max((abs(co.x) - x0) / (x1 - x0), 0.0), 1.0)
                back = float(smooth01(-0.02 * body.s, 0.03 * body.s, co.y - float(body.center(co.z))))
                return zc + (high - zc) * u ** (1.0 + 1.4 * back) - co.z
            cut(bm, leg_line)
        if zl < zc - 0.005:
            tube = {}
            for loop in boundary_loops(bm):
                if mean_co(loop, 2) > zc + 0.03:
                    continue
                leg = LEG_L if mean_co(loop, 0) > 0 else LEG_R
                ax, ay = body.joints(V)["ankle_" + ("l" if leg == LEG_L else "r")][:2]
                angle = lambda co, ax=ax, ay=ay: math.atan2(co.x - ax, -(co.y - ay))
                tube.update(add_tube(bm, loop, tube_rows(zc, zl, 0.012 * body.s), angle, LTUBE[leg], True))
    elif "join" in sp:
        zj = sp["join"]
        cut(bm, lambda co: zj - co.z)
        loop = min(boundary_loops(bm), key=lambda lp: mean_co(lp, 2))
        angle = lambda co: math.atan2(co.x, -(co.y - float(body.center(co.z))))
        tube = add_tube(bm, loop, tube_rows(zj, sp["hem"], 0.015 * body.s), angle, TUBE, False)
    else:
        zh = sp["hem"]
        cut(bm, lambda co: zh - co.z)

    ribbon = set()
    if sp.get("straps"):
        for sign in (1, -1):
            ribbon |= add_strap(bm, body, sign)

    t = Template(name, sp, body, bm, tube, ribbon)
    bm.free()
    return t


def add_strap(bm, body, sign, width=0.009, n=28):
    """A thin strap from the front top edge over the shoulder to the back, laid on the skin."""
    top = [v for v in bm.verts if v.is_boundary and v.co.z > body.armpit - 0.06 * body.s]
    x0 = sign * 0.085 * body.s
    yc = lambda z: float(body.center(z))
    front = min((v for v in top if v.co.y < yc(v.co.z)), key=lambda v: abs(v.co.x - x0) + 3 * abs(v.co.y - yc(v.co.z)) * 0)
    back = min((v for v in top if v.co.y > yc(v.co.z)), key=lambda v: abs(v.co.x - x0))
    F, B = np.array(front.co[:]), np.array(back.co[:])
    M = np.array([sign * 0.1 * body.s, (F[1] + B[1]) / 2, body.shoulder + 0.07 * body.s])
    pts, nrm = [], []
    for k in range(n + 1):
        u = k / n
        c = (1 - u) ** 2 * F + 2 * u * (1 - u) * M + u * u * B
        loc, no, _fi, _d = body.bvh.find_nearest(c)
        pts.append(np.array(loc))
        nrm.append(np.array(no))
    made = set()
    prev = None
    for k in range(n + 1):
        tng = pts[min(k + 1, n)] - pts[max(k - 1, 0)]
        side = np.cross(tng, nrm[k])
        side /= np.linalg.norm(side)
        pair = [bm.verts.new(pts[k] + side * width / 2), bm.verts.new(pts[k] - side * width / 2)]
        made.update(pair)
        if prev:
            bm.faces.new([prev[0], prev[1], pair[1], pair[0]])
        prev = pair
    return made


# ---------------------------------------------------------------- placing a garment on a body

class Variant:
    """One body shape: its skin, the smoother skin clothes drape over, the centre line and limb axes."""

    def __init__(self, body, coords):
        self.body = body
        self.skin = body.soften(coords)
        self.skin_N = vertex_normals(self.skin, body.tris)
        self.V = body.drape_skin(self.skin)
        self.N = vertex_normals(self.V, body.tris)
        self.center = torso_center(body, self.V)
        self.limbs = limbs(body.joints(self.skin))
        self._bvh = {}

    def surface(self, real):
        """BVH of the real skin or of the draped skin, built on first use."""
        if real not in self._bvh:
            V = self.skin if real else self.V
            self._bvh[real] = BVHTree.FromPolygons([tuple(c) for c in V], self.body.tris.tolist())
        return self._bvh[real]


def standoff(bvh, Q):
    """Signed distance of points Q from a skin surface (negative inside it)."""
    out = np.empty(len(Q))
    for i, q in enumerate(Q):
        loc, nrm, _i, d = bvh.find_nearest(q)
        out[i] = d if (q[0] - loc[0]) * nrm[0] + (q[1] - loc[1]) * nrm[1] + (q[2] - loc[2]) * nrm[2] >= 0 else -d
    return out


def lift_off(Q, S, N, bvh):
    """How far points Q stand off the skin: along the normal of their own skin point (S, N), or their real distance
    from the skin where that is more. Where the skin faces down (under the bust, under the seat) fabric bridging the
    hollow moves out sideways: along the normal it looks like it is touching the skin, and pushing it out along the
    normal folds it down into a ledge."""
    return np.maximum(((Q - S) * N).sum(1), standoff(bvh, Q))


def on_skin(V, N, tri, bary):
    S = (V[tri] * bary[:, :, None]).sum(1)
    n = (N[tri] * bary[:, :, None]).sum(1)
    return S, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def dense(t, P, sel):
    """The selected vertices plus points a quarter, half and three quarters along each edge between them. A field
    filled from the vertices alone has empty cells wherever the mesh is coarser than its 1 cm rows; a row fills them
    round from the other side of the body (the hips' sides) and its hull overshoots: the seat stood 1-2 cm off."""
    E = t.edges[sel[t.edges[:, 0]] & sel[t.edges[:, 1]]]
    A, B = P[E[:, 0]], P[E[:, 1]]
    return np.concatenate([P[sel]] + [A + (B - A) * f for f in (0.25, 0.5, 0.75)])


def rim(t):
    """Vertices on the garment's open edges (hems, necklines, cuffs): edges with one face."""
    if not hasattr(t, "_rim"):
        count = {}
        for f in t.faces:
            for a, b in zip(f, f[1:] + f[:1]):
                k = (min(a, b), max(a, b))
                count[k] = count.get(k, 0) + 1
        t._rim = np.zeros(len(t.P0), bool)
        for (a, b), c in count.items():
            if c == 1:
                t._rim[[a, b]] = True
    return t._rim


def under_points(u_, q):
    """Points of a layer underneath (selected by q), densified when it is a garment."""
    return dense(u_["t"], u_["P"], q) if "t" in u_ else u_["P"][q]


def place(t, var, ease, unders):
    """Garment vertex positions on one body, and how far each sits off the (draped) skin.

    ease: extra girth (m). unders: what is worn underneath, as dicts with P (positions), part, and for garments
    t (template) and lift (offset off the skin per vertex)."""
    body, sp = var.body, t.spec
    n = len(t.P0)
    surf = t.part >= 0
    tube = t.part == TUBE
    tri = body.tris[t.tri[surf]]
    S, N = on_skin(var.V, var.N, tri, t.bary[surf])
    grow = ease / (2 * math.pi) * np.where(np.isin(t.part, ARMS), 0.4, 1.0) * (1 - 0.8 * t.cuff)  # sleeves graded less
    if sp["layer"] == "bottom":
        # a waistband stays near the waist size whatever the hips: sizing it up would swallow the top over it
        grow = grow * (0.15 + 0.85 * smooth01(t.P0[surf, 2].max(), body.hips, t.P0[:, 2]))
    P = np.zeros((n, 3))
    P[surf] = S + N * (t.off + grow)[surf][:, None]
    P_skin = P.copy()

    # ---- torso (and skirt tube)
    tor = (t.part == TORSO) & ~t.ribbon
    zs_all = np.concatenate([t.P0[surf, 2], t.tube_z[tube]])
    ztop = max(zs_all.max(), body.armpit) + 0.05
    zbot = zs_all.min() - 0.05
    rows = int((ztop - zbot) / DZ) + 2
    row = lambda z: (ztop - z) / DZ

    def polar(Q):
        yc = var.center(Q[:, 2])
        return row(Q[:, 2]), np.arctan2(Q[:, 0], -(Q[:, 1] - yc)), np.hypot(Q[:, 0], Q[:, 1] - yc), yc

    F = Field(rows, DZ)
    if tor.any():
        F.add(*polar(dense(t, P, tor))[:3])
    if tube.any():
        # below the join the skirt hangs over both legs
        legs = body.isbody & np.isin(body.part, LEGS + (TORSO,)) & (var.V[:, 2] < sp["join"])
        Q = var.V + var.N * (sp["off"] + ease / (2 * math.pi))
        # densified like dense(): a row between the leg's vertex rings got only the thighs' outer sides, was filled
        # round the back from them (18 cm out), and the bridge hung the back of a dress from it down to the hem
        E = np.array([(i, j) for i in np.nonzero(legs)[0] for j in body.adj[i] if j > i and legs[j]])
        A, B = Q[E[:, 0]], Q[E[:, 1]]
        F.add(*polar(np.concatenate([Q[legs]] + [A + (B - A) * f for f in (0.25, 0.5, 0.75)]))[:3])
    for u_ in unders:
        q = np.isin(u_["part"], (TORSO, TUBE)) | (tube.any() & np.isin(u_["part"], LEGS))
        if q.any():
            r_, ph, rr, _ = polar(under_points(u_, q))
            F.add(r_, ph, rr + GAP)
    z_rows = ztop - np.arange(rows) * DZ
    slope = np.full(rows, float(sp["taper"]))
    slope[z_rows > body.armpit] = 20.0  # above the armpits fabric follows the shoulders
    if "flare" in sp:
        # skirts flare from the widest point down: below the join they never tuck back in
        z_flare = max(body.hips, sp["join"])
        k = smooth01(z_flare + 0.03 * body.s, z_flare - 0.01 * body.s, z_rows)
        slope = slope * (1 - k) - sp["flare"] * k
    up = None
    if sp.get("stiff"):
        # from the bust up to the shoulders a stiff garment spans the hollow; the shoulders themselves it follows
        up = np.where(z_rows > body.armpit + 0.03 * body.s, 20.0, 0.5)
    elif sp["layer"] in ("top", "dress"):
        # soft tops span from the bust up towards the shoulders a little too, rather than sinking into the upper
        # chest: a tee followed the top edge of the bra under it and showed it as a ring round each breast.
        # Eased out towards the shoulders, which they follow
        up = 0.4 + 6.0 * smooth01(body.armpit - 0.03 * body.s, body.armpit + 0.06 * body.s, z_rows)
    F.solve(sp.get("hull", True), slope, up)
    if tube.any():
        # a skirt or dress spans from the belly to the thighs: following the hollow between them it showed a dent
        # across the lower belly
        F.bridge(int(row(body.waist)))

    if tor.any():
        r_, ph, rr, yc = polar(P[tor])
        k = np.maximum(F.sample(r_, ph), rr) / np.maximum(rr, 1e-9)
        Q = P[tor]
        Q[:, 0] *= k
        Q[:, 1] = yc + (Q[:, 1] - yc) * k
        P[tor] = Q
    if tube.any():
        z = t.tube_z[tube]
        th = t.tube_th[tube]
        r = F.sample(row(z), th)
        if "pleats" in sp:
            count, depth = sp["pleats"]
            r = r + depth * (0.35 + 0.65 * smooth01(sp["join"], sp["hem"], z)) * np.abs(np.sin(count * th / 2))
        yc = var.center(z)
        P[tube] = np.stack([r * np.sin(th), yc - r * np.cos(th), z], 1)

    # ---- legs and sleeves: the same round each bone axis, rows running down the limb
    for limb_part, lm in var.limbs.items():
        sel = t.part == limb_part
        if not sel.any():
            continue
        is_leg = limb_part in LEGS
        tt, ph, rr, seg, u = lm.coords(P[sel])
        step = 0.01
        Fl = Field(int((lm.L[0] + lm.L[1] + 0.6) / step) + 2, step, 48)
        rowl = lambda tq: (tq + 0.3) / step
        t1, p1, r1, _s, _u = lm.coords(dense(t, P, sel))
        Fl.add(rowl(t1), p1, r1)
        sl = np.full(len(Fl.R), float(sp.get("leg_slope", 3.0) if is_leg else sp.get("sleeve_slope", 3.0)))
        if is_leg and tor.any() and sp["layer"] != "under":
            # the seat over this leg (behind and outside it, not the crotch) is part of what the thigh hangs from:
            # without it the leg follows the skin into the fold under the seat and the seat reads as a ball
            side = 1.0 if limb_part == LEG_L else -1.0
            t2, p2, r2, _s, _u = lm.coords(dense(t, P, tor & (P[:, 0] * side > 0.035 * body.s)))
            near = (t2 > -0.2 * body.s) & (np.abs(p2) < 2.2) & (r2 < 0.2 * body.s)
            Fl.add(rowl(t2[near]), p2[near], r2[near])
            # from the seat down to the thigh it may come in faster than down the leg
            sl[np.arange(len(sl)) * step - 0.3 < 0.12 * body.s] = max(sl[0], 0.5)
        for u_ in unders:
            q = u_["part"] == limb_part
            if q.any():
                t2, p2, r2, _s, _u = lm.coords(under_points(u_, q))
                Fl.add(rowl(t2), p2, r2 + GAP)
        Fl.solve(True, sl)
        Q = lm.point(seg, u, ph, np.maximum(rr, Fl.sample(rowl(tt), ph)))
        if is_leg and sp.get("wide"):
            Q = keep_apart(Q, limb_part, body)
        P[sel] = Q

    # ---- smooth the drape (not the offset from the skin), so field bins and seams between fields don't show;
    # then the tubes' own positions, with the garment above them held still
    nb = t.surf_nb
    r_draped = polar(P)[2]
    D = P - P_skin
    for _ in range(6):
        Dn = np.array([D[a].mean(0) if len(a) else D[i] for i, a in enumerate(nb)])
        D = np.where(surf[:, None], 0.5 * D + 0.5 * Dn, 0.0)
    P = np.where(surf[:, None], P_skin + D, P)
    # (after the smoothing above: it draws the hem ring of a straight leg in by up to 1 cm, and a tube hung from the
    # ring as it was before stood out round it like a turn-up)
    # ---- trouser legs below the leg skin: hang straight down round the ankle, over the foot and shoe
    leg_tubes = []
    for leg, code in LTUBE.items():
        sel = t.part == code
        if not sel.any():
            continue
        top = np.nonzero(t.part == leg)[0]
        top = top[t.P0[top, 2] < t.tube_z[sel].max() + 0.03]
        c = var.limbs[leg].J[2]
        z0 = P[top, 2].max() + 0.02
        rowv = lambda z: (z0 - z) / DZ
        angle = lambda Q: np.arctan2(Q[:, 0] - c[0], -(Q[:, 1] - c[1]))
        radius = lambda Q: np.hypot(Q[:, 0] - c[0], Q[:, 1] - c[1])
        Fv = Field(int((z0 - t.tube_z[sel].min()) / DZ) + 3, DZ, 48)
        # densified (7.12): from the vertices alone most cells of the top rows were empty, and only real cloth is
        # carried down, so the tube stepped in under the leg (wide trousers: a ledge above the shoe)
        tm = np.zeros(n, bool)
        tm[top] = True
        # (finely: the top ring is one row of the field, and every cell of it must be real cloth to be carried
        # down; at dense()'s quarter points the man's ring still left cells empty and the hem stepped in 3 cm)
        E = t.edges[tm[t.edges[:, 0]] & tm[t.edges[:, 1]]]
        Qt = np.concatenate([P[E[:, 0]] + (P[E[:, 1]] - P[E[:, 0]]) * f for f in np.linspace(0, 1, 17)])
        Fv.add(rowv(Qt[:, 2]), angle(Qt), radius(Qt))
        # and the whole ring in each of its rows: placed, the man's ring tilts across three rows, each with part
        # of the angles, and solve() doesn't carry a cell down past a row that filled it in by interpolation
        for rr_ in range(int(round(rowv(Qt[:, 2].max()))), int(round(rowv(Qt[:, 2].min()))) + 1):
            Fv.add(np.full(len(Qt), float(rr_)), angle(Qt), radius(Qt))
        sign = 1.0 if leg == LEG_L else -1.0
        foot = body.isbody & (body.part == FOOT) & (var.skin[:, 0] * sign > 0)
        Q = var.skin[foot] + var.skin_N[foot] * t.off[top].mean()
        near = radius(Q) < 0.075 * body.s
        # with points along the skin's edges too (7.20): from the vertices alone the tube cut through the bare ankle
        fi = np.nonzero(foot)[0][near]
        on = np.zeros(len(body.V), bool)
        on[fi] = True
        Qa = var.skin + var.skin_N * t.off[top].mean()
        E = np.array([(i, j) for i in fi for j in body.adj[i] if j > i and on[j]]).reshape(-1, 2)
        Q = np.concatenate([Q[near]] + [Qa[E[:, 0]] + (Qa[E[:, 1]] - Qa[E[:, 0]]) * f for f in (0.25, 0.5, 0.75)])
        Fv.add(rowv(Q[:, 2]), angle(Q), radius(Q))
        for u_ in unders:
            q = u_["part"] == leg
            if q.any():
                Fv.add(rowv(u_["P"][q, 2]), angle(u_["P"][q]), radius(u_["P"][q]) + GAP)
        # no hull: the ring is already whole, and a hull only widened it
        Fv.solve(False, np.full(len(Fv.R), float(sp.get("leg_slope", 3.0))))
        z = t.tube_z[sel]
        th = t.tube_th[sel]
        r = Fv.sample(rowv(z), th)
        Q = np.stack([c[0] + r * np.sin(th), c[1] - r * np.cos(th), z], 1)
        if sp.get("wide"):
            Q = keep_apart(Q, leg, body)
        P[sel] = Q
        leg_tubes.append((sel, Fv, rowv, c))

    if tor.any():
        # smoothing the offset pulls fabric back into hollows the field bridged (under the bust, say): there the
        # field is a floor. It also spreads the bridged offset onto the high points next to the hollow (the
        # seat stood 2-4 cm off the skin, a ball): there the drape before smoothing is a ceiling.
        # Not low down in front, where the centre spans both legs and the floor would web the crotch; behind,
        # down to just above the crotch, so the seat keeps bridging the fold under it. Faded in at those edges:
        # a hard edge left a crease under the seat.
        # Floor and ceiling are smoothed too, or the field's cells come back as facets (a satin back went blocky).
        r_, ph, rr, yc = polar(P)
        z = P[:, 2]
        behind = smooth01(math.pi / 2 - 0.3, math.pi / 2 + 0.3, np.abs(ph))
        wt = np.maximum(smooth01(body.waist - 0.03 * body.s, body.waist + 0.01 * body.s, z),
                        behind * smooth01(body.crotch, body.crotch + 0.05 * body.s, z))
        if tube.any():
            # a skirt or dress hangs across the crotch anyway: in front it fell into the lower belly, a dent
            # across the dress just above where it starts to hang
            wt = np.ones(n)
        wt = np.where(tor, wt, 0.0)
        tor = wt > 0
        floor = F.blurred()
        ceil = r_draped.copy()
        for _ in range(4):
            ceil = np.where(tor, 0.5 * ceil + 0.5 * np.array([ceil[a].mean() if len(a) else ceil[i] for i, a in enumerate(nb)]), ceil)

        def onto_field():
            r_, ph, rr, yc = polar(P[tor])
            lo = floor.sample(r_, ph)
            k = np.clip(rr, lo, np.maximum(lo, ceil[tor]) + 0.0015) / np.maximum(rr, 1e-9)
            Q = P[tor]
            Q[:, 0] *= k
            Q[:, 1] = yc + (Q[:, 1] - yc) * k
            P[tor] += wt[tor, None] * (Q - P[tor])

        onto_field()
        # where it bridges a hollow, the skin points under it (the underside of the bust, which faces down) all
        # land on the same short stretch of the field and bunch into a fold line: spread them over the surface
        # (positions, not offsets), then back onto the field
        bridged = np.zeros(n, bool)
        bridged[tor] = polar(P[tor])[2] > polar(P_skin[tor])[2] + 0.004
        bridged &= ~rim(t)  # hems and necklines would be pulled in along the surface
        if bridged.any():
            idx = np.nonzero(bridged)[0]
            nbs = [nb[i] for i in idx]
            w = 0.5 * wt[idx, None]
            for _ in range(10):
                P[idx] += w * (np.array([P[a].mean(0) if len(a) else P[i] for i, a in zip(idx, nbs)]) - P[idx])
            onto_field()
    ti = np.nonzero(~surf)[0]
    if len(ti):
        tnb = [t.neighbors[i] for i in ti]
        for _ in range(10):
            P[ti] = 0.5 * P[ti] + 0.5 * np.array([P[a].mean(0) for a in tnb])
    for sel, Fv, rowv, c in leg_tubes:
        # smoothing shrinks a ring (7.20): the leg tube's field (the ankle, the foot, the shoes) is its floor
        d = P[sel, :2] - c[:2]
        rr = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9)
        # (not blurred: the empty rows above the ring would pull the floor in right under it, a neck)
        lo = Fv.sample(rowv(P[sel, 2]), np.arctan2(d[:, 0], -d[:, 1]))
        P[sel, :2] = c[:2] + d * (np.maximum(lo, rr) / rr)[:, None]
    if tube.any():
        # smoothing a ring pulls it in towards its axis, most where it curves most: the sides of the hips, where a
        # slip dress's tube fell 1 cm inside the field just under the join (a shelf round the hips). The field is a
        # floor; pleats only add to it
        r_, ph, rr, yc = polar(P[tube])
        k = np.maximum(F.blurred().sample(r_, ph), rr) / np.maximum(rr, 1e-9)
        Q = P[tube]
        Q[:, 0] *= k
        Q[:, 1] = yc + (Q[:, 1] - yc) * k
        P[tube] = Q
    # ---- hard layering: never closer to the skin than what is underneath at the same spot (plus GAP), and
    # clear of the real skin, which the draped skin smooths over
    c = clearance(t, var, unders)
    push = lambda P: push_clear(P, t, c)

    if sp.get("stiff"):
        # stiff cloth (leather, fleece) rests on what is under it rather than following its every shape: Taubin
        # passes (which don't shrink it) take out bumps and creases, then it is pushed clear again, a few times
        move = np.nonzero(~t.ribbon)[0]
        nbs = [t.neighbors[i] for i in move]
        rounds = 5
        for _ in range(rounds):
            for _ in range(max(1, sp["stiff"] // rounds)):
                for k in (0.5, -0.53):
                    P[move] += k * (np.array([P[a].mean(0) for a in nbs]) - P[move])
            push(P)
    push(P)
    if unfold(P, t):
        push(P)
    lift = np.full(n, np.nan)
    lift[surf] = lift_off(P[surf], S, N, c[5])
    return P, lift


def unfold(P, t, rounds=30):
    """Faces folded over in the drape show their back, which isn't drawn: a slit of skin (where the leg and body
    fields meet at the inner hem of the briefs). Relax the vertices of every folded face until none is. Returns
    whether anything moved."""
    if not hasattr(t, "_fan"):
        ok = [f for f in t.faces if (t.part[f] >= 0).all()]
        # every corner's triangle, so a quad folded along either diagonal counts (the export may split it either way)
        t._fan = np.array([(fi, f[k - 1], f[k], f[(k + 1) % len(f)]) for fi, f in enumerate(ok) for k in range(len(f))])
        t._fan_faces = ok
    fan = t._fan
    if not len(fan):
        return False

    def folded(Q):
        # a triangle facing away from the surface round it (its corners' normals): bridging a hollow turns a whole
        # patch, which is fine; a fold turns one triangle against its neighbours
        n = np.cross(Q[fan[:, 2]] - Q[fan[:, 1]], Q[fan[:, 3]] - Q[fan[:, 1]])
        vn = np.zeros_like(Q)
        for k in (1, 2, 3):
            np.add.at(vn, fan[:, k], n)
        around = vn[fan[:, 1]] + vn[fan[:, 2]] + vn[fan[:, 3]]
        cos = (n * around).sum(1) / np.maximum(np.linalg.norm(n, axis=1) * np.linalg.norm(around, axis=1), 1e-18)
        return np.unique(fan[cos < 0.3, 0])

    moved = False
    for r in range(rounds):
        bad = folded(P)
        if r == 0 and len(bad):
            print("[forma] unfold", t.name, len(bad), "faces", flush=True)
        if not len(bad):
            break
        idx = np.unique(np.concatenate([t._fan_faces[i] for i in bad]))
        idx = idx[~t.ribbon[idx]]
        if not len(idx):
            break
        P[idx] = 0.5 * P[idx] + 0.5 * np.array([P[t.neighbors[i]].mean(0) for i in idx])
        moved = True
    if moved and len(folded(P)):
        print("[forma] unfold left", t.name, len(folded(P)), "faces", flush=True)
    return moved


def clearance(t, var, unders):
    """What layering asks of a garment's skin points: the draped skin under each (S, N), the least lift off it
    (`need`: clear of every garment underneath plus GAP), and the real skin (S2, N2), which it must clear too."""
    body = var.body
    surf = t.part >= 0
    tri = body.tris[t.tri[surf]]
    S, N = on_skin(var.V, var.N, tri, t.bary[surf])
    S2, N2 = on_skin(var.skin, var.skin_N, tri, t.bary[surf])
    need = 0.6 * t.off[surf]
    bvh, bvh2 = var.surface(False), var.surface(True)
    for u_ in unders:
        if "lift" not in u_:
            continue
        idx, ok = t.map_under(u_["t"])
        under_lift = u_["lift"][idx[surf]]
        hit = ok[surf] & np.isfinite(under_lift)
        gap = GAP_UNDER if u_["t"].spec["layer"] == "under" else GAP
        need = np.where(hit, np.maximum(need, under_lift + gap), need)
    return S, N, S2, N2, need, bvh, bvh2


def push_clear(P, t, c):
    surf = t.part >= 0
    S, N, S2, N2, need, bvh, bvh2 = c
    L = lift_off(P[surf], S, N, bvh)
    P[surf] += N * np.maximum(need - L, 0)[:, None]
    clear = lift_off(P[surf], S2, N2, bvh2)
    P[surf] += N2 * np.maximum(0.6 * t.off[surf] - clear, 0)[:, None]


SETTLE = 80  # smoothing passes over a key's change: spreads it over ~10-15 cm
SPREAD = 25  # passes that spread the push off what is underneath into a soft bulge


def settle(t, var, P0, PK, unders):
    """A shape key without re-draping: the built shape P0 grown along its own normals by the key's change
    (PK - P0) measured along them and smoothed out. A fresh drape grows along the skin's normals, which fold
    over each other in a crease (under the bust: a ledge), and re-draws every shape underneath (a bust, a biceps).
    The change is smoothed as a distance, not a vector: round a sleeve the vectors would cancel out. Then pushed
    clear of what is underneath, the push spread as a soft bulge, not stamped."""
    surf = t.part >= 0
    move = np.nonzero(~t.ribbon)[0]
    nbs = [t.neighbors[i] for i in move]
    tris = np.array([[f[0], f[i], f[i + 1]] for f in t.faces for i in range(1, len(f) - 1)])
    n0 = vertex_normals(P0, tris)  # the sign doesn't matter: d * n0 is the same either way
    # round the body, more girth goes out sideways, not along the surface: along it the bust grew into a bigger
    # ball, with a ring where it met the flat chest above. Where the surface faces up or down (shoulders), as is
    nh = n0 * np.array([1.0, 1.0, 0.0])
    lh = np.linalg.norm(nh, axis=1)
    w = smooth01(0.2, 0.5, lh) * np.isin(t.part, (TORSO, TUBE))
    n0 = w[:, None] * nh / np.maximum(lh, 1e-9)[:, None] + (1 - w[:, None]) * n0
    n0 /= np.maximum(np.linalg.norm(n0, axis=1), 1e-9)[:, None]
    D0 = PK - P0
    d = (D0 * n0).sum(1)
    d0 = d.copy()
    for _ in range(SETTLE):
        d[move] = 0.5 * d[move] + 0.5 * np.array([d[a].mean() for a in nbs])
    d = d * (1 - t.cuff) + d0 * t.cuff  # a rib cuff keeps hugging the wrist
    P = np.where(t.ribbon[:, None], PK, P0 + n0 * d[:, None])
    c = clearance(t, var, unders)
    S, N = c[0], c[1]
    short = np.zeros(len(P))
    short[surf] = np.maximum(c[4] - lift_off(P[surf], S, N, c[5]), 0)
    soft = short.copy()
    for _ in range(SPREAD):
        soft[move] = np.maximum(short[move], np.array([soft[a].mean() for a in nbs]))
    P[surf] += N * soft[surf][:, None]
    push_clear(P, t, c)
    lift = np.full(len(P), np.nan)
    lift[surf] = lift_off(P[surf], S, N, c[5])
    return P, lift


def keep_apart(Q, leg, body):
    """Wide legs meet in the middle instead of passing through each other."""
    sign = 1.0 if leg == LEG_L else -1.0
    low = smooth01(body.crotch - 0.02, body.crotch - 0.1, Q[:, 2])
    inside = Q[:, 0] * sign < 0.006
    Q[:, 0] = np.where(inside, Q[:, 0] + (0.006 * sign - Q[:, 0]) * low, Q[:, 0])
    return Q


# ---------------------------------------------------------------- building the Blender objects

def build(body, shapes, rig, assets, fem):
    """shapes: body coords per shape ("base" and every slider key). assets: {name: {shape: coords}} of fitted
    MakeHuman assets that bottoms and dresses layer over (shoes). Returns the garment objects."""
    templates = {}
    for name, sp in specs(body, fem).items():
        templates[name] = make_template(name, sp, body)
        print("[forma] garment", name, len(templates[name].P0), "verts", flush=True)

    vars_ = {k: Variant(body, v) for k, v in shapes.items()}
    positions, lifts = {}, {}
    full = {}  # base shape with the garment and everything under it sized up a whole key: (P, lift)
    for layer in ("under", "bottom", "dress", "top", "outer"):
        for name, t in templates.items():
            if t.spec["layer"] != layer:
                continue
            positions[name], lifts[name] = {}, {}
            for shape, var in vars_.items():
                unders = [dict(P=positions[o][shape], lift=lifts[o][shape], part=ot.part, t=ot)
                          for o, ot in templates.items()
                          if ot.spec["layer"] in UNDER[layer] and o in positions and o not in BULKY and o not in BASE]
                # skin-tight legs (leggings) end on the ankle and go inside a shoe; draped over the shoes they
                # flared into a cuff, which showed with bare feet
                if layer in ("bottom", "dress") and t.spec.get("hull", True):
                    for a in assets.values():
                        Q = np.asarray(a[shape]).reshape(-1, 3)
                        unders.append(dict(P=Q, part=np.where(Q[:, 0] > 0, LEG_L, LEG_R)))
                P0, L0 = positions[name][shape], lifts[name][shape] = place(t, var, 0.0, unders)
                if shape != "base":
                    continue
                # "ease": sized up over what is underneath at its own size
                PE, LE = place(t, var, EASE_KEY, unders)
                if layer != "under":
                    PE, LE = settle(t, var, P0, PE, unders)
                positions[name]["ease"], lifts[name]["ease"] = PE, LE
                full[name] = (P0, L0) if layer == "under" else (PE, LE)  # the app never sizes underwear
                if layer in ("top", "outer"):
                    # "over": its own size over what is underneath sized up. Both keys are linear in their
                    # weights and clear the unders at 0 and 1, so any mix of sizes keeps the layers apart.
                    garments_under = [u_ for u_ in unders if "t" in u_]
                    for u_ in garments_under:
                        u_["P"], u_["lift"] = full[u_["t"].name]
                    if garments_under:
                        PO, LO = place(t, var, 0.0, unders)
                        if t.spec.get("stiff"):
                            PO, LO = settle(t, var, P0, PO, unders)
                        positions[name]["over"], lifts[name]["over"] = PO, LO
                        full[name] = PE + PO - P0, LE + LO - L0
        print("[forma] placed layer", layer, flush=True)

    # girth each garment already has over the body where it is sized (chest or hips), so the app can turn a
    # size chart difference into the "ease" key
    base = vars_["base"]
    info = {}
    for name, t in templates.items():
        layer = t.spec["layer"]
        if layer == "under":
            continue
        z = body.hips if layer == "bottom" else body.chest
        torso = np.isin(t.part, (TORSO, TUBE))
        skin = base.skin[body.isbody & (body.part == TORSO)]
        info[name] = {"built": girth(positions[name]["base"][torso], z) - girth(skin, z)}
    objs = [to_object(name, t, positions[name], body, rig) for name, t in templates.items()]
    # underwear too: it is a product now, worn on its own, and close enough to the skin that poses poke through.
    # It moves exactly with the skin, so its mask can come almost to its edges: with the usual 2.5 cm margin most of
    # the briefs' narrow band was left unmasked and the inner thigh came through at the hem
    cover = {name: covered(body, t, margin=0.006 if t.spec["layer"] == "under" else 0.025) for name, t in templates.items()}
    for name, a in assets.items():
        # shoes: the foot below the shoe's top edge, where it is close to the shoe
        Q = np.asarray(a["base"]).reshape(-1, 3)
        kd = KDTree(len(Q))
        for i, q in enumerate(Q):
            kd.insert(q, i)
        kd.balance()
        top = Q[:, 2].max() - 0.025
        cover[name] = np.array([body.isbody[i] and body.V[i, 2] < top and kd.find(body.V[i])[2] < 0.02
                                for i in range(len(body.V))])
    return objs, info, cover


def covered(body, t, margin=0.025, reach=0.012):
    """Body vertices under the garment's skin-hugging part, at least `margin` in from its edges. The app doesn't
    draw body faces whose vertices are all covered by what is worn, so a limb in a stride can't poke through."""
    surf = np.where(t.part >= 0)[0]
    edges = {}
    for f in t.faces:
        for a, b in zip(f, f[1:] + f[:1]):
            e = (min(a, b), max(a, b))
            edges[e] = edges.get(e, 0) + 1
    rim = np.array(sorted({v for e, c in edges.items() if c == 1 for v in e}))
    # tube rows are fabric off the skin: their edges don't count, the join loop is not an edge of what covers
    rim = rim[t.part[rim] >= 0] if len(rim) else rim
    S = t.S0  # skin point of every vertex (meaningless for tubes, which are left out)
    inner = surf
    if len(rim):
        kd = KDTree(len(rim))
        for i, v in enumerate(rim):
            kd.insert(S[v], i)
        kd.balance()
        inner = np.array([i for i in surf if kd.find(S[i])[2] > margin], int)
    out = np.zeros(len(body.V), bool)
    if not len(inner):
        return out
    kd = KDTree(len(inner))
    for i, v in enumerate(inner):
        kd.insert(S[v], i)
    kd.balance()
    for i in np.where(body.isbody)[0]:
        out[i] = kd.find(body.V[i])[2] < reach
    tube = t.part == TUBE
    if tube.any():
        # a skirt hangs off the skin, so nothing under it counts above; but the top of the thighs stays under it
        # in any pose (in the relaxed pose the front of a thigh came through a slip dress), and so does the
        # body between where it starts to hang and the crotch (which is torso, not leg)
        # A narrow tube goes with the legs all the way (tube_weights), so its skin stays under it nearly to the
        # hem: the back calf in a stride showed through the slip dress below mid-thigh
        if t.spec.get("flare", 0) <= 0.12:
            low = t.tube_z[tube].min() + 0.05 * body.s
        else:
            low = max(t.tube_z[tube].min() + 0.15 * body.s, body.crotch - 0.12 * body.s)
        out |= (body.isbody & np.isin(body.part, LEGS + (TORSO,)) & (body.V[:, 2] > low)
                & (body.V[:, 2] < t.spec["join"]))
    return out


def girth(P, z, band=0.006):
    """Tape measure round the points within `band` of height z."""
    sel = np.abs(P[:, 2] - z) < band
    H = convex_hull(P[sel][:, :2])
    return float(np.linalg.norm(np.roll(H, -1, 0) - H, axis=1).sum())


def to_object(name, t, pos, body, rig):
    me = bpy.data.meshes.new(name)
    me.from_pydata(pos["base"].tolist(), [], t.faces)
    me.update()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    set_uvs(me, t, body, pos["base"])
    me.shade_smooth()

    # skin weights: copied from the body through the barycentric map; tubes have their own
    W = np.zeros((len(t.P0), len(body.bones)), np.float32)
    surf = t.part >= 0
    W[surf] = body.weights_at(t.tri[surf], t.bary[surf])
    # where the fabric stands off the body (bridging the crease between belly and thigh, say), it moves with the
    # skin nearest to where it is, not with the skin it was cast from
    P = pos["base"]
    for i in np.where((t.part == TORSO) & ~t.ribbon)[0]:
        loc, _n, fi, _d = body.bvh.find_nearest(P[i])
        tri = body.tris[fi]
        if np.isin(body.part[tri], (TORSO,) + LEGS).all():
            W[i] = (body.W[tri] * barycentric(np.array(loc), body.V[tri])[:, None]).sum(0)
    tube = t.part == TUBE
    if tube.any():
        # the tube carries on from the join loop's weights, then blends into its own pelvis-to-thigh profile
        tor = np.where(surf & (t.part == TORSO) & ~t.ribbon)[0]
        zj = P[tor, 2].min()
        loop = tor[P[tor, 2] < zj + 0.004]
        th_loop = np.arctan2(P[loop, 0], -(P[loop, 1] - float(body.center(zj))))
        th = t.tube_th[tube]
        nearest = loop[np.abs(np.angle(np.exp(1j * (th[:, None] - th_loop[None, :])))).argmin(1)]
        f = smooth01(t.spec["join"], t.spec["join"] - 0.15 * body.s, t.tube_z[tube])[:, None]
        W[tube] = (1 - f) * W[nearest] + f * t.tube_weights(body)
    lt = np.isin(t.part, list(LTUBE.values()))
    W[lt] = W[t.parent[lt]]
    top = np.argsort(-W, 1)[:, :4]
    groups = {}
    for i in range(len(W)):
        ws = W[i, top[i]]
        ws = ws / max(ws.sum(), 1e-9)
        for b, w in zip(top[i], ws):
            if w > 0.01:
                bn = body.bones[b]
                if bn not in groups:
                    groups[bn] = obj.vertex_groups.new(name=bn)
                groups[bn].add([i], float(w), "REPLACE")
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    obj.parent = rig

    obj.shape_key_add(name="Basis")
    for key, P in pos.items():
        if key != "base":
            obj.shape_key_add(name=key, from_mix=False).data.foreach_set("co", P.ravel())
    me.update()
    return obj


def set_uvs(me, t, body, P):
    """UVs in metres (arc length round the torso or limb, and height or length along it): real-scale fabric tiles."""
    uv = me.uv_layers.new(name="UVMap")
    lm = limbs(body.joints(body.V))
    # two systems: round the torso (every vertex), and round each limb (its own vertices)
    tor = (t.part == TORSO) | (t.part == TUBE)
    yc = body.center(P[:, 2])
    torso_sys = (np.arctan2(P[:, 0], -(P[:, 1] - yc)), np.hypot(P[:, 0], P[:, 1] - yc), P[:, 2])
    th_all, rad, v = (a.copy() for a in torso_sys)
    for p, L in lm.items():
        sel = (t.part == p) | (t.part == LTUBE.get(p, 99))
        if sel.any():
            tt, ph, rr, _s, _u = L.coords(P[sel])
            th_all[sel], rad[sel], v[sel] = ph, rr, -tt
    data = np.zeros(len(me.loops) * 2)
    for poly in me.polygons:
        idx = [me.loops[li].vertex_index for li in poly.loop_indices]
        # one system per face: a face with corners in both was stretched across them and its fabric read as a
        # plain patch (the zigzag of torso and leg faces along the hem of the briefs)
        sys_ = torso_sys if tor[idx].any() else (th_all, rad, v)
        th = sys_[0][idx].copy()
        if th.max() - th.min() > math.pi:
            th[th < 0] += 2 * math.pi
        for li, vi, a in zip(poly.loop_indices, idx, th):
            data[li * 2] = a * max(sys_[1][vi], 0.03)
            data[li * 2 + 1] = sys_[2][vi]
    uv.data.foreach_set("uv", data)

