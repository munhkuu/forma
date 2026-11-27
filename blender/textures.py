"""Turn the MakeHuman textures into tintable maps for the app (run with the system python3, needs Pillow).

  python3 blender/textures.py

Skin, hair, brows and lashes are stored as *detail* maps: the texture divided by its own average colour (in
linear light) and halved, so the average is mid grey. The app multiplies by 2 x the chosen skin or hair colour,
which keeps the texture's detail (pores, lips, strands) while letting the shopper pick any tone.
"""
import os
from PIL import Image, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# MPFB's user data (where its MakeHuman assets live) and the community asset packs, unpacked next to this repo by
# default (see README, "Rebuilding the avatar"). Both can be set from the environment.
SRC = os.path.expanduser(os.environ.get("FORMA_MPFB_DATA", "~/.config/blender/4.5/extensions/.user/user_default/mpfb/data"))
PACKS = os.environ.get("FORMA_ASSETS", os.path.join(os.path.dirname(ROOT), "3d-shop-assets"))
OUT = os.path.join(ROOT, "public", "avatar", "tex")

SKINS = {
    # CC0, from the MakeHuman community pack skins01 (kept outside the repo, in PACKS): natural
    # lips with their own shading and an even face; the stock skin's lips were a flat patch
    "female": os.path.join(PACKS, "skins01/skins/onlytheghosts_young_eurasian_female/young_eurasian_female_diffuse.png"),
    "male": "skins/young_caucasian_male/young_lightskinned_male_diffuse.png",
}
ASSETS = os.path.join(PACKS, "hair01/hair/")
HAIR = {"buzz": "hair/short01/short01_diffuse.png", "short": "hair/short02/short02_diffuse.png",
        "bob": ASSETS + "toigo_inverted_bob/GoldenBlondHair.png",
        "long": "hair/long01/long01_diffuse.png",
        "bun": "hair/ponytail01/ponytail01_diffuse.png"}
STRANDS = {
    "brows_female": "eyebrows/eyebrow004/eyebrow004.png",
    "brows_male": "eyebrows/eyebrow010/eyebrow010.png",
    "lashes_female": "eyelashes/eyelashes02/eyelashes02.png",
    "lashes_male": "eyelashes/eyelashes01/eyelashes01.png",
}


def to_lin(c):
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def to_srgb(c):
    c = max(0.0, min(1.0, c))
    return round(255 * (c * 12.92 if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055))


LIN = [to_lin(float(i)) for i in range(256)]


def detail(im, mask=None, grey=False):
    """Divide by the mean (linear) colour of the masked pixels and halve; returns an sRGB image."""
    px = im.convert("RGB").load()
    w, h = im.size
    m = mask.load() if mask else None
    sums, n = [0.0, 0.0, 0.0], 0
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            if m is not None and m[x, y] < 128:
                continue
            r, g, b = px[x, y]
            if m is None and r + g + b < 40:  # skin atlas background
                continue
            sums[0] += LIN[r]; sums[1] += LIN[g]; sums[2] += LIN[b]
            n += 1
    mean = [s / max(n, 1) for s in sums]
    if grey:
        lum = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2]
        if lum < 1e-4:  # a pure black strand texture (eyelashes04): no detail to keep, so flat mid grey
            return Image.new("RGB", im.size, (to_srgb(0.5),) * 3)
    mean = [max(m, 1e-4) for m in mean]
    lut = []
    for ch in range(3):
        d = lum if grey else mean[ch]
        lut += [to_srgb(0.5 * LIN[i] / d) for i in range(256)]
    if grey:
        g = im.convert("RGB").convert("L")  # luminance in sRGB is fine for strands
        g3 = Image.merge("RGB", (g, g, g))
        return g3.point([to_srgb(0.5 * LIN[i] / lum) for i in range(256)] * 3)
    return im.convert("RGB").point(lut)


# The faces round the centre of each side of the female chest in the skin atlas, each corner with where it is on
# the chest (written by build_avatar.chest_map). The atlas is far from evenly stretched there, so the paint is done
# by position on the chest, not in the image.
CHEST_MAP = os.path.join(ROOT, "blender", "chest_map.json")
# The same for the woman's makeup: each corner with its lips, upper-lid and blush weight (build_avatar.face_paint_map).
FACE_MAP = os.path.join(ROOT, "blender", "face_map.json")


def chest_coords(W):
    """{(x, y): (a, b, r)} for every pixel of the atlas covered by a face in CHEST_MAP: a, b in mm across the
    chest from the centre, r the distance."""
    return map_coords(CHEST_MAP, W)


def map_coords(path, W):
    """{(x, y): values} for every pixel of the atlas covered by a triangle of the map at path, its corners'
    values interpolated across it."""
    import json
    out = {}
    for tri in json.load(open(path)):
        P = [(u * W - 0.5, (1 - v) * W - 0.5, rest) for u, v, *rest in tri]
        (x0, y0, q0), (x1, y1, q1), (x2, y2, q2) = P
        det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(det) < 1e-9:
            continue
        for y in range(int(min(y0, y1, y2)), int(max(y0, y1, y2)) + 2):
            for x in range(int(min(x0, x1, x2)), int(max(x0, x1, x2)) + 2):
                l0 = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / det
                l1 = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / det
                l2 = 1 - l0 - l1
                if min(l0, l1, l2) >= -0.02:
                    out[x, y] = tuple(l0 * a + l1 * b + l2 * c for a, b, c in zip(q0, q1, q2))
    return out


def plain_chest(im):
    """The chest is smooth under the base layer: the skin photo's own colour detail round the centre of each side is
    replaced by plain chest skin, the colour of a ring well outside it (34-44 mm), with the pore detail of skin
    higher up. Painted by position on the chest (CHEST_MAP), blended back into the photo from 26 to 34 mm."""
    import math
    W = im.size[0]
    px_mm = 0.93 * W / 1000  # roughly
    from PIL import ImageFilter
    fine = im.filter(ImageFilter.GaussianBlur(1.2 * px_mm))
    src, fp = im.copy().load(), fine.load()
    px = im.load()
    coords = chest_coords(W)
    ring = {1: [[0.0, 0.0, 0.0], 0], -1: [[0.0, 0.0, 0.0], 0]}
    for (x, y), (a, b, _r) in coords.items():
        if 0 <= x < W and 0 <= y < W and 34 < math.hypot(a, b) < 44:
            acc = ring[1 if x > W * 0.38 else -1]
            for c in range(3):
                acc[0][c] += LIN[src[x, y][c]]
            acc[1] += 1
    plain = {k: [v / max(n, 1) for v in tot] for k, (tot, n) in ring.items()}
    for (x, y), (a, b, _r) in coords.items():
        if not (0 <= x < W and 0 <= y < W):
            continue
        r = math.hypot(a, b)
        sy = max(0, int(y - 45 * px_mm))  # pore detail from plain skin higher up the chest
        base = plain[1 if x > W * 0.38 else -1]
        skin = [base[c] * LIN[src[x, sy][c]] / max(LIN[fp[x, sy][c]], 1e-4) for c in range(3)]
        back = min(1.0, max(0.0, (r - 26) / 8))
        back = back * back * (3 - 2 * back)
        px[x, y] = tuple(to_srgb(s * (1 - back) + LIN[src[x, y][c]] * back) for c, s in enumerate(skin))
    return im


def even_face(im):
    """Even out the face (the head's patch of the atlas, right of x = 0.63): blotches and large pores softened by
    blending 55 % toward a 2.5 px blur, faded in over 40 px. Features (lips, eye rims) are far bigger and stay."""
    from PIL import ImageFilter
    W = im.size[0]
    soft = im.filter(ImageFilter.GaussianBlur(2.5 * W / 2048))
    mask = Image.new("L", im.size, 0)
    mask.paste(140, (int(0.645 * W), int(0.17 * W), W, int(0.87 * W)))
    return Image.composite(soft, im, mask.filter(ImageFilter.GaussianBlur(20 * W / 2048)))


def paint_makeup(im):
    """Light everyday makeup: red lips, a soft peach wash on the upper lids and a
    blush on the cheeks. Factors in linear light, so they follow the chosen skin tone like the areolas."""
    px = im.load()
    W = im.size[0]
    tints = ((0.97, 0.72, 0.74), (0.96, 0.9, 0.88), (1.0, 0.86, 0.85))  # lips, lid, blush
    coords = map_coords(FACE_MAP, W)
    # the photo's lips carry the dark red inside of the mouth as a wide band along the seam: on the mesh it read as
    # a mouth hanging open. Lip pixels darker than the lips' own median are lifted 80 % of the way to it, which
    # leaves a thin soft line where the lips meet
    lips = [(x, y) for (x, y), ws in coords.items() if ws[0] > 0.3 and 0 <= x < W and 0 <= y < W]
    if lips:
        from PIL import ImageFilter
        lum = lambda c: 0.3 * LIN[c[0]] + 0.6 * LIN[c[1]] + 0.1 * LIN[c[2]]
        by_lum = sorted((px[x, y] for x, y in lips), key=lum)
        fill = by_lum[int(len(by_lum) * 0.65)]  # the lips' own pink
        dark = lum(by_lum[int(len(by_lum) * 0.65)]) * 0.75
        seam = tuple(to_srgb(LIN[v] * k) for v, k in zip(fill, (0.80, 0.70, 0.72)))  # a soft deeper rose
        mask = Image.new("L", im.size, 0)
        mpx = mask.load()
        # every dark pixel in the lips' own patch of the atlas, mapped or not: the slit itself lies between the
        # UV triangles, and bleeds into them through texture filtering
        mx = sorted(x for x, y in lips)[len(lips) // 2]
        my = sorted(y for x, y in lips)[len(lips) // 2]
        near = [(x, y) for x, y in lips if abs(x - mx) < 120 and abs(y - my) < 120]
        x0, x1 = min(x for x, y in near), max(x for x, y in near)
        y0, y1 = min(y for x, y in near), max(y for x, y in near)
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if lum(px[x, y]) < dark:
                    px[x, y] = seam
                    mpx[x, y] = 255
        # soften the patch's edge into the lip round it (px is live on im)
        grown = mask.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2))
        im.paste(im.filter(ImageFilter.GaussianBlur(2.5)), (0, 0), grown)
        px = im.load()
    for (x, y), ws in coords.items():
        if not (0 <= x < W and 0 <= y < W):
            continue
        f = [1.0, 1.0, 1.0]
        for w, q in zip(ws, tints):
            w = min(1.0, max(0.0, w))
            f = [fc * (1 + w * (qc - 1)) for fc, qc in zip(f, q)]
        px[x, y] = tuple(to_srgb(LIN[v] * fc) for v, fc in zip(px[x, y], f))
    return im


def shade(im, sex):
    """Multiply the baked ambient occlusion (blender/ao_<sex>.png, from build_avatar.bake_ao) into the skin. The
    occlusion is sharpened (a power) and warm: shadow in skin keeps its red, which is what makes a crease read as
    flesh and not as grey dirt."""
    path = os.path.join(ROOT, "blender", "ao_%s.png" % sex)
    if not os.path.exists(path):
        return im
    ao = Image.open(path).convert("L").resize(im.size, Image.LANCZOS)
    # The feet and a band round one ankle are not baked at all (pure black in the bake, though the shoes are hidden
    # for it; probably faces left without the bake material): bare feet came out as dark socks. A real crease never
    # bakes to pure black, so a black texel means "not baked" and gets no shadow.
    ao = ao.point(lambda v: 255 if v < 6 else v)
    if sex == "female" and os.path.exists(CHEST_MAP):
        # no baked shadow at the centre of the chest: the plain skin painted there has no detail for it to follow
        import math
        apx = ao.load()
        W = im.size[0]
        for (x, y), (ca, cb, _r0) in chest_coords(W).items():
            if 0 <= x < W and 0 <= y < W:
                t = min(1.0, max(0.0, (math.hypot(ca, cb) - 12) / 8))
                apx[x, y] = round(255 + (apx[x, y] - 255) * t * t * (3 - 2 * t))
    if sex == "female" and os.path.exists(FACE_MAP):
        # between the lips the bake is black (and speckled where it missed): on the face it read as a mouth hanging
        # open, a dark red band along the seam. In the lips' patch of the atlas the occlusion is blurred and kept
        # light, which leaves a soft line where the lips meet
        from PIL import ImageFilter
        W = im.size[0]
        lips = [(x, y) for (x, y), ws in map_coords(FACE_MAP, W).items() if ws[0] > 0.3 and 0 <= x < W and 0 <= y < W]
        mx = sorted(x for x, y in lips)[len(lips) // 2]
        my = sorted(y for x, y in lips)[len(lips) // 2]
        box = (mx - 110, my - 110, mx + 110, my + 110)
        patch = ao.crop(box).filter(ImageFilter.GaussianBlur(3)).point(lambda v: max(v, 205))
        soft = Image.new("L", patch.size, 0)
        soft.paste(255, (24, 24, patch.size[0] - 24, patch.size[1] - 24))
        ao.paste(patch, box[:2], soft.filter(ImageFilter.GaussianBlur(10)))
    out = []
    for c, g in zip(im.split(), (1.5, 2.3, 2.6)):
        lut = [to_srgb((i / 255.0) ** g) for i in range(256)]  # the factor, as sRGB, to multiply in linear light
        f = ao.point(lut)
        # sRGB is close to a power law, so multiplying the encoded values multiplies the light
        o = ImageChops.multiply(c, f)
        out.append(o)
    return Image.merge("RGB", out)


def flush(im, amount=0.3):
    """Living skin is not one colour: knees, elbows, knuckles, cheeks and the chest are redder, the inner arms
    paler. The photo has this, but faintly; its large-scale variation (a 24 px blur's distance from the average)
    is made stronger. Fine detail (pores, lips) is left as it is."""
    from PIL import ImageFilter
    low = im.filter(ImageFilter.GaussianBlur(24 * im.size[0] / 2048))
    mid = to_srgb(0.5)
    out = []
    for c, l in zip(im.split(), low.split()):
        # c + amount * (l - mid), kept in range
        up = ImageChops.add(c, l.point(lambda v: max(0, int(amount * (v - mid)))))
        out.append(ImageChops.subtract(up, l.point(lambda v: max(0, int(amount * (mid - v))))))
    res = Image.merge("RGB", out)
    # the atlas background is black: don't let its blur bleed dark edges into the islands
    mask = im.convert("L").point(lambda v: 255 if v > 40 else 0).filter(ImageFilter.MinFilter(9))
    return Image.composite(res, im, mask.filter(ImageFilter.GaussianBlur(6)))


def main():
    os.makedirs(OUT, exist_ok=True)
    for sex, rel in SKINS.items():
        im = detail(Image.open(os.path.join(SRC, rel))).resize((2048, 2048), Image.LANCZOS)
        if sex == "female":
            im = flush(im)
        if sex == "female":
            im = plain_chest(im)
            im = even_face(im)
            im = paint_makeup(im)
        im = shade(im, sex)
        im.save(os.path.join(OUT, "skin_%s.jpg" % sex), quality=88)

    # the transparent corner is the cornea, which must stay see-through (as a JPG it hid the iris)
    # MakeHuman's brown iris is rust red; half way to its light brown is a natural chestnut
    eye = Image.blend(*(Image.open(os.path.join(SRC, "eyes/materials/%s_eye.png" % c)).convert("RGBA")
                        for c in ("brown", "brownlight")), 0.2).resize((512, 512), Image.LANCZOS)
    # a deep brown iris and an off-white, slightly shaded white: pure white under a clearcoat glared like a doll's
    # per pixel: the coloured iris goes to a dark, less red brown (it read rust red against black hair), the white
    # stays light (darkened with the iris it read grey)
    epx = eye.load()
    for y in range(eye.size[1]):
        for x in range(eye.size[0]):
            r, g, b, a = epx[x, y]
            sat = (max(r, g, b) - min(r, g, b)) / max(max(r, g, b), 1)
            k = min(1.0, sat / 0.35)  # 0 = white of the eye, 1 = iris
            epx[x, y] = (int(r * (0.92 - 0.50 * k)), int(g * (0.90 - 0.42 * k)), int(b * (0.88 - 0.36 * k)), a)
    eye.save(os.path.join(OUT, "eyes.webp"), quality=90, method=6)

    for name, rel in list(STRANDS.items()) + [("hair_" + k, v) for k, v in HAIR.items()]:
        im = Image.open(os.path.join(SRC, rel)).convert("RGBA")
        a = im.getchannel("A")
        d = detail(im, mask=a, grey=True)
        # brows are blended in the app, lashes cut: both came out faint (thin strokes at half alpha), so the alpha is
        # raised; hair cards stay as they are
        gain = 2.4 if name.startswith("brows") else 1.6 if name.startswith("lashes") else 1.0
        if gain != 1.0:
            a = a.point(lambda v: min(255, int(v * gain)))
        d.putalpha(a)
        size = 1024 if name.startswith("hair") else 512
        d.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, name + ".webp"), quality=88, method=6)
    for f in sorted(os.listdir(OUT)):
        print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, "KB")


main()
