/**
 * Interakční systém: registr objektů, výběr nejbližšího cíle a reakce na
 * mňau. Záměrně neobsahuje Three.js ani Rapier — jde o čistou logiku,
 * která se dá testovat bez WebGL a nesmí alokovat ve smyčce.
 */

export interface Interactable {
  readonly id: string
  /** střed interakční zóny ve světě */
  x: number
  y: number
  z: number
  /** vodorovný dosah interakce (m) */
  radius: number
  /** svislá tolerance (m) — kočka na střeše nemá mluvit s robotem na trhu */
  height: number
  /** text nápovědy v HUD */
  prompt: string
  /** vypnutý objekt se nenabízí (např. už roztržená plachta) */
  enabled: boolean
  /** dosah, do kterého objekt slyší mňau; 0 = neslyší */
  hearing: number
  interact(): void
  onMeow?(): void
}

/** Nejbližší povolený cíl v dosahu. Čistá funkce, žádné alokace. */
export function chooseTarget(
  items: readonly Interactable[],
  x: number,
  y: number,
  z: number,
): Interactable | null {
  let best: Interactable | null = null
  let bestDist = Infinity
  for (const item of items) {
    if (!item.enabled) continue
    if (Math.abs(y - item.y) > item.height) continue
    const dx = x - item.x
    const dz = z - item.z
    const dist = dx * dx + dz * dz
    if (dist > item.radius * item.radius || dist >= bestDist) continue
    best = item
    bestDist = dist
  }
  return best
}

export class InteractSystem {
  private readonly items: Interactable[] = []
  /** aktuální cíl, nebo null */
  current: Interactable | null = null

  add(item: Interactable): void {
    this.items.push(item)
  }

  /** Volá se po každém fyzikálním kroku s pozicí kočky. */
  update(x: number, y: number, z: number): void {
    this.current = chooseTarget(this.items, x, y, z)
  }

  get prompt(): string | null {
    const target = this.current
    return target && target.enabled ? target.prompt : null
  }

  /** Provede interakci s aktuálním cílem; false = nic v dosahu. */
  tryInteract(): boolean {
    const target = this.current
    if (!target || !target.enabled) return false
    target.interact()
    return true
  }

  /** Mňau se rozšíří k objektům, které ho slyší. Vrací počet posluchačů. */
  meow(x: number, y: number, z: number): number {
    let heard = 0
    for (const item of this.items) {
      if (!item.enabled || item.hearing <= 0 || !item.onMeow) continue
      const dx = x - item.x
      const dy = y - item.y
      const dz = z - item.z
      if (dx * dx + dy * dy + dz * dz > item.hearing * item.hearing) continue
      item.onMeow()
      heard++
    }
    return heard
  }
}
