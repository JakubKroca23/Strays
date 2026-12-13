# PROJECT — jak je Strays postavené

## Stack

| Vrstva | Volba | Proč |
|---|---|---|
| build | Vite 7 + TypeScript 5 (strict) | rychlý HMR, jednoduchý build |
| 3D | Three.js (r18x) | nejlepší poměr síla/velikost pro web |
| fyzika | Rapier 3D (WASM, compat) | kinematický character controller, stabilní |
| kamera kolize | three-mesh-bvh | rychlé raycasty proti levelu |
| post-processing | EffectComposer: UnrealBloom + SMAA + OutputPass (jen `high`) | neonový glow a čisté hrany |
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
    touch.ts           plovoucí joystick a tlačítka (Skok/Běh/Použít/Mňau)
    quality.ts         odhad GPU → tier low/high
    settings.ts        hlasitost, citlivost, kvalita (localStorage)
    post.ts            bloom + SMAA + OutputPass na high
    audio.ts           WebAudio, procedurální zvuky a ambient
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
  ui/
    hud.ts             titulky, cíl, nápověda, dialog
    menu.ts            pauza, nastavení, ovládání
    i18n/cs.ts         všechny texty hry pod klíči
public/
  models/cat.glb       export z Blenderu
  levels/night-market.json  deklarativní level (boxy, props, NPC, plachta, checkpointy)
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

## Blender pipeline

Blender 5.2 (flatpak, `org.blender.Blender`). Sandbox nevidí `/tmp`, skript musí ležet pod domovským adresářem. Cesty v Python skriptech se počítají z umístění souboru, takže fungují v každém worktree.

```bash
# model + rig + 10 klipů
flatpak run org.blender.Blender --background \
  --python "$PWD/tools/blender/build_cat.py"

# export do glb
flatpak run org.blender.Blender --background \
  --python "$PWD/tools/blender/export_cat.py"

# validace (GLB i scény)
node tools/blender/validate_glb.mjs
flatpak run org.blender.Blender --background "$PWD/art/blender/cat.blend" \
  --python "$PWD/tools/blender/validate_blend.py"
```

`build_cat.py` generuje celou kočku parametricky (tělo, hlava, uši, tlapky, ocas) a váhy vznikají při generování, takže skin nejde rozhodit. `rig_cat.py` poskytuje `Poser` (FK + 2-kostní IK) a `bake_clip`.

### Model

- 5 658 vertů, 6 materiálů, tabby pattern v `COLOR_0` (vertex colors místo textur).
- Tělo je Catmull-Rom profil s eliptickým (superellipse) průřezem, tlapky mají prsty a polštářek, uši vnitřní plochu, oči svislou zornici.
- Přední loket se láme dozadu, zadní koleno dopředu — IK pól se volí podle nohy.

### Rig contract (neměnit bez aktualizace animátoru)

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

### Animace (názvy klipů v glb)

| klip | délka | poznámka |
|---|---|---|
| `idle` | 2,00 s | dýchání, přešlapování, cukání uší, pomalý ocas |
| `walk` | 0,90 s | laterální sekvence (LH, LF, RH, RF), duty 0,62 |
| `trot` | 0,62 s | diagonální páry, duty 0,45, krátká letová fáze |
| `run` | 0,44 s | rotary cval, flexe hřbetu, letová fáze |
| `jump_start` | 0,16 s | sbalení a odraz |
| `jump_air` | 0,45 s | tuck → natažení na dopad, ocas vzhůru |
| `jump_land` | 0,28 s | kontakt, nejhlubší sbalení, návrat |
| `meow` | 0,80 s | hlava vzhůru, otevřená tlama, uši dozadu |
| `sit` | 1,60 s | sed s hlavou otáčející se do stran |
| `scratch` | 1,00 s | škrábání pravou přední tlapou |

Za běhu `CatAnimator` pouští `idle`/`walk`/`trot`/`run` **současně**: váhy se plynule mění podle rychlosti (`gaitWeights` v `src/game/cat/gait.ts`), všechny tři krokové klipy sdílejí jednu fázi, takže se nohy mezi klipy nerozejdou. Jednorázové akce (skok, dopad, mňau, škrábnutí) jdou přes overlay, který pochod na chvíli potlačí. Frekvence cyklu roste s gaitem (1,35 → 2,35 → 3,8 Hz). Ocas je navíc pružný řetěz v runtime (reaguje na rychlost, zatáčení a vzduch) a hlava kompenzuje náklon těla, takže zůstává vodorovně.

## Fyzika a smyčka

- Fixní krok fyziky 1/60 s, akumulátor, max 5 kroků na frame.
- Render interpoluje mezi posledními dvěma stavy (bez cukání při 144 Hz).
- Character controller je kinematický (Rapier `KinematicCharacterController`): autostep 0,35 m, max slope 50°, snap-to-ground 0,4 m.
- Kočka je kapsle r=0,12 m, výška 0,45 m, střed 0,22 m nad zemí.
- Všechny herní objekty mají collider; dekorace jen vizuál.

## Interakce

- Každý interaktivní objekt je zóna (pozice, poloměr, svislá tolerance) registrovaná v `InteractSystem`; výběr cíle je čistá funkce `chooseTarget` testovaná v `tests/interact.test.ts`.
- HUD ukazuje `prompt` aktuálního cíle. `E` (gamepad X, dotykové „Použít“) spustí `interact()`, `Q` spustí mňau, které se šíří k objektům s `hearing > 0` (robot prodavač zareaguje).
- Plachta v průchodu z uličky: tři škrábnutí → collider se odstraní a plachta spadne; je to první interakce, kterou hra učí.
- Dynamické bedny odtlačí sám character controller (`setApplyImpulsesToDynamicBodies`, `CAT.mass`), vizuál se srovnává v `Level.updateDynamics()`; spící tělesa se přeskakují.
- Všechny texty (cíle, prompty, dialogy, tlačítka) jsou klíče v `src/ui/i18n/cs.ts`.

## Výkon

- Statické boxy a props se po načtení sloučí po materiálech do jednoho meshe (`Level.mergeStaticMeshes`): 194 → 55 draw callů.
- Dynamické bedny zůstávají samostatné; spící tělesa se nesynchronizují každý snímek.
- Stíny: jedna směrová lampa, která následuje hráče; mapa 1024/2048 podle tieru.
- Post-processing jen na `high`; `low` renderuje přímo do plátna.
- Scéna má ~7,3 tisíce trojúhelníků (limit SPECu 300 tisíc), model kočky 1 079 vertů.

## Ladění

- `?debug=1` zapne overlay: fps, draw calls, tri, pozice, stav kontroleru.
- `?quality=low|high` vynutí kvalitu (před uloženým nastavením i odhadem z GPU).
- `?nopost=1` vypne post-processing i na `high` (srovnání a měření).
- `?autoplay=1` spustí hru bez titulní obrazovky (pro screenshoty a testy).
- `?cam=<yaw>&pitch=<pitch>` nastaví úhel kamery, `?fwd=1` podrží W. Slouží k reprodukovatelným screenshotům.
- `window.__strays` v DEV zpřístupní scénu, hráče, audio, interakce, menu a nastavení pro konzoli.

## Kvalitativní tiery

| | low | high |
|---|---|---|
| pixel ratio | max 1,5 | max 2 |
| shadow mapa | 1024, rozsah 24 m | 2048, rozsah 34 m |
| post-processing | žádný | bloom + SMAA + OutputPass |

## Zvuk

Procedurální WebAudio (`src/core/audio.ts`) — žádné audio soubory. Kroky (filtrovaný šum + tělo), dopad (sine sweep + šum), mňau (saw s formanty), drápky (šum s rostoucím filtrem) a tichý ambient (hnědý šum + nízký tón města). Startuje se až po kliknutí na Hrát kvůli autoplay policy.
