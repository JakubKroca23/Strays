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

**Další krok**
- Scaffold Vite + TS + Three + Rapier.
- `tools/blender/rig_cat.py`: armatura podle rig contractu, analytický skin, první animace (idle/walk/trot/run).
- Render náhledy pro kontrolu póz.
