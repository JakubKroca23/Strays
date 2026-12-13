# ASSETS — původ a licence

Pravidlo: každý asset má autora, licenci a místo použití. Nic z originální hry Stray.

## 3D modely

| Asset | Soubor | Autor | Licence | Použití |
|---|---|---|---|---|
| Kočka (výchozí) | `art/vendor/blenderkit/ginger_cat.glb` → `public/models/cat.glb` | Paweł Wałasiewicz (BlenderKit); klipy vlastní (`tools/ginger_ik.mjs`) | **BlenderKit Royalty Free** (mesh) / vlastní (pohyb) | hráč (32 kostí, 10 IK klipů, 12 815 vertů / 24 736 tris, 1K textury; bez hair particles, subsurf 1) |
| NPC srsti (black/grey/white/calico/tabby) | runtime CanvasTexture z `cat_color` v `src/game/npc/coat.ts` | vlastní remap (zachovaná luminance ginger albeda) | vlastní | `StrayCat` v `city-edge` — klony `cat.glb`, bez nového meshe |
| Kočka (Vuena) | `art/vendor/vuena/animal_cat.glb` → `public/models/cat_vuena.glb` | Vuena / Popyca Studio | **CC0 1.0** | alternativa `?cat=vuena` (19 kostí, 10 klipů, 4 226 vertů, 7 188 tris, mrkání) |
| Kočka (procedurální) | `art/blender/cat.blend` → `public/models/cat_procedural.glb` | vlastní, `tools/blender/build_cat.py` | vlastní | alternativa `?cat=procedural` (27 kostí, 10 klipů, tabby vertex colors) |
| Robot u cesty | procedurální v `src/game/npc/vendor.ts` | vlastní | vlastní | NPC na parcele |
| Toulavé kočky | klony `public/models/cat.glb` + coat remap | viz kočka výše + vlastní srst | BlenderKit RF + vlastní | `public/levels/city-edge.json` → `cats[]` |
| Plachta | procedurální v `src/game/interact/tarp.ts` | vlastní | vlastní | závora přes cestu |
| Okraj města | procedurální v `src/game/level.ts` + `public/levels/city-edge.json` | vlastní | vlastní | level: silnice, parcely, plevel, plot, nebe, záře města |

## Zvuk

Vygenerováno v ElevenLabs Sound Effects v3 (`eleven_text_to_sound_v3`). Původní sada: flow `tixrLcqTWYXUslu5DvlZ`. Kroky stone/metal/wood znovu z flow `jVE9MPo5Nv3CaLPv4hHY` (tišší tlapky), oříznuté na krátký one-shot a špička ~ −16 dBFS. Ostatní one-shoty zůstávají ~ −10 dBFS, klik tišší, ambient podkres. Licence: výstup patří účtu, který ho vygeneroval, a smí se použít ve hře včetně komerčního užití podle [podmínek ElevenLabs](https://elevenlabs.io/terms). Není to CC0 a není to nic ze hry Stray.

| Asset | Soubor | Autor | Licence | Použití |
|---|---|---|---|---|
| Mňau | `public/audio/meow.mp3` | ElevenLabs SFX v3 (`mTJW7qOzzEuGfENV6XFm`) | ElevenLabs, účet vlastníka | `AudioEngine.meow()` — Q, výhra |
| Krok kámen | `public/audio/step-stone.mp3` | ElevenLabs SFX v3 (`jCtJQrYMO8ym9uxDCp9n`, flow `jVE9MPo5Nv3CaLPv4hHY`) | ElevenLabs, účet vlastníka | `footstep` povrch `stone` |
| Krok plech | `public/audio/step-metal.mp3` | ElevenLabs SFX v3 (`zM0zoSRYI3qGlDPdriWv`, flow `jVE9MPo5Nv3CaLPv4hHY`) | ElevenLabs, účet vlastníka | `footstep` povrch `metal` (checkpoint) |
| Krok dřevo | `public/audio/step-wood.mp3` | ElevenLabs SFX v3 (`RdJkspUYpXltF3m0xh57`, flow `jVE9MPo5Nv3CaLPv4hHY`) | ElevenLabs, účet vlastníka | `footstep` povrch `wood` |
| Dopad | `public/audio/land.mp3` | ElevenLabs SFX v3 (`rcLfag7JKZGTxNEB7rFa`) | ElevenLabs, účet vlastníka | `AudioEngine.land()` |
| Drápky | `public/audio/scratch.mp3` | ElevenLabs SFX v3 (`kFk4n2A0Mzi7b3tMhoxX`) | ElevenLabs, účet vlastníka | `AudioEngine.scratch()` — plachta |
| Posun bedny | `public/audio/box-push.mp3` | ElevenLabs SFX v3 (`eVK7GYmhVCvLCADT4WrB`) | ElevenLabs, účet vlastníka | `AudioEngine.pushBox()` — rozjezd dynamické bedny |
| UI klik | `public/audio/ui-click.mp3` | ElevenLabs SFX v3 (`NzouFjtg97C56YDBcsqi`) | ElevenLabs, účet vlastníka | pauza: pokračovat, restart, nastavení, ovládání |
| Ambient soumrak | `public/audio/ambient-dusk.mp3` | ElevenLabs SFX v3 (`g2tOEIeOtwYQGjsBZHUe`, `loop`) | ElevenLabs, účet vlastníka | smyčka po `AudioEngine.start()` |

## Fonty

| Asset | Soubor | Autor | Licence | Použití |
|---|---|---|---|---|
| — | — | — | — | systémový stack, bez externího fontu |

## Reference

- Stray (Annapurna Interactive, 2022) — **pouze reference pro mechaniky a atmosféru, žádné assety.**
