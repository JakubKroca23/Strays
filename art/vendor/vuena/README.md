# Vuena — Free Low-Poly Animals (CC0)

Zdroj: https://github.com/Vuena/free-low-poly-animals-cc0 (GLB/animal_cat.glb)
Autor: Vuena / Popyca Studio, licence CC0 1.0 (viz LICENSE.txt).

Používáme `animal_cat.glb` jako výchozí kočku. `tools/blender/prepare_vuena.py`
z něj dělá `public/models/cat.glb`:

- odstraní LOD1 a pomocnou kouli,
- přejmenuje `call` → `meow`, `attack` → `scratch`,
- rozdělí `jump` na `jump_start` / `jump_air` / `jump_land`,
- přidá `trot` jako kopii `walk`,
- nechá jen klipy, které hra používá.

Procedurální kočka (`build_cat.py` → `public/models/cat_procedural.glb`) zůstává
jako alternativní model (`?cat=procedural`) a jako záložní pipeline.
