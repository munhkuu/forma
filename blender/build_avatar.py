"""Build the FORMA avatar for one base body with MPFB (MakeHuman for Blender) and export it as GLB.

Run (from the project root):
  blender -b -P blender/build_avatar.py -- female
  blender -b -P blender/build_avatar.py -- male
(Blender 4.5 with the MPFB 2 extension; see README, "Rebuilding the avatar")

Output: public/avatar/<sex>.glb, and src/data/avatar-<sex>.json (measurements per shape key, bone names).
The garments are made from the same body by garments.py.
Then compress both GLBs (~12 MB -> ~2.5 MB): npm run avatar:compress


The body sliders of the shop (build, shoulders, chest, waist, hips) become glTF morph targets: each slider has a
"<name>+" and "<name>-" shape key, the difference between the body at that extreme and the base body. Everything
fitted to the body (eyes, brows, lashes, hair) gets the same shape keys, so it follows every slider.
"""
import bpy
import bmesh
import json
import numpy as np
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garments  # noqa: E402
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService
from bl_ext.user_default.mpfb.services.clothesservice import ClothesService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
from bl_ext.user_default.mpfb.entities.objectproperties import HumanObjectProperties

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEX = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "female"
FEM = SEX == "female"
# FORMA_FAST=1: body, face and hair only (no slider keys, no garments), ~40 s, for tuning the face and skin in
# Blender. It writes to blender/out-fast/ (git-ignored), never to public/avatar or src/data: a build without
# garments has no base layer, and the app refuses to load one (registerHuman in src/three/human.ts).
FAST = bool(os.environ.get("FORMA_FAST"))
OUT = os.path.join(ROOT, "blender", "out-fast") if FAST else os.path.join(ROOT, "public", "avatar")
META_OUT = OUT if FAST else os.path.join(ROOT, "src", "data")
DATA = LocationService.get_user_data()
MPFB_TARGETS = LocationService.get_mpfb_data("targets")

MACRO = {
    "gender": 0.0 if FEM else 1.0,
    "age": 0.5,  # 25 years
    "muscle": 0.5,
    # the woman is toned and curvy: a little lighter, a fuller, higher bust; the rest of that shape is in BODY
    "weight": 0.42 if FEM else 0.5,
    "proportions": 0.8,
    "height": 0.5,
    "cupsize": 0.65 if FEM else 0.5,
    "firmness": 0.65 if FEM else 0.5,
    # an original face; the woman's base mix leans East Asian
    "race": {"asian": 0.6, "caucasian": 0.3, "african": 0.1} if FEM else {"asian": 1 / 3, "caucasian": 1 / 3, "african": 1 / 3},
}

if os.environ.get("FORMA_MACRO"):
    MACRO.update(json.loads(os.environ["FORMA_MACRO"]))

# slider -> (recipe for +1, recipe for -1), per base body. A recipe sets macros and target files (at a weight) all at
# once; its shape key is the difference from the base body. "blend": (passes, scale, lo, hi) smooths that difference over the
# body round it (see blend()). Women and men change in different places: a woman's
# chest grows as cup size, her hips as pelvis + seat + thighs together; a man's chest as pectorals and ribcage, his
# shoulders with the lats (V-shape), his weight and waist partly as a belly. The single "measure-*-circ" targets
# alone puff out one band of the body and look stuck on (a ball at the seat from the side).
def thighs(way, w):
    return {"legs/%s-upperleg-fat-%s" % (side, way): w for side in "lr"}


SLIDERS = {
    "female": {
        "weight": ({"macro": {"weight": 1.0}}, {"macro": {"weight": 0.0}}),
        "shoulders": ({"targets": {"torso/measure-shoulder-dist-incr": 0.7}},
                      {"targets": {"torso/measure-shoulder-dist-decr": 0.7}}),
        # fuller, not firmer: at cup size 0.85 and the base firmness the breasts stood out as two round balls
        # blended: cup size alone grows a disc of the chest, which reads as a circle stuck on the breast
        # cup size and firmness are relative to the base body's (0.65 / 0.65): +0.18 cup, softer by 0.15
        "chest": ({"macro": {"cupsize": 0.83, "firmness": 0.5}, "blend": (20, 1.35, -0.08),
                   "targets": {"torso/measure-underbust-circ-incr": 0.3, "torso/measure-bust-circ-incr": 0.3,
                               "breast/breast-point-decr": 0.5}},
                  {"macro": {"cupsize": 0.0}, "targets": {"torso/measure-underbust-circ-decr": 0.3}}),
        "waist": ({"targets": {"torso/measure-waist-circ-incr": 0.85, "stomach/stomach-pregnant-incr": 0.12}},
                  {"targets": {"torso/measure-waist-circ-decr": 0.8}}),
        # blended below the waist, so the seat runs into the lower back and thighs instead of sitting on them
        "hips": ({"targets": {"hip/hip-scale-horiz-incr": 0.65, "buttocks/buttocks-volume-incr": 0.25,
                              "torso/measure-hips-circ-incr": 0.2, **thighs("incr", 0.6)}, "blend": (20, 1.1, -1.0, -0.16)},
                 {"targets": {"hip/hip-scale-horiz-decr": 0.5, "buttocks/buttocks-volume-decr": 0.4,
                              "torso/measure-hips-circ-decr": 0.3, **thighs("decr", 0.4)}}),
    },
    "male": {
        "weight": ({"macro": {"weight": 1.0}, "targets": {"stomach/stomach-pregnant-incr": 0.35}},
                   {"macro": {"weight": 0.0}}),
        "shoulders": ({"targets": {"torso/measure-shoulder-dist-incr": 0.8, "torso/torso-vshape-incr": 0.5,
                                   "torso/torso-muscle-dorsi-incr": 0.4}},
                      {"targets": {"torso/measure-shoulder-dist-decr": 0.8, "torso/torso-vshape-decr": 0.3}}),
        "chest": ({"targets": {"torso/torso-muscle-pectoral-incr": 0.8, "torso/torso-scale-depth-incr": 0.3,
                               "torso/measure-bust-circ-incr": 0.4}},
                  {"targets": {"torso/torso-muscle-pectoral-decr": 0.5, "torso/measure-bust-circ-decr": 0.6}}),
        "waist": ({"targets": {"torso/measure-waist-circ-incr": 0.75, "stomach/stomach-pregnant-incr": 0.35}},
                  {"targets": {"torso/measure-waist-circ-decr": 0.8}}),
        "hips": ({"targets": {"hip/hip-scale-horiz-incr": 0.4, "torso/measure-hips-circ-incr": 0.4,
                              "buttocks/buttocks-volume-incr": 0.2, **thighs("incr", 0.3)}},
                 {"targets": {"hip/hip-scale-horiz-decr": 0.4, "torso/measure-hips-circ-decr": 0.5}}),
    },
}[SEX]

# always on: the chest is smooth (the drape tented fabric over the nipples, and the tent's edge read as a circle on
# the bust). There is no key that brings them back: the avatar always wears its base layer (src/data/baseLayer.ts),
# and the shipped body has no anatomical detail under it
BASE_TARGETS = {"breast/nipple-point-decr": 1.0, "breast/nipple-size-decr": 1.0} if FEM else {}

# the woman's body (with the macros above): slim waist, flat toned stomach, rounder seat, slightly narrower
# shoulders, longer legs, bust set a little higher. Chosen from body candidates (option "A toned
# curvy"; an hourglass and a fuller one were turned down). Some of these targets are also in slider recipes:
# apply_recipe adds a recipe on top of these weights, so a slider never wipes them.
BODY = {
    "torso/measure-waist-circ-decr": 0.45, "hip/hip-scale-horiz-incr": 0.15, "buttocks/buttocks-volume-incr": 0.35,
    "stomach/stomach-tone-incr": 0.5, "breast/breast-trans-up": 0.25, "legs/upperlegs-height-incr": 0.3,
    "torso/measure-shoulder-dist-decr": 0.2,
} if FEM else {}
BASE_TARGETS.update(BODY)


def both(rel, w):
    """A left/right pair of targets ("eyes/l-eye-..." and "eyes/r-eye-...")."""
    d, name = rel.split("/")
    return {"%s/l-%s" % (d, name): w, "%s/r-%s" % (d, name): w}


# the woman's face, an original face: shoppers should like the face they see themselves in. MakeHuman's average
# one looked sulky and heavy (mouth corners down, low brows, wide jaw, full cheeks, broad nose). Then a soft V-face:
# tapered, pointed chin, slim straight nose, small full mouth, slender neck. Kept so it stays a real face: 1.6x the
# V-face read as alien, and narrowing the mouth 0.3 pursed the lips. Tried on the bare head in a ~1 min workbench
# preview before building. Almond eyes (not opened or enlarged), straighter brows.
FACE = {
    # eyes opened 0.35 + scaled 0.2 looked startled (white above the iris)
    **both("eyes/eye-corner2-up", 0.5), 
    **both("eyes/eye-trans-out", 0.15), **both("eyes/eye-scale-incr", 0.3),
    # softer and rounder: less cheekbone, full cheeks, a rounder head
    **both("cheek/cheek-bones-incr", 0.1), "head/head-round": 0.3,
    # angle-up lifts the inner ends: at 0.1 the brows still frowned
    "eyebrows/eyebrows-trans-up": 0.2, "eyebrows/eyebrows-angle-up": 0.9,
    # the narrower jaw left the mouth standing out in a pout (worst with fuller lips): it is set back and made
    # shallower instead, judged at 60 degrees, not from the front
    # 2026-11-14 (realism): a smaller smile (0.6 read as a smirk), thinner and lower lips (trans-up 0.45 put the mouth under the nose)
    "mouth/mouth-angles-up": 0.35, "mouth/mouth-scale-vert-decr": 0.5, "mouth/mouth-cupidsbow-incr": 0.5,
    "mouth/mouth-upperlip-height-decr": 0.5, "mouth/mouth-lowerlip-height-decr": 0.5,
    "mouth/mouth-scale-horiz-decr": 0.3, "mouth/mouth-scale-depth-decr": 0.35, "mouth/mouth-trans-backward": 0.3,
    # a shorter chin and a slightly narrower head: the lower face read long and heavy
    "chin/chin-height-decr": 0.5, "chin/chin-jaw-drop-decr": 0.5, "head/head-scale-horiz-decr": 0.25,
    "nose/nose-scale-horiz-decr": 0.45, "nose/nose-nostrils-width-decr": 0.5, "nose/nose-point-up": 0.2,
    "nose/nose-volume-decr": 0.35, "nose/nose-point-width-decr": 0.4, "nose/nose-hump-decr": 0.3,
    "nose/nose-width2-decr": 0.3,
    "chin/chin-width-decr": 0.4, "chin/chin-bones-decr": 0.6, "chin/chin-triangle": 0.15,
    "head/head-fat-decr": 0.2, "head/head-invertedtriangular": 0.3,
    "neck/neck-scale-horiz-decr": 0.3, "neck/neck-scale-depth-decr": 0.2,
} if FEM else {}
if os.environ.get("FORMA_FACE"):  # try a face recipe without editing this file (fast builds)
    FACE = json.loads(os.environ["FORMA_FACE"])
if os.environ.get("FORMA_FACE_ADD"):  # the same, changing only some targets
    FACE.update(json.loads(os.environ["FORMA_FACE_ADD"]))
BASE_TARGETS.update(FACE)

# Looks: a whole-face (and race macro) change the shopper can switch on, built like a slider's "+" key and named
# "<look>+". "asian": general East Asian features (a soft round face, full cheeks, larger eyes with an inner fold, a
# low soft nose bridge, a small chin, a hint of a smile), still an original face. The age macro is not touched:
# she is the same adult (age macro 0.5 = 25 years).
LOOKS = {
    "asian": {
        "macro": {"race": {"asian": 1.0, "caucasian": 0.0, "african": 0.0}},
        "targets": {
            **both("eyes/eye-epicanthus-in", 0.5), **both("eyes/eye-eyefold-down", 0.3), **both("eyes/eye-scale-incr", 0.15),
            "nose/nose-scale-depth-decr": 0.4, "nose/nose-width1-incr": 0.2,
            # kept small: cheeks 0.35 + head-round 0.3 + a 0.25 smile made a puffy moon face with a jowl and a pout
            **both("cheek/cheek-volume-incr", 0.1), "head/head-round": 0.1, "mouth/mouth-angles-up": 0.1,
        },
    },
} if FEM else {}
if os.environ.get("FORMA_LOOK_ADD"):  # try changes to a look's targets without editing this file
    LOOKS[os.environ.get("FORMA_LOOK", "asian")]["targets"].update(json.loads(os.environ["FORMA_LOOK_ADD"]))
if os.environ.get("FORMA_LOOK"):  # bake a look into the base body, to tune it in a fast build
    _look = LOOKS[os.environ["FORMA_LOOK"]]
    MACRO.update(_look.get("macro", {}))
    for _rel, _w in _look["targets"].items():
        BASE_TARGETS[_rel] = BASE_TARGETS.get(_rel, 0.0) + _w
    LOOKS = {}

# bob and long are CC0 hair from the MakeHuman community pack hair01: finer strands and a real parting. The stock
# bob02 was a few flat cards over one eye, long01 a helmet with a card fringe. The pack is unpacked outside the repo
# (hair01, next to the repo) and each style copied into MPFB's user data (data/hair/<name>; a symlink is not followed): MPFB finds an
# asset again by "<dir>/<file>" under its own roots when it refits it, so a path elsewhere loads and then fails.
HAIR = {"buzz": "short01", "short": "short02", "bob": "toigo_inverted_bob",
        "long": os.environ.get("FORMA_LONG", "long01"), "bun": "ponytail01"}
BODYPARTS = [
    ("eyes", "eyes/high-poly/high-poly.mhclo"),
    # a soft, low, tapered arc and dense lashes for the woman (eyebrow001 read as a heavy dark bar; eyebrow002's
    # sharp peak read as worried from the front; eyelashes03 were sparse spikes)
    ("brows", "eyebrows/%s/%s.mhclo" % (("eyebrow004",) * 2 if FEM else ("eyebrow010",) * 2)),
    ("lashes", "eyelashes/%s/%s.mhclo" % (("eyelashes02",) * 2 if FEM else ("eyelashes01",) * 2)),
] + [("hair_" + k, "hair/%s/%s.mhclo" % (v, v)) for k, v in HAIR.items()] + [
    ("shoes_sneakers", "clothes/shoes05/shoes05.mhclo"),
    ("shoes_boots", "clothes/shoes03/shoes03.mhclo"),
]
SHOES = ("shoes_sneakers", "shoes_boots")


def log(*a):
    print("[forma]", *a, flush=True)


# ---------------------------------------------------------------- scene

def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)


def mix_coords(obj):
    """Vertex positions with all shape keys mixed in (modifiers ignored)."""
    out = [0.0] * (len(obj.data.vertices) * 3)
    if not obj.data.shape_keys:
        obj.data.vertices.foreach_get("co", out)
        return out
    tmp = obj.shape_key_add(name="__mix", from_mix=True)
    tmp.data.foreach_get("co", out)
    obj.shape_key_remove(tmp)
    return out


def set_macro(basemesh, name, value):
    if name == "race":  # three properties in MPFB, one entry in MACRO
        for part, v in value.items():
            HumanObjectProperties.set_value(part, v, entity_reference=basemesh)
    else:
        HumanObjectProperties.set_value(name, value, entity_reference=basemesh)
    TargetService.reapply_macro_details(basemesh, remove_zero_weight_targets=False)


def target_key(rel):
    return "t." + rel.replace("/", ".")


def load_slider_targets(basemesh):
    """Every target the sliders use and the base body's own (BASE_TARGETS), each loaded once up front at its base
    weight (0 for slider-only ones). A key may go past 1 when a slider adds to a base weight."""
    rels = {rel for pair in SLIDERS.values() for recipe in pair for rel in recipe.get("targets", {})} | set(BASE_TARGETS)
    rels |= {rel for look in LOOKS.values() for rel in look["targets"]}
    for rel in sorted(rels):
        key = TargetService.load_target(basemesh, os.path.join(MPFB_TARGETS, rel + ".target.gz"),
                                        weight=0.0, name=target_key(rel))
        key.slider_max = 2.0
        key.value = BASE_TARGETS.get(rel, 0.0)
    blend_body(basemesh)


# the targets of BODY that shape the waist, hips and seat, and how they are blended (see blend()). Unblended, the
# waist target pinched one band and the slip dress traced it: a hard bulge round the hips over a pinched waist
BODY_BLEND = (("torso/measure-waist-circ-decr", "hip/hip-scale-horiz-incr", "buttocks/buttocks-volume-incr",
               "stomach/stomach-tone-incr"), (20, 1.1, -1.0, -0.04))


def blend_body(basemesh):
    """Spread the BODY targets in BODY_BLEND over the skin round them, as a fixed "body_blend" key on the base."""
    rels = [rel for rel in BODY_BLEND[0] if rel in BODY]
    if not rels:
        return
    keys = basemesh.data.shape_keys.key_blocks
    full = mix_coords(basemesh)
    for rel in rels:
        keys[target_key(rel)].value -= BODY[rel]
    plain = mix_coords(basemesh)
    for rel in rels:
        keys[target_key(rel)].value += BODY[rel]
    want = np.array(blend(basemesh, plain, full, *BODY_BLEND[1])).reshape(-1, 3)
    key = basemesh.shape_key_add(name="body_blend", from_mix=False)
    co = np.zeros(len(key.data) * 3)
    key.data.foreach_get("co", co)
    key.data.foreach_set("co", (co.reshape(-1, 3) + want - np.array(full).reshape(-1, 3)).ravel())
    key.value = 1.0


def blend(basemesh, base, snap, passes, scale, lo=-1.0, hi=1.0):
    """Spread a variant's change of the body over the skin round it: `passes` of neighbour averaging, the total
    movement kept, then times `scale`. A target that moves one patch of skin leaves an edge where it stops.
    Only between heights lo and hi (from nipple height, in body heights; faded over 0.05 outside them): spread
    past the waist it widened the waist (3.8 cm for Chest +). Outside, the recipe's own change."""
    B, V = np.array(base).reshape(-1, 3), np.array(snap).reshape(-1, 3)
    g = basemesh.vertex_groups["body"].index
    on = np.zeros(len(B), bool)
    for v in basemesh.data.vertices:
        on[v.index] = any(x.group == g and x.weight > 0.5 for x in v.groups)
    E = np.array([(p.vertices[i], p.vertices[(i + 1) % len(p.vertices)]) for p in basemesh.data.polygons
                  for i in range(len(p.vertices))])
    E = E[on[E[:, 0]] & on[E[:, 1]]]
    deg = np.bincount(E.ravel(), minlength=len(B)).astype(float)
    D = V - B
    total = np.linalg.norm(D[on], axis=1).sum()
    for _ in range(passes):
        S = np.zeros_like(D)
        np.add.at(S, E[:, 0], D[E[:, 1]])
        np.add.at(S, E[:, 1], D[E[:, 0]])
        D = np.where((deg > 0)[:, None], 0.5 * D + 0.5 * S / np.maximum(deg, 1)[:, None], D)
    D *= scale * total / max(np.linalg.norm(D[on], axis=1).sum(), 1e-9)
    ng = basemesh.vertex_groups["nipple"].index
    zn = np.mean([B[v.index, 2] for v in basemesh.data.vertices if any(x.group == ng and x.weight > 0.5 for x in v.groups)])
    H = B[on, 2].max() - B[on, 2].min()
    z = (B[:, 2] - zn) / H
    keep = (garments.smooth01(lo - 0.05, lo, z) * (1 - garments.smooth01(hi, hi + 0.05, z)))[:, None]
    D = keep * D + (1 - keep) * (V - B)
    return (B + np.where(on[:, None], D, 0.0)).ravel().tolist()


def chest_map(basemesh, base):
    """For textures.py: every face of the female chest round the two "nipple" group centres (60 mm out) as UV
    triangles, each corner with where it is on the chest (mm across it from the centre, and that distance). The skin
    photo has its own colour detail there; textures.plain_chest paints it over with plain chest skin, so the chest is
    smooth under the base layer. The shape is MakeHuman's with its nipple targets fully reduced (BASE_TARGETS)."""
    B = np.array(base).reshape(-1, 3)
    me = basemesh.data
    uv = np.zeros((len(me.loops), 2))
    me.uv_layers.active.data.foreach_get("uv", uv.ravel())
    paint = []
    groups = {n: basemesh.vertex_groups[n].index for n in ("nipple", "body")}
    member = {n: np.array([any(x.group == g and x.weight > 0.5 for x in v.groups) for v in basemesh.data.vertices])
              for n, g in groups.items()}
    mm = 0.001
    for side in (1, -1):
        c = B[member["nipple"] & (B[:, 0] * side > 0)].mean(0)
        d = np.linalg.norm(B - c, axis=1)
        fit = member["body"] & (d > 22 * mm) & (d < 35 * mm)
        n = np.linalg.svd(B[fit] - B[fit].mean(0))[2][2]
        n = -n if n[1] > 0 else n  # out of the body (the front is -y)
        u = np.cross(n, [0, 0, 1.0])
        u /= np.linalg.norm(u)
        w = np.cross(n, u)
        ring = np.where(member["body"] & (d < 60 * mm))[0]
        X = B[ring] - c
        qa, qb = X @ u / mm, X @ w / mm
        at = {int(i): (qa[j], qb[j], float(np.hypot(qa[j], qb[j]))) for j, i in enumerate(ring)}
        for poly in me.polygons:
            vs = list(poly.vertices)
            if all(v in at for v in vs):
                corners = [[*uv[li], *at[v]] for li, v in zip(poly.loop_indices, vs)]
                paint += [[corners[0], corners[i], corners[i + 1]] for i in range(1, len(corners) - 1)]
    with open(os.path.join(ROOT, "blender", "chest_map.json"), "w") as f:
        json.dump([[[round(x, 5) for x in c] for c in t] for t in paint], f)


def face_paint_map(basemesh, base):
    """Where textures.py paints the woman's light makeup (lips, upper eyelids, cheek blush), as weights 0-1 on the
    mesh: the lips from the "lips" group, the lids from the skin just above the upper lash line (the higher of the
    two eyelash helpers), the blush round a cheek point below and outside each eye. Written as UV triangles, each
    corner [u, v, lips, lid, blush], to blender/face_map.json; found on the mesh because the atlas is stretched."""
    B = np.array(base).reshape(-1, 3)
    me = basemesh.data
    uv = np.zeros((len(me.loops), 2))
    me.uv_layers.active.data.foreach_get("uv", uv.ravel())
    vg = basemesh.vertex_groups

    def member(name):
        g = vg[name].index
        return np.array([any(x.group == g and x.weight > 0.5 for x in v.groups) for v in me.vertices])

    body = member("body")
    mm = 0.001
    W = np.zeros((len(B), 3))
    W[member("lips") & body, 0] = 1.0
    for side in ("l", "r"):
        eye = B[member("helper-%s-eye" % side)].mean(0)
        lash = max((B[member("helper-%s-eyelashes-%d" % (side, k))] for k in (1, 2)), key=lambda P: P[:, 2].mean())
        near = np.where(body & (np.linalg.norm(B - eye, axis=1) < 30 * mm))[0]
        d = np.linalg.norm(B[near][:, None] - lash[None], axis=2)
        j = d.argmin(1)
        dl, h = d.min(1) / mm, (B[near, 2] - lash[j, 2]) / mm
        up = garments.smooth01(1, 4, (B[near, 2] - eye[2]) / mm)  # by the nearest lash point alone it ringed the eye
        W[near, 1] = np.maximum(W[near, 1], (1 - garments.smooth01(3, 10, dl)) * garments.smooth01(-0.5, 1.0, h) * up)
        out = np.sign(eye[0])
        p0 = eye + np.array([out * 10 * mm, 0, -30 * mm])
        front = np.where(body & (B[:, 1] < eye[1] + 10 * mm))[0]
        apex = B[front[np.linalg.norm(B[front] - p0, axis=1).argmin()]]
        W[:, 2] = np.maximum(W[:, 2], body * np.exp(-(np.linalg.norm(B - apex, axis=1) / (20 * mm)) ** 2))
    W[W < 0.003] = 0
    paint = []
    for poly in me.polygons:
        vs = list(poly.vertices)
        if all(body[v] for v in vs) and W[vs].max() > 0:
            corners = [[*uv[li], *W[v]] for li, v in zip(poly.loop_indices, vs)]
            paint += [[corners[0], corners[i], corners[i + 1]] for i in range(1, len(corners) - 1)]
    with open(os.path.join(ROOT, "blender", "face_map.json"), "w") as f:
        json.dump([[[round(x, 4) for x in c] for c in t] for t in paint], f)
    log("face map", len(paint), "triangles")


def apply_recipe(basemesh, recipe, on):
    """Switch a slider recipe on (its macros, and its target weights on top of the base body's) or back off."""
    for m, v in recipe.get("macro", {}).items():
        set_macro(basemesh, m, v if on else MACRO[m])
    keys = basemesh.data.shape_keys.key_blocks
    for rel, w in recipe.get("targets", {}).items():
        keys[target_key(rel)].value = BASE_TARGETS.get(rel, 0.0) + (w if on else 0.0)


# ---------------------------------------------------------------- measuring

def hull_perimeter(pts):
    pts = sorted(set(pts))
    if len(pts) < 3:
        return 0.0

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    hull = lower[:-1] + upper[:-1]
    return sum(math.dist(hull[i], hull[(i + 1) % len(hull)]) for i in range(len(hull)))


def torso_girth(coords, faces, z):
    """Tape measure round the torso at height z: convex hull of the slice loop closest to the centre line."""
    pts, edge_pt, parent = [], {}, []

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for f in faces:
        hits = []
        for i in range(len(f)):
            a, b = f[i], f[(i + 1) % len(f)]
            za, zb = coords[a][2], coords[b][2]
            if (za - z) * (zb - z) < 0:
                key = (min(a, b), max(a, b))
                if key not in edge_pt:
                    t = (z - za) / (zb - za)
                    edge_pt[key] = len(pts)
                    parent.append(len(pts))
                    pts.append((coords[a][0] + (coords[b][0] - coords[a][0]) * t,
                                coords[a][1] + (coords[b][1] - coords[a][1]) * t))
                hits.append(edge_pt[key])
        if len(hits) == 2:
            parent[find(hits[0])] = find(hits[1])

    groups = {}
    for i, p in enumerate(pts):
        groups.setdefault(find(i), []).append(p)
    best = None
    for g in groups.values():
        cx = sum(p[0] for p in g) / len(g)
        if len(g) > 8 and (best is None or abs(cx) < abs(best[0])):
            best = (cx, g)
    return hull_perimeter(best[1]) if best else 0.0


def measure(flat, faces, body_idx, nipples):
    coords = [(flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]) for i in range(len(flat) // 3)]
    zs = [coords[i][2] for i in body_idx]
    lo, hi = min(zs), max(zs)
    H = hi - lo

    def scan(a, b, wider):
        best = None
        for k in range(25):
            z = lo + H * (a + (b - a) * k / 24)
            g = torso_girth(coords, faces, z)
            if g > 0 and (best is None or (g > best[0]) == wider):
                best = (g, z)
        return best

    # chest: the fullest girth just under nipple height. A man's nipples sit at the armpits, where the trunk slice
    # ends and its girth falls off a cliff, so a tape exactly at nipple height swung by 15 cm with the weight slider.
    zn = sum(coords[i][2] for i in nipples) / len(nipples)
    heights = [zn - H * f / 200 for f in range(2, 11)] + ([zn] if FEM else [])
    chest = (max(torso_girth(coords, faces, z) for z in heights), zn)
    waist = scan(0.58, 0.66, False)
    hips = scan(0.47, 0.55, True)
    return {
        "height": H, "ground": lo,
        "chest": chest[0], "waist": waist[0], "hips": hips[0],
        "chestZ": chest[1] - lo, "waistZ": waist[1] - lo, "hipsZ": hips[1] - lo,
    }


# ---------------------------------------------------------------- build

def build():
    clear_scene()
    log("creating", SEX)
    basemesh = HumanService.create_human(macro_detail_dict=json.loads(json.dumps(MACRO)))
    basemesh.name = "body"

    load_slider_targets(basemesh)

    rig = HumanService.add_builtin_rig(basemesh, "game_engine")
    rig.name = "rig"

    parts = {}
    for name, rel in BODYPARTS:
        obj = HumanService.add_mhclo_asset(os.path.join(DATA, rel), basemesh, asset_type=rel.split("/")[0],
                                           subdiv_levels=0, material_type="NONE")
        obj.name = name
        parts[name] = obj

    def snapshot():
        for obj in parts.values():
            ClothesService.fit_clothes_to_human(obj, basemesh, set_parent=False)
        snap = {"body": mix_coords(basemesh)}
        for name, obj in parts.items():
            snap[name] = mix_coords(obj)
        return snap

    base = snapshot()
    if FEM:
        chest_map(basemesh, base["body"])
    if FEM:
        face_paint_map(basemesh, base["body"])
    variants = {}
    for slider, (plus, minus) in ({} if FAST else SLIDERS).items():
        for sign, recipe in (("+", plus), ("-", minus)):
            apply_recipe(basemesh, recipe, True)
            variants[slider + sign] = snapshot()
            if "blend" in recipe:
                variants[slider + sign]["body"] = blend(basemesh, base["body"], variants[slider + sign]["body"],
                                                        *recipe["blend"])
            apply_recipe(basemesh, recipe, False)
            log("variant", slider + sign)

    for look, recipe in ({} if FAST else LOOKS).items():
        apply_recipe(basemesh, recipe, True)
        variants[look + "+"] = snapshot()
        apply_recipe(basemesh, recipe, False)
        log("variant", look + "+")

    # ---- measurements on the torso and legs only (a slice at chest height would otherwise run through the arms)
    body_group = basemesh.vertex_groups["body"].index
    body = garments.Body(basemesh, rig, base["body"])
    body_idx = [int(i) for i in body.isbody.nonzero()[0]]
    trunk = set(int(i) for i in (body.isbody & ~garments.np.isin(body.part, garments.ARMS + (garments.HAND,))).nonzero()[0])
    body_faces = [vs for vs in body.polys if all(i in trunk for i in vs)]
    ng = basemesh.vertex_groups["nipple"].index
    nipples = [v.index for v in basemesh.data.vertices if any(g.group == ng and g.weight > 0.5 for g in v.groups)]
    meta = {"sex": SEX, "base": measure(base["body"], body_faces, body_idx, nipples), "keys": {}}
    for k, snap in variants.items():
        m = measure(snap["body"], body_faces, body_idx, nipples)
        meta["keys"][k] = {q: m[q] - meta["base"][q] for q in ("height", "ground", "chest", "waist", "hips")}
    log("measures", json.dumps(meta["base"]))

    # ---- garments, rebuilt on every variant
    body.landmarks(meta["base"])
    base["body"] = body.soften(base["body"]).ravel().tolist()
    for v in variants.values():
        v["body"] = body.soften(v["body"]).ravel().tolist()
    shapes = {"base": base["body"], **{k: v["body"] for k, v in variants.items()}}
    assets = {n: {"base": base[n], **{k: v[n] for k, v in variants.items()}} for n in SHOES}
    clothes, meta["garments"], cover = ([], {}, {}) if FAST else garments.build(body, shapes, rig, assets, FEM)
    # which garments cover each body vertex, as bits of one attribute (the order is in the JSON)
    meta["cover"] = list(cover)
    bits = np.zeros(len(basemesh.data.vertices), np.float32)
    for i, name in enumerate(cover):
        bits += cover[name].astype(np.float32) * 2 ** i
    basemesh.data.attributes.new("_cover", "FLOAT", "POINT").data.foreach_set("value", bits)
    # shoes have soles: how far they lift the body off the floor
    meta["lift"] = {n: meta["base"]["ground"] - min(base[n][2::3]) for n in SHOES}

    # ---- bake: base shape + one shape key per variant, on every object
    for obj, name in [(basemesh, "body")] + [(o, n) for n, o in parts.items()]:
        keys = {k: v[name] for k, v in variants.items()}
        bake_shape_keys(obj, base[name], keys)

    strip_helpers(basemesh, body_group)
    if os.environ.get("FORMA_AO") or not FAST:  # ~1 min; a fast build reuses the last bake
        bake_ao(basemesh, [parts["eyes"]])
    zones = [z for n in SHOES for z in split_shoe(parts[n], sneaker=n == "shoes_sneakers")]
    meshes = [basemesh] + list(parts.values()) + zones + clothes
    finish(rig, meshes)
    export(rig, meshes, meta)


def bake_shape_keys(obj, base, variants):
    if obj.data.shape_keys:
        obj.shape_key_clear()
    obj.data.vertices.foreach_set("co", base)
    obj.data.update()
    obj.shape_key_add(name="Basis")
    for k, coords in variants.items():
        sk = obj.shape_key_add(name=k, from_mix=False)
        sk.data.foreach_set("co", coords)
    obj.data.update()


def strip_helpers(basemesh, body_group):
    """Delete the helper geometry (tights, skirt and hair helpers, joint cubes) so only the body is exported."""
    bm = bmesh.new()
    bm.from_mesh(basemesh.data)
    deform = bm.verts.layers.deform.active
    kill = [v for v in bm.verts if v[deform].get(body_group, 0.0) < 0.5]
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    bm.to_mesh(basemesh.data)
    bm.free()
    basemesh.data.update()
    log("body verts", len(basemesh.data.vertices))


def bake_ao(basemesh, keep, size=2048):
    """Ambient occlusion of the bare body (with the eyes in their sockets) baked into its skin atlas, as
    blender/ao_<sex>.png: textures.py multiplies it into the skin. Without it the eye sockets, the nostrils, the line
    between the lips, under the chin, the armpits and between the fingers are as bright as a cheek, and the face
    reads as a flat mask in the studio's soft light. Only what is within 12 cm occludes: an arm must not shade the
    hip it hangs beside in one pose only."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = False
    if scene.world is None:
        scene.world = bpy.data.worlds.new("w")
    scene.world.light_settings.distance = 0.12
    hidden = [o for o in bpy.data.objects if o.type == "MESH" and o is not basemesh and o not in keep]
    for o in hidden:
        o.hide_render = True
    img = bpy.data.images.new("ao", size, size)
    mat = bpy.data.materials.new("ao_bake")
    mat.use_nodes = True
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = img
    mat.node_tree.nodes.active = node
    old = list(basemesh.data.materials)
    basemesh.data.materials.clear()
    basemesh.data.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    basemesh.select_set(True)
    bpy.context.view_layer.objects.active = basemesh
    bpy.ops.object.bake(type="AO", margin=12, use_clear=True)
    img.filepath_raw = os.path.join(ROOT, "blender", "ao_%s.png" % SEX)
    img.file_format = "PNG"
    img.save()
    basemesh.data.materials.clear()
    for m in old:
        basemesh.data.materials.append(m)
    for o in hidden:
        o.hide_render = False
    log("baked ao")


def split_shoe(obj, sneaker):
    """Split a shoe into upper (obj itself), "<name>_sole", "<name>_sock" and, on sneakers, "<name>_accent" (the
    heel tab), so the app can colour each. Soles by height, socks by their patch of the texture."""
    me = obj.data
    co = np.array([v.co[:] for v in me.vertices])
    g, back = co[:, 2].min(), co[:, 1].max()  # front is -y
    uv = me.uv_layers.active.data
    zone = {}
    for f in me.polygons:
        c = co[list(f.vertices)].mean(0)
        u, v = np.mean([uv[i].uv[:] for i in f.loop_indices], 0)
        if (sneaker and u > 0.76 and v < 0.16) or (not sneaker and v > 0.79):
            zone[f.index] = "sock"
        elif c[2] < g + (0.024 if sneaker else 0.016) or (not sneaker and c[1] > back - 0.07 and c[2] < g + 0.032):
            zone[f.index] = "sole"
        elif sneaker and c[1] > back - 0.025 and g + 0.03 < c[2] < g + 0.085:
            zone[f.index] = "accent"
    out = []
    for name in ("sole", "sock", "accent"):
        if name not in zone.values():
            continue
        part = obj.copy()
        part.data = me.copy()
        part.name = part.data.name = obj.name + "_" + name
        bpy.context.scene.collection.objects.link(part)
        keep_faces(part.data, {i for i, z in zone.items() if z == name})
        out.append(part)
    keep_faces(me, {f.index for f in me.polygons if f.index not in zone})
    log(obj.name, "zones", {z: list(zone.values()).count(z) for z in set(zone.values())})
    return out


def keep_faces(me, keep):
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in keep], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(me)
    bm.free()
    me.update()


def finish(rig, meshes):
    bones = {b.name for b in rig.data.bones}
    for obj in meshes:
        for mod in list(obj.modifiers):
            if mod.type != "ARMATURE":
                obj.modifiers.remove(mod)
        for vg in list(obj.vertex_groups):
            if vg.name not in bones:
                obj.vertex_groups.remove(vg)
        # one named material per object; the app assigns the real materials by name
        obj.data.shade_smooth()
        obj.data.materials.clear()
        obj.data.materials.append(bpy.data.materials.get(obj.name) or bpy.data.materials.new(obj.name))


def export(rig, meshes, meta):
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(OUT, SEX + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_apply=False, export_yup=True, export_texcoords=True, export_normals=True,
        export_tangents=False, export_materials="PLACEHOLDER", export_skins=True, export_morph=True,
        export_morph_normal=True, export_animations=False, export_def_bones=False, export_attributes=True,
    )
    meta["bones"] = [b.name for b in rig.data.bones]
    with open(os.path.join(META_OUT, "avatar-" + SEX + ".json"), "w") as f:
        json.dump(meta, f, indent=1)
    log("wrote", path, os.path.getsize(path) // 1024, "KB")


if __name__ == "__main__":
    build()
