# PROJECT — jak je Strays postavené

## Stack

| Vrstva | Volba | Proč |
|---|---|---|
| build | Vite 7 + TypeScript 5 (strict) | rychlý HMR, jednoduchý build |
| 3D | Three.js (r18x) | nejlepší poměr síla/velikost pro web |
| fyzika | Rapier 3D (WASM, compat) | kinematický character controller, stabilní |
| kamera kolize | three-mesh-bvh | rychlé raycasty proti levelu |
| post-processing | zatím žádný — ACES tone mapping + FogExp2 | bloom/SAO/SMAA až v M6 |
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
    audio.ts           WebAudio, procedurální zvuky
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
    i18n/cs.ts         všechny texty hry pod klíči
levels/
  night-market.json    deklarativní level (boxy, props, NPC, plachta, checkpointy)
public/
  models/cat.glb       export z Blenderu
art/blender/           zdrojové .blend soubory
tools/blender/         skripty pro rig a export
tests/                 vitest
docs/                  dokumentace a paměť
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

Blender 5.2 (flatpak, `org.blender.Blender`). Sandbox nevidí `/tmp` — skripty musí ležet v projektové složce.

```bash
flatpak run org.blender.Blender --background \
  /home/jakub/github/Strays/art/blender/cat.blend \
  --python /home/jakub/github/Strays/tools/blender/rig_cat.py
```

`tools/blender/rig_cat.py` postaví armaturu, naváže skin a vygeneruje animace, `tools/blender/export_cat.py` exportuje `public/models/cat.glb`.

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

`idle`, `walk`, `trot`, `run`, `jump_start`, `jump_air`, `jump_land`, `meow`, `sit`, `scratch`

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

- Frustum culling + instancing pro opakované props (bedny, lahve, cihly).
- Stíny: jedna směrová lampa se shadow map 2048, statické objekty `castShadow` jen v okolí hráče.
- Post-processing: SAO vypnuté na nízké kvalitě, bloom v polovičním rozlišení.
- Textury: max 1024², KTX2 jen když to bude potřeba.

## Ladění

- `?debug=1` zapne overlay: fps, draw calls, tri, pozice, stav kontroleru.
- `?quality=low|high` vynutí kvalitu (jinak se odhadne z názvu GPU; integrované grafiky → low).
- `?autoplay=1` spustí hru bez titulní obrazovky (pro screenshoty a testy).
- `?cam=<yaw>&pitch=<pitch>` nastaví úhel kamery, `?fwd=1` podrží W. Slouží k reprodukovatelným screenshotům.
- `window.__strays` v DEV zpřístupní scénu, hráče, audio a částice pro konzoli.

## Kvalitativní tiery

| | low | high |
|---|---|---|
| pixel ratio | max 1 | max 2 |
| shadow mapa | 1024, rozsah 26 m | 2048, rozsah 36 m |
| IBL (RoomEnvironment) | vypnuto | zapnuto |
| hemi light | 1,05 | 0,85 |

## Zvuk

Procedurální WebAudio (`src/core/audio.ts`) — žádné audio soubory. Kroky (filtrovaný šum + tělo), dopad (sine sweep + šum), mňau (saw s formanty). Startuje se až po kliknutí na Hrát kvůli autoplay policy.
