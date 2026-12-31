# Saffron & Sage — 3D restaurant menu (demo)

A premium digital table menu: dish photo pages with a page-turn effect, floating garnish, English/German, dietary filters and a rotatable 3D model of every dish.

**Live demo:** https://jeetbhatia65-hue.github.io/saffron-sage-menu/
Try a table link: https://jeetbhatia65-hue.github.io/saffron-sage-menu/?table=5

This is a static demo of the guest menu. The full app (Node.js server, admin panel, QR codes, photo and 3D-model uploads) lives in a private repository. "Saffron & Sage" is an invented restaurant; prices and allergens are examples only.

- `index.html`, `menu-app/` — guest menu
- `api/menu.json` — the published menu exported from the admin database
- `uploads/` — dish pictures (WebP) and 3D models (GLB, meshopt + WebP textures)
- `assets/garnish/` — floating ingredients (WebP)
- `assets/env/studio.hdr` — photo-studio light for the 3D view (Poly Haven, CC0)
- `credits.html` — makers and licences of the food scans (linked from the info button)
- `vendor/three/` — Three.js and the meshoptimizer decoder (MIT licence)

The dishes and ingredients were rebuilt from real food scans and leaf, bread and wood textures, rendered in Blender and baked into light 3D files. The version before this change is kept in the branch `before-realistic-update`.
