# Contributing

Thanks for helping. FORMA is a small project, so keep changes focused.

1. Read `GOTCHAS.md` first. It lists mistakes already made here, with the rule for each one.
2. `npm install`, then `npm run dev`.
3. Before opening a pull request, run:
   ```bash
   npm run typecheck && npm run lint && npm test && npm run build && npm run smoke
   ```
   and look at the screenshots in `smoke-out/`. For 3D changes, also look at close-ups in `lineup.html` on the dev server.
4. Avatar or garment changes need Blender (see "Rebuilding the avatar" in the README). Commit the rebuilt, compressed GLBs, and say in the pull request which builds you ran.

## Rules that are not up for debate
- **The base layer stays on.** Every avatar always wears underwear (`src/data/baseLayer.ts`). Don't add any way to hide it, not even a dev flag. `npm test` checks this.
- The avatars are original adults. No likeness of a real person or of a character from a game, film or other work.
- Only assets you can redistribute (CC0 or similarly permissive). Add every one to `CREDITS.md`.
- The checkout stays a demo: no payment, card, contact or address fields.
