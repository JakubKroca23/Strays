# JOURNAL — průběh práce

## 2026-12-01 — Session 1: bootstrap

**Hotovo**
- Založeno repo `~/github/Strays` (bez remote, lokálně).
- Pravidla: `AGENTS.md`, `.cursor/rules/strays.mdc`.
- Dokumentace: SPEC, PROJECT, ROADMAP, DECISIONS, ASSETS, JOURNAL.
- Zmapován existující model kočky v `~/blender-cat`: 20k vertů, reálné metry (0,6 m délka, 0,4 m výška), hlava k −Y, Z-up, bez armature a bez animací.
- Ověřeno: Blender 5.2 LTS (flatpak) běží headless; sandbox nevidí `/tmp`, skripty musí být v projektu.

**Rozhodnutí**
- Vlastní rig z existujícího modelu (ADR-0004), assety jen CC0 (ADR-0003).

### Session 1 — kód

**Hotovo**
- Vite 8 + TS 7 + Three 0.187 + Rapier 0.21, `npm run dev/build/typecheck/test` fungují.
- `CatController` s Rapier kinematic character controllerem: akcelerace, turn-in-place, coyote time, jump buffer, variabilní výška skoku, autostep 0,35 m, snap-to-ground, detekce dopadu.
- `CameraRig`: spring-arm, BVH kolize proti levelu, shake, FOV podle rychlosti.
- `GreyboxWorld`: schody, plošiny, bedny, zídky, neon, mlha, RoomEnvironment.
- `CatAnimator`: blend podle rychlosti, synchronizace tempa, one-shot animace.
- HUD, titulní obrazovka, debug overlay (`?debug=1`).
- Testy: 17 (matematika + controller včetně kolize se zdí a coyote time).
- Ověřeno v prohlížeči: běh 7 m/s, skok do 1,12 m, dopad zpět, 0 chyb v konzoli.

**Zjištění**
- Three r187 už nezná `PCFSoftShadowMap`, použít `PCFShadowMap`.
- Rapier compat inlinuje WASM → 1,85 MB gzip. Optimalizace (vlastní wasm soubor) v M6.

### Session 1 — kočka (rig)

**Co nefungovalo**
- Rigování zdrojového meshe (`~/blender-cat`) analytickými vahami selhalo: nohy jsou srostlé s tělem bez přechodu, mesh má dvě díry, tlapky jsou samostatné objekty modelované pod koncem nohy a nohy jsou v rest póze téměř rovné (95–100 % extenze), takže FK ani IK nemá kam se ohnout. Výsledek se rozpadal (plovoucí polštářky, roztržený hrudník).

**Řešení**
- `tools/blender/build_cat.py`: nová kočka generovaná parametricky. Tělo, hlava, nohy i ocas jsou prstence podél kostí a **váhy vznikají při generování** (každý vertex ví, ze které kosti je) → skin nemá co zkazit.
- Armatura má ohnuté nohy (klidová póza ~80 % extenze), takže 2-kostní IK z `rig_cat.Poser` funguje.
- Vlastní klipy v `build_cat.py` (walk, trot, run, jump, meow, sit, scratch) s IK cíli na kotníky.
- `public/models/cat.glb`: 0,30 MB, 27 kostí, 10 animací, 1079 vertů, 0 nevážených.

**Zbývá doladit**
- Tělo je pořád trochu „loaf“ — chybí lopatky a stehna.
- Oči jsou vidět jen zblízka, hlava by snesla o pár procent víc.
- Ověřit kontakt tlapek při běhu (ground_lock je vypnutý, řeší to IK).

## 2026-12-01 — Session 1: stav po kočce

- Kočka je ve hře, animace běží, orientace modelu sedí (`holder.rotation.y = PI`).
- Světlo ztlumeno (ambient 0,22, hemi 0,45, exposure 1,12) — scéna je teď tmavá a neonová, kočka už není přepálená.

**Další krok**
- M2: doladit feel (kamra, akcelerace, coyote), footstep zvuky, landing juice.
- Dočistit model (lopatky, stehna, méně „loaf“).
- Zavést `meow` a `scratch` do ovládání.

### Session 1 — feel

**Hotovo**
- `src/core/audio.ts`: procedurální WebAudio — kroky podle rychlosti, dopad, mňau. Žádné audio soubory.
- `src/game/fx.ts`: prach při dopadu (předalokovaný pool, aditivní shader).
- `CatAnimator`: kroky počítané z ušlé vzdálenosti, ne z fáze klipu (sedí i při jiné timeScale).
- `CameraRig`: look-ahead ve směru pohybu, auto-recenter po 1 s bez pohybu myši.
- Controller: `yawRate` → náklon do zatáček, pitch ve vzduchu, squash & stretch po dopadu, shake.
- Mňau na Q (klip + zvuk).
- Kvalitativní tiery (`src/core/quality.ts`): podle názvu GPU se vypne IBL, zmenší shadow mapa a pixel ratio.
- Ladicí přepínače `?autoplay`, `?cam`, `?pitch`, `?fwd` pro reprodukovatelné screenshoty.

**Zjištění**
- Bílá kočka nebyla chyba materiálu, ale IBL z RoomEnvironment (environmentIntensity 0,35) + silný směrový svit. Řešení: IBL 0,10, moon 1,9, a navíc teplá „hero“ lampa nad kočkou (2,4 cd), aby byla postava čitelná i v tmavé uličce.
- Screenshoty jdou dělat headless Chromem: `google-chrome --headless=new --use-angle=swiftshader --screenshot=... --virtual-time-budget=1500 "http://localhost:5173/?autoplay=1&cam=1.55&pitch=0.02"`.

### Session 1 — mobil

**Hotovo**
- `src/core/touch.ts`: dotykové ovládání (levý joystick, pravá zóna pro kameru, tlačítka Skok / Běh / Mňau), aktivní jen na `pointer: coarse` nebo přes `?touch=1`.
- Vite `server.host = true` → dev server je dostupný na LAN i Tailscale.
- Pixel ratio pro `low` tier 1,5 (ostřejší na telefonech).
- HUD nápověda se na mobilu přesune nahoru, aby nekolidovala s tlačítky.

**Oprava (mobil nechodil)**
- Příčina: joystick byl pevný kroužek 124 px a `pointerleave` při vyjetí prstem ven nuloval vstup; `setPointerCapture` navíc mohl vyhodit výjimku a shodit celý handler.
- Řešení: plovoucí joystick přes celou levou polovinu (kroužek se objeví pod prstem), bez `pointerleave`, capture v try/catch, `pointer-events: none` na vizuálním kroužku, deadzone 0,14.
- Navíc: pauza přes `pointerlockchange` se spouští jen po skutečném zámku, takže na mobilu hru nezastaví.

**Oprava #2 (mobil vůbec nereagoval)**
- Skutečná příčina: `.touch-move` a `.touch-look` měly `pointer-events: auto` přes celou obrazovku a `z-index: 30`, takže byly **nad tlačítkem Hrát**. Klepnutí na Hrát nikdy nedošlo k tlačítku → hra se vůbec nespustila.
- Řešení: dotyková vrstva je `visibility: hidden` dokud není `body.playing`. Start hry je fail-safe (pointer lock v try/catch, `playing` se nastaví před ním).
- Přidáno `?diag=1` — stav hry přímo na obrazovce (fps, dotyk, vstup, pozice, GPU) a overlay pro nezachycené chyby.

### Session 1 — level Noční trh

**Hotovo**
- `levels/night-market.json` — deklarativní level: 29 boxů, 33 props, 4 světla, 3 checkpointy, cíl.
- `src/game/level.ts` — builder: materiálové presety, props (bedna, sud, kontejner, stánek, lampa, cedule, potrubí, truhlík, lavička), statické collidery, BVH pro kameru, směrové světlo se stínem, které následuje hráče.
- Tři zóny: ulička (5×14 m), trh (21×17 m), střechy (tři budovy s mezerami).
- Checkpointy se ukládají do `localStorage` (`src/core/save.ts`), pád pod y = −2 respawnuje na poslední checkpoint.
- Cíl na střeše → win obrazovka s časem a tlačítkem „Hrát znovu“.
- Ověřeno: checkpointy se spouští, cíl vyhraje, restart vyčistí progress.

**Zjištění**
- V JSONu nejde psát hex barvy — první verze měla dekadické hodnoty spočítané špatně a nebe bylo modré.
- Střechy jako plovoucí desky vypadaly divně; nahrazeno budovami, jejichž střecha je hrací plocha.

**Další krok**
- Mechaniky: mňau na NPC, škrábání, tlačení beden, interakce s nápovědou.
- Art pass: okna, potrubí, lucerny, mokrá dlažba s odlesky.

## 2026-12-13 — Session 2: interakce, NPC, i18n

**Hotovo**
- `src/ui/i18n/cs.ts`: všechny texty pod klíči, `t()` s `{proměnnými}`, `applyStaticText()` plní `data-i18n` v `index.html`. Cíle, prompty, dialog i tlačítka jdou přes něj.
- `src/game/interact/system.ts`: registr interakcí, výběr nejbližší zóny, mňau s doslechem. Čistá logika bez Three/Rapieru, 7 testů v `tests/interact.test.ts`.
- `src/game/interact/tarp.ts`: plachta přes průchod z uličky — tři škrábnutí, viditelné trhliny, po třetím zmizí collider a plachta spadne. První interakce ve hře.
- `src/game/npc/vendor.ts`: robotí prodavač za stánkem — houpe se, otáčí se za kočkou, na mňau odpoví, na `E` postupně odvypráví cestu domů.
- `levels/night-market.json`: `tarp`, `npcs`, dvě `"dynamic": true` bedny. `Level` umí dynamická tělesa a `updateDynamics()`.
- Dotykové tlačítko „Použít“ (`E`), procedurální zvuk drápků (`AudioEngine.scratch()`), dialog v HUD s auto-hide.
- Cíl se do roztržení plachty drží na „Proškrábej se z uličky“, pak přepne podle checkpointu.

**Ověřeno**
- Brána: `typecheck` 0 chyb, `build` ok, `vitest` 24/24.
- Headless Chromium (playwright-core + SwiftShader): prompt u plachty, tři škrábnutí → `enabled: false`, kočka prošla z z=1,0 do z=-0,23, cíl se přepnul na trh. Mňau u robota → dialog, `E` → první replika. Dynamická bedna se posunula z z=-4,9 na -5,67.
- Screenshoty potvrdily čitelnou plachtu (švy, lem, trhliny) i robota (hlava, hledí, anténní světlo).

**Zjištění**
- Headless SwiftShader jede 2–5 fps a `dt` je clampnutý na 0,1 s, takže animace pádu a auto-hide dialogu v testu „nedoběhnou“ — není to chyba hry, jen času.
- Syntetický stisk klávesy kratší než 120 ms může mezi snímky propadnout; v testech držet 400 ms.
- `zóna` interakce je vodorovná vzdálenost — u plachty i robota to sedí, ale u objektů za zdí by to chtělo ruční poloměr.

**Další krok**
- Pauza a nastavení (hlasitost, kvalita, citlivost) — chybí do M5.
- Post-processing (bloom, SAO) a louže na dlažbě — M4/M6.
- Mix zvuku (kroky vs. mňau vs. dialog) a QA checklist ze SPEC.

## 2026-12-13 — Session 3: pauza, post-processing, QA a deploy

**Hotovo**
- Pauza a nastavení (`src/ui/menu.ts`, `src/core/settings.ts`): Esc nebo tlačítko „Pauza“, hlasitost, citlivost kamery, kvalita (projeví se po restartu), seznam ovládání. Nastavení v `strays.settings.v1`.
- Post-processing (`src/core/post.ts`): UnrealBloom + SMAA + OutputPass na `high`, `low` renderuje přímo; `?nopost=1` pro srovnání.
- Louže: prop `puddle` v levelu (10 kusů), sdílený materiál, sloučené do jednoho meshe.
- Ambient: hnědý šum + nízký tón města, startuje s AudioContextem; ztišené kroky kvůli mixu.
- Optimalizace: `Level.mergeStaticMeshes()` sloučí statické meshe po materiálech, 194 → 55 draw callů.
- Plachta se ukládá (`tarpTorn`) a po reloadu se neobnoví; cíl respektuje checkpoint za plachtou.
- `Loop`: frameDt se clampuje i zdola (první rAF mohl vrátit záporný čas).
- Deploy: `.github/workflows/deploy.yml`, repo veřejné, GitHub Pages.
- `docs/QA.md` s výsledky automatizovaného QA.

**Ověřeno**
- Brána: typecheck 0, build ok (1,91 MB gzip), vitest 24/24.
- Playwright: pauza/pokračování, nastavení se ukládá, výhra a uložení času, checkpoint i plachta přežijí reload, 0 chyb v konzoli.
- Výkon (low): 55 draw callů, 7 254 trojúhelníků, 10 louží v jednom meshi.

**Zjištění**
- Při pointer locku nejde klikat na HUD — pauzu na desktopu řeší Esc, tlačítko je pro dotyk. Tlačítko má `z-index: 31`, aby ho dotyková vrstva nepřekryla.
- `#title-screen.hidden` nechávalo neviditelný `#play` klikatelný; doplněno `pointer-events: none` na potomka.
- První snímek smyčky může mít záporný `dt` (rAF timestamp před `performance.now()`), což rozbilo měřený čas — clamp na 0.
- SwiftShader v headless Chromiu je na měření fps nepoužitelný; výkon se měří jen draw cally a ručně na GPU.

**Další krok**
- Ruční QA na skutečném telefonu a gamepadu, změření fps na referenčním GPU.
- Doladit mix podle poslechu, případně přidat víc ambientních vrstev.

**Oprava po nasazení**
- Produkční build neobsahoval `levels/night-market.json` (Vite kopíruje jen `public/`), takže hra na Pages hlásila 404 a nešla spustit. Level přesunut do `public/levels/`, `LEVEL_URL` zůstává relativní. Ověřeno proti živému Pages.

## 2026-12-13 — Session 4: kočka 2.0 a přirozený pohyb

**Hotovo**
- Model: přepsané tělo (Catmull-Rom + superellipse), hlava s lícními polštářky, zornicí a vnitřní plochou uší, tlapky s prsty a polštářkem, plynulý ocas. 3 198 vertů, 6 materiálů.
- Tabby pattern v `COLOR_0` (vertex colors): světlé břicho, tmavý hřbet, pruhy na těle/noze/ocase, tmavá špička ocasu a tlapky. Žádné textury.
- Animace: nové klipy s delším krokem, protiotáčením hrudníku, stabilizací hlavy, letovou fází klusu/cvalu, lepším sedem a skoky. Délky walk 0,9 / trot 0,62 / run 0,44 s.
- Runtime: `CatAnimator` míchá idle/walk/trot/run plynule podle rychlosti (`gaitWeights`), sdílí fázi, používá overlay pro mňau/škrábnutí/skok/dopad. Skokové klipy jsou konečně napojené na controller.
- Oprava IK: zadní koleno má pól −Y (dřív se překlápělo), konec nohy se zúžil, tlapky už nepropadají o 4,8 mm.
- Testy: `tests/gait.test.ts` (5 testů), celkem 29.

**Ověřeno**
- `validate_blend.py`: tlapky na zemi, smyčky 0°, max skok 25,1°/frame. `validate_glb.mjs`: 27 kostí, `COLOR_0`, 10 klipů, 0,47 MB.
- Hra: váhy pochodů sedí (trot 1 při 2,8 m/s, run 1 při 7 m/s), skok projde `jump_start` → `jump_air` → `jump_land`, 0 chyb v konzoli. Draw calls 51–57, ~15,5k trojúhelníků.
- Screenshoty potvrdily tabby pruhy, uši s vnitřní plochou a čitelné tlapky.

**Zjištění**
- Materiály se musí přiřadit **před** `mesh.validate()`: ta odstraní 2 degenerované polygony a `zip(me.polygons, b.mats)` se pak posune — proto se růžová kůže z uší objevila na ramenou a kyčlích.
- Blender preview vertex colors v EEVEE/Workbench ukazuje jen slabě; v GLB jsou `COLOR_0` správně a Three je zobrazí. Pro kontrolu barev je lepší hra než Workbench.
- Zadní noha má opačný IK pól než přední; bez toho koleno přeskočí ~150° během švihu.
- Tubus nohy končící v ose tlapky s poloměrem 16 mm propadá pod zem; zúžení na 9–10 mm a zvednutí tlapky to řeší.

**Další krok**
- Mrkání (víčka), follow-through uší a jemnější ocas (víc kostí).
- Doladit mix kroků a případně idle varianty (lehnutí, olizování).

**Doladění (stejná session)**
- Mesh zhuštěn na 5 658 vertů (26 stran těla, 22 hlavy, víc prstenců), silueta je hladká i bez subsurf (ten dělal z kočky plyšáka).
- Ocas už neanimují klipy; v runtime ho vede pružný řetěz 5 kostí (rychlost, zatáčení, vzduch) s kritickým tlumením. Hlava a krk kompenzují náklon těla.
- Náklon těla se vyhlazuje (`damp`) a přidává pitch ze zrychlení; kamera je měkčí (follow 10, yaw 14).
- Frekvence pochodů 1,35 / 2,35 / 3,8 Hz, delší krok (walk 82/70, trot 100/88, run 112/99 mm) — méně klouzání, živější nohy.
- Tabby paleta je teplejší (rezavohnědá), pruhy jemnější.
- Validace: `validate_blend` OK (limit 28°/frame), `validate_glb` OK, 29 testů, hra bez chyb; ~25,5k trojúhelníků, 51–57 draw callů.

## 2026-12-13 — Session 5: ručně animovaná kočka

**Proč**
- Procedurální model i přes plynulé míchání pochodů a runtime ocas působil při srovnání se Stray staticky. Cílem bylo dostat do hry ručně animované klipy.

**Co se zkoušelo**
- Quaternius (poly.pizza): kočka má jen 9 klipů a 4kostní rig, žádný cval.
- BlenderKit Ginger Cat (realistická, zdarma): vyžaduje účet v BlenderKit, download API vrací 403.
- Blendswap a Sketchfab: vyžadují přihlášení.
- Retarget Vuena animací na náš 27kostní rig: nohy se kvůli jiným délkám zkroutily do crouch pózy; overlay horního těla byl jen kosmetický.

**Rozhodnutí**
- Výchozí kočka je Vuena Free Low-Poly Animals (CC0): 19 kostí, 12 klipů, mrkání, 2K textury. `prepare_vuena.py` z ní udělá LOD0 s 10 klipy, rozděleným skokem a trotem. Procedurální kočka zůstává jako `?cat=procedural`.

**Integrace**
- `CatAnimator` umí oba názvy kostí (`Tail_1/2` i `tail_01…`, `Head` i `head`); ocasní pružina běží na 2 nebo 5 kostech.
- Model se škáluje na 0,8 a sedí na zemi (origin v tlapkách).
- Gait frekvence sníženy na 1,35 / 1,9 / 2,8 Hz, aby ruční klipy neběžely zrychleně.
- Skok: `jump` rozdělen na start/air/land, animátor je napojí na `jumpCount` a `consumeLanding`.
- Zdroj a licence v `art/vendor/vuena/` (+ README s postupem), ASSETS.md aktualizováno.

**Ověřeno**
- Oba modely se načtou bez chyb, klipy sedí, skok projde start → air → land, mrkání je součástí klipů.
- `?cat=procedural` načte starý model s 5 kostmi ocasu.
- Cenou je styl: Vuena kočka je hravá/chibi, ne realistická jako Stray. Pro realistický model by bylo potřeba asset z BlenderKit/Sketchfab (účet) nebo zakázka.

## 2026-12-13 — Session 6: realistická BlenderKit kočka

**Hotovo**
- BlenderKit API klíč funguje: přes `downloads/<uuid>/?scene_uuid=...` jde stáhnout podepsaná URL. Stažen Ginger Cat (GLB 649 kB + .blend 81 MB).
- Model je realistická ginger tabby, 32 kostí, 2K textury, ale **bez animací**.
- `retarget_ginger.py`: přenos našich 10 procedurálních klipů na ginger rig (světové rotace, connected kosti, ground lock; jump klipy bez ground locku).
- `export_ginger.py`: odstraní hair particles, aplikuje subsurf 1, zmenší textury na 1K, exportuje 10 klipů → `public/models/cat.glb` (5,8 MB).
- Výchozí kočka je ginger; `?cat=vuena` (chibi CC0) a `?cat=procedural` (tabby) zůstávají.
- Runtime: animátor našel `tail1…5` a `Bone004` (hlava); ocasní pružina běží na 5 kostech.

**Zjištění**
- `src = next(armature)` po otevření cílového blendu vybral **cílovou** armaturu, ne zdrojovou → zdrojové akce se aplikovaly na cíl a akce zůstaly prázdné. Oprava: `o is not tgt`.
- Cílová armature byla v `.blend` skrytá; `keyframe_insert` na skrytém objektu sice vrátí True, ale nevytvoří vrstvy. Před každým bakem je potřeba objekt zviditelnit a aktivovat.
- Akce v Blenderu 5.2 potřebují správný action slot (`OBArmature`); přiřazení akce k jinému objektu než slotu vede k prázdným fcurve.
- Hair particles v `.blend` dělají 66MB GLB; bez nich a s 1K texturami je to 5,8 MB.
- Retarget přes rotace je na realistickém rigu použitelný, ale ocas zůstává rovný a hlava nemá samostatný krk/ear/jaw. Příští krok by byl IK retarget přes foot controls.

**Ověřeno**
- Výchozí kočka se načte, 10 klipů, 32 kostí, 0 chyb; skok funguje; draw calls 43–49, ~52,7k tris.
- `?cat=vuena` i `?cat=procedural` se načtou bez chyb.

## 2026-12-13 — Session 7: dotykové ovládání

**Hotovo**
- Palcové zóny: klidový kroužek a plovoucí páčka vlevo dole, kamera tahem po zbytku obrazovky, vějíř ikon vpravo dole (šipka skok, rámeček použít, blesk běh jako přepínač, vlny mňau).
- Popisky tlačítek jen jako `aria-label`. Pauza zůstává nahoře, ať neleží na skoku. Nápověda interakce na dotyku neříká „E“.
- Rozhodnutí v ADR-0015.

**Ověřeno**
- `npm run typecheck`, `npm run build`, `npx vitest run` (34 testů, včetně `stickAxes`).
- Headless Chrome, `?touch=1&autoplay=1`, viewport 390×844 a 430×932. Klepnutí na Hrát přes dotykovou vrstvu pořád dojde (vrstva je skrytá, dokud hra neběží).

## 2026-12-13 — Session 8: zvuk z ElevenLabs

**Hotovo**
- Devět klipů v `public/audio/`: mňau, krok kámen/plech/dřevo, dopad, drápky, posun bedny, UI klik, smyčka soumraku na kraji města. Model `eleven_text_to_sound_v3`, první take z každé generace. Špičky one-shotů srovnané gainem na cca −10 dBFS.
- `AudioEngine` už nesyntetizuje. Stejné háky: kroky podle vzdálenosti a povrchu, dopad, mňau na Q, drápky. Nově rozjezd dynamické bedny a klik tlačítek pauzy.
- Dialog zůstává text. Titulka a dotykový HUD beze změny.

**Ověřeno**
- Soubory jsou mp3, one-shoty 4–12 kB, ambient 84 kB, špičky one-shotů cca −10 dBFS.
- Brána: typecheck 0, build bez chyb, vitest 31/31.

**Další krok**
- Poslechnout mix ve hře (kámen vs. plech, hlasitost ambientu pod kroky).

## 2026-12-13 — Session 9: titulka

**Hotovo**
- Titulka ukazuje jen logo Strays nahoře a tlačítko Hrát. Podtitul a nápověda ovládání jsou pryč.
- Dokud visí titulka, držák modelu má yaw +π a kamera stojí 1,4 m před čumákem. Po Hrát se vrací gameplay směr (−Z) i herní rig. Pauza, nastavení a HUD beze změny.

**Ověřeno**
- Headless Chrome bez `autoplay`: logo nahoře, Hrát dole, kočka čelem do kamery. S `?autoplay=1` je držák zase na π/2 a kamera v herní vzdálenosti za zády.

## 2026-12-13 — Session 10: realističtější pohyb ginger kočky

**Proč**
- Mesh už je realistický. Rotace z procedurální kočky nechaly tlapky (`paw3`, `feet`) na IK ovladačích a nohy se k nim nenapojily. Ocas v klidu míří rovně dozadu. Město zůstává stylizovaný neon.

**Hotovo**
- `tools/ginger_ik.mjs` přepíše 10 klipů v `public/models/cat.glb`. Chůze je laterální sekvence, klus diagonála, běh rotary cval. Cíle jedou přes `paw_control_*` a `leg3_control_*`, řetězec se dopočítá IK, koleno má strop, ať se noha nesloží do břicha.
- Runtime ocas ginger rigu je oblouk se špičkou, která dobíhá za kyčlemi. Vuena a procedurální kočka mají původní jemnou vlnu.
- `?walk=1` a `?sprint=1` pro screenshoty chůze a cvalu. Test `tests/ginger-clips.test.ts`.

**Zjištění**
- Přední noha je v klidu skoro natažená (dosah ~14 cm). Delší krok by tlapku utrhlo od lopatky, takže krok je krátký a při 1–7 m/s pořád klouže.
- `Bone.004` váží většinu hrudníku i hlavu. Samostatné uši, čelist ani krk rig nemá, tak se nepřidávaly.
- Ocas v klipech zůstává v klidu; křivku dělá až runtime pružina. Klipy ho neklíčují, takže mixer kvaternion neresetuje — ginger vrstva každý snímek vrátí kost na klid a teprve pak přidá oblouk.

**Další krok**
- Když bude po ruce `.blend` s constraints, srovnat pečené IK s Blender IK. Případně ruční došlap, až půjde prodloužit krok bez roztržení ramene.

## 2026-12-13 — Session 15: realističtější grafika prostředí

**Proč**
- Jakub chce realističtější look celkově. SPEC už říká venkovní soumrak; grafika ještě působila plochě (flat Standard materiály, slabé IBL, louže bez odrazu).

**Hotovo**
- `src/core/env.ts`: soumrakové IBL (PMREM) jen na `high`.
- Materiály: clearcoat asfalt/`wetStone`, realističtější roughness/metalness, sodíkové lucerny.
- Louže: proceduralní fresnel + odraz nebe (bez Reflectoru / druhého passu).
- Nebe/fog/hemi/sun v `city-edge.json` laděné na hustší soumrak; bloom jemnější.
- ADR-0024; `cat.glb` a audio beze změny.

**Ověřeno**
- Gate: typecheck, build, vitest (38/38).
- Headless SwiftShader (`quality=high`): ~78 draw callů / ~58,3k tris při přímém renderu scény; post active; cube IBL (PMREM na software zasekává). Screenshoty v agent store `media/realistic-graphics/`.
- FPS na SwiftShaderu není relevantní (2–5); rozpočet draw/tri drží limity SPECu.

**Další krok**
- Ruční fps na referenční GPU @ 1080p (`?debug=1&quality=high`).

## 2026-12-13 — Session 14: dotykové ovládání v2

**Proč**
- V1 (ADR-0015) mělo čárkovaný klidový kroužek a vějíř ikon — působilo amatérsky.

**Hotovo**
- Měkká palcová zóna vlevo (klidový knoflík, bez čárek) + plovoucí páčka.
- Pravá mřížka 2×2 v jemném panelu: mňau | běh / použít | skok. Stejné akce a chování.
- ADR-0023. Screenshoty `media/mobile-controls-v2/` (390 a 430).

**Ověřeno**
- `npm run typecheck`, `npm run build`, `npx vitest run`.

## 2026-12-13 — Session 13: NPC kočky v barvách

**Hotovo**
- Pět toulavých koček v `city-edge.json` (`cats[]`): black, grey, white, calico, tabby — mimo střed silnice a cíl.
- Stejný `cat.glb` jako hráč, `SkeletonUtils.clone` + runtime remap ginger albeda do sdílených CanvasTexture (`coat.ts`).
- Chování: idle / krátké toulání v `wander` poloměru, bez Rapier a bez interakce (neblokuje cestu ani výhru).
- ADR-0022, ASSETS, testy `tests/coat.test.ts`.
- Gate: typecheck, build, vitest 44/44. Screenshoty v store `media/npc-cats/`.

**Další krok**
- Případně levnější LOD / sdílený skeleton, až poroste počet NPC.

## 2026-12-13 — Session 12: realistic-cat-v2 (méně skluzu)

**Proč**
- Jakub: pohyb a model mají být ještě realističtější. Po ADR-0018 tlapky pořád kloužou — dosah ~14 cm vs. 1,2–7 m/s.

**Hotovo**
- `tools/ginger_ik.mjs`: hlubší dřep, `slideRoot` (protrakce lopatky/kyčle), delší stride (~20–23 cm), plošší došlap, výraznější flex páteře u cvalu, jemnější idle look.
- `gaitRate(weights, speed)` + `GAIT_STRIDE` — frekvence sleduje světovou rychlost se stropem.
- Ginger ocas: větší lag špičky; hlava/Bone002 spring follow-through při yaw.
- ADR-0021. `?cat=vuena` / `?cat=procedural` beze změny.

**Zjištění**
- Walk dx tlapky ~0,21 m (dřív ~0,11). I tak chůze při 1,2 m/s nepokryje plnou rychlost bez nepřirozeně vysoké frekvence.
- Klus/cval sklouzávají víc — limit rigu, ne chybějící fáze.

**Další krok**
- Až půjde sáhnout do `.blend` constraints, srovnat pečené IK. Nebo runtime ground lock ve stance.

## 2026-12-13 — Session 11: venkovní okraj města

**Hotovo**
- Jediný level je `public/levels/city-edge.json` (místo nočního trhu): silnice ven z města, prázdná parcela a násep k domu. Otevřené nebe, plot, plevel, lucerny, záře města na obzoru.
- Plachta, dynamické bedny, robot, checkpointy a cíl zůstávají, jen na nových místech. Texty cílů a dialog popisují cestu, parcelu a násep.
- Uložený postup je `strays.progress.v2`, starý checkpoint z trhu se nenačte.

**Ověřeno**
- `npm run typecheck`, `npm run build`, `npx vitest run` (29/29).
- Headless Chrome (SwiftShader): 64 draw callů, ~57 tisíc trojúhelníků, v konzoli jen vite HMR. Screenshot cesty a náspu.

**Zjištění**
- V shaderu nebe nejde pojmenovat proměnnou `flat` — je to rezervované slovo GLSL a nebe se pak vůbec nekreslí.

**Další krok**
- Ručně projít skoky mezi střechami na náspu (mezery jsou kolem 1,6 m).

## 2026-12-13 — Session 12: tišší kroky

**Proč**
- Jakub: kroky jsou strašně hlasité a nepřirozené (překryvy 0,5 s klipů, špičky jako mňau).

**Hotovo**
- Nové ElevenLabs klipy stone/metal/wood (flow `jVE9MPo5Nv3CaLPv4hHY`), oříznuté a ~ −16 dBFS.
- `AUDIO.step` gain dolů vs meow/ambient; měkká intenzita, rate jitter, krátký fade + strop délky; max 1 krok za frame.
- ADR-0020, ASSETS aktualizované.

**Ověřeno**
- `npm run typecheck`, `npm run build`, `npx vitest run` (42/42, včetně `stepPlayback`).
