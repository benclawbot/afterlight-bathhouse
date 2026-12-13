# Bathhouse surface library

Three map channels per material: diffuse reflectance (sRGB), tangent-space OpenGL normal and linear roughness. Each JPEG is the corresponding original Poly Haven 1K texture asset. No logos, rendered previews or website content are included. All assets are stored locally.

[Poly Haven asset licensing](https://polyhaven.com/license): [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/).

* [Worn Tile Floor](https://polyhaven.com/a/worn_tile_floor) — Dimitrios Savva. Pitted walking surface.
* [Damaged Plaster](https://polyhaven.com/a/damaged_plaster) — Amal Kumar. Walls and columns.
* [Concrete Floor Damaged 01](https://polyhaven.com/a/concrete_floor_damaged_01) — Rob Tuytel. Concrete, exposed cores and cement.
* [Rusty Metal 04](https://polyhaven.com/a/rusty_metal_04) — Amal Kumar. Iron fixtures, corroded and painted steel.
* [Rough Wood](https://polyhaven.com/a/rough_wood) — Rob Tuytel. Timber.

Source pattern: `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{asset}/{asset}_{channel}_1k.jpg`, where channel = diff, nor_gl or rough.

The celadon ceramic, glaze relief, grout, edge chips, fracture field, seepage, patina and spatial roughness effects are original procedural work in `../materials.js`.
