# DECISIONS — paměť rozhodnutí

Formát: ADR (rozhodnutí, kontext, důsledky). Nejnovější nahoře.

## ADR-0024 — Realističtější grafika prostředí (bez fotorealismu)
**Datum:** 2026-12-13
**Kontext:** Jakub chce realističtější grafiku celkově. SPEC už popisuje venkovní soumrak místo neonové uličky; ADR-0018 omezil realismus na kočku. FPS budget (60 @ 1080p, < 150 draw / < 300k tris) a zákaz Stray assetů zůstávají.
**Rozhodnutí:** Prostředí se posune k levnému realističtějšímu looku: soumrakové IBL (`createTwilightEnv` → PMREM na GPU, `createTwilightCube` na software GL; jen `high`), `MeshPhysicalMaterial` clearcoat na asfaltu, proceduralní fresnelové louže (odraz nebe bez Reflectoru), hustší fog, sodíkové lucerny, jemnější bloom/SMAA. Kočka (`cat.glb`) a audio se nemění. Žádný ray tracing, SAO ani planar Reflector.
**Důsledky:** ADR-0018 zůstává v platnosti pro pohyb kočky; světla/materiály/post se smí realisticky ladit v limitu SPECu. `low` bez IBL a bez post. Louže se sloučí do jednoho meshe. PMREM na SwiftShaderu se přeskočí (zasekával start).
**Souvisí:** ADR-0019 (okraj města), ADR-0010 (post jen high), ADR-0003 (žádné assety ze Stray).

---

## ADR-0023 — Dotykové ovládání v2: palcové zóny bez vějíře
**Datum:** 2026-12-13
**Kontext:** V1 (ADR-0015) mělo čárkovaný klidový kroužek a vějíř různě velkých ikon. Působilo to amatérsky a nepřehledně.
**Rozhodnutí:** Levý palec má měkkou skleněnou zónu s klidovým knoflíkem (bez čárek) a plovoucí páčkou. Pravý palec má čistou mřížku 2×2 v jemném panelu: mňau | běh / použít | skok (největší, akcent `neonAlt`). Stejné akce a chování (skok držet, běh přepínač). Barvy z CSS proměnných odpovídajících `COLORS`. Vrstva dál jen při `pointer: coarse`, `maxTouchPoints` nebo `?touch=1`.
**Důsledky:** Hierarchie je čitelná z layoutu, ne z náhodných průměrů. ADR-0015 zůstává pro smysl akcí; vizuál a uspořádání přebírá toto rozhodnutí.
**Souvisí:** ADR-0015.

---

## ADR-0022 — NPC kočky jako přebarvené klony ginger modelu
**Datum:** 2026-12-13
**Kontext:** Jakub chce v okraji města další kočky v jiných barvách než hráčova ginger. Nesmí rozbít rozpočet (150 draw callů / 300k tris), cestu ani výhru, a nesmí sahat do audio / touch HUD / shader PRů.
**Rozhodnutí:** Pět NPC (`black`, `grey`, `white`, `calico`, `tabby`) je `SkeletonUtils.clone` stejného `cat.glb`. Srst vzniká runtime remapem ginger albeda do CanvasTexture (sdílená na coat), oči a normály beze změny. Spawn je v `city-edge.json` → `cats[]`, mimo střed silnice a cíl. Bez Rapier těles a bez interakce — jen idle / krátké toulání v `wander` poloměru. Vuena/procedural (`?cat=`) NPC nepřidává.
**Důsledky:** +5× ~25k tris a pár draw callů, pořád pod limitem. Žádný nový GLB. Licence zůstává BlenderKit RF mesh + vlastní remap v `docs/ASSETS.md`.
**Souvisí:** ADR-0003 (žádné assety ze Stray), ADR-0019 (city-edge).

---

## ADR-0021 — Delší krok ginger kočky: dřep, protrakce, frekvence dle rychlosti
**Datum:** 2026-12-13
**Kontext:** ADR-0018 peče IK klipy, ale tlapky pořád kloužou: noha má dosah ~14 cm a v klidu je skoro natažená, takže horizontální krok byl ~11 cm při 1,35 Hz (~0,15 m/s), zatímco chůze je 1,2 m/s. Jakub chce ještě realističtější pohyb.
**Rozhodnutí:** V `tools/ginger_ik.mjs` hlubší dřep (uvolní dosah), protrakce/retrakce kořene nohy (`slideRoot`) a delší stride (~20–23 cm za cyklus). Laterální chůze, diagonální klus a rotary cval zůstávají. `gaitRate(weights, speed)` ladí frekvenci vůči `GAIT_STRIDE`, se vizuálním stropem (chůze ~2,4 Hz × 1,45). Runtime: ginger ocas má větší zpoždění špičky; hlava/Bone002 dobíhá yaw při zatáčce. `?cat=vuena` a `?cat=procedural` beze změny klipů. Žádné nové kosti.
**Důsledky:** Chůze pokryje víc světové rychlosti (~0,6–0,7 m/s z ~1,2). Klus a cval pořád kloužou (strop frekvence × krátký dosah nestačí na 2,8–7 m/s). Y tlapky může jít lehce pod 0 při extrémním došlapu. Mesh a textury se nemění.
**Souvisí:** ADR-0018, ADR-0014.

---

## ADR-0020 — Tišší přirozené kroky
**Datum:** 2026-12-13
**Kontext:** Po napojení ElevenLabs klipů (ADR-0016) byly kroky hlasité a nepřirozené: špičky ~ −7 dBFS jako mňau, klipy ~0,5 s s předšumem se při běhu překrývaly do smyčky, rate jitter byl skoro nulový a lag frame mohl spustit až 3 kroky najednou.
**Rozhodnutí:** Nové tišší one-shoty stone/metal/wood z `eleven_text_to_sound_v3` (flow `jVE9MPo5Nv3CaLPv4hHY`), oříznuté na krátký došlap a srovnané na ~ −16 dBFS. Gain kroků je výrazně pod meowem i ambientem; intenzita má měkký rozsah; rate má jemný jitter; přehrání má krátký fade a strop délky; za frame hraje nejvýš jeden krok. Povrchy `stone` / `metal` / `wood` zůstávají.
**Důsledky:** Kroky jsou slyšet jako jemné tlapky, ne jako boty. Mňau, dopad a ambient si drží původní klipy a hlasitost. Bez detekce materiálu z levelu zůstává default `stone` a `metal` u checkpointu.
**Souvisí:** ADR-0016, `docs/ASSETS.md`.

---

## ADR-0019 — Level je venkovní okraj města
**Datum:** 2026-12-13
**Kontext:** Jakub chce prostředí venku, na okraji města, a realističtější než neonová ulička. Původní SPEC popisoval jeden noční trh (ulička, trh, střechy).
**Rozhodnutí:** Jediný level je `public/levels/city-edge.json`: silnice ven z města, prázdná parcela a násep k domu. Nebe, mlha a světla jsou soumrak, v dálce záře města. Plachta, dynamické bedny, robot, checkpointy a cíl zůstávají, jen na nových místech. Uložený postup je `strays.progress.v2` (starý trh se nenačítá).
**Důsledky:** SPEC, texty a cíle popisují cestu, parcelu a násep. Grafika zůstává nízkopolygonová a v limitu 60 fps / 150 draw callů / 300k trojúhelníků, bez ray tracingu.

---

## ADR-0018 — Realističtější pohyb kočky, město zůstává stylizované
**Datum:** 2026-12-13
**Kontext:** Uživatel chce kočku realističtější. Mesh BlenderKit Ginger Cat už realistický je; rotace z procedurální kočky ale nechaly tlapky viset na IK ovladačích (`paw3`, `feet`) a nohy se k nim nenapojily. Ocas je v klidu rovná tyč. Samostatný krk, uši ani čelist rig nemá — hlava je `Bone.004`. Město má podle SPEC zůstat stylizovaný neon, ne fotoreal.
**Rozhodnutí:** Realismus se týká jen těla a pohybu kočky. Klipy se pečou IK (`tools/ginger_ik.mjs`): fáze chůze, klusu a cvalu jsou kočičí, cíle jedou přes `paw_control_*` a `leg3_control_*`, řetězce se dopočítají tak, aby tlapka seděla na zemi a koleno se nelámalo naruby. Ocas v klipech zůstává v klidu; za běhu ho ginger rig nese v oblouku s dobíhající špičkou. `?cat=vuena` a `?cat=procedural` se nemění. Světla, post-processing ani level se nefotorealizují.
**Důsledky:** Tlapky při došlapu drží zem a při švihu se zvednou. Ocas už není tyč. Hrudník a hlava jsou jedna kost, takže kývnutí hlavy je jen jemné. Délka kroku je omezená téměř nataženými končetinami rigu — nohy se nebudou úplně krýt s rychlostí 1–7 m/s.
**Souvisí:** ADR-0014 (ocas jako runtime vrstva), ADR-0003 (žádné assety ze Stray).

---

## ADR-0017 — Titulka je logo, Hrát a kočka čelem ke kameře
**Datum:** 2026-12-13
**Kontext:** Titulní obrazovka měla podtitul, nápovědu ovládání a kočku zády k hráči (gameplay yaw −Z, kamera za ní). Lobby má být jen logo a vstup do hry.
**Rozhodnutí:** Na titulce zůstává logo Strays nahoře a tlačítko Hrát. Podtitul a nápověda ovládání z titulky mizí. Dokud je titulka vidět, držák modelu má yaw `TITLE.faceCameraYaw` (π) navíc, takže čumák míří do kamery, a kamera stojí před ní (`TITLE.cameraDistance`). Po Hrát se držák vrátí na korekci modelu, rig kamery zase na herní pohled a kočka ve hře míří k −Z. Pauza, nastavení a herní HUD se nemění. Světlo na `catRoot` se s titulkou neotáčí.
**Důsledky:** Lobby neukazuje ovládání; to zůstává v pauze. Orientace ve hře nezávisí na póze titulky.

---

## ADR-0016 — Zvuk z ElevenLabs místo procedurálního WebAudio
**Datum:** 2026-12-13
**Kontext:** Kroky, dopad, mňau, drápky a ambient byly syntéza v `AudioEngine`. Jakub chtěl všechny zvuky vygenerovat v ElevenLabs a napojit na stejné herní háky.
**Rozhodnutí:** Klipy v `public/audio/` z modelu `eleven_text_to_sound_v3` (flow `tixrLcqTWYXUslu5DvlZ`). Přehrává je jeden `AudioContext`: master gain, smyčka ambientu a pool osmi one-shot hlasů založený v `start()`. `AudioBufferSourceNode` vzniká jen při samotném zvuku, protože ho WebAudio neumí přehrát podruhé. Povrch kroku (`stone` / `metal` / `wood`) zůstává argument `footstep`. Rozjezd dynamické bedny hlásí `crateStartedMoving` (práh 2 mm za snímek, prodleva 0,55 s) a první 0,75 s hry se polyká dosednutí. Klik je jen na tlačítkách pauzy, ne na titulce ani dotykovém HUD. Dialog zůstává text — procedurální engine pro něj zvuk neměl. Špičky one-shotů jsou gainem srovnané na cca −10 dBFS, bez druhé generace.
**Důsledky:** Hra vozí asi 140 kB mp3. Licence je výstup účtu ElevenLabs (komerční užití dle jejich podmínek), ne CC0. Další variace z téže generace zůstaly na flow a do repa se necommitovaly.
**Souvisí:** `docs/ASSETS.md`.

---

## ADR-0015 — Dotykové ovládání: palcové zóny a ikony
**Datum:** 2026-12-13
**Kontext:** Čtyři textová tlačítka v řadě (Skok / Běh / Použít / Mňau) byla malá, popisky se praly s palcem a skok s interakcí ležely přes spodní hranu obrazu. Běh jako přidržení navíc blokoval pravý palec, který zároveň táhne kameru.
**Rozhodnutí:** Levý dolní palec má plovoucí páčku a klidový kroužek, který ukazuje, kam ho položit. Zbytek obrazovky táhne kameru. Akce jsou vějíř ikon v pravém dolním rohu: velká šipka = skok (držet, kvůli variabilní výšce), rámeček = použít, blesk = běh jako přepínač, vlny = mňau. Viditelný text na tlačítkách není; čeština zůstává v `aria-label`. Klávesnice a gamepad se nemění. Vrstva je dál jen při `pointer: coarse`, `maxTouchPoints` nebo `?touch=1`.
**Důsledky:** Palce mají oddělené zóny a střed obrazu zůstává volný. Běh se na dotyku zapíná klepnutím a drží, dokud se na blesk neklepne znovu. Shift na klávesnici je pořád přidržení. Nápověda u plachty a robota na dotyku neukazuje klávesu E.

---

## ADR-0014 — Sekundární pohyb v runtime: ocas, hlava a náklon těla
**Datum:** 2026-12-13
**Kontext:** I s plynulým mícháním klipů vypadal ocas a hlava „přilepeně“ — klipy jsou jen 30fps pózy a neumí reagovat na zatáčení, zrychlení ani vzduch.
**Rozhodnutí:** `CatAnimator` po `mixer.update` dopočítá sekundární vrstvu: ocas jako pružný řetěz 5 kostí (cílová vlna podle rychlosti + setrvačnost při zatáčení, ve vzduchu nahoru), hlava a krk kompenzují náklon těla, aby pohled zůstal vodorovný. Náklon těla v `main` je vyhlazený (`damp`) a zahrnuje i zrychlení, ne jen zatáčení.
**Důsledky:** Pohyb působí organicky i při přechodech a v idle. Ocas už neanimují klipy (jejich vlny jsou vypnuté), takže nedochází k dvojímu pohybu; runtime vrstva je jediný zdroj.
**Souvisí:** zhuštění meshe na 5 658 vertů (hladší silueta) a pomalejší kamera (`followLambda` 10, `yawLambda` 14).

---

## ADR-0013 — Animace: plynulé váhy pochodů a společná fáze
**Datum:** 2026-12-13
**Kontext:** Animátor přepínal klipy podle prahů, takže na hranici chůze/klusu kočka poposkakovala a nohy klouzaly. Skokové klipy (`jump_start`, `jump_land`) se vůbec nepoužívaly.
**Rozhodnutí:** `idle`, `walk`, `trot`, `run` běží v `AnimationMixer`u současně. `gaitWeights(speed)` v `src/game/cat/gait.ts` dává plynulé váhy (součet 1), walk/trot/run sdílejí jednu fázi a frekvence roste s gaitem (1,05 → 2,0 → 3,3 Hz). Jednorázové akce (mňau, škrábnutí, skok, dopad) jdou přes overlay s fade obálkou; skok je napojený na `jumpCount` a `consumeLanding()` controlleru.
**Důsledky:** Žádné přepínání ani pop mezi gaity, nohy zůstávají ve fázi. Kroky pro zvuk zůstávají vzdálenostní. Cena je míchání tří klipů pořád, ale profily jsou malé (5 658 vertů).

---

## ADR-0012 — Kočka 2.0: anatomie z prstenců, vertex-color tabby a správný IK pól
**Datum:** 2026-12-13
**Kontext:** Původní procedurální kočka byla hladká „buřtí“ silueta s tenkými nohami, tlapkami jako plackami a bez vzoru. Zadní koleno se v IK při delším kroku překlápělo (až 147°/frame).
**Rozhodnutí:** Přepsat generátor: Catmull-Rom tělo se superellipse průřezem, hlava s lícními polštářky, zornicí a vnitřní plochou uší, tlapky s prsty a polštářkem, ocas s plynulým taperem. Tabby vzor se peče do `COLOR_0` (vertex colors), žádné textury. IK pól se volí podle nohy (+Y přední loket, −Y zadní koleno) a konec nohy se zúží, aby tlapky nepropadaly pod zem.
**Důsledky:** 1 079 → 5 658 vertů, GLB 0,61 MB, vzor bez textur. Validace prochází (kontakt tlapek, smyčky, max 26°/frame). Look zůstává stylizovaný low-poly, ale silueta i obličej jsou čitelné.

---

## ADR-0011 — Veřejné repo a GitHub Pages, deploy přes Actions
**Datum:** 2026-12-13
**Kontext:** Hra je hotová a chce ji jít zahrát z odkazu. GitHub Pages na privátním repu vyžaduje placený plán; zdarma funguje jen pro veřejná repa.
**Rozhodnutí:** Repo `JakubKroca23/Strays` je veřejné, `.github/workflows/deploy.yml` staví `npm ci && npm run build` a publikuje `dist` přes `actions/deploy-pages`. `vite base = './'`, takže build funguje i v podadresáři `/Strays/`.
**Důsledky:** Hra běží na `https://jakubkroca23.github.io/Strays/` po každém pushi do `main`. Zdrojový kód je veřejný; návrat na privát znamená i vypnutí Pages.

---

## ADR-0010 — Statické meshe po materiálech, post-processing jen na high
**Datum:** 2026-12-13
**Kontext:** Level měl 194 draw callů (limit SPECu 150) a post-processing na integrovaných GPU nemá smysl.
**Rozhodnutí:** Po sestavení levelu se všechny statické meshe sloučí po materiálech do jednoho meshe (`Level.mergeStaticMeshes`), dynamické bedny a světla zůstávají zvlášť. Bloom + SMAA + `OutputPass` se zapíná jen na `high`; `low` renderuje přímo do plátna. Spící dynamická tělesa se nesynchronizují.
**Důsledky:** 194 → 55 draw callů, scéna zůstává editovatelná přes JSON (slučování je až po načtení). Post-processing se ladí jen na jednom místě (`src/core/post.ts`) a jde vypnout přes `?nopost=1`.

---

## ADR-0009 — Plachta jako první brána učí interakci, bedny jsou dynamické
**Datum:** 2026-12-13
**Kontext:** M5 potřebuje mechaniky mňau, škrábání a tlačení. Hra nemá textový tutoriál a hráč musí sám přijít na to, že `E` něco dělá.
**Rozhodnutí:** Průchod z uličky na trh visí plachtou. Kočka ji na `E` třikrát rozškrábe (animace `scratch`, procedurální zvuk, tmavé trhliny), collider se odstraní a plachta spadne. Cíl „Proškrábej se z uličky“ na ni upozorní. Dvě bedny na trhu jsou dynamická tělesa, která odtlačí character controller kočky (`CAT.mass = 4 kg`).
**Důsledky:** Interakce se učí v bezpečné uličce, ne až uprostřed trhu. SPEC se rozšířil: ulička učí i první interakci. Tlačení je „zdarma“ díky Rapieru, ale bedny nejdou do statického BVH — kamera přes ně neklouže (jsou nízké, nevadí).

---

## ADR-0008 — Interakce jsou proximitní zóny, ne raycast
**Datum:** 2026-12-13
**Kontext:** Kočka je nízká, kamera je třetí osoba a raycast ze středu obrazovky by mířil nad hlavu. Hráč navíc musí vidět, co může udělat, i když se dívá jinam.
**Rozhodnutí:** `InteractSystem` drží seznam zón (pozice, poloměr, svislá tolerance) a každý fyzikální krok vybere nejbližší povolenou. Výběr je čistá funkce bez alokací, testovaná ve `tests/interact.test.ts`. Mňau má vlastní dosah (`hearing`) a reagují na něj jen objekty, které ho mají.
**Důsledky:** Žádné paprsky, žádné alokace ve smyčce, funguje to i na dotyku a gamepadu. Cílem nejde projít skrz zeď (zóna je jen vodorovná vzdálenost), ale level je navržený tak, aby se zóny nepřekrývaly přes překážky.

---

## ADR-0007 — Kočka je generovaná parametricky, ne rigovaná z cizího meshe
**Datum:** 2026-12-01
**Kontext:** Rig zdrojového modelu z `~/blender-cat` se rozpadal. Příčina není v algoritmu vah, ale v geometrii: nohy srostlé s tělem bez přechodu, dvě díry v meshi, tlapky modelované pod koncem nohy a téměř rovná kolena v rest póze.
**Rozhodnutí:** `tools/blender/build_cat.py` generuje tělo, hlavu, nohy i ocas z prstenců podél kostí. Váhy se počítají při generování (vertex vzniká s vědomím, ke které kosti patří), armatura má ohnuté nohy (~80 % extenze), animace používají 2-kostní IK z `rig_cat.Poser`.
**Důsledky:** Skin je deterministický a nejde „rozbít“ automatickými vahami. Nižší detail než původní model (1079 vertů), ale čistá silueta a hlavně to funguje. Detail se dá přidat subsurfem nebo lepším profilem, ne změnou přístupu.

---

## ADR-0006 — Čeština jako jazyk hry, i18n vrstva od začátku
**Datum:** 2026-12-01
**Kontext:** Uživatel chce hru česky, ale texty se mají dát změnit bez zásahu do kódu.
**Rozhodnutí:** Všechny texty jdou přes `src/ui/i18n/cs.ts` pod klíči. `en.ts` se přidá později bez refaktoringu.
**Důsledky:** Žádný natvrdo zapsaný text v komponentách. Malá režie navíc, ale nulové riziko „zapomenutý string“.

---

## ADR-0005 — Level je deklarativní JSON, ne ručně skládaná scéna
**Datum:** 2026-12-01
**Kontext:** Iterace na levelu musí být rychlá a level musí jít testovat bez Blenderu.
**Rozhodnutí:** `levels/night-market.json` popisuje platformy, props, světla, volumes a spawn. Kód z něj staví objekty i collidery.
**Důsledky:** Level jde verzovat v gitu a diffovat. Složitější geometrie (organické tvary) by šla přes externí glb, ale pro tenhle rozsah to není potřeba.

---

## ADR-0004 — Kočku rigujeme sami z existujícího modelu
**Datum:** 2026-12-01
**Kontext:** V `~/blender-cat/exports/cat_model.glb` je detailní model kočky (20k vertů, samostatné oči, fousy, tlapky), ale bez armature a animací. CC0 rigované kočky (Quaternius ap.) jsou low-poly a vizuálně daleko od cíle.
**Rozhodnutí:** Postavit armaturu a skin skriptem v Blenderu 5.2 a animace generovat parametricky. Názvy kostí a klipů jsou kontrakt v `docs/PROJECT.md`.
**Důsledky:** Plná kontrola nad lookem i timingem animací. Riziko je kvalita procedurálních animací — řeší se iterací s render náhledy.

---

## ADR-0003 — Assety jen CC0 nebo vlastní
**Datum:** 2026-12-01
**Kontext:** Hra je inspirovaná Stray (Annapurna). Kopírování assetů by byl právní problém.
**Rozhodnutí:** Žádné assety z originálu. Vše vlastní nebo CC0, každý zaznamenaný v `docs/ASSETS.md`.
**Důsledky:** Víc práce na artu, ale projekt je čistý a publikovatelný.

---

## ADR-0002 — Vite + Three.js + Rapier, ne engine typu Unity/Godot
**Datum:** 2026-12-01
**Kontext:** Cílem je webapp hratelná v prohlížeči bez instalace, s kvalitním 3D.
**Rozhodnutí:** Three.js pro render, Rapier pro fyziku (WASM), Vite pro build. Žádný herní engine — všechno je náš kód.
**Důsledky:** Malý bundle, plná kontrola, dobrý výkon. Víc práce na systémem, které engine dává zdarma (audio, input, save).

---

## ADR-0001 — Projekt je originální hra, ne klon
**Datum:** 2026-12-01
**Kontext:** Uživatel chce „funkční kopii Stray“. Právně i eticky jde kopírovat mechaniky, ne obsah.
**Rozhodnutí:** Vlastní název, vlastní svět, vlastní level design a texty. Inspirace mechanikami a atmosférou.
**Důsledky:** Hra stojí na vlastním obsahu. Přebíráme jen žánr third-person kočičí adventury.
