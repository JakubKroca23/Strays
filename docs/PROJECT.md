# PROJECT — jak je Strays postavené

## Stack

| Vrstva | Volba | Proč |
|---|---|---|
| build | Vite 7 + TypeScript 5 (strict) | rychlý HMR, jednoduchý build |
| 3D | Three.js (r18x) | nejlepší poměr síla/velikost pro web |
| fyzika | Rapier 3D (WASM, compat) | kinematický character controller, stabilní |
| kamera kolize | three-mesh-bvh | rychlé raycasty proti levelu |
| post-processing | EffectComposer: UnrealBloom + SMAA + OutputPass (jen `high`) | jemný bloom luceren a oken, čisté hrany |
| IBL | PMREM soumrakové scény (`core/env.ts`, jen `high`) | odrazy na mokrém asfaltu a kovu |
| testy | Vitest | čistá logika bez WebGL |
| UI | DOM overlay + CSS | žádný framework v herní smyčce |

## Struktura

```
src/
  main.ts              bootstrap, canvas, quality detection, propojení systémů
  core/
    config.ts          všechny konstanty a barvy
    loop.ts            fixní krok 1/60 + interpolace
    input.ts           klávesnice, myš, gamepad, dotyk
    touch.ts           palcová zóna + páčka, zóna kamery, mřížka skok/běh/použít/mňau
    quality.ts         odhad GPU → tier low/high
    settings.ts        hlasitost, citlivost, kvalita (localStorage)
    post.ts            bloom + SMAA + OutputPass na high
    env.ts             soumrakové IBL (PMREM) pro high
    audio.ts           WebAudio, klipy z public/audio/
    save.ts            localStorage, verze schématu
    math.ts            čisté pomocné funkce (testované)
    debug.ts           dev overlay, jen v DEV
    diag.ts            diagnostika na obrazovce (?diag=1)
  game/
    level.ts           deklarativní level (JSON → objekty, collidery, dynamické bedny)
    fx.ts              prach při dopadu
    cat/
      controller.ts    pohyb, skok, stavový automat
      animator.ts      AnimationMixer, blendy, footstep eventy
      placeholder.ts   náhradní kočka, když chybí glb
    camera/
      rig.ts           spring-arm, kolize, auto-recenter
    interact/
      system.ts        registr interakcí, výběr cíle, mňau (čistá logika)
      tarp.ts          plachta přes průchod — tři škrábnutí a spadne
    npc/
      vendor.ts        robotí prodavač s dialogem a reakcí na mňau
      coat.ts          remap ginger albeda → black/grey/white/calico/tabby
      stray-cat.ts     NPC kočka (idle/toulání, bez fyziky)
  ui/
    hud.ts             titulky, cíl, nápověda, dialog
    menu.ts            pauza, nastavení, ovládání
    i18n/cs.ts         všechny texty hry pod klíči
public/
  models/cat.glb       export z Blenderu
  levels/city-edge.json    deklarativní level (cesta, parcela, násep, NPC, plachta, checkpointy)
art/blender/           zdrojové .blend soubory
tools/blender/         skripty pro rig a export
.github/workflows/     deploy na GitHub Pages
tests/                 vitest
docs/                  dokumentace a paměť (QA v docs/QA.md)
```

## Příkazy

```bash
npm run dev          # dev server s HMR
npm run typecheck    # tsc --noEmit
npm run build        # typecheck + vite build
npm run preview      # náhled produkčního buildu
npx vitest run       # testy
```

## Kočka

Výchozí kočka je realistická **Ginger Cat (rigged with IK)** z BlenderKit
(`art/vendor/blenderkit`, autor Paweł Wałasiewicz, licence Royalty Free):
32 kostí, 12 815 vertů / 24 736 trojúhelníků, 1K textury, 10 klipů.
Asset sám nemá animace. Mesh exportuje `export_ginger.py` (bez hair particles).
Klipy ve hře peče `tools/ginger_ik.mjs`: IK na foot controls, ne kopie rotací.
Pohyb je dopočítaný, ne ruční animace.

Alternativy: `?cat=vuena` (ručně animovaná CC0 chibi kočka, 19 kostí,
mrkání) a `?cat=procedural` (naše 27kostní tabby s vertex colors).
Všechny používají stejný controller i `CatAnimator`; ten umí názvy kostí
`tail_01…`, `Tail_1/2` i `tail1…`, `head`, `Head` i `Bone004`.

### Blender pipeline

Blender 5.2 (flatpak, `org.blender.Blender`). Sandbox nevidí `/tmp`, skript musí ležet pod domovským adresářem. Cesty v Python skriptech se počítají z umístění souboru, takže fungují v každém worktree.

```bash
# výchozí kočka: IK klipy do už vyexportovaného GLB (mesh se nemění)
node tools/ginger_ik.mjs

# jen když se znovu exportuje mesh z .blend (81 MB, není v gitu)
flatpak run org.blender.Blender --background \
  --python "$PWD/tools/blender/export_ginger.py" -- \
  "$PWD/art/import/ginger_animated.blend" "$PWD/public/models/cat.glb"
node tools/ginger_ik.mjs

# alternativa Vuena (LOD0, přejmenované klipy, rozdělený skok)
flatpak run org.blender.Blender --background \
  --python "$PWD/tools/blender/prepare_vuena.py" -- \
  "$PWD/art/vendor/vuena/animal_cat.glb" "$PWD/public/models/cat_vuena.glb"

# procedurální varianta
flatpak run org.blender.Blender --background \
  --python "$PWD/tools/blender/build_cat.py"
flatpak run org.blender.Blender --background \
  --python "$PWD/tools/blender/export_cat.py"   # -> cat_procedural.glb

# validace procedurální varianty
node tools/blender/validate_glb.mjs
flatpak run org.blender.Blender --background "$PWD/art/blender/cat.blend" \
  --python "$PWD/tools/blender/validate_blend.py"
```

`prepare_vuena.py` odstraní LOD1 a pomocnou kouli, přejmenuje `call` → `meow`,
`attack` → `scratch`, rozdělí `jump` na `jump_start`/`jump_air`/`jump_land`
a přidá `trot` jako kopii `walk`. Zdroj a licence jsou v `art/vendor/vuena/`.

Procedurální pipeline: `build_cat.py` generuje tělo, hlavu, uši, tlapky i ocas
parametricky a váhy vznikají při generování. `rig_cat.py` poskytuje `Poser`
(FK + 2-kostní IK) a `bake_clip`.

### Model

**Výchozí (BlenderKit Ginger Cat)**
- 32 kostí, 12 815 vertů, 24 736 trojúhelníků, 1K textury, 5,8 MB.
- Bez hair particles (do GLB se neexportují), subsurf level 1.
- Chybí samostatný krk/head/ear/jaw — hlava je `Bone004`.
- Klipy: IK bake (`tools/ginger_ik.mjs`) na `paw_control_*` / `leg3_control_*`.
  Došlap drží tlapku u země, švih ji zvedne; dřep + protrakce kořene natahují krok
  na ~20–23 cm. Ocas v klipech je v klidu (runtime pružina).

**Alternativa Vuena**
- 19 kostí, 4 226 vertů, 7 188 trojúhelníků, 2K textury, mrkání (`Lids`).
- Ručně animované klipy; ocas má 2 kosti.

**Procedurální (`?cat=procedural`)**
- 5 658 vertů, 6 materiálů, tabby pattern v `COLOR_0`.
- Catmull-Rom tělo, superellipse průřez, tlapky s prsty, uši s vnitřní plochou.
- Přední loket se láme dozadu, zadní koleno dopředu — IK pól podle nohy.

### Rig contract (procedurální varianta)

```
root
└ hips
  ├ spine_01 → spine_02 → chest
  │   ├ neck → head → jaw
  │   │            ├ ear_L, ear_R
  │   │            └ (oči, čumák, fousy — rigid na head)
  │   ├ FL_upper → FL_lower → FL_foot
  │   ├ FR_upper → FR_lower → FR_foot
  │   └ tail_01 → tail_02 → tail_03 → tail_04 → tail_05
  ├ HL_upper → HL_lower → HL_foot
  └ HR_upper → HR_lower → HR_foot
```

### Animace

| klip | výchozí (ginger) | Vuena | procedurální | poznámka |
|---|---|---|---|---|
| `idle` | 2,0 s | 2,0 s | 2,0 s | dýchání, váha, ocas |
| `walk` | 0,9 s | 0,8 s | 0,9 s | laterální sekvence |
| `trot` | 0,62 s | 0,8 s | 0,62 s | u Vuena kopie walk |
| `run` | 0,44 s | 0,53 s | 0,44 s | cval s letovou fází |
| `jump_start` | 0,16 s | 0,25 s | 0,16 s | sbalení a odraz |
| `jump_air` | 0,45 s | 0,63 s | 0,45 s | tuck → dopad |
| `jump_land` | 0,28 s | 0,42 s | 0,28 s | kontakt a sbalení |
| `meow` | 0,8 s | 1,6 s | 0,8 s | hlava vzhůru |
| `sit` | 1,6 s | 2,0 s | 1,6 s | sed |
| `scratch` | 1,0 s | 1,2 s | 1,0 s | škrábání |

Za běhu `CatAnimator` pouští `idle`/`walk`/`trot`/`run` **současně**: váhy se
plynule mění podle rychlosti (`gaitWeights` v `src/game/cat/gait.ts`), všechny
tři krokové klipy sdílejí jednu fázi, takže se nohy mezi klipy nerozejdou.
Jednorázové akce (skok, dopad, mňau, škrábnutí) jdou přes overlay, který pochod
na chvíli potlačí. Frekvence cyklu sleduje `speed / GAIT_STRIDE` se stropem
(chůze ~2,4 Hz, klus ~3,2, cval ~4,2, × až 1,45). Ocas je pružný řetěz v runtime
(2 nebo 5 kostí). U ginger rigu je klidový tvar oblouk se špičkou, která dobíhá;
Vuena a procedurální kočka mají jemnější vlnu. Hlava (a u ginger i Bone002)
dobíhá yaw při zatáčce a kompenzuje náklon. Ginger nemá samostatný krk/uši/čelist
— `Bone.004` je hrudník i hlava, takže kývnutí zůstává malé.

## Fyzika a smyčka

- Fixní krok fyziky 1/60 s, akumulátor, max 5 kroků na frame.
- Render interpoluje mezi posledními dvěma stavy (bez cukání při 144 Hz).
- Character controller je kinematický (Rapier `KinematicCharacterController`): autostep 0,35 m, max slope 50°, snap-to-ground 0,4 m.
- Kočka je kapsle r=0,12 m, výška 0,45 m, střed 0,22 m nad zemí.
- Všechny herní objekty mají collider; dekorace jen vizuál.

## Interakce

- Každý interaktivní objekt je zóna (pozice, poloměr, svislá tolerance) registrovaná v `InteractSystem`; výběr cíle je čistá funkce `chooseTarget` testovaná v `tests/interact.test.ts`.
- HUD ukazuje `prompt` aktuálního cíle. `E` (gamepad X, dotykové „Použít“) spustí `interact()`, `Q` spustí mňau, které se šíří k objektům s `hearing > 0` (robot prodavač zareaguje).
- Plachta přes cestu ven z města: tři škrábnutí → collider se odstraní a plachta spadne; je to první interakce, kterou hra učí.
- Dynamické bedny odtlačí sám character controller (`setApplyImpulsesToDynamicBodies`, `CAT.mass`), vizuál se srovnává v `Level.updateDynamics()`; spící tělesa se přeskakují.
- Všechny texty (cíle, prompty, dialogy, tlačítka) jsou klíče v `src/ui/i18n/cs.ts`.

## Výkon

- Statické boxy a props se po načtení sloučí po materiálech do jednoho meshe (`Level.mergeStaticMeshes`).
- Dynamické bedny zůstávají samostatné; spící tělesa se nesynchronizují každý snímek.
- Stíny: jedna směrová lampa, která následuje hráče; mapa 1024/2048 podle tieru.
- Post-processing jen na `high`; `low` renderuje přímo do plátna.
- IBL (soumrakový PMREM) jen na `high`; asfalt má clearcoat, louže proceduralní fresnel.
- Okraj města: ~64–80 draw callů a ~58 tisíc trojúhelníků včetně kočky (limit SPECu 150 / 300 tisíc).

## Ladění

- `?debug=1` zapne overlay: fps, draw calls, tri, pozice, stav kontroleru.
- `?quality=low|high` vynutí kvalitu (před uloženým nastavením i odhadem z GPU).
- `?nopost=1` vypne post-processing i na `high` (srovnání a měření).
- `?autoplay=1` spustí hru bez titulní obrazovky (pro screenshoty a testy).
- `?cam=<yaw>&pitch=<pitch>` nastaví úhel kamery, `?fwd=1` podrží W, `?walk=1` drží Ctrl (chůze), `?sprint=1` drží Shift (cval), `?pos=<x>,<z>` postaví kočku (volitelně `x,z,y`). Slouží k reprodukovatelným screenshotům.
- `window.__strays` v DEV zpřístupní scénu, hráče, audio, interakce, menu a nastavení pro konzoli.

## Kvalitativní tiery

| | low | high |
|---|---|---|
| pixel ratio | max 1,5 | max 2 |
| shadow mapa | 1024, rozsah 24 m | 2048, rozsah 34 m |
| IBL | žádné | PMREM (GPU) / cube mapa (software), intensity ~0,26–0,3 |
| post-processing | žádný | bloom + SMAA + OutputPass |

## Zvuk

`src/core/audio.ts` přehrává klipy z `public/audio/` (ElevenLabs SFX v3, viz `docs/ASSETS.md`). Jeden `AudioContext`, master gain, smyčka `ambient-dusk.mp3` a pool one-shotů. Háky: kroky podle vzdálenosti a povrchu (`stone` / `metal` / `wood`), dopad, mňau na Q, drápky, rozjezd bedny, klik tlačítek pauzy. Startuje se až po kliknutí na Hrát kvůli autoplay policy.
