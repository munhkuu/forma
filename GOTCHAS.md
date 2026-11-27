# GOTCHAS

Mistakes already made on this project, so they are not made again.
**Read this before changing anything.** When you fix a new mistake, add it here in the same format.

Format: **Symptom** → **Cause** → **Rule**.

---

## 1. Environment and tooling

### 1.1 Old Node.js gets picked up
- **Symptom:** `npx` fails with `Cannot find module 'node:path'`; Vite won't start.
- **Cause:** an old system Node (v12) came first in `PATH`; scripts with `#!/usr/bin/env node` pick it up.
- **Rule:** Node 20 or newer must come first in `PATH` (`node -v`). On a machine with Node from snap: `PATH=/snap/bin:$PATH npm run dev`.

### 1.2 `pkill -f` killed its own shell
- **Symptom:** the command exits with code 144 halfway, and later steps never run.
- **Cause:** `pkill -f some/path` matched the bash command line that contained the same text.
- **Rule:** use the bracket trick (`pgrep -f '[/]usr/lib/app'`), or kill by PID from `pgrep`.

### 1.3 Visuals were never checked by looking
- **Symptom:** geometry bugs (gaps, holes, flared hems) only found much later.
- **Cause:** typecheck passing ≠ looks right.
- **Rule:** after any 3D change, screenshot it with `scripts/shot.sh` (headless Chrome, SwiftShader). Use `lineup.html` (`?view=front|back|side|close|feet`, `?only=0,3`) to see every look at once, and check close-ups, not just the full lineup.

### 1.4 Strict TypeScript flags
- **Symptom:** `tsc` fails on `TS6133 ... declared but never read`.
- **Cause:** `noUnusedLocals` / `noUnusedParameters` are on.
- **Rule:** remove dead helpers and imports immediately; prefix intentionally unused params with `_`.

### 1.5 Types from indirect dependencies
- **Symptom:** an import from `three-stdlib` or `React.ReactNode` breaks.
- **Cause:** `three-stdlib` isn't a direct dependency, and the global `React` namespace isn't available under `react-jsx`.
- **Rule:** use `ComponentRef<typeof OrbitControls>` and `import type { ReactNode, FormEvent } from 'react'`.

### 1.6 Headless screenshots in parallel produce nothing
- **Symptom:** several `scripts/shot.sh` runs started with `&` all finished silently and wrote no PNG.
- **Cause:** parallel headless Chrome instances fight over software GL / resources and get killed by the 120 s timeout.
- **Rule:** take screenshots one after another, never in parallel.

### 1.7 App pages blank in screenshots of the dev server
- **Symptom:** shop / product / fitting-room shots were ~7 KB and blank; `#root` was empty, no console error. `lineup.html` worked.
- **Cause:** the dev server serves hundreds of separate modules and the headless virtual-time budget runs out before React mounts; the shop also renders a 3D thumbnail per product (≈2 min in SwiftShader).
- **Rule:** screenshot app pages from the production build (`npm run build && npx vite preview --port 4173`), with a longer timeout (≈400 s, virtual-time-budget 200000) for the shop and product pages.

### 1.8 Close-ups need a free camera
- **Rule:** `lineup.html?only=N&cam=x,y,z&at=x,y,z&fov=15` points the camera anywhere (hands, crotch, shoulders, face). Use it instead of judging details from the full lineup.

### 1.9 Interactive checks need a real browser driver
- **Symptom:** `scripts/shot.sh` can only screenshot one URL; it can't click, save looks, or read localStorage. The `chrome-devtools` MCP server may not connect.
- **Rule:** drive Chrome with `playwright-core` (`scripts/smoke.mjs`), same SwiftShader flags as `shot.sh`, against `vite preview`. Read state from `localStorage['forma-store-v2']` instead of guessing from pixels.

### 1.10 Average brightness hides real visual differences
- **Symptom:** Softbox and Daylight both measured 218 mean luminance, so a test said "no change", and they did look too similar.
- **Rule:** compare frames with a per-pixel mean absolute difference, and look at the screenshots. Presets must differ in shadow direction and softness, not just exposure.

### 1.11 Toasts vanish before slow headless steps read them
- **Rule:** in tests, start `waitForSelector('.toast')` **before** the click that triggers it; SwiftShader avatar builds can outlast the 3.8 s toast.

### 1.12 Full-page screenshots show the sticky header mid-page
- **Rule:** that's a capture artefact of `position: sticky`, not a layout bug. Check with a viewport-sized shot before "fixing" it.

### 1.13 The dev server vanished mid-session
- **Symptom:** `localhost:5173` refused connections; headless shots showed Chrome's error page.
- **Cause:** Vite had been started from another session's shell, which died when the desktop app restarted.
- **Rule:** start the dev server from a shell that stays open (or an editor's launcher), not from a short-lived one.

### 1.14 Browser screenshots right after navigating look half-updated
- **Symptom:** the nav underline sat on the previous page and the stage said "Dressing your avatar…".
- **Cause:** the avatar build (geometry + face map) is synchronous and blocks the main thread, freezing CSS transitions.
- **Rule:** wait until the loading text is gone before judging a page in the browser pane.

### 1.15 `pkill -f` killed the shell that ran it
- **Symptom:** a command ending a Blender build or `vite preview` exited with 144, and nothing after it ran.
- **Cause:** `pkill -f "<pattern>"` matches full command lines, including the shell running the pkill, whose command line contains the same pattern.
- **Rule:** stop a server by its port (`fuser -k 4173/tcp`) and a background build by its task ID, never with `pkill -f`.

### 1.16 A second page in the same headless browser hung for minutes
- **Symptom:** in `scripts/smoke.mjs` the first fitting-room page rendered, but the next one (a new context in the same Chrome) never answered `waitForSelector`, even with the canvas on the page; the same page in a fresh browser was ready in 30 s.
- **Rule:** with SwiftShader, launch a fresh browser per page (`launch()` in `smoke.mjs` and `demo-gif.mjs`), and wait for the canvas with `state: 'attached'` and a long timeout.

---

## 2. Textures (`src/three/fabrics.ts`)

### 2.1 Visible grid of seams on fabric
- **Symptom:** a checkerboard or quilted pattern every few cm on tees, jeans, knits and hair.
- **Cause:** non-periodic noise (`noise2`, `fbm`) inside a texture that repeats.
- **Rule:** every function used for a tiled texture must tile. Use `tnoise(x, y, periodX, periodY)` with **integer** periods.

### 2.2 Anisotropic noise that still doesn't tile
- **Symptom:** seams came back on denim and hair.
- **Cause:** `tnoise(x, y * 0.1, 24)` means 2.4 cells per tile, which isn't an integer.
- **Rule:** stretch with separate integer periods (`tnoise(x, y, 40, 3)`), never by scaling the coordinate.

### 2.3 Fabric looks too coarse or sparkly
- **Symptom:** leather looked like hammered metal, rib like quilting, denim like a waffle.
- **Cause:** normal maps too strong, tiles too large, and a square cross-term in the twill pattern.
- **Rule:** keep normal strength low (leather ≈ 0.07, rib ≈ 0.45, denim ≈ 0.45); tile sizes 1–5 cm; twill is diagonal only. Check fabric in a close-up.

### 2.4 Hair looked like a glossy helmet with glittering stripes
- **Symptom:** aliased white lines across the hair close up, a hard white stripe from a distance.
- **Cause:** a strong strand normal map plus anisotropy and full specular on a smooth cap.
- **Rule:** carry strand detail in colour (the streak map), keep the hair normal weak (strength 0.5, scale 0.6), specularIntensity ≈ 0.35 and a broad sheen. Check a 900 px face close-up.

### 2.5 Painted face colours came out wrong
- **Cause:** `new THREE.Color(hex)` converts sRGB hex to linear, but a canvas wants sRGB.
- **Rule:** read colours for canvas painting with `color.getRGB(o, THREE.SRGBColorSpace)`, and fill the face map with the skin hex itself so the head matches the body exactly.

---

## 3. Garment geometry (the old code-built garments, deleted 2026-10-21; the lessons still apply to `blender/garments.py`)

### 3.1 Clothes shrink-wrapped the body
- **Symptom:** tees clung into the waist and flared like a peplum at the hips.
- **Cause:** a garment made by pushing the body surface out along its normals follows every hollow.
- **Rule:** torso fabric goes through `drapedPoint`, which hangs from the bust, shoulder blades and shoulders. Use `taper` to set how much it clings (≈0.05 loose, ≈2 fitted).

### 3.2 Gaps or "shoulder pads" at the shoulders
- **Symptom:** skin visible between body and sleeve; knits looked padded.
- **Cause:** separate sphere "caps" per garment, sized with the ease included.
- **Rule:** shoulders are wrapped inside `drapedPoint` (`shoulders: true`), with sphere radius `shoulderR * 0.93 + min(off, 0.009)`. Never add ease to shoulder coverage, and never add separate cap spheres.

### 3.3 Holes at the hips (body poking through)
- **Symptom:** grey patches or holes on dresses and tops at hip height.
- **Cause:** the top of the thigh tube was thicker than the hip line and bulged out of the torso.
- **Rule:** the thigh radius starts small at the hidden end (`thighKeys` start ≈ 0.07). Fix the **body**, not the clothes.

### 3.4 Leg clearance creating ledges and seams
- **Symptom:** a ridge or a "drop waist" band at hip height on skirts.
- **Cause:** leg-clearance checks applied right at the hip, including the hidden top end of the leg tube.
- **Rule:** fade clearance in only below ≈0.9 m (`smooth(0.9, 0.84, y)`), skip the hidden end with `limbAtY(leg, y, 0.08)`, and combine with a smooth max, never a hard `max`.

### 3.5 Hands pushing through skirts
- **Symptom:** hands half-hidden or clipped at the hips.
- **Cause:** arms hanging close to the body while skirts flare outwards.
- **Rule:** skirts give way around hand and forearm points (in `skirtSurface`), and the relaxed pose keeps arms at ≥12° abduction.

### 3.6 Left/right mix-up on limb tubes
- **Symptom:** knee wrinkles appeared on the front of one leg only.
- **Cause:** the tube frame's binormal points forward on the left leg and backward on the right.
- **Rule:** any "front/back of limb" maths must multiply by `leg.side` (or `arm.side`).

### 3.7 Boots looked like socks plus loafers
- **Symptom:** skin visible between the boot shaft and the shoe.
- **Cause:** the shaft ended exactly at the ankle while the shoe top was lower.
- **Rule:** overlap the pieces: the shaft extends ~4.5 cm past the ankle (`extendLeg`) into the shoe.

### 3.8 Too much folding
- **Symptom:** horizontal stripes on wide trousers and big rings on jean hems.
- **Cause:** fold amplitude and frequency too high, and wide legs given hem stacking.
- **Rule:** wide legs have `stack: 0`; keep jean stacking subtle (≈1 mm, period ≈2 cm).

### 3.9 Flared or boxy jacket hem
- **Symptom:** the jacket hem stuck out like a skirt.
- **Cause:** a long hem over the hip widest point plus a large size ease.
- **Rule:** cropped jackets end at ≈0.95 m; jacket `taper` is ≈0.2.

### 3.10 Smooth max that "turns on" leaves a ridge
- **Symptom:** a hard horizontal ridge/step across slip and knit dresses just below the hip (≈1.5 cm jump in radius at y≈0.92), and a smaller one on tops at y = 0.9.
- **Cause:** `smax(a, b, k) = (a + b + √((a−b)² + k²)) / 2` returns `a + k/2` when `a == b`. Leg clearance did `smax(R, lerp(R, req, fade))`, so where `fade` was 0 it still added k/2 (≈7 mm per leg) the moment `limbAtY` found a thigh sample.
- **Rule:** fade the soft max itself in: `R = lerp(R, smax(R, req, k), fade)`, and skip it when `fade` is 0. Never apply a soft max to terms that appear/disappear abruptly. Check radius profiles numerically (see 3.14) when a ridge shows up.

### 3.11 Shoulder "shelf": boxy corners at the top of the shoulders
- **Symptom:** knits, tees and the jacket had flat shoulder tops with a hard square corner.
- **Cause:** the shoulder wrap is a ray–sphere hit; a sphere's outline goes vertical at its top, so the fabric radius fell ~6 cm in one grid row (a shelf). Also the sleeve tube started at s = 0 with a flat open end poking above the shoulder line.
- **Rule:** the wrap is a **hard max** of sphere hits from rows below, each lowered by `SHOULDER_SLOPE` (4.5) per metre of rise, so the fabric slopes from the deltoid to the neck. Sleeves start at `SLEEVE_S0` (shoulder joint) with a rounded `capStart: SLEEVE_CAP` — for tops, jacket and knit dress alike.

### 3.12 Flattening the shoulder wrap made holes
- **Symptom:** skin showed through every top at the shoulders.
- **Cause:** squashing the wrap sphere vertically (to narrow the neckline) put the fabric inside the body's own shoulder sphere.
- **Rule:** the shoulder wrap must always enclose the body's shoulder sphere. Narrow the neckline with the slope, never by shrinking the wrap. Check the close-up after any shoulder change.

### 3.13 Trousers showed a V at the crotch / or a "shorts box"
- **Symptom:** a V-shaped triangle between the legs of trousers and jeans; with a low taper, instead a box with a flat bottom edge sticking out of the leg tubes.
- **Cause:** the pelvis piece clung to the body (`taper 1.1`) into the narrow crotch point; with `taper 0.4` its open bottom edge stood outside the thighs.
- **Rule:** pants pelvis uses `taper 0.7` plus `pull: 0.04 * smooth(0.85, 0.79, y)` so the bottom edge tucks behind the thighs. Check a front close-up of both wide trousers and jeans.

### 3.14 Probing geometry numerically
- **Rule:** to measure surfaces (radius vs height) load the TS through Vite SSR (`createServer(...).ssrLoadModule`) from a Node script, with a stub `document` for the canvas textures. Numbers find steps and cliffs that screenshots only hint at.

### 3.15 Skin poking through the shoulders in tight sizes
- **Symptom:** bare patches on top of both shoulders of a tee, e.g. male base (99 cm chest) in size S.
- **Cause:** the shoulder wrap radius `0.93 R + off` is smaller than the body's own shoulder sphere `R` whenever the offset is under ≈3.5 mm, which tight sizes are.
- **Rule:** the wrap radius has a floor of `R + 1.5 mm` (`drapedPoint`). This is rule 3.12 again: the wrap must always enclose the body's shoulder sphere, for every size.

### 3.16 Tops flared over trousers at the hips
- **Symptom:** a tee worn over jeans stood ~3.7 cm off the jeans at each hip and bulged over the seat (46.7 cm wide over 39.4 cm jeans); it looked fine with nothing underneath.
- **Cause:** `top()` lets the hips "spend" the ease (a top is cut to the chest), but only compared **body** girths. The trousers' layer (`under.pelvis`, ≈2 cm) was then added on top of the full ease, so whatever was worn underneath made the top bigger instead of filling it.
- **Rule:** a garment's girth is fixed: compare what's **underneath** (body + `baseAt(y)`) at each height with what's underneath at the bust, and let that difference use up the ease. Probe a top over jeans and over a skirt after touching `offAt`, not just a top on its own.
- **Also:** at the widest point of the hips the drape still adds ≈0.7 cm per side, because `smax(R, R2, 0.006)` is applied once per row above and each near-equal row adds up to k/2. It's not visible yet; if a "top stands off the hips" complaint comes back, accumulate a hard max of the rows and apply one soft max, then re-check every garment.

---

## 4. Body and sizing (`src/data/sizing.ts`; the old `body.ts` was deleted 2026-10-21)

### 4.1 Unrealistic default measurements
- **Symptom:** the default female body measured chest 78 cm, so every size looked huge.
- **Cause:** torso keyframes were too slim.
- **Rule:** after changing body keyframes, check the measurements shown in the header chip. The female default should be ≈ 84/68/93.

### 4.2 Ease units
- **Rule:** garment ease is metres at **base scale (175 cm)**: `cm / 100 / (2π) / scale`. Geometry is built at base scale, and the whole avatar is scaled to the chosen height.

### 4.3 Everyone rendered in size M
- **Symptom:** product shots and defaults looked oversized or broken.
- **Cause:** a hard-coded `'M'` regardless of body.
- **Rule:** use `recommendSize(product, measures)` for product shots and defaults.

### 4.4 Paddle hands
- **Symptom:** hands were one flat mitten with a straight peg thumb floating at the side.
- **Cause:** the hand was a single flattened tube.
- **Rule:** hands are a palm (`Hand.path`, wrist → knuckles, starting 2.2 cm inside the forearm) plus four `fingers` and a two-joint `thumb` (`Digit` = path + radius). Finger spacing (0.0178) keeps the outer fingers just inside the palm edge — if a finger runs along the palm surface you get a jagged coplanar seam. Skirts must avoid finger points too (`skirtSurface` handPts).

### 4.5 Triangular "alien" face
- **Symptom:** a shield-shaped face with wide cheeks and a pointed chin, with no features but a nose bump.
- **Cause:** the head was an ellipsoid. Below the eyes an ellipse recedes far too fast (the chin ended ≈4 cm behind the forehead) and an extra jaw narrowing turned the lower face into a V.
- **Rule:** the head is built from profile curves (`head.ts`: width, front depth and back depth per latitude, as factors on the ellipse). Facial features live in `relief()` in female-head metres, gated to the front with `smooth(0.15, 0.5, cos θ)`; ears are separate. Hair calls `point(..., extra > 0)`, which skips the features. Check a face close-up after any change (`cam=0.25,1.62,0.95&at=0,1.6,0&fov=20`).

### 4.6 The face map follows the head grid
- **Rule:** head UVs are `(i/nu + 0.5, j/nv)` (`setHeadUVs`), so the face sits at u = 0.5 and the texture wraps at the back with `RepeatWrapping`. If you change the head grid or `point()`, the painter must use the same skull (`head.row` / `head.at`) or features drift off the sculpt.

---

## 5. Product shots (`src/three/thumbs.ts`)

### 5.1 White clothes disappeared
- **Cause:** a white mannequin on a light background.
- **Rule:** product shots use the graphite matte mannequin (`#5d5c60`).

### 5.2 Shoes out of frame
- **Cause:** walking pose and too close a camera.
- **Rule:** shoes are shot in `apose`, with the camera at `(0.42, 0.42, 1.2)` looking at `(0, 0.1, 0.03)`.

---

## 5b. Rendering (`src/three/Stage.tsx`, `presets.ts`)

### 5b.1 PCFSoftShadowMap no longer exists
- **Symptom:** console warning `PCFSoftShadowMap has been removed`; `shadow-radius` had no effect.
- **Cause:** three r186 dropped it (falls back to PCF), and `shadow.radius` is ignored by the soft variant anyway.
- **Rule:** use `THREE.PCFShadowMap` everywhere (`Canvas shadows={{ type: THREE.PCFShadowMap }}`, thumbs, lineup) and set softness per preset with `shadow-radius`.

### 5b.2 Full-body framing hidden under the overlay bars
- **Symptom:** at 185 cm the head touched the pose bar and the feet sat under the camera toolbar; saved previews cut off the shoes.
- **Rule:** the `full` focus camera sits at ≈4.3 m (`FOCUS.full`), so the avatar fills ≈80 % of the height. Check a tall body (185+ cm) and the 400 px layout after any framing change.

### 5b.3 One camera system
- **Rule:** front/side/back/reset go through the `StageApi` handle exposed by `CameraRig` (it glides `OrbitControls`). Don't add a second camera controller; dragging cancels a glide via `onStart`.

### 5b.4 Colours drifted and the studio looked flat
- **Symptom:** indigo jeans looked lavender-grey, white tees dull; the set was one flat beige box.
- **Cause:** ACES filmic tone mapping desaturates and shifts hues; the floor and background were a single colour lit by the same lights as the avatar.
- **Rule:** `NeutralToneMapping` everywhere (Stage, thumbs, lineup). The set is `buildSet` from `studio.ts`: an unlit cove with baked falloff, all the way round so orbiting never shows its edge, plus a `ShadowMaterial` catcher. Reflections come from `studioEnvironment(renderer, kind)` (softbox panels), shared by all three renderers. Change a preset's backdrop through its `set` colours, not by lighting the cove.

---

## 6. App and React (`src/App.tsx`, `src/store.ts`)

### 6.1 Deep links opened the home page
- **Symptom:** `#/product/...` showed the shop.
- **Cause:** React StrictMode mounts effects twice; the first pass pushed `#/` before the hash was read.
- **Rule:** the store's initial `route` comes from `hashToRoute(location.hash)`; never default the route and fix it up in an effect.

### 6.2 Category tabs jumped to the top of the page
- **Rule:** `go()` only scrolls to top when the page actually changes (not for shop → shop).

### 6.3 Stale saved state after changing defaults
- **Rule:** when default body or outfit changes, bump the persist key (`forma-store-vN`) so old localStorage doesn't override it.
- **But:** the key now also holds saved looks, so bumping it deletes users' lookbooks. Prefer the persist `version` + `migrate` (e.g. v3 maps `studio`→`softbox`, `evening`→`night`) and the `merge` sanitiser.

### 6.3b Links and the back button kept the old scroll position
- **Symptom:** opening `#/fitting-room` from the lookbook on a phone showed the studio half scrolled away.
- **Rule:** the `hashchange` sync in `App.tsx` scrolls to top when the page type changes, same as `go()`.

### 6.4 Stored data can be stale or hostile
- **Rule:** everything read back from localStorage goes through `cleanOutfit` / `cleanLook` (`src/data/looks.ts`): unknown products, colours, sizes and non-`data:image/` previews are dropped, never trusted. Writes go through `safeStorage`, which survives quota errors (previews are ~25 KB each, max 24 looks).

---

## 7. Blender avatar (`blender/build_avatar.py`, `blender/garments.py`, `src/three/human.ts`)

### 7.1 Garments shrank into the body
- **Symptom:** skin, briefs or the top showed through jeans, skirts and the XS slip dress in the lineup.
- **Cause:** the size chart's girth over the body was smaller than the girth the garment was built with, so the "ease" key went negative and pulled the garment inside the skin.
- **Rule:** the JSON stores each garment's built girth (`garments.<name>.built`); the app's ease influence is `(chart diff − built) / 10 cm`, clamped at **0**. The built drape is already as tight as the layers allow.

### 7.2 Tops swallowed by trousers sized up
- **Symptom:** wide trousers came out over the longsleeve's hem (a red patch on the trousers).
- **Cause:** a top's ease key was built over its unders at full ease too, so it only cleared them when both had the same influence; wide trousers get a much bigger ease than a fitted top.
- **Rule:** tops and outerwear have two keys: `ease` (their own size over unders at base size) and `over` (base size over unders sized up a key), driven by the largest ease below them. Both are linear, so any mix of sizes stays clear. Underwear never sizes up, so its "full" shape is its base. Bottoms' ease also fades to 15 % at the waistband.

### 7.3 The outer layer copied garments that weren't worn
- **Symptom:** the leather jacket ballooned (puff sleeves, 4 cm off the chest) and kept a crease across the bust; Taubin smoothing changed nothing.
- **Cause:** the outer layer was draped over **every** top and dress at once: the hoodie's bulk, the sweater, and the slip dress's neckline across the bust. The hard layering push runs after smoothing and stamped all of it back.
- **Rule:** don't drape over `BULKY` garments (sweater, hoodie, slip dress); the app adds their extra built girth to the `over` influence instead. Over underwear the gap is `GAP_UNDER` (2 mm), not `GAP`, or its hem shows as a step. **If a smoothing step changes nothing, look for a later step that overrides it** before tuning it further.

### 7.4 Skirts and dresses tore open in a stride
- **Symptom:** a hole at the front of the hip of the skirt and the knit dress in the walk pose only.
- **Cause:** (1) the skirt tube was pure pelvis at the join while the thigh skin there moves with the thigh; (2) fabric bridging the belly–thigh crease kept the weights of the crease skin it was cast from.
- **Rule:** tube weights start from the join loop's weights and blend into the pelvis→thigh profile (narrow tubes up to 0.9 thigh, flared 0.6); torso garment vertices take weights from the skin **nearest where they end up**. Always shoot skirts and dresses with `lineup.html?pose=walk`.

### 7.5 Anything left poking through: mask the skin
- **Rule:** the body has a `_cover` bitmask attribute (bit order in the JSON `cover`): body vertices ≥ 2.5 cm inside each garment or shoe. The body shader discards triangles fully covered by what is worn. Check it with the probe scripts in `blender/` (the app has no switch that hides garments, 7.27). Underwear is hidden when a garment covers it. Arms aren't masked: keep pose arm abduction ≥ 11° so wrists clear fitted dresses.

### 7.6 Other traps from the first integration
- **Elbow fold sign:** `fold = FRONT` turned about the upper arm by `+s · twist` (s = +1 left); the wrong sign threw "hands on hips" overhead.
- **Field floor:** re-applying the torso field after smoothing is only safe above the waist; below it the centre spans both legs and it webs the crotch.
- **Long sleeves need a cuff:** sleeve offset + flare on a thin wrist makes a bell; long sleeves taper into a snug rib cuff over the last 6–9 cm.
- **Probing the GLB:** system Python has no numpy; use Blender's own `python3.11`, keep helper scripts in their own folder (a stray `inspect.py` in the scratchpad shadowed the stdlib), and note morph targets are sparse accessors.
- **"Failed to fetch" in the dev log** after `shot.sh` is headless Chrome closing mid-load; harmless if the screenshot looks right.

### 7.7 The ease key folded into a ledge under the bust
- **Symptom:** the jacket (and the tee at full ease) showed a crease under the bust and a belly bulge in the app, but not in the built base shape.
- **Cause:** `place()` grows the ease/over keys along the **skin's** normals. In a crease the skin normals converge, so the grown surface folds over itself.
- **Rule:** every layer above underwear (and the `over` key of stiff garments) goes through `settle()`. It takes the key's offset as a **scalar distance along the garment's own normals**, smooths that, then re-clears the layers. Don't smooth the offset vectors: around a sleeve they point opposite ways and cancel. Check keys alone with `lineup.html?morph=ease:1,over:0`.

### 7.8 Stiff jacket sleeves: hugging vs. bell
- **Symptom:** the leather sleeve hugged the deltoid into a puffy upper arm; at `sleeve_slope=0.08` it flared into a bell with a seam at the elbow.
- **Rule:** the jacket uses `sleeve_slope=0.6`. Change it in small steps and shoot the arm close-up in both relaxed and walk poses.

### 7.9 The GLBs are meshopt-compressed
- **Rule:** after every Blender build run `npm run avatar:compress` (~12 MB → ~2.5 MB). It skips files that already have `EXT_meshopt_compression`; never compress twice, as that quantizes positions again. The loader needs `setMeshoptDecoder(MeshoptDecoder)` (`human.ts`). Quantization splits the skin into one per mesh (28 skins, same bones), and the `_COVER` attribute stays Float32. Find attributes case-insensitively when probing.

### 7.10 Body sliders looked stuck on (a ball at the seat)
- **Symptom:** in side view, Hips + made a round ball under the tee and Chest + pushed one band straight forward, the same way for women and men.
- **Cause:** each slider was a single MakeHuman `measure-*-circ` target. Those puff out one band of the body at one height and know nothing about sex.
- **Rule:** each slider end is a **recipe per sex** (`SLIDERS` in `build_avatar.py`): several macros and targets at partial weights. Women: chest = `cupsize` macro, hips = pelvis width + seat + thighs. Men: chest = pectorals + ribcage depth, shoulders = width + V-shape + lats, weight and waist partly belly. Try changes with `blender/preview_sliders.py` (body-only contact sheet, front and side at ±1 and extreme combos, ~30 s) before the full build.

### 7.11 Man's chest measured 15 cm smaller when heavier
- **Cause:** a man's nipples sit at the armpits, where the trunk slice ends and its girth falls off a cliff. A tape exactly at nipple height jumped across it.
- **Rule:** chest girth is the fullest slice 1–5 % of height below nipple height (women also include nipple height itself). `chestZ` stays at nipple height; the garment builder uses it.

### 7.12 Tops tucked under the bust, jeans ballooned round the seat (a "ball")
- **Symptom:** with Chest + the tee folded into the crease under the bust (a ledge); jeans stood 2–4 cm off the seat and then followed the skin into the fold under it. Hips + made it worse; it was there before the slider rework too.
- **Causes, all in `garments.place`, found by tracing one slice through each stage (`morph` profile in the browser, then a Blender script that wraps `place` and prints the seat depth after each step):**
  1. **Sparse field:** the torso field was filled from the vertices only. A coarse garment leaves most 1 cm × 3.75° cells empty; the row fills them by interpolating round from the hips' sides and the hull overshoots. The taper then carries the excess down onto the seat.
  2. **Wobbling centre:** the polar centre followed the bust and seat (7-row average), so "come in at most taper" measured from it let fabric drop into the fold under the bust.
  3. Smoothing the offset spread the bridge under the seat back up onto the seat.
  4. The leg field never saw the seat above it, so the thigh followed the skin into the fold.
- **Rule:** fields are filled with `dense()` (vertices plus points along every edge), the centre is averaged over `CENTER_ROWS` (15: at 41 a slip dress's low back stood 5 cm off), only real cloth hangs on down the taper (`Field.solve`'s `hold`: a cell filled in round its row is not carried down), after smoothing the torso is clamped between the field (floor) and its drape before smoothing (+1.5 mm ceiling), then bridged vertices (not the rim) are spread along the surface so they don't bunch into a fold line, and each leg field also gets the seat over it (not underwear, not the crotch). Clearance off the skin is `lift_off()`: along the normal or the real distance to the skin (BVH), whichever is more, so fabric bridging a hollow over down-facing skin is not pushed down into a fold. The bra hem sits 10.5 % of height under nipple height so the fullest cup ends inside it. Always check Chest + and Hips + from the side (`lineup.html?only=0&bodies=chest:1|hips:1&view=side`, or a close-up `cam=`).

### 7.13 Satin went blocky, a crease under the seat, the thigh through a slip dress
- **Symptom:** the satin slip's back showed rectangular facets all the way down the skirt, a hard horizontal crease under the seat, and in the relaxed pose a patch of thigh skin came through the side of the skirt.
- **Causes:**
  1. **Facets:** the satin material had `anisotropy`. The garments have no tangent attribute, so three.js derives the tangent from UV derivatives, which are constant over each triangle: every triangle got its own highlight direction. It was not the drape (the facets ran down the hanging skirt too, which the torso clamp never touches) and not the 8-bit compressed normals (recomputing them in the browser changed nothing).
  2. The 7.12 clamp switched on at a hard height, so the fabric above it stood out and the fabric below it didn't.
  3. The skin mask (7.5) left out everything under a skirt's hanging part: the top of the thighs, and the body between where the skirt starts to hang and the crotch.
- **Rule:** no `anisotropy` on fabric materials unless the mesh has tangents. To find a shading fault, switch one thing off at a time in the browser (a temporary URL flag) before rebuilding anything. Fade any per-region correction in over a few cm instead of switching it on at a height; the clamp also uses `F.blurred()` and a smoothed ceiling so the field's cells can't come back. Under a skirt or dress, mask the body from its join down to 12 % of height below the crotch (not lower than 15 % above the hem). Hanging arms are swung out at runtime until the hands clear the hips and what is worn over them (`clearHands` in `human.ts`).

### 7.14 "Big circles coming out of the chest"
- **Symptom:** the woman's breasts read as two round balls (Chest +), a tee showed a ring round each breast, and the bra showed round cups with a ring under them.
- **Causes, four of them:**
  1. Chest + was cup size 0.85 at the base firmness: firm spheres.
  2. `settle()` grew the size key along the garment's own normals, which fan out over a breast like a ball's, so a bigger size inflated the bust into a bigger ball. The ring was where it met the flat chest above.
  3. The bra came in at taper 4 and wrapped each breast into the fold under it.
  4. Fabric tented over the nipples, and the tent's edge read as a circle.
- **Rule:**
  - Chest + is fuller and softer (cup 0.68, firmness 0.35, plus bust girth and less point), not firmer. It is blended: `blend: (20, 1.35)` in its recipe spreads the change over the chest round the breast (`blend()` in `build_avatar.py`), because cup size alone grows a disc of skin that reads as a circle stuck on. The blend fades out above the waist; spread lower, it added a centimetre at the waist. Hips + is blended the same way (`(20, 1.1, -1.0, -0.16)`: below the waist only), so the seat runs into the lower back and thighs. Rescale after blending to keep the measured gain about the same (blending spreads it, scaling up overshoots: Hips + went from 15 to 19 cm at ×1.3).
  - The briefs are low-rise, cut flat at 15 % of the way from the hip line to the waist. The top of the cleft shows from behind (more with Hips +, and on the man), and the user chose that deliberately. Raising the band (overnight 22 Oct) and curving it up at the back were both turned down. The bra is small too: top edge `chest + 0.03s` front / `- 0.005s` side / `- 0.05s` back, hem `chest - 0.095s`. Its hem can't go higher: it must stay ~1.5 cm under the Chest + fold, or every top over it shows a ledge.
  - **Rule:** don't change how a garment is cut (rise, length, neckline, coverage) to hide a body problem without asking. The user wants the underwear minimal.
  - Size keys on the torso grow sideways (the normal without its vertical part).
  - The bra tapers at 0.6 and has light smoothing (`stiff=8`).
  - The female base body has `nipple-point-decr` and `nipple-size-decr` on (`BASE_TARGETS`): the chest is smooth, and the base layer (7.27) is always worn over it.
  - Tops and dresses also bridge upwards from the bust a little (`up` 0.4, eased out at the shoulders).
- **How it was found:** compare the size key off and on (`morph=ease:0`) and the layer under it alone, before changing the drape. Try body settings on the bare body first (a short Blender script with the slider recipes, ~30 s) instead of full builds.

### 7.15 A dent across the slip dress's belly, the back leg through it in a stride
- **Symptom:** A soft horizontal dent ran across the lower belly of the slip dress. In the walk pose, the back leg showed through the back of the dress from mid-thigh to the hem. The pleated skirt's hem was notched by the back calf.
- **Causes:**
  - The dress followed the body's hollow between the belly and the thighs. Each angle's profile dipped 1.5 cm in between: the field per row was solved, but nothing spanned down the body. The front clamp (`wt`) also let the smoothing pull it in there.
  - The slip dress has `flare=0.1`, so `tube_weights` treated it as flared. It went only 60 % with the thighs (`kmax`). The back thigh swung through the fabric's 40 % lag.
  - Behind the knee, the hem followed only the thigh, while the bent calf swung back.
  - The skin mask under a tube stopped at `crotch - 0.12*s` (the `max()` picked that over the hem), so everything below mid-thigh was drawn.
- **Fix:**
  - `Field.bridge()`: from the waist down (tubes only), each angle's hollows are filled level with the lower of the high points above and below them, so the fabric falls straight down from the belly. `wt = 1` everywhere under a tube. The first version drew a straight line from one high point to the next. It ran from the waist to the flared hem and made the male slip dress a cone with a ledge at the waist.
  - A narrow tube (`flare <= 0.12`) goes 100 % with the thighs by the knee.
  - Behind, from the knee down to the hem, the fabric is part calf: up to 0.8 for narrow tubes and 0.5 for flared ones. Full calf weight right at the knee followed the crease behind it and pinched the back into a flap.
  - For a narrow tube, the skin is masked down to 5 % of body height above the hem.
  - The walk pose's back knee went from 34° to 20°. A bent calf swings back *and up*, lifting the back hem above the calf; real fabric would keep hanging.
- **Rule:** Check every dress and skirt in `pose=walk` from behind (`cam=0,0.6,-2.4`), not only from the front, on both bodies (`wear=satin-slip,chelsea-boot` on a male look). A drape change tuned on one body can break the other. Check in Blender where the mask really ends. A `max()` of two limits can make one of them dead.
- **Left:** a small V at the centre back of narrow dresses' hems in walk. The forward thigh's flexion lifts the back of its half of the hem by ~7 cm. The real fix is runtime: in an asymmetric pose, the back of the tube should follow the back leg and the front the forward leg (left/right weights shifted per pose, applied as a bind-space corrective morph).

### 7.16 Underwear is a product, over a locked base layer
- The Soft Bandeau (`slot: 'bra'`, female only via `Product.only`) and the Everyday Brief (`slot: 'briefs'`) are products like any other.
- Not worn means the **base layer**, never bare skin (7.27).
- `UNDER_MESH` maps the kinds to the `under_bra` / `under_briefs` meshes. Underwear is hidden under a closed garment over it; it is in the `_cover` mask only while it's shown.
- **Trap:** the UI uses `measure === 'none'` to mean "shoe" (EU sizes, no fit advice). Underwear uses `measure: 'chest'` (bra) and `'hips'` (briefs) with `designEase: 0`, so it gets XS–XL and fit advice. Never give a garment `measure: 'none'`.
- The product page previews underwear with what would cover it taken off (`UNCOVER` in `ProductPage.tsx`).
- **Two old briefs faults:**
  - **Skin slits at the inner leg hem.** `covered()` leaves a 2.5 cm unmasked margin along every edge, and on the narrow briefs that was most of them. Underwear moves exactly with the skin, so its margin is 6 mm. `unfold()` (end of `place()`) relaxes any face turned against its neighbours.
  - **Plain patches on the knit ("ragged moiré").** Torso vertices are unwrapped round the body, limb vertices round the limb, and a face with corners in both was stretched across them. `set_uvs` uses one system per face (torso if it touches the torso).

### 7.18 The woman's face looked sulky and heavy
- **Symptom:** the woman's average MakeHuman face read as stern: mouth corners down, low heavy brows (a dark drawn bar), wide jaw, full cheeks, broad nose, rust-red irises, blotchy skin.
- **Fix:**
  - `FACE` targets in `build_avatar.py`, female only, added to `BASE_TARGETS` so every slider and fitted part follows. They lift the outer eye corners and the mouth corners, give fuller lips, a finer nose and a slimmer jaw and cheeks.
  - Brows `eyebrow002`, lashes `eyelashes03`.
  - The iris is a 55/45 blend of `brown` and `brownlight`.
  - `textures.even_face` softens the face skin.
  - In `human.ts`, lashes are dark whatever the hair colour, and brows are a shade softer than the hair and blended (`strandMaterial(..., soft)`).
- **Traps:**
  - **Eyes:** opening them 0.35 plus scale 0.2 looked startled, with white showing above the iris. Keep both small (0.12 / 0.1).
  - **Strength:** the whole recipe at 1.6× hollowed the cheeks.
  - **Head shape:** `head-oval` warps the temples.
  - **Brows:** cut at alphaTest, they kept a hard drawn edge, at 0.2 and at 0.45 alike.
- **Rule:**
  - Try face recipes on the bare head first: a workbench preview of front and three-quarter views takes about a minute (a script like `preview_sliders.py` that loads the targets at chosen weights). Change one feature per test tile.
  - Then check close-ups on light and dark skin (`lineup.html?only=0` and `only=4`, `cam=0,1.56,0.75&at=0,1.54,0.05&fov=16`) and at shop distance.

### 7.19 A new base body broke the slip dress and the briefs (dress fixed in 7.20, briefs in 7.24)
- **Change:** the user picked a new female base ("A toned curvy": `BODY` + macros in `build_avatar.py`, 84/58/93 at base scale), an original face (`FACE`, race 0.6 asian, a bob, red lips in `textures.paint_makeup`) and a contrapposto relaxed pose (`hip` in `POSES`, `roll()` + re-grounding in `applyPose`).
- **Symptom:** the slip dress juts out in a hard band round the hips over the slimmer waist (A-pose too, so not the pose); the black briefs show two skin slits at the inner leg hem.
- **Cause so far:** single targets pinch one band (rule 7.10). `blend_body()` now spreads the waist/hip/seat targets (`BODY_BLEND`); that softened the dress bulge but did not remove it. The briefs slits are not diagnosed yet.
- **Dress: fixed 2026-10-28** (7.20). The rest of the bulge was not the body: the tube's smoothing pulled it 1 cm inside the field just under the join. Taper and blend were left as they were.
- **Rule:** put base-body shape changes through the same blending as slider recipes, and check the slip dress (`lineup.html?only=2&pose=apose&cam=0.9,0.95,1.9&at=0,0.95,0&fov=26`, and from the side `cam=2.0,0.9,0.05&at=0,0.9,0&fov=24`) and briefs (`only=9&cam=0.35,0.8,1.3&at=0,0.8,0&fov=22`) after any base-body change. 
- **Also:** apply_recipe adds slider weights on top of `BASE_TARGETS` (keys may exceed 1), so sliders never wipe the base.

### 7.20 A shelf round the hips, and a corner at the back of the thighs (skirts and dresses)
- **Symptom:** the slip dress jutted out round the hips and stepped back in just below, with a crease right round it (front, side and back; every pose). From the side, the back of the dress folded out at mid-thigh into a straight curtain down to the hem, and the front bulged at the same height.
- **Causes (found by printing the field, the tube before the hard layering, and the final radius per row at front/side/back, in a Blender probe that builds only the base body and drapes the briefs and the dress, ~10 s):**
  1. The tube's own smoothing (10 plain Laplacian passes) pulls each 48-vertex ring towards its axis, most where it curves most: the sides of the hips, ~1 cm. The torso part above the join isn't in that pass, so the fabric stepped in right under the join. The new, slimmer-waisted body made it show.
  2. The leg skin under a tube was added to the field as **bare vertices** (the 7.12 sparse-field trap again). A row between the leg's vertex rings got only the thighs' outer sides; `solve()` filled the back round from them (18 cm out, where the legs leave nothing) and `bridge()` took that row as the high point and hung everything below it from there.
- **Fix:** after the tube smoothing, the blurred field is a floor for the tube (pleats only add to it). The leg points are densified along the body's edges, like `dense()`.
- **Rule:** any field filled from a mesh gets edge points too, the body's included. A smoothing pass on a closed ring shrinks it: follow it with a floor, or smooth offsets instead (7.7). To find a drape fault, trace one angle's radius through the stages (field before/after `bridge`, before `push_clear`, final) before tuning taper or the body. Silhouettes hide where the fault is: compare the field with the vertices at the exact front/back/side angle, and measure rows below the crotch too.
- **Left:** the centre-back seam of narrow dresses in walk (7.15) is unchanged, on both bodies.

### 7.21 Realism pass on the woman (2026-11-14): traps
- **`textures.py` divided by zero.** `eyelashes04.png` is pure black, so `detail()`'s mean was 0. A black strand texture now becomes flat mid grey.
- **Brows came out thin and tan, whatever the hair colour.** They are blended (`soft`), and their strokes are half-transparent, so the skin showed through; the material's sheen added light on top. `textures.py` raises the alpha of brows (x1.7) and lashes (x1.6), and the soft strand material has no sheen.
- **Lashes:** `eyelashes04` are false-lash clumps (spiky up close); `eyelashes02` is the fine dense set.
- **Mouth:** `mouth-trans-up 0.45` put the mouth right under the nose; lip `volume-decr` opened a dark gap. Thinner lips are `upperlip/lowerlip-height-decr` + `mouth-scale-vert-decr`. `eyebrows-angle-up` lifts the **inner** ends (it un-frowns); `angle-down` frowns.
- **Judging faces:** a contact sheet shrunk to half size hid that two recipes were nearly the same. Look at full-size crops, and measure (mouth width against eye distance) before believing a difference. To prove targets load at all, try one at 1.0.
- **Fast loop:** `FORMA_FAST=1` build (5 s) + `FORMA_FACE_ADD='{"target": w}'` (changes some targets, keeps the rest). It writes to `blender/out-fast/` only, never to the app (7.26); judge the face in Blender or with a long lens (at 0.7 m the face is distorted), then do the full build.
- **Blender exits 0 on a Python error**, so `|| echo failed` after it never fires: grep its output for `[forma] wrote`.
- **Fabrics:** satin at roughness 0.27 with a noise normal map read as wet vinyl; it is now 0.46 with a full sheen and almost no normal. The knit's 12 mm stitches read as a fisherman's jumper; now 7.5 mm at normal 0.6.
- **The full lineup (10 looks) no longer renders inside `shot.sh`'s time budget** (blank frame): shoot it in groups (`?only=0,2,4,5`).
- **Left:** skin still flat and pale in the softbox light; the bob is a smooth cap with a notch at the parting; the tee's jersey shows a grid at shop distance; garment detail (seams, hems, ribbing, folds) not started.

### 7.22 Skin and bare feet (2026-11-14)
- **The AO bake leaves the feet and one ankle band pure black** (not baked at all; the shoes are hidden for it, so probably faces without the bake material). `textures.shade` treats AO < 6 as "not baked". The real fix is in `bake_ao`.
- **Rule:** when changing a shape changes nothing in the picture, stop reshaping and switch things off one at a time, and look at the texture file itself.
- Skin: `textures.flush` strengthens the photo's large-scale colour variation (0.3: at 0.6 the knees went red), and the skin material has a tiling pore normal map (`poreMap`, repeat 180, scale 0.22: at 48 the cells read as scales).
- New garments are one line in `garments.specs` each (`leggings`, `sportsbra`, `swimsuit`): `FORMA_GARMENTS=a,b` builds only those plus the underwear (~70 s) to try a cut.
- The camera toolbar has ten buttons and scrolls sideways; `Capture` is off the edge at 1500 px.

### 7.23 Looks (the "East Asian" option, 2026-11-14)
- **What:** `LOOKS` in `build_avatar.py`: a face + race-macro recipe built like a slider's "+" key (`asian+`, on the body, every fitted part and every garment). The app: `BodyParams.look`, `influences()` sets `asian+`, a Classic / East Asian switch in `BodyPanel` (female only; it also sets long black hair and the second skin tone, since the palest one read as chalk).
- **Trap:** `set_macro("race", {...})` raised "no property matching race": MPFB has three properties (asian, caucasian, african); `MACRO["race"]` is one dict. `set_macro` now sets the three. The base build never called it for race, only a recipe does.
- **Trap:** that error was a Python traceback inside Blender, which still exits 0. The script went on to compress a **540 KB GLB with no garments** and the app showed a model without garments. After every build check for `[forma] wrote` and a GLB over 2 MB before looking at anything else.
- **Tuning:** `FORMA_LOOK=asian` bakes the look into the base for a fast build, `FORMA_LOOK_ADD='{...}'` changes some of its targets. Cheek volume 0.35 + head-round 0.3 + a 0.25 smile made a puffy moon face with a jowl; they are 0.1 each now.
- **Rule:** a look is general features, never a copy of a real person's face, and never touches the age macro (0.5: an adult).

### 7.24 The briefs' slits were a sawtooth hem (2026-11-16; closes 7.19)
- **Symptom:** the briefs' leg hem was ragged: spikes hanging 1 cm below it at the outer hips, notches and triangles of skin at the inner thighs, in every pose. Drawn without the body (a since-removed dev flag) the notches stayed and the skin triangles went: both a bad mesh and skin beside it.
- **Cause:** the leg-hem cut function was `(zc - z) if z < crotch else -1.0`. `cut()` places each split by interpolating the function's values at an edge's two ends, so an edge from above the crotch (−1) to below the cut (+0.01) was split 99 % of the way down. The briefs' hem is only 1 cm under the crotch, so most of its edges crossed both lines. Long jeans never showed it.
- **Fix:** the function is the plain `zc - z`. The probe went from 2 samples under the skin (−0.2 mm) to none (least clearance 0.47 mm), and the hem's rest heights from 0.695–0.706 to all 0.706.
- **Rule:** a function given to `cut()` must be continuous and roughly linear across the cut (a distance, not a flag). The cuff's `-1.0` away from the arm is safe only because no edge spans from there to the cuff line.
- **Probe:** a script that imports `build_avatar` as a module (so `build()` doesn't run), empties `SLIDERS` and `LOOKS`, replaces `garments.build` with a function that drapes one garment on the base body and raises, takes 5 s. It printed the hem's rest heights, which showed the spikes were in the template before any draping. Dump positions as JSON and draw front/side/back with Pillow to see a cut without a build.
- **Also new:** `leg_high` in a garment's spec gives a high-cut leg (the swimsuit): the hem climbs from the gusset to that height at the side, straight in front and late behind so the seat stays covered.

### 7.25 Trouser hems: torn above the man's ankle, a ledge above the shoe, a flared legging cuff (2026-11-16)
- **Symptom:** the man's leggings had ragged holes above the ankle; the woman's flared into a cuff over bare feet; wide trousers stepped in to a narrow tube just above the shoe; a boot's shaft and a sneaker's sock came through the jeans' shin as patches.
- **Causes:**
  1. `make_template` dropped every face with a foot-bone vertex. On the man the foot bones' skin reaches well above `ankle + 6 %`, so the leg ended in a ragged edge with no clean loop for the tube. Legs now keep that skin (`FOOT` allowed, and below the knee it counts as leg, not torso).
  2. The tube's field got the hem ring as bare vertices: most cells of its row were empty, `solve()` only carries real cloth down, so the tube fell in to the foot's radius. The ring is now sampled finely along its edges and added to every row it spans (placed, the man's ring tilts across three rows).
  3. The tube was hung before the offset smoothing, which then drew the ring in 1 cm and left the tube standing out like a turn-up. It is hung after it now. The tube's own smoothing shrinks it (7.20), so its field is a floor afterwards: unblurred, since the empty rows above the ring blur into a neck.
  4. Skin-tight legs (`hull=False`: leggings) were draped over the shoes. They now follow the skin to the ankle with no tube and ignore shoes, so they go inside a boot.
  5. Patches through the jeans: garment vertices clear the shoe but the faces between them cut its corners. The app now hides a shoe's `sock` zone (sock, boot shaft) under jeans and trousers (`human.ts`).
- **Rule:** `solve()` drops a cell at the first row that filled it by interpolation, so whatever cloth should hang from must fill whole rows. Check trouser hems on **both** bodies and with bare feet (`lineup.html?only=0,3&wear=studio-legging&pose=apose&cam=0.5,0.25,1.6&at=0,0.14,0&fov=22`): shoes hide faults there.
- **Left:** the man's wide trousers still show a faint turn-up line at the hem over sneakers; jeans flare slightly over the shoe.

### 7.26 A fast build was left in the app: the woman wore nothing (found 2026-11-17)
- **Symptom:** in the fitting room the outfit panel said "3 pieces" while the woman stood with no garments on, on every page and size.
- **Cause:** the last female build was a `FORMA_FAST=1` run (face/skin tuning). It wrote `female.glb` and `avatar-female.json` with no garments, and the full build never ran after it. The GLB was 2.2 MB, so the "over 2 MB" check in 7.23 passed.
- **Fix (2026-11-27):** a fast build now writes to `blender/out-fast/` only, and the app refuses a GLB without its base-layer meshes or garments (`registerHuman`), so this can't reach the app again. `npm test` loads the shipped GLBs and fails on an incomplete one.
- **Rule:** after **any** avatar build, check the JSON's garment list: `python3 -c "import json;print(sorted(json.load(open('src/data/avatar-female.json'))['garments']))"`, then `npm test`.

### 7.27 The avatar could be undressed (fixed 2026-11-27)
- **Symptom:** removing the underwear products left the avatar bare; dev URL flags (`?hide=`, `?xray`, `?bare`) and a fast build did too.
- **Fix:** a locked base layer (`src/data/baseLayer.ts`): the woman always wears a bra and briefs, the man briefs, plain black. `withBaseLayer` runs inside `buildHuman`, the one place an avatar is dressed, so every path (fitting room, product page, thumbnails, lookbook, dev pages) goes through it. A product replaces a base piece only if it covers at least the same area (`REPLACES`: bandeau, sports bra, swimsuit, brief). Under a skirt or dress the briefs stay drawn. The dev pages run on the dev server only and have no flags that hide meshes; the build has no `nipples` key and `textures.plain_chest` paints the chest plain, so the body under the base layer is smooth.
- **The base briefs are their own mesh** (`under_base`, mid-rise, `garments.specs`): the low-rise Everyday Brief showed the top of the cleft from behind, which the base layer must not. The product keeps its low rise (the owner's choice); nothing is draped over `under_base` (`BASE` in `garments.py`). Check it from behind with the fitting room's Lower body view on both bodies.
- **Rule:** never add a way to hide the base layer, not even a dev flag. `npm test` (tests/undress.test.ts) tries every way to strip the avatar; run it after any change to `human.ts`, the store or the outfit model.

---

## Checklist before saying "done"
1. `npm run typecheck`, `npm run lint` and `npm test` pass.
2. `npm run build` passes, then `npm run smoke` (look at `smoke-out/`).
3. Screenshot of `lineup.html` (front plus close-ups of what you changed, via `cam=`) looks right — one at a time (1.6).
4. Screenshots of the shop, a product page, the fitting room and the lookbook look right, including at 400 px width — from `vite preview`, not the dev server (1.7).
4b. For interaction changes, run the browser flow (1.9): try on, save/restore/compare looks, export card, reload.
5. Any new mistake has been added to this file.
