/**
 * Všechny texty hry. Komponenty nikdy neobsahují natvrdo zapsaný text —
 * používají klíče přes `t()`. Překlad do dalšího jazyka znamená přidat
 * soubor se stejnými klíči a vybrat ho na jednom místě.
 */

export const cs = {
  'common.play': 'Hrát',
  'common.playAgain': 'Hrát znovu',

  'title.sub': 'noční město, jedna kočka',
  'title.hint': 'WASD pohyb · myš kamera · Space skok · Shift běh · E interakce · Q mňau',

  'hint.keyboard': 'WASD pohyb · myš kamera · Space skok · Shift běh · E interakce · Q mňau',
  'hint.touch': 'páčka vlevo · táhni kamerou',

  'pause.title': 'Pauza',
  'pause.resume': 'Pokračovat',
  'pause.settings': 'Nastavení',
  'pause.controls': 'Ovládání',
  'pause.restart': 'Začít znovu',
  'pause.pauseButton': 'Pauza',
  'settings.volume': 'Hlasitost',
  'settings.sensitivity': 'Citlivost kamery',
  'settings.quality': 'Kvalita',
  'settings.quality.auto': 'Automaticky',
  'settings.quality.low': 'Nízká',
  'settings.quality.high': 'Vysoká',
  'settings.note': 'Kvalita se projeví po restartu hry.',
  'controls.keyboard':
    'WASD / šipky pohyb · myš kamera · Space skok · Shift běh · Ctrl chůze · E interakce · Q mňau · Esc pauza',
  'controls.gamepad':
    'Levá páčka pohyb · pravá páčka kamera · A skok · RT běh · X interakce · B mňau · Start pauza',
  'controls.touch':
    'Páčka vlevo dole pohyb · táhnutí jinde kamera · šipka skok (držet) · blesk běh (přepínač) · rámeček použít · vlny mňau',

  'win.title': 'Domov',
  'win.time': 'Cesta domů trvala {time}',

  'objective.none': 'Proškrábej se z uličky',
  'objective.alley': 'Přejdi trh a najdi schody na střechu',
  'objective.market': 'Vylez po schodech nahoru',
  'objective.stairs': 'Skoč na poslední střechu',

  'prompt.tarp': 'E — rozškrábat plachtu',
  'prompt.tarp.touch': 'rozškrábat plachtu',
  'prompt.vendor': 'E — promluvit',
  'prompt.vendor.touch': 'promluvit',

  'dialog.vendor.0': 'Mňau? Tak ty jsi ta kočka z uličky.',
  'dialog.vendor.1': 'Tvůj člověk šel nahoru. Za stánkem jsou schody, pak po střechách na východ.',
  'dialog.vendor.2': 'Mezery mezi střechami přeskoč. A když budeš mít strach, mňoukni — já tě uslyším.',
  'dialog.vendor.hear': 'Slyším tě! Nahoru, po schodech za stánkem.',

  'touch.jump': 'Skok',
  'touch.sprint': 'Běh',
  'touch.interact': 'Použít',
  'touch.meow': 'Mňau',
} as const satisfies Record<string, string>

export type TextKey = keyof typeof cs

export function isTextKey(key: string): key is TextKey {
  return Object.hasOwn(cs, key)
}

/** Přeloží klíč, volitelně dosadí `{name}` proměnné. */
export function t(key: TextKey, vars?: Readonly<Record<string, string>>): string {
  const text = cs[key]
  if (!vars) return text
  let out: string = text
  for (const name of Object.keys(vars)) {
    const value = vars[name]
    if (value !== undefined) out = out.replaceAll(`{${name}}`, value)
  }
  return out
}

/** Vyplní statické texty v index.html podle atributu `data-i18n`. */
export function applyStaticText(root: ParentNode = document): void {
  const nodes = root.querySelectorAll<HTMLElement>('[data-i18n]')
  for (const el of nodes) {
    const key = el.dataset.i18n
    if (key !== undefined && isTextKey(key)) el.textContent = t(key)
  }
}
