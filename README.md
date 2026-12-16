# Afterlight · The Last Bathhouse

[![Afterlight’s sunlit pump gallery](https://afterlight-bathhouse.benclawbot.chatgpt.site/hero.jpg)](https://afterlight-bathhouse.benclawbot.chatgpt.site/)

A clean-room browser walkthrough of a derelict bathhouse after years of abandonment. Sunlight gets in through fractured roof and steel windows. A pallet bed, layered tags, clothes and scattered objects suggest people have used the place since it closed.

[Open Afterlight](https://afterlight-bathhouse.benclawbot.chatgpt.site)

## Controls

Desktop: WASD or arrows, mouse look or drag, Escape to pause. Phone: drag on the left to move and the right to look. The Options menu includes reduced bodycam motion, sound, lower GPU settings and a baked-light/direct-light comparison. The interactive scene requires WebGL 2; an offline render is shown as a still where the browser cannot provide it.

## Run or rebuild

The repository includes the full v1 asset bundle in `dist/`. A fresh clone or unpacked GitHub source archive works as-is. No separate ZIP or package install is needed. Verify the 23 bundled files against [their SHA-256 manifest](tests/assets-v1.sha256.json):

```sh
node tests/release.mjs --hero
python3 -m http.server 8000 --directory dist
# Open http://localhost:8000/
g++ -std=c++17 -O3 -fopenmp tools/bake.cpp -o /tmp/afterlight-bake
/tmp/afterlight-bake
```

Run the baker from this project's root. The source and baked maps are included; the browser does not need to run C++, contact a CDN, or upload anything.

## Rendering

- Vendored Three.js r180 supplies the scene graph, geometry, cameras, WebGL and direct PBR lighting.
- The custom C++ sampler traces four diffuse bounces. It bakes six boundary irradiance maps and 560 trilinearly sampled volume probes. Baked occluders are simplified proxies for the procedural architecture; the real-time sun shadow uses the render meshes.
- The custom GLSL pass uses the live depth buffer for screen-space occlusion and a cached sun depth map for ray-marched dust shafts. It tone-maps a half-float HDR buffer when supported. HDR monitor output is not promised. Low quality omits shafts and the planar puddle reflection.
- The puddle uses a reflected camera rendered to a texture, with edge breakup and grazing-angle reflection. The scene includes optional procedural ambience and surface-sensitive footsteps.

## Asset provenance

Architecture, graffiti designs, scatter, interactive code and the C++ baker were made for this project. Three.js is included with its MIT license. The CC0 HDRI [Reinforced Concrete 02](https://polyhaven.com/a/reinforced_concrete_02) and the CC0 surface scans listed in the material credits are from Poly Haven. See [material credits](dist/materials/CREDITS.md). The HDRI is an exterior backdrop, not a panorama substituted for the interactive interior.
