# FORMA

**A demo fashion store with a 3D fitting room: shape an avatar like you and try every piece on in the browser.**

<p align="center"><img src="docs/demo.gif" width="720" alt="The FORMA fitting room: the avatar in four outfits, seen from the front, side and back"><br><sub>Recorded from the real app (production build, headless Chrome).</sub></p>

> FORMA is a **demo store**. Nothing is sold, and the checkout has no payment, card or address fields.

## Why it exists

Buying clothes online is mostly guessing: a flat photo on a model with someone else's body, and a size chart. FORMA
is an experiment in the other direction. Every product can be put on a 3D avatar you shape to your own
measurements, in the size you pick, so you can see how it falls on a body like yours before you buy. It runs fully
in the browser, with no backend.

## Features

- **Avatar:** female and male bodies (MakeHuman, CC0) with height, build, shoulders, chest, waist and hips sliders, live tape measurements, skin tone or a matte/gloss mannequin finish, five hair styles, four poses.
- **Clothes that fit the body:** 16 garments and 2 shoes, draped on the body in layers in Blender. The size you pick (XS–XL) changes the fit, and the shop recommends a size from your measurements.
- **Fabrics:** procedural jersey, rib, fleece, knit, denim, wool, satin, leather, nylon and lycra, with physically based cloth materials.
- **Fitting room:** a photo studio with Daylight, Softbox and Night lighting; front, side and back views; Full body, Face, Upper body, Lower body, Legs and Feet framing; turntable, full screen and PNG capture.
- **Shop:** collection grid with real 3D product shots, filters (category, colour, material, cut, price), sorting, product pages with fit advice, a bag and a demo checkout.
- **Lookbook:** save looks in your browser, rename, delete, restore, compare two side by side, and export an editorial PNG card.
- **Always dressed:** the avatars always wear a plain base layer of underwear. Nothing in the app, the URL or the dev pages can take it off, and the tests try every way.

## Run it

Needs Node.js 20 or newer.

```bash
npm install
npm run dev        # then open http://localhost:5173
```

Production build (a static site in `dist/`, works from any folder or a GitHub Pages project URL):

```bash
npm run build
npm run preview    # http://localhost:4173
```

## Checks

```bash
npm run typecheck
npm run lint
npm test           # the undress tests: every way to strip the avatar, both bodies (tests/undress.test.ts)
npm run build && npm run smoke   # headless Chrome over the built site; screenshots in smoke-out/
```

`npm run smoke` needs Google Chrome or Chromium (`CHROME=/path/to/chrome` if it isn't at `/usr/bin/google-chrome`).
CI runs all of these on every push (`.github/workflows/tests.yml`). `.github/workflows/pages.yml` deploys `dist/`
to GitHub Pages when run by hand.

## How it works

- `src/three/human.ts` loads the avatar GLBs, sets the body sliders (morph targets), dresses the avatar and poses it. `src/data/baseLayer.ts` is the locked base layer it always applies.
- `src/three/Stage.tsx` and `studio.ts` are the 3D studio (React Three Fiber); `thumbs.ts` renders the product shots.
- `src/data/` holds the products, sizing and saved looks; `src/ui/` the shop interface; `src/store.ts` the state (zustand, saved in localStorage).
- `GOTCHAS.md` is a log of the mistakes made while building this and the rule for each one. Read it before changing the avatar or the garments.

## Rebuilding the avatar (advanced)

The shipped avatars in `public/avatar/` are ready to use; you only need this to change the bodies or the garments.

1. Install [Blender 4.5](https://www.blender.org/download/) and the [MPFB 2](https://static.makehumancommunity.org/mpfb.html) extension (MakeHuman for Blender), and let MPFB install its system assets.
2. Download the MakeHuman community asset packs **skins01** and **hair01** (both CC0) and unpack them next to this repository as `../3d-shop-assets/skins01` and `../3d-shop-assets/hair01` (or point `FORMA_ASSETS` somewhere else). Copy `hair01/hair/toigo_inverted_bob` into MPFB's user data folder (`data/hair/`; a symlink isn't followed).
3. Build both bodies (about 3.5 minutes each), make the textures, then compress the GLBs:
   ```bash
   blender -b -P blender/build_avatar.py -- female
   python3 blender/textures.py          # needs Pillow; set FORMA_MPFB_DATA if MPFB's data isn't in the default place
   blender -b -P blender/build_avatar.py -- male
   npm run avatar:compress
   npm test                             # refuses an incomplete build
   ```

`blender/garments.py` cuts and drapes the garments; `blender/preview_sliders.py` and `blender/probe_garment.py` are
quick previews for tuning body shapes and single garments without a full build. `FORMA_FAST=1` makes a fast build
without garments into `blender/out-fast/`, for tuning a face in Blender; it never replaces the app's avatar.

## Limits

- **No cloth physics.** Garments are draped once, in Blender, for the A-pose and follow the skeleton after that. In a stride, a narrow dress shows a small V at the back hem; wide trousers show a faint line at the hem over sneakers.
- **No real payments, accounts or backend.** The checkout is a demo that only empties the bag. Saved looks stay in your browser.
- **Known rough edges:** the Straight Jean in Indigo renders close to black and fits like a skinny leg; thin light slivers can show at the sides of the bandeau's top edge; the faces and skin are MakeHuman-level, not photo-real.
- **Two base bodies.** The sliders change their shape, but this is not a scan of you, and the measurements are approximate.
- **Software rendering is slow.** In a browser without GPU acceleration the fitting room takes a few seconds to dress the avatar.
- **Desktop first.** The shop works on a 360 px phone screen, but the fitting room's controls are tight there.

## Credits

The avatars are built from CC0 assets by the MakeHuman team and community. Fonts are Manrope and Italiana (SIL OFL).
Every asset, font and library with its license and source is listed in [CREDITS.md](CREDITS.md).

## License

MIT, see [LICENSE](LICENSE). Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).
