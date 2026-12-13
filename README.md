# Strays

Webová 3D hra o zatoulané kočce. Venkovní okraj města za soumraku, třetí osoba, jeden ucelený level.

**Hrát:** https://jakubkroca23.github.io/Strays/
**Stav:** hratelná verze (M6 — polish, QA a deploy)
**Stack:** Vite + TypeScript + Three.js + Rapier
**Jazyk hry:** čeština
**Ovládání:** WASD pohyb · myš kamera · Space skok · Shift běh · E interakce · Q mňau · Esc pauza
**Kočka:** výchozí realistická BlenderKit Ginger Cat (retarget animací), `?cat=vuena` a `?cat=procedural` jsou alternativy

## Rychlý start

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck  # TS bez chyb
npm run build      # produkční build do dist/
```

## Dokumentace

| Soubor | Co obsahuje |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | Co hra je, mechaniky, level, acceptance criteria |
| [docs/PROJECT.md](docs/PROJECT.md) | Stack, struktura, příkazy, pipeline |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Milníky a stav |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Rozhodnutí a proč |
| [docs/JOURNAL.md](docs/JOURNAL.md) | Průběh práce, co bolí |
| [docs/ASSETS.md](docs/ASSETS.md) | Assety, autoři, licence |

Pravidla pro agenty a přispěvatele: [AGENTS.md](AGENTS.md).
