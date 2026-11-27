# FORMA — 3D try-on shop

## Goal
A demo fashion store where every product can be tried on a 3D avatar that the shopper shapes to look like themselves. Clothes must fit the body (and the chosen size) and look like real fabric.

## Decisions
- **Stack:** Vite + React 19 + TypeScript, Three.js via React Three Fiber + drei, zustand for state. Runs locally; no backend.
- **Avatar:** first a parametric mannequin generated in code; since 2026-10-21 a MakeHuman (CC0) body built offline in Blender (`blender/build_avatar.py`) and loaded as a GLB, with every body slider baked as morph targets.
- **Clothes:** each garment is cut from the same body in Blender (`blender/garments.py`) and draped in layers, with size keys, so a garment follows body shape and pose and the chosen size visibly changes the fit.
- **Always dressed:** the avatars always wear a locked base layer of underwear (`src/data/baseLayer.ts`).
- **Realism:** physically based materials (cloth sheen, procedural weave/knit/denim normal maps), folds as procedural displacement where fabric bunches (elbows, knees, ankles, hems), soft studio lighting, contact shadows, ACES tone mapping.
- **Shop:** product grid with real 3D-rendered thumbnails, product page with fitting room, size recommendation from body measurements, cart drawer, fake checkout.

## Avatar controls
Sex base (female / male) · height · weight · shoulders · chest · waist · hips · skin tone / mannequin finish · hair style + colour · pose (A-pose, relaxed, walk, hands on hips) · lighting (studio, daylight, evening) · turntable.

## Build order (each step verified before the next)
1. Geometry core: grid surface builder, tube along path, normals, UVs in metres.
2. Body model: skeleton + pose FK, torso/limbs/head/hands/feet, hair.
3. Fabrics: procedural textures + materials.
4. Garments: tee, long-sleeve, hoodie, sweater, jacket, jeans, trousers, shorts, skirt, slip dress, knit dress, sneakers, boots. Layering and size ease.
5. Stage: lighting presets, controls, floor, shadows.
6. Shop UI: data, store, grid + thumbnails, product page + fitting room, avatar panel, cart, checkout.
7. Verify: typecheck, production build, headless screenshots of each page and pose.

## Later (not in this version)
Real backend and payments, scanned avatars, cloth physics simulation, AI photo try-on.
