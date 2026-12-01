# DECISIONS — paměť rozhodnutí

Formát: ADR (rozhodnutí, kontext, důsledky). Nejnovější nahoře.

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
