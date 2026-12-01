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

### Session 1 — pokračování (kód)

**Hotovo**
- Vite 8 + TS 7 + Three 0.187 + Rapier 0.21, `npm run dev/build/typecheck/test` fungují.
- `CatController` s Rapier kinematic character controllerem: akcelerace, turn-in-place, coyote time, jump buffer, variabilní výška skoku, autostep 0,35 m, snap-to-ground, detekce dopadu.
- `CameraRig`: spring-arm, BVH kolize proti levelu, shake, FOV podle rychlosti.
- `GreyboxWorld`: schody, plošiny, bedny, zídky, neon, mlha, RoomEnvironment.
- `CatAnimator`: blend podle rychlosti, synchronizace tempa, one-shot animace.
- HUD, titulní obrazovka, debug overlay (`?debug=1`), save hook (zatím nepoužitý).
- Testy: 17 (matematika + controller včetně kolize se zdí a coyote time).
- Ověřeno v prohlížeči: běh 7 m/s, skok do 1,12 m, dopad zpět, 0 chyb v konzoli.

**Zjištění**
- Three r187 už nezná `PCFSoftShadowMap`, použít `PCFShadowMap`.
- Rapier compat inlinuje WASM → 1,85 MB gzip. Optimalizace (vlastní wasm soubor) v M6.

**Další krok**
- Naintegrovat rigovanou kočku z Blenderu (`public/models/cat.glb`), ověřit orientaci modelu a názvy klipů.
- Naladit feel: kamera, zrychlení, výška skoku.
