# FORMA: 3D try-on shop

## Before doing anything
1. **Read `GOTCHAS.md` first, every time**, before planning, editing, or answering about this project. It lists mistakes already made here and the rule for each one. Don't repeat them.
2. If a task touches an area covered in `GOTCHAS.md`, follow its rule even if another approach seems simpler.
3. When you hit and fix a new mistake, add it to `GOTCHAS.md` (Symptom → Cause → Rule) before finishing.

## Commands
Node 20+ must come first in `PATH` (GOTCHAS 1.1):
- Dev server: `npm run dev`
- Typecheck / lint / tests: `npm run typecheck`, `npm run lint`, `npm test` (the undress tests, tests/undress.test.ts)
- Build + smoke test: `npm run build && npm run smoke` (headless Chrome; screenshots in `smoke-out/`)
- Screenshot (WebGL works): `scripts/shot.sh "http://localhost:5173/lineup.html" out.png 1800 1000`

## The locked base layer (never weaken it)
Every avatar always wears underwear: the woman a bra and briefs, the man briefs (`src/data/baseLayer.ts`, applied in
`buildHuman`). No UI, URL, dev flag or build may show the avatar without it. See GOTCHAS 7.27.

## Map
The avatar is built offline in Blender and loaded as a GLB (GOTCHAS section 7):
- `blender/build_avatar.py`: MakeHuman (MPFB) body per sex, slider shape keys, rig, eyes/brows/lashes/hair/shoes, measurements; writes `public/avatar/<sex>.glb` and `src/data/avatar-<sex>.json`. Run: `blender -b -P blender/build_avatar.py -- female` (then `male`; ~3.5 min each), then `npm run avatar:compress` (meshopt, ~12 MB → ~2.5 MB; skips files already compressed).
- `blender/garments.py`: the 16 garments (leggings, sports bra and swimsuit added 2026-11-14; `leg_high` = high-cut leg) cut from the body and draped in layers (`UNDER`, `BULKY`), their `ease`/`over` keys, skin weights and the `_cover` mask
- `blender/preview_sliders.py`: body-only front/side contact sheet of every slider (~30 s), for tuning the per-sex slider recipes in `build_avatar.py` before a full build
- `blender/probe_garment.py` + `probe_view.py`: 5 s probe that drapes one garment on the base body without a build (`PROBE_GARMENT=jeans blender -b -P blender/probe_garment.py -- male`, then `python3 blender/probe_view.py blender/jeans-male.json out.png [z0 z1 span]` draws front/side/back); GOTCHAS 7.24
- `blender/textures.py`: MakeHuman textures → tintable detail maps in `public/avatar/tex`; paints the female chest plain from `blender/chest_map.json` (written by the female build, so run it after) (system python3 + Pillow)
- `src/three/human.ts`: loads the GLBs, sets slider/ease/over morph influences, materials by mesh name, skin masking, underwear (worn products or the locked base layer, hidden under closed clothes), poses (bone rotations; hanging hands swung clear of the hips)
- `src/three/avatar.ts`: `buildAvatar(body, pose, worn)`, the entry point used by Stage, thumbs and lineup
- `src/three/fabrics.ts`: procedural fabric textures and materials
- `human.html` + `src/dev/human.ts`: dev page for the Blender avatar on its own (dev server only)
- `src/three/Stage.tsx`, `thumbs.ts`: 3D stage and product shots
- `src/three/presets.ts`: Daylight / Softbox / Night editorial lighting (lights, exposure, shadow softness, set colours)
- `src/three/studio.ts`: the photo studio shared by Stage, thumbs and lineup (seamless cove, shadow catcher, softbox environment map)
- `src/data/`: products and sizing; `catalog.ts` derived filter facets (colour family, material, cut) and sorting; `looks.ts` saved-look model and storage sanitisers
- `src/ui/FittingRoom.tsx`: body panel | 3D studio + current-look bar | outfit panel, save-look dialog
- `src/ui/LooksPage.tsx`, `lookbookCard.ts`: lookbook (rename/delete/restore/compare) and the PNG editorial card export
- `src/ui/`, `src/store.ts`, `src/styles.css`: shop interface
- `lineup.html` + `src/dev/lineup.ts`: dev page (dev server only) showing every look side by side (`?bodies=chest:1|hips:1` repeats the first look per body setting)

## Definition of done
Follow the checklist at the bottom of `GOTCHAS.md`: typecheck, build, and screenshots actually looked at.
