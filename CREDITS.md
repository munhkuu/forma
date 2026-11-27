# Credits and licenses

FORMA's own code is MIT (see `LICENSE`). Everything below is third-party. Only assets that may be redistributed,
including commercially, are used: CC0, OFL or MIT. Nothing here is AGPL, non-commercial or of unknown license.

## Avatar (shipped in `public/avatar/`)

The two avatars are built offline in Blender from MakeHuman assets. The GLBs and textures in `public/avatar/` are
derived from the assets below; the faces are original (shaped with MakeHuman targets), not a likeness of anyone.

| Asset | Used for | Author | License | Source |
| --- | --- | --- | --- | --- |
| MakeHuman base mesh (hm08) and modelling targets | Both bodies, the body sliders, the faces | MakeHuman team (Data Collection AB, Joel Palmius, Jonas Hauquier) | CC0 1.0 | https://github.com/makehumancommunity/makehuman-assets · https://static.makehumancommunity.org/makehuman/license.html |
| `game_engine` rig and its weights (MPFB data) | Skeleton and skinning | MakeHuman team | CC0 1.0 | https://github.com/makehumancommunity/mpfb2 (`data/rigs`) |
| Skin `young_caucasian_male` | Male skin texture | MakeHuman team | CC0 1.0 | MakeHuman system assets |
| Skin `young_eurasian_female` (pack skins01) | Female skin texture | OnlyTheGhosts | CC0 1.0 | http://www.makehumancommunity.org/node/1578 |
| Hair `short01`, `short02`, `long01`, `ponytail01` | Buzz, short, long and bun hair | MakeHuman team | CC0 1.0 | MakeHuman system assets |
| Hair `toigo_inverted_bob` (pack hair01) | Bob hair | MargaretToigo | CC0 1.0 | http://www.makehumancommunity.org/node/1673 |
| Eyes `high-poly`, iris materials `brown` and `brownlight` | Eyes | MakeHuman team | CC0 1.0 | MakeHuman system assets |
| Eyebrows `eyebrow004`, `eyebrow010` | Brows | MakeHuman team | CC0 1.0 | MakeHuman system assets |
| Eyelashes `eyelashes01`, `eyelashes02` | Lashes | MakeHuman team | CC0 1.0 | MakeHuman system assets |
| Shoes `shoes03`, `shoes05` | Chelsea boot and court sneaker (reshaped and split into parts) | MakeHuman team | CC0 1.0 | MakeHuman system assets |

The MakeHuman system assets were released as CC0 in September 2020 (the notice is in the header of every asset
file). The community packs `skins01` and `hair01` list each asset's license in their `packs/*.json`; both assets
used here are CC0.

The garments (`blender/garments.py`), the fabric textures (`src/three/fabrics.ts`), the skin pore map and the studio
lighting and environment (`src/three/studio.ts`) are made in code by this project. No HDRI or photo backdrop is used.

## Fonts (bundled from npm)

| Font | License | Source |
| --- | --- | --- |
| Manrope (variable), by Mikhail Sharanda | SIL Open Font License 1.1 | https://fontsource.org/fonts/manrope · https://github.com/sharanda/manrope |
| Italiana, by Santiago Orozco | SIL Open Font License 1.1 | https://fontsource.org/fonts/italiana · https://fonts.google.com/specimen/Italiana |

## Code libraries

| Library | License |
| --- | --- |
| three.js (including the GLTF loader and the meshopt decoder from meshoptimizer) | MIT |
| React, React DOM | MIT |
| @react-three/fiber, @react-three/drei | MIT |
| zustand | MIT |
| Vite, @vitejs/plugin-react, Vitest, TypeScript, oxlint, playwright-core (dev only) | MIT / Apache-2.0 |
| @gltf-transform/cli (run with `npx` to compress the GLBs; not shipped) | MIT |

## Tools (not shipped)

- **Blender** (GPL-2.0-or-later) and **MPFB 2**, MakeHuman for Blender (GPL-3.0-or-later), run the avatar build.
  Their licenses cover the tools, not the CC0 assets above or the files they export.
