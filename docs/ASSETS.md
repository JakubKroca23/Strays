# ASSETS — původ a licence

Pravidlo: každý asset má autora, licenci a místo použití. Nic z originální hry Stray.

## 3D modely

| Asset | Soubor | Autor | Licence | Použití |
|---|---|---|---|---|
| Kočka (výchozí) | `art/vendor/blenderkit/ginger_cat.glb` → `public/models/cat.glb` | Paweł Wałasiewicz (BlenderKit) | **BlenderKit Royalty Free** | hráč (32 kostí, 10 klipů, 12 815 vertů / 24 736 tris, 1K textury; retarget našich procedurálních klipů, bez hair particles, subsurf 1) |
| Kočka (Vuena) | `art/vendor/vuena/animal_cat.glb` → `public/models/cat_vuena.glb` | Vuena / Popyca Studio | **CC0 1.0** | alternativa `?cat=vuena` (19 kostí, 10 klipů, 4 226 vertů, 7 188 tris, mrkání) |
| Kočka (procedurální) | `art/blender/cat.blend` → `public/models/cat_procedural.glb` | vlastní, `tools/blender/build_cat.py` | vlastní | alternativa `?cat=procedural` (27 kostí, 10 klipů, tabby vertex colors) |
| Robot u cesty | procedurální v `src/game/npc/vendor.ts` | vlastní | vlastní | NPC na parcele |
| Plachta | procedurální v `src/game/interact/tarp.ts` | vlastní | vlastní | závora přes cestu |
| Okraj města | procedurální v `src/game/level.ts` + `public/levels/city-edge.json` | vlastní | vlastní | level: silnice, parcely, plevel, plot, nebe, záře města |

## Zvuk

| Asset | Soubor | Autor | Licence | Použití |
|---|---|---|---|---|
| — | — | — | — | zatím žádné, plán: CC0 z freesound / vlastní syntéza |

## Fonty

| Asset | Soubor | Autor | Licence | Použití |
|---|---|---|---|---|
| — | — | — | — | systémový stack, bez externího fontu |

## Reference

- Stray (Annapurna Interactive, 2022) — **pouze reference pro mechaniky a atmosféru, žádné assety.**
