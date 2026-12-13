# SPEC — Strays

## Pitch

Jsi kočka, která se probudila na okraji města. Tvůj člověk je pryč a ty musíš najít cestu domů po silnici ven z města, přes prázdnou parcelu a násep k domu.

Krátká, hutná 3D adventura na jeden večer. Vše v prohlížeči, bez instalace.

## Pilíře

1. **Feel pohybu.** Kočka musí být radost ovládat: rychlá, mrštná, čitelná. Tohle je nejdůležitější věc celé hry.
2. **Atmosféra.** Soumrak, otevřené nebe, plevel, vzdálená záře města. Malý prostor, ale čitelný.
3. **Malý svět, žádná vata.** Jeden level, žádné fetch questy, žádné HUD balastu.

## Level: Okraj města

Jeden souvislý venkovní prostor, tři zóny za sebou. Žádná uzavřená ulička.

| Zóna | Co učí | Obsah |
|---|---|---|
| **Cesta** | chůze, běh, skok, kamera, první interakce | silnice ven z města, nízká překážka, plachta přes závoru, první checkpoint |
| **Parcela** | interakce, NPC, tlačení | prázdný pozemek, plevel, stánek, robot, bedny v průchodu |
| **Násep** | skoky přes mezery, finále | schody, nízké střechy kůlen, dům se světlem v okně |

Cíl: dojít po cestě z města k domu a najít člověka. V dálce je záře města, hrací plocha je její okraj.

## Mechaniky

### Pohyb
| Parametr | Hodnota |
|---|---|
| chůze | 1,2 m/s |
| klus (trot) | 2,8 m/s |
| běh | 5,5 m/s |
| sprint | 7,0 m/s |
| akcelerace | 12 m/s² |
| brzdění | 18 m/s² |
| rychlost otáčení | 12 rad/s (klesá s rychlostí) |
| výška skoku | 0,9 m |
| délka skoku v běhu | ~2,2 m |
| coyote time | 0,12 s |
| jump buffer | 0,15 s |
| ledge grab | do 0,6 m nad hlavou |
| gravitace | 22 m/s² (herní, ne reálná) |

### Akce
- **Meow** — krátký zvuk, přitáhne pozornost NPC, spustí reakci prostředí.
- **Škrábání** — zanechá stopy, přeřízne plachtu/lano.
- **Tlačení** — bedny a popelnice, odemyká cestu.
- **Interakce** — kontextová, jedna klávesa.
- **Plížení** — volitelné, snižuje hluk.

### Ovládání
| Akce | Klávesnice | Gamepad |
|---|---|---|
| pohyb | WASD / šipky | levá páčka |
| kamera | myš | pravá páčka |
| skok | Space | A |
| běh | Shift | RT |
| interakce | E | X |
| meow | Q | B |
| pauza | Esc | Start |

Dotykové ovládání: virtuální páčka + tlačítka, aktivní při `pointer: coarse`.

## Vizuál

Venkovní soumrak. Modré nebe, teplý obzor, záře města v dálce, asfalt, hlína, plevel, řídké domy s obyčejnými okny a sodíkové lucerny. Realističtější než neonová ulička, pořád nízkopolygonové siluety v rozpočtu níže. Bez ray tracingu.

## Zvuk

Kroky podle povrchu (asfalt, hlína, plech, dřevo), meow, dopad, okolí (vítr, vzdálené město). Vše CC0 nebo vlastní.

## UI

Minimalistické. Titulní obrazovka: jen logo Strays nahoře a tlačítko Hrát; kočka stojí čelem ke kameře. Ve hře míří k −Z. Během hry: aktuální cíl a kontextová nápověda interakce. Pauza: pokračovat, nastavení (hlasitost, kvalita, citlivost), ovládání, začít znovu.

## Jazyk

Čeština. Všechny texty v `src/ui/i18n/cs.ts` jako klíče, připraveno na `en.ts`.

## Výkon a limity

- 60 fps @ 1920×1080 (střední GPU), 30 fps na integrované.
- < 150 draw callů, < 300k trojúhelníků ve scéně.
- První načtení < 8 MB (bez audia), celkem < 25 MB.
- Bez načítacích obrazovek mezi zónami (jeden level, streaming není potřeba).

## Mimo rozsah

Multiplayer, otevřený svět, víc levelů, fotorealismus, ray tracing, editor levelů pro hráče, ukládání do cloudu.

## Acceptance criteria (M5 — hratelná verze)

- [ ] Level jde dohrát od začátku do konce za 5–10 minut.
- [ ] Kočka se nikdy nepropadne světem ani nezasekne ve zdi.
- [ ] Kamera nikdy neprojde zdí a necuká.
- [ ] Všech 60 fps na referenčním stroji, 0 chyb v konzoli.
- [ ] Ovládání funguje na klávesnici i gamepadu.
- [ ] Texty jsou v češtině a jdou změnit bez zásahu do kódu.
- [ ] Save/checkpoint přežije reload stránky.
