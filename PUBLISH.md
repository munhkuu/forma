# Publishing FORMA

Nothing has been pushed, created or deployed. Run these yourself when you're ready.

**Repository:** `munhkuu/forma` (checked free with `gh repo view munhkuu/forma` on 2026-11-27).

**Description** (under 350 characters):

> A demo fashion store with a 3D fitting room in the browser: shape a MakeHuman avatar to your measurements and try 16 garments on in any size, with procedural fabrics, studio lighting and a lookbook. Three.js + React + TypeScript, avatars built in Blender. Demo only: nothing is sold.

**Topics:** three-js, virtual-try-on, fashion, 3d, typescript, vite, webgl, makehuman, react, blender

```bash
cd ~/Projects/3d-shop
gh repo create munhkuu/forma --public --source . --remote origin --description "A demo fashion store with a 3D fitting room in the browser: shape a MakeHuman avatar to your measurements and try 16 garments on in any size, with procedural fabrics, studio lighting and a lookbook. Three.js + React + TypeScript, avatars built in Blender. Demo only: nothing is sold." --push
gh repo edit munhkuu/forma --add-topic three-js,virtual-try-on,fashion,3d,typescript,vite,webgl,makehuman,react,blender
git tag -a v0.1.0 -m "v0.1.0" && git push origin v0.1.0
gh release create v0.1.0 --title "v0.1.0" --notes-file CHANGELOG.md
```

**Optional, GitHub Pages:** in the repo's Settings > Pages, set Source to "GitHub Actions", then run the `pages`
workflow from the Actions tab (`gh workflow run pages`). The site will be at https://munhkuu.github.io/forma/.
