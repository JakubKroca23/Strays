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
- [ ] controller: akcelerace, otáčení, turn-in-place
- [ ] skok s coyote time a bufferem, variabilní výška
- [ ] ledge grab / auto-climb
- [ ] kamera: spring-arm, kolize, auto-recenter
- [ ] gamepad + dotyk
- **Hotovo, když:** dá se 10 minut běhat po greyboxu a je to příjemné.

## M3 — Animace a juice
- [ ] blend strom (idle→walk→trot→run, air, land)
- [ ] footstep eventy a zvuky kroků
- [ ] landing squash, dust particles, camera shake
- [ ] procedurální ocas, uši, mrkání
- **Hotovo, když:** pohyb vypadá jako z traileru.

## M4 — Level a atmosféra
- [ ] modulární kit (ulička, stánek, střecha)
- [ ] deklarativní level `night-market.json`
- [ ] neon, mlha, louže, stíny
- [ ] post-processing ladění
- **Hotovo, když:** level má atmosféru a drží 60 fps.

## M5 — Mechaniky a hratelnost
- [ ] meow, škrábání, tlačení beden
- [ ] interakce a kontextová nápověda
- [ ] NPC robot s dialogem
- [ ] checkpointy a save
- [ ] menu, nastavení, titulky
- **Hotovo, když:** level jde dohrát od začátku do konce.

## M6 — Polish a QA
- [ ] optimalizace podle budgetu
- [ ] mobil a dotyk
- [ ] finální zvuk a mix
- [ ] QA checklist ze SPEC
- [ ] deploy (static hosting)
