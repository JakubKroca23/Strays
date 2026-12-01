# Rig kočky — poznámky

Rigované CC0-nic (vlastní) kočky pro hru Strays. Zdroj: `/home/jakub/blender-cat/cat_model.blend`
(20 k sůl, žádná armatura, žádné akce). Výstup: `art/blender/cat.blend` + `public/models/cat.glb`.

## Rychlé spuštění

```bash
cd /home/jakub/github/Strays

# 1) rig + animace (načte zdroj, postaví kostru, naváže skin, upeče 10 klipů)
flatpak run org.blender.Blender --background \
  --python /home/jakub/github/Strays/tools/blender/rig_cat.py

# 2) export do glTF (Y-up, GLB)
flatpak run org.blender.Blender --background \
  --python /home/jakub/github/Strays/tools/blender/export_cat.py

# 3) validace
node tools/blender/validate_glb.mjs                       # GLB bez závislostí
flatpak run org.blender.Blender --background art/blender/cat.blend \
  --python /home/jakub/github/Strays/tools/blender/validate_blend.py

# 4) náhledy do playshots/
flatpak run org.blender.Blender --background art/blender/cat.blend \
  --python /home/jakub/github/Strays/tools/blender/preview.py -- all
#    varianty: bones | poses | zoom | strips | eevee
```

`rig_cat.py` je idempotentní — vždy začíná načtením zdrojového `.blend`, takže ho lze
pouštět opakovaně. Cesty musí být absolutní pod `/home/jakub` (flatpak sandbox nevidí `/tmp`).

## Co skripty dělají

### `rig_cat.py`
1. **Příprava** — smaže studio (kamera/světla/podlaha), převede křivky (fousy, tlama) na mesh,
   **zacelí dvě díry ve zdrojovém meshi** (kořen ocasu na `(0.02, 0.23, 0.13)`, hrudník na
   `(0, -0.10, 0.17)`), aplikuje subsurf level 1 na `Cat` (15 162 → 60 560 vertů).
2. **Armatura** — 27 kostí přesně podle rig contractu (`docs/PROJECT.md` § Rig).
3. **Skin** — viz níže.
4. **Barvy** — `Cat` dostane procedurální tabby do vertex colors (`Col`, BYTE_COLOR);
   detaily (oči, čumák, polštářky, drápky, fousy) barvu svého materiálu. Všechny materiály
   mají `Base Color` napojený na `Color Attribute` (bílá), takže se barva veze v `COLOR_0`
   a v GLB je jen jeden materiálový faktor na primitiv.
5. **Animace** — 10 klipů, 30 fps.
6. Sloučí detaily do jednoho meshe `Cat`, smaže UV mapy (byly jen z konverze křivek,
   ušetří ~1,2 MB v GLB), uloží `art/blender/cat.blend`.

### `export_cat.py`
`export_animation_mode='ACTIONS'` + `export_anim_single_armature=True` (to je klíčové:
bez toho exporter vyexportuje jen jednu animaci), `export_force_sampling=True`,
`export_optimize_animation_size=True`, `export_yup=True`.

### `preview.py`
Workbench náhledy (rychlé) + EEVEE „hero" náhledy. Režimy: `bones` (rentgen + tyče kostí),
`poses` (jedna póza z každého klipu), `zoom` (detaily ramene/kyčle/krku/tlapky/ocasu),
`strips` (pásy framů po klipech z boku), `eevee` (nasvícené náhledy).

### `validate_glb.mjs` / `validate_blend.py`
`validate_glb.mjs` parsuje GLB JSON chunk (bez závislostí) — kosti z contractu, skin,
`JOINTS_0`/`WEIGHTS_0`, všech 10 animací s nenulovou délkou a rozumné délky, rozměry
a Y-up orientace. `validate_blend.py` navíc kontroluje váhy, smyčky klipů, plynulost
(max. skok mezi framy) a **kontakt tlapek se zemí na deformovaném meshi**.

### `three_preview.html`
Kontrola, že se GLB opravdu načte v Three.js (a že animace hrají). Spustit:

```bash
cd /home/jakub/github/Strays
python3 -m http.server 8791 &
# v prohlížeči:
#   http://localhost:8791/tools/blender/three_preview.html?clip=walk&t=0.25
#   …&view=side|front|persp   &clip=<název klipu>   &t=<čas v s>
```
Stránka vypíše počet meshů/vertů, `skinned`, seznam klipů s délkami, bbox a Y pozice
kostí tlapek. (Model v glTF míří hlavou k **+Z** — Blender −Y se při Y-up konverzi
otočí na +Z, s tím musí počítat i hra.)

## Kde jsou kosti a proč

Pozice nejsou od oka: z meshe se extrahovaly geodetické střednice.

* `tools/blender/analyze_cat.py` — bbox, Y-řezy trupem, profily nohou, pozice detailů.
* `tools/blender/analyze_holes.py` — najde otevřené smyčky (díry) v meshi.
* Střednice ocasu: Dijkstra po povrchu meshe od špičky k bázi, biny po 3 cm,
  posun o poloměr trubky po normále (`analyze_tail_path2.py`).
  Ocas je 0,51 m dlouhý a stáčí se do „otazníku" nad hřbet, proto má 5 kostí a
  `tail_05` míří dopředu (špička je nad hřbetem, ne vzadu).
* Střednice nohou: stejný trik, biny od tlapky (`analyze_leg_path.py`).
* `check_weights.py` — diagnostika: vypíše, které kosti drží daný materiál, a bboxy
  po deformaci pro zadaný klip/frame.

Klíčové číslo: **zadní noha je v rest póze natažená na ~95 % délky** (kyčel `(0.05, 0.128, 0.15)`
→ pata `(0.075, 0.036, 0.03)`, kost 0.077 + 0.086 m). Přední noha je natažená úplně.
Proto **čistě FK animace nefunguje** — otočení natažené nohy o 15° zvedne tlapku o 4 cm.
Řešení: 2-kostní IK (viz níže).

## Skinování

Hlavní mesh `Cat`:
1. Pro každý vertex vzdálenost ke všem kostním segmentům; váha
   `w = (1 - d/R)^1.6 / (d + 0.01)^2`, kde `R` je per-kost poloměr vlivu (`BONES[…][5]`).
2. Každý vertex bez váhy dostane nejbližší kost (před subsurfem jich bylo ~1 100 — vnitřky
   tlamy a očních důlků).
3. 8 iterací Laplaceova vyhlazení vah po hranách meshe (`alpha 0.55`) — drží spojitost kůže.
4. Čelist: měkká maska (`y < -0.238`, `z < 0.221`) — zbytek vah se proporcionálně přerozdělí.
5. Max 4 vlivy na vertex (limit glTF/Three.js), normalizace, kvantizace na 1/256.

Detaily (oči, rohovka, čumák, nozdry, uši, polštářky, prsty, bříška, drápky, fousy, tlama)
jsou **rigidní na jednu kost** (100 %): hlava, `ear_L/R`, `FL/FR_foot`, `HL/HR_foot`, `jaw`.

Výsledek: 60 560 + detaily = 71 844 vertů, průměrně 2,25 vlivu, 0 vertů bez váhy.

## Animace

Systém v `Poser`:
* Rotace se zadávají **ve stupních kolem os světa** (X = pitch, Y = roll, Z = yaw) a do
  lokálu kosti se převádějí `B^-1 · R · B`, kde `B` je rest matice kosti. Animátor tedy
  nemusí řešit roll kostí.
* Vlastní forward kinematics (bez depsgraphu) — díky tomu jde spočítat tlapky před zápisem
  keyframů a klipy jsou deterministické.
* **2-kostní IK nohou**: cíl = pozice kotníku ve světě, pól `+Y` (koleno/hlezno dozadu,
  podle tvaru meshe). Tlapka se vždy srovná do rest orientace, takže leží vodorovně.
* `ground_lock` (jen klipy bez IK): posune pánev tak, aby nejnižší tlapka byla na zemi.
* Quaterniony se mezi framy srovnávají do stejné hemisféry (`q·q_prev < 0 → -q`),
  aby v Three.js nedocházelo k otáčení „dlouhou cestou".
* Smyčka: poslední frame = první (`t = f/n`, funkce periodické v `t`), klipy se tedy
  loopují bez cuknutí.

| klip | s | framů | poznámka |
|---|---|---|---|
| idle | 2,00 | 61 | dýchání, občasné přikývnutí, cukání uší, pomalé vlny ocasem |
| walk | 1,00 | 31 | 4-takt laterální sekvence (LH, LF, RH, RF), duty 0,62, krok 62/52 mm |
| trot | 0,70 | 22 | diagonální páry, duty 0,50, krok 75/58 mm |
| run | 0,50 | 16 | cval (transverzální), duty 0,38, letová fáze, flexe hřbetu |
| jump_start | 0,17 | 6 | crouch → extenze, tlapky drží přes IK |
| jump_air | 0,40 | 13 | natažené tělo, ocas vzhůru, bez IK (ve vzduchu) |
| jump_land | 0,27 | 9 | kontakt → nejhlubší crouch → stoj, IK |
| meow | 0,80 | 25 | hlava nahoru, otevřená tlama (`jaw` 26°), uši dozadu |
| sit | 1,50 | 46 | přesednutí do sedu (0–0,8 s), pak sed s otáčením hlavy |
| scratch | 1,00 | 31 | pravá přední tlapa škrábe (3 tahy/s), hlava dolů |

**Krok (stride) je důležitý pro engine**: při chůzi se tlapka vůči tělu posune o 62 mm
(front) / 52 mm (hind) za cyklus. Aby nohy neklouzaly, měl by engine hrát `walk`
rychlostí ≈ `stride / délka_klipu` ≈ 0,06 m/s… což je pro hru málo — v praxi se klip
přehrává rychleji (`AnimationAction.timeScale`) podle skutečné rychlosti. Kočka je malá
(0,6 m), nohy jsou krátké, víc rozsahu tam není.

## Co funguje

* Všech 10 klipů, smyčky sedí na 0,00°, max. skok mezi framy 22°/frame (jen dopad skoku).
* Tlapky: při chůzi/klusu je min. z tlapek trvale 0,002 m (na zemi), nikdy nepropadají
  (validace na deformovaném meshi, ne jen na kostech). Cval má letovou fázi — záměrně.
* Ocas se hýbe plynule (5 kostí + vlna se zpožděním, žádné skoky).
* Tělo se při ohnutí hřbetu (sed, cval, meow) netrhá — kůže je spojitá, jediné viditelné
  „švy" jsou už ve zdrojovém meshi (viz níže).
* GLB: 4,9 MB, 27 kostí, 14 primitiv, 10 animací, Y-up, výška 0,392 m, délka 0,676 m.

## Co nefunguje / je špatně

1. **Detailní tlapky plavou.** `Cat_FPad/FToe/FBean/FClaw` jsou samostatné objekty
   modelované *pod* koncem nohy. Ve zdrojovém modelu je mezi koncem „trubky" nohy a
   polštářky mezera ~3 mm; po navázání na kost se to nemění (jsou rigidní na `*_foot`),
   ale v 3/4 pohledu to vypadá jako „nazuté bačkory". Oprava by znamenala posunout
   geometrii polštářků nahoru a zvětšit konec nohy — to je zásah do modelu, ne do rigu.
2. **Kořen ocasu.** Zdrojový ocas je otevřená trubka zapíchnutá do zadku; při natočení
   ocasu byl vidět průhled. Skript díru zacelí (a `tail_01` má pivot v místě ústí), takže
   je tam kulatý „knob". Není to ideální, ale nic neprosvítá.
3. **Rameno/kyčel mají „ploutev".** Zdrojový mesh má nohy přilepené k trupu bez přechodu;
   při rotaci nohy se ta hrana ohne. Je to vidět i v původním renderu, rig to zhoršuje jen
   málo. Pomohlo by přidat edge loops / udělat přechod v modelu.
4. **Sed**: zadní tlapky jsou složené pod tělem a kouká z nich růžový polštářek. Reálná
   kočka má zadní tlapky vpředu vedle předních. Šlo by doladit úhly v `clip_sit`.
5. **Uši** jsou jen 2 kosti bez follow-through; při rychlém pohybu hlavy (meow) se hýbou
   strnule.
6. Velikost GLB 4,9 MB je hlavně mesh (60 k vertů ze subsurf level 1 + 72 k s detaily).
   Kdyby to bylo moc: `SUBSURF_LEVEL = 0` v `rig_cat.py` (→ ~1,3 MB, ostřejší silueta),
   nebo decimate po subsurfu.

## Jak ladit rig

* **Pozice kostí** — tabulka `BONES` v `rig_cat.py` (`name, head, tail, parent, connect, radius`).
  Po změně vždy zkontrolovat `preview.py -- bones` (rentgen s tyčemi kostí).
* **Poloměry vlivu** — poslední číslo v `BONES`. Větší = měkčí přechody, ale víc „přetahování"
  (např. ocas chytá zadek). Menší = ostřejší přechody, riziko trhlin.
* **Vyhlazení vah** — `WEIGHT_SMOOTH_ITERS` (8). Víc = měkčí, ale rozplizlejší.
* **Klipy** — funkce `clip_*(t) -> (pose, ik)`; `pose` je slovník `{kost: (rx, ry, rz)}`
  ve stupních kolem os světa, `ik` je `{upper_kost: (x, y, z) kotníku}`. Pomocné funkce:
  `wave`, `pulse`, `smoothstep`, `lerp`, `blend_pose`, `tail_wave`, `leg_pose`, `gait_cycle`.
* **Rychlá kontrola pózy** — `preview.py -- strips` (pás framů z boku) nebo
  `check_weights.py -- <klip> <frame>` (vypíše váhy a bboxy po deformaci).
* **Kontakt tlapek** — po každé změně gaitů pustit `validate_blend.py`; hlídá
  `min z` tlapek a počet tlapek v kontaktu.

## Assety

Všechno je odvozené z `cat_model.blend` (vlastní model, viz `docs/ASSETS.md` — doplnit
záznam o rigu). Žádné cizí modely, textury ani kód. Subsurf, vertex colors i animace
jsou generované skriptem, v repu jsou jen výsledky (`cat.blend`, `cat.glb`).
