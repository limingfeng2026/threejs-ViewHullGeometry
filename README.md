# three-view-hull

Build one closed `BufferGeometry` from **three orthographic silhouettes** — front, side and top — drawn on canvases or loaded as images. No font files, no SVG parsing, no modelling.

```
front (x,y)  ─┐
side  (z,y)  ─┼─→  intersection of three extruded silhouettes  ─→  voxel field  ─→  surface nets  ─→  BufferGeometry
top   (x,z)  ─┘
```

The volume is the *visual hull*: a point is inside the solid when all three views say it is covered. Holes drawn in a view become through-holes along that view's axis, so a bore in the front view is a bore through the part.

## Install

```bash
npm install three-view-hull three
```

```js
import { ViewHullGeometry } from 'three-view-hull';
import { MeshStandardMaterial, Mesh } from 'three';

const geometry = new ViewHullGeometry(
	{ front, side, top },       // each one: canvas, OffscreenCanvas or loaded image
	{ resolution: 96, smooth: 2, threshold: 0.5, size: 1.9, shell: 0 }
);

scene.add(new Mesh(geometry, new MeshStandardMaterial({ metalness: 0.85, roughness: 0.32 })));
```

`front`, `side`, `top` accept anything with `width`, `height` and `getContext('2d')` — a `<canvas>`, an `OffscreenCanvas`, or an `ImageBitmap`/`HTMLImageElement` you already drew into a canvas. Images with transparency are read from alpha; fully opaque images are read as dark-on-white, so photos of technical drawings work, and `invert: true` flips that.

## Parameters

| parameter | default | meaning |
| --- | --- | --- |
| `resolution` | `96` | voxels along the longest axis, clamped to `24…256`. Every step doubles the triangle count roughly, this is the one knob that matters |
| `threshold` | `0.5` | mask cutoff on alpha or brightness, `0…1` |
| `smooth` | `2` | Laplacian passes over the surface, `0…6`. Rounds off the voxel steps |
| `size` | `1` | world height of the result; width and depth follow the silhouettes |
| `shell` | `0` | `0` is a solid; `> 0` keeps only an outer wall of that world thickness and hollows the part |
| `invert` | `false` | swap silhouette and background |

Result is a `BufferGeometry` with `position`, `normal`, `uv` and an index. The mesh is watertight: every edge is shared by exactly two triangles, which is what slicers want. `geometry.userData` reports `vertices`, `triangles`, `width`, `height`, `depth`, `resolution`.

## What three views can and cannot do

- **Can**: casings, brackets, handles, covers, anything whose shape is legible from three orthographic views. Holes along a view axis survive. Topology never breaks — surface nets always produces a closed manifold, even if the silhouettes are sloppy.
- **Cannot**: recover a hollow that is invisible from all three directions. The visual hull is the *smallest* shape consistent with the views but it over-fills concavities — a groove that only exists inside the part gets filled. Thickness that no silhouette shows is unknowable; use `shell` for those.
- **Voxel edges**: curved outlines come out slightly stepped, and where two prisms meet at an angle you get a machined-looking crease. Raise `resolution` or `smooth` to trade triangles for smoothness. This is the cost of a voxel visual hull, not a bug.

## Demo

Live: <https://limingfeng2026.github.io/threejs-ViewHullGeometry/>

The published `index.html` is a single self-contained file — three.js is bundled in, there is no CDN and no import map, so it also works opened straight from disk or inside an app's webview. `demo.html` is the un-bundled source page and needs `npm run build` (or any dev server that resolves bare specifiers).


Open `index.html` over any static server:

```bash
npx serve .
```

It ships two presets: a **figure** (standing mannequin) and a **housing** (gearbox casing). Both draw a silhouette in each view (you can replace each one with your own image), rebuilds live, exports STL, and has a `section` toggle that cuts the mesh so you can see the `shell` wall.

`node scripts/preview.js 112 0.07 1` renders `preview.png` with a tiny software rasteriser — useful on machines without WebGL.

## Test

```bash
npm test
```

Ten checks: mask polarity for transparent and opaque art, signed distance field sign, watertightness of a three-view sphere, containment (the hull is narrower than any single view), a through-hole surviving, empty input producing an empty geometry instead of `NaN`, resolution scaling the triangle budget, surface nets on a synthetic field, and the shell staying closed.

## How it works

1. Each view becomes a binary mask, then a signed distance field by two-pass chamfer transform (positive inside, in pixels).
2. On an `n³` grid, `f = min(front(x,y), side(z,y), top(x,z))` — the intersection of three prisms.
3. `shell` rewrites the field to `min(f, t - f)` so only a wall remains, which yields an outer and an inner surface in one closed mesh.
4. Surface nets: one vertex per sign-changing voxel, one quad per sign-changing grid edge, then Laplacian smoothing, a global winding fix by signed volume, and planar UVs.

## License

MIT