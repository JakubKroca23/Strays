# AGENTS.md — Strays

Pravidla pro každého agenta i člověka, který v tomhle repu pracuje.

## 1. Zdroj pravdy

- `docs/SPEC.md` je jediný zdroj pravdy o tom, **co** hra je. Před změnou ověř, že s ním změna sedí.
- `docs/PROJECT.md` je zdroj pravdy o tom, **jak** je postavená (stack, struktura, pipeline).
- `docs/DECISIONS.md` je paměť rozhodnutí. `docs/JOURNAL.md` je paměť průběhu.
- Když se rozhodne něco, co nebylo ve specu, zapiš to do `DECISIONS.md` **ve stejném commitu**.
- Na konci každé pracovní session aktualizuj `docs/JOURNAL.md` (co hotovo, co bolí, další krok).

## 2. Tvrdé zákazy (nulová tolerance)

- **Žádné assety z originální hry Stray** (modely, textury, zvuky, hudba, texty, loga). Přebíráme mechaniky, ne obsah. Všechno musí být CC0 / vlastní / mít jasnou licenci v `docs/ASSETS.md`.
- **Žádný kód z cizích repozitářů** bez kompatibilní licence a záznamu v `docs/ASSETS.md`.
- **Žádné `any`** v `src/game/**` a `src/core/**`. `unknown` + narrowing ano.
- **Žádné alokace v herní smyčce:** v `update()` a `fixedUpdate()` se nesmí vytvářet `new Vector3()`, `new Object3D()`, pole ani closures. Vektory jsou předalokované v `scratch`.
- **Žádné `console.log`** v produkční cestě (povoleno jen v `src/core/debug.ts` za `import.meta.env.DEV`).
- **Žádné TODO / placeholder / mock** v kódu aktuálního milníku. Buď hotové, nebo to není v repu.
- **Neměň rig contract** (názvy kostí v `docs/PROJECT.md` § Rig) bez úpravy dokumentace, exporteru i animátoru.
- **Žádné force-push** a žádné změny git configu.

## 3. Konvence kódu

- TypeScript strict, ESM, named exporty. Žádné default exporty kromě tříd, které to vyžadují.
- Jednotky: **metry, sekundy, radiány**. Šířka kočky ≈ 0,25 m, výška ≈ 0,4 m, délka ≈ 0,6 m.
- Souřadný systém ve hře: Y nahoru, kočka míří ve směru **−Z** (Three.js konvence). Blender je Z-up a export to řeší.
- Herní smyčka: fixní krok fyziky 1/60 s, render s interpolací. `deltaTime` se clampuje na 0,1 s.
- Všechno, co jde otestovat bez WebGL (stavové automaty, save, matematika), patří do čistých funkcí a má test ve `tests/`.
- Barvy a konstanty jen z `src/core/config.ts`, nikdy natvrdo v komponentách.

## 4. Ověřovací brána

Než něco označíš za hotové, musí projít **všechno**:

```bash
npm run typecheck   # 0 chyb
npm run build       # 0 chyb, 0 varování
npx vitest run      # zelené
```

U změn, které jdou vidět: spustit `npm run dev`, zkontrolovat konzoli (0 chyb) a ověřit fps cíl 60 na 1080p.

## 5. Commity

- `feat(scope): ...`, `fix(scope): ...`, `docs: ...`, `chore: ...`, `assets: ...`
- Jeden commit = jedna logická změna. Po každé větší změně commit, ne na konci dne.
- Do commitu nikdy nepatří `node_modules`, `dist`, `.env`, ani velké binárky mimo `public/`.

## 6. Assety a pipeline

- Zdrojové Blender soubory patří do `art/blender/`, exporty do `public/models/`.
- Export dělá `tools/blender/export_cat.py` (Blender 5.2, flatpak). Výsledek se commituje.
- Každý nový asset zapis do `docs/ASSETS.md` (autor, licence, URL, kde se používá).
