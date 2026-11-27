# Changelog

## 0.1.0 (2026-11-27)

First public version.

- A demo fashion store with a 3D fitting room: shop grid with real 3D product shots, filters and sorting, product pages with size advice, bag, and a demo checkout with no payment fields.
- Avatar built offline from MakeHuman (CC0) in Blender: female and male bodies, height, build, shoulders, chest, waist and hips sliders, skin tone and finish, five hair styles, four poses.
- 16 garments and 2 shoes draped on the body in layers, with size-dependent fit (XS–XL) and procedural fabrics.
- Fitting room with lighting presets (Daylight, Softbox, Night), camera views (Full body, Face, Upper body, Lower body, Legs, Feet), turntable, full screen and PNG capture.
- Lookbook: save, rename, compare and restore looks, and export an editorial PNG card.
- A locked base layer: the avatars always wear underwear, whatever is removed, restored or passed in a URL. Tested in `tests/undress.test.ts`.
- Static build that works from any folder (GitHub Pages ready), CI with typecheck, lint, tests, build and a headless smoke test.
