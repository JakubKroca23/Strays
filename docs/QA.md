# QA — kontrolní seznam

Stav k 2026-12-13. Automatizované položky běží přes Playwright + headless Chromium (SwiftShader), skript je mimo repo (`/tmp/opencode/verify/qa3.cjs`); čísla jsou z posledního běhu.

Legenda: ✅ ověřeno, 🟡 ověřeno částečně / čeká na ruční kontrolu, ⏳ neověřeno.

## Acceptance criteria ze SPEC

| # | Kritérium | Stav | Důkaz |
|---|---|---|---|
| 1 | Level jde dohrát od začátku do konce za 5–10 minut | 🟡 | Cíl i win obrazovka fungují (teleport na střechu → „Domov“, čas se uloží). Celkovou délku je potřeba změřit ručním průchodem. |
| 2 | Kočka se nikdy nepropadne světem ani nezasekne ve zdi | 🟡 | Kinematický controller + testy kolize se zdí, pád pod y = −2 respawnuje na checkpoint. Ruční průchod všech tří zón zbývá. |
| 3 | Kamera nikdy neprojde zdí a necuká | 🟡 | Spring-arm s BVH raycastem proti levelu (`MATERIALS` statické meshe), damping 12–40. Ruční kontrola v rozích uličky. |
| 4 | Všech 60 fps na referenčním stroji, 0 chyb v konzoli | 🟡 | 43–49 draw callů, ~52 700 trojúhelníků, 0 chyb v konzoli (headless). FPS na reálné GPU se měří ručně; SwiftShader 2–5 fps není relevantní. |
| 5 | Ovládání funguje na klávesnici i gamepadu | 🟡 | Klávesnice (WASD, skok, běh, E, Q, Esc) ověřena automatizovaně; gamepad kód cesty existuje, fyzický test zbývá. |
| 6 | Texty jsou v češtině a jdou změnit bez zásahu do kódu | ✅ | Vše v `src/ui/i18n/cs.ts`, `data-i18n` v `index.html`, ověřeno v DOM. |
| 7 | Save/checkpoint přežije reload stránky | ✅ | Po reloadu kočka startuje na checkpointu (0; −1,5) a cíl odpovídá „trh“. Roztržená plachta se také neobnoví (`tarpTorn`). |

## Mechaniky a UI

| Oblast | Stav | Poznámka |
|---|---|---|
| Plachta: 3× škrábnutí, collider zmizí, animace pádu | ✅ | Ověřeno v prohlížeči i testem interakcí. |
| Robot: dialog, reakce na mňau | ✅ | Mňau → hláška, E → repliky, dialog sám mizí. |
| Tlačení dynamických beden | ✅ | Bedna se posunula o 0,77 m. |
| Kontextový prompt a dotykové tlačítko Použít | ✅ | Prompt se objeví v dosahu, tlačítko předává `E`. |
| Pauza (Esc / tlačítko), pokračování | ✅ | Overlay se zobrazí, hra stojí, Pokračovat vrací do hry. |
| Nastavení: hlasitost, citlivost, kvalita | ✅ | Uloží se do `strays.settings.v1`, citlivost se aplikuje hned, kvalita po restartu. |
| Post-processing (bloom, SMAA) na `high` | ✅ | `post.active` true, screenshot s bloomem na neonu. |
| Louže a mokrá dlažba | ✅ | 10 louží sloučených do jednoho meshe. |
| Ambientní zvuk | 🟡 | Smyčka `ambient-dusk.mp3` (město na kraji za soumraku). Poslech v prohlížeči pořád ručně. |

## Výkon

| Metrika | Naměřeno | Limit SPEC |
|---|---|---|
| Draw calls (low) | 43–49 | < 150 |
| Trojúhelníky | ~52 700 | < 300 000 |
| Bundle JS (gzip) | 1,91 MB | první načtení < 8 MB |
| Model kočky (výchozí) | 5,8 MB (12 815 vertů, 24 736 tris, 32 kostí) | — |
| Model kočky (Vuena) | 0,75 MB (4 226 vertů, 19 kostí) | — |
| Model kočky (procedurální) | 0,61 MB (5 658 vertů, 27 kostí) | — |
| Statické meshe | sloučené po materiálech (194 → ~55 callů) | — |

## Deploy

| Co | Stav |
|---|---|
| URL | https://jakubkroca23.github.io/Strays/ |
| Workflow | `.github/workflows/deploy.yml` (GitHub Actions, Node 22, `npm ci && npm run build`) |
| Produkční build | ✅ hra se spustí, level i model se načtou, 0 chyb v konzoli (Playwright proti živé URL) |
| Poznámka | `public/levels/` — Vite kopíruje do `dist` jen `public/`, kořenové `levels/` v produkci chybělo (404) |

## Co zbývá ručně

- Projít level od začátku do konce na klávesnici i gamepadu a změřit čas (cíl 5–10 min).
- Zkontrolovat fps na referenčním GPU (1080p, `?debug=1`).
- Poslechnout mix (kroky vs. mňau vs. dialog vs. ambient) a doladit hlasitosti.
- Otestovat dotykové ovládání na skutečném telefonu (joystick, Použít, pauza).
