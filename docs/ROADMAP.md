# ROADMAP

Legenda: `[x]` hotovo, `[~]` rozpracované, `[ ]` čeká.

## M0 — Repo, pravidla, paměť
- [x] git init, .gitignore, README
- [x] AGENTS.md + .cursor/rules
- [x] docs/SPEC, PROJECT, ROADMAP, DECISIONS, JOURNAL, ASSETS
- [x] první commit

## M1 — Skelet a rig
- [x] Vite + TS + Three + Rapier, běžící smyčka, canvas
- [x] greybox aréna (jedna plocha + pár beden)
- [x] rig kočky v Blenderu (armatura + skin + idle/walk/trot/run/skok)
- [x] export `cat.glb` a načtení ve hře
- **Hotovo, když:** kočka stojí v aréně, animace běží, build projde.

## M2 — Feel pohybu (jádro kvality)
- [x] controller: akcelerace, otáčení, turn-in-place
- [x] skok s coyote time a bufferem, variabilní výška
- [x] ledge grab / auto-climb
- [x] kamera: spring-arm, kolize, auto-recenter
- [x] gamepad + dotyk
- **Hotovo, když:** dá se 10 minut běhat po greyboxu a je to příjemné.

## M3 — Animace a juice
- [x] blend strom (idle→walk→trot→run, air, land) — plynulé váhy + společná fáze
- [x] footstep eventy a zvuky kroků
- [x] landing squash, dust particles, camera shake
- [x] kočka 2.0: anatomie, tabby vertex colors, tlapky a uši
- [~] procedurální ocas, uši, mrkání — ocas a uši ano, mrkání chybí
- **Hotovo, když:** pohyb vypadá jako z traileru.

## M4 — Level a atmosféra
- [x] modulární kit (cesta, parcela, násep, plot, plevel) — presety v `src/game/level.ts`
- [x] deklarativní level `city-edge.json` (venkovní okraj města)
- [x] soumrak, otevřené nebe, mlha, záře města, stíny
- [x] louže na asfaltu a hlíně (`puddle`)
- [ ] post-processing (bloom, SAO, SMAA)
- **Hotovo, když:** level má atmosféru a drží 60 fps.

## M5 — Mechaniky a hratelnost
- [x] mňau (reakce NPC), škrábání (plachta), tlačení beden (dynamické)
- [x] interakce a kontextová nápověda (E, dotykové tlačítko Použít)
- [x] NPC robot s dialogem
- [x] checkpointy a save
- [x] menu, nastavení, titulky — pauza, hlasitost, citlivost, kvalita, ovládání
- **Hotovo, když:** level jde dohrát od začátku do konce.

## M6 — Polish a QA
- [x] optimalizace podle budgetu — sloučené statické meshe (194 → 55 draw callů), bundle 1,91 MB gzip
- [x] mobil a dotyk
- [x] finální zvuk a mix — klipy ElevenLabs (kroky, dopad, mňau, drápky, bedna, klik, ambient); hlasitost doladit poslechem
- [x] QA checklist ze SPEC — `docs/QA.md` (automatizované položky zelené, ruční kontroly vyznačené)
- [x] deploy (GitHub Pages přes Actions)
