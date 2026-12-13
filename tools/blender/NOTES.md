# Kočka — model, rig a animace

Výchozí kočka ve hře je **BlenderKit Ginger Cat (rigged with IK)**
(`art/vendor/blenderkit`, autor Paweł Wałasiewicz, licence Royalty Free).
Asset sám nemá animace; na jeho 32kostní rig retargetujeme našich 10 klipů.

```bash
# 1) retarget procedurálních klipů na ginger rig
flatpak run org.blender.Blender --background \
  --python "$PWD/tools/blender/retarget_ginger.py" -- \
  "$PWD/art/import/ginger_cat.blend" "$PWD/public/models/cat_procedural.glb" \
  "$PWD/art/import/ginger_animated.blend" \
  idle walk trot run jump_start jump_air jump_land meow sit scratch

# 2) export do GLB (bez hair particles, subsurf 1, 1K textury)
flatpak run org.blender.Blender --background \
  --python "$PWD/tools/blender/export_ginger.py" -- \
  "$PWD/art/import/ginger_animated.blend" "$PWD/public/models/cat.glb"
```

Zdrojový `.blend` (81 MB) se necommituje; v `art/vendor/blenderkit` je GLB
a postup stažení. Hair particles se do GLB neexportují (66 MB), textury se
zmenšují na 1K.

Alternativy:
- `?cat=vuena` — ručně animovaná CC0 chibi kočka, `prepare_vuena.py`.
- `?cat=procedural` — naše procedurální kočka, `build_cat.py` + `export_cat.py`.

## Alternativa Vuena (CC0)

`art/vendor/vuena/animal_cat.glb`, 19 kostí, 12 klipů, mrkání, 2K textury.
`prepare_vuena.py` z ní dělá LOD0 s 10 klipy (call→meow, attack→scratch,
rozdělený jump, trot = walk).

```bash
flatpak run org.blender.Blender --background \
  --python "$PWD/tools/blender/prepare_vuena.py" -- \
  "$PWD/art/vendor/vuena/animal_cat.glb" "$PWD/public/models/cat_vuena.glb"
```

## Procedurální kočka

Parametrická kočka pro Strays. Všechno generují skripty; v repu jsou jen výsledky
(`art/blender/cat.blend`, `public/models/cat_procedural.glb`).

## Rychlé spuštění

Blender 5.2 (flatpak) nevidí `/tmp`, skript musí ležet pod domovským adresářem.
Cesty v Python skriptech se počítají z `__file__`, takže fungují v každém worktree.

```bash
cd <repo>

# model + rig + 10 klipů
flatpak run org.blender.Blender --background \
  --python "$PWD/tools/blender/build_cat.py"

# export do GLB (Y-up)
flatpak run org.blender.Blender --background \
  --python "$PWD/tools/blender/export_cat.py"

# validace
node tools/blender/validate_glb.mjs
flatpak run org.blender.Blender --background "$PWD/art/blender/cat.blend" \
  --python "$PWD/tools/blender/validate_blend.py"

# náhledy do playshots/ (ignorováno gitem)
flatpak run org.blender.Blender --background "$PWD/art/blender/cat.blend" \
  --python "$PWD/tools/blender/preview.py" -- eevee   # hero, Workbench: poses|strips|all
```

## Soubory

| Soubor | Co dělá |
|---|---|
| `build_cat.py` | geometrie, materiály, vertex colors, kosti, klipy, uložení `cat.blend` |
| `rig_cat.py` | `Poser` (FK + 2-kostní IK), `bake_clip`, `gait_cycle`, `tail_wave`, `leg_pose` |
| `export_cat.py` | glTF export (ACTIONS, sampling, Y-up) |
| `preview.py` | Workbench/EEVEE náhledy póz, stripů a detailů |
| `validate_glb.mjs` | kontrola GLB bez závislostí (kosti, skin, klipy, rozměry) |
| `validate_blend.py` | váhy, kontakt tlapek, plynulost, smyčky |

## Model

- **5 658 vertů, 6 014 faces, 6 materiálů**, 0 nevážených.
- Tělo: Catmull-Rom profil podél Y, superellipse průřez (18 stran), plynulé
  rozšíření hrudníku a kyčlí, břicho výš než hřbet.
- Hlava: 16stranné prstence, lícní polštářky, brada, nos, oči s mandlovým tvarem
  a svislou zornicí, uši s vnitřní růžovou plochou.
- Nohy: vyhlazená střednice, silnější stehno, úzký hlezenní kloub, tlapa
  s třemi prsty a polštářkem.
- Ocas: 10stranný taper z 5 kostí.
- **Barvy**: tabby pattern je v `COLOR_0` (vertex colors, `Col`), materiál `Cat_Fur`
  má Base Color napojený na Color Attribute. Břicho je světlé, hřbet tmavý,
  pruhy na těle, nohách a ocasu, tmavá špička ocasu a tlapky.

Váhy: každý prstenec ví, ke které kosti patří; přechody řeší `chain_weights`
a `y_weights`. Detaily (oči, zornice, nos, polštářky, vnitřní ucho) mají
explicitně bílou barvu, aby je materiál neztmavoval.

## Rig

27 kostí podle kontraktu v `docs/PROJECT.md`. Pozice kostí jsou v `BONES_P`
v `build_cat.py` (metry, Blender Z-up, hlava k −Y).

- **IK**: `Poser.solve_leg` řeší 2-kostní řetěz na zadaný kotník. Pól se volí
  podle nohy: přední loket dozadu (+Y), zadní koleno dopředu (−Y). Bez toho
  se při větších krocích koleno překlápí (validace hlídá skoky > 26°/frame).
- Tlapka se v IK vždy srovná do rest orientace (leží vodorovně).
- `bake_clip` peče každý frame, quaterniony srovnává do stejné hemisféry.
- Klipy jsou periodické (poslední frame = první).

## Animace

| klip | s | framů | poznámka |
|---|---|---|---|
| idle | 2,00 | 61 | dýchání, váha, cukání uší, skenování hlavou (ocas řeší runtime) |
| walk | 0,90 | 28 | laterální sekvence, duty 0,62, protiotáčení hrudníku |
| trot | 0,62 | 19 | diagonální páry, duty 0,45, letová fáze |
| run | 0,44 | 14 | rotary cval, flexe hřbetu, uši vzad |
| jump_start | 0,16 | 5 | sbalení → odraz |
| jump_air | 0,45 | 14 | tuck → natažení předních nohou na dopad |
| jump_land | 0,28 | 8 | kontakt → sbalení → návrat |
| meow | 0,80 | 24 | hlava vzhůru, tlama, uši vzad |
| sit | 1,60 | 48 | sed, zadní tlapky vedle předních, otáčení hlavy |
| scratch | 1,00 | 30 | pravá přední tlapa, náklon těla |

**Stride**: offset kotníku je `off ∈ −0,5..0,5` krát amplituda (walk 82/70 mm,
trot 100/88 mm, run 112/99 mm). Hra klipy nepřehraje konstantní rychlostí —
`CatAnimator` drží společnou fázi a frekvenci podle gaitu, takže nohy
nekloužou skokově mezi klipy.

## Ověřování

- `validate_blend.py`: tlapky nesmí pod zem (`> −2 mm`), chůze/klus mají aspoň
  2 tlapky v kontaktu, smyčky sedí na 0°, max. skok 28°/frame.
- `validate_glb.mjs`: 27 kostí, skin, `COLOR_0`, 10 animací, rozměry.
- `preview.py`: `strips` na kontrolu gaitů, `eevee` na hero náhledy.

## Známá omezení

- Stylizovaná low-poly silueta, ne fotorealistická kočka.
- Oči nemrkají (chybí víčka), fousy jsou statické.
- Uši jsou jen 2 kosti bez follow-through.
- Ocas je 5 kostí; jemnější vlnu by snesl víc segmentů.
- Při skoku se `jump_start` překrývá s `jump_air` (hra nechce zpožďovat odraz).
