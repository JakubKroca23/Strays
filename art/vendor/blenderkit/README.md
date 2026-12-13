# BlenderKit — Ginger Cat (rigged with IK)

Autor: Paweł Wałasiewicz
Asset: https://www.blendkit.com/asset-gallery-detail/6d772d59-15f2-4a57-a593-e664765448f1/
Licence: BlenderKit Royalty Free (komerční použití; viz licenční stránky BlenderKit)

`ginger_cat.glb` je stažený zdroj (bez animací, 32 kostí, 2K textury).
`.blend` (81 MB, s hair particles a IK ovládáním) se do repa necommituje.

Použití ve hře:
1. stáhnout `.blend` přes BlenderKit (API klíč + `scene_uuid`) nebo použít GLB,
2. `tools/blender/retarget_ginger.py` přenese procedurální klipy na tento rig,
3. `tools/blender/export_ginger.py` vyexportuje `public/models/cat_ginger.glb`
   (bez hair particles, 1K textury, 10 klipů).

Výchozí kočka ve hře je tato; `?cat=vuena` a `?cat=procedural` jsou alternativy.
