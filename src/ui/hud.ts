/** Minimální HUD: cíl, kontextová nápověda, titulní obrazovka a konec hry. */

export class Hud {
  private readonly title: HTMLElement
  private readonly win: HTMLElement
  private readonly winTime: HTMLElement
  private readonly hud: HTMLElement
  private readonly objective: HTMLElement
  private readonly prompt: HTMLElement
  private readonly dialog: HTMLElement
  private readonly hint: HTMLElement
  private readonly playButton: HTMLButtonElement
  private readonly againButton: HTMLButtonElement
  private dialogTimer = 0

  constructor(onPlay: () => void, onRestart: () => void, onPause: () => void) {
    this.title = requireEl('title-screen')
    this.win = requireEl('win')
    this.winTime = requireEl('win-time')
    this.hud = requireEl('hud')
    this.objective = requireEl('objective')
    this.prompt = requireEl('prompt')
    this.dialog = requireEl('dialog')
    this.hint = requireEl('hint')
    this.playButton = requireEl('play') as HTMLButtonElement
    this.againButton = requireEl('again') as HTMLButtonElement

    this.playButton.addEventListener('click', onPlay)
    this.againButton.addEventListener('click', onRestart)
    requireEl('pause-btn').addEventListener('click', onPause)
  }

  hideTitle(): void {
    this.title.classList.add('hidden')
    this.hud.hidden = false
  }

  /** Titulka je nahoře (ještě se nehrálo, nebo se vrátila). */
  isTitleOpen(): boolean {
    return !this.title.classList.contains('hidden')
  }

  setHudVisible(visible: boolean): void {
    this.hud.hidden = !visible
  }

  showTitle(): void {
    this.title.classList.remove('hidden')
    this.hud.hidden = true
    this.win.hidden = true
    this.hideDialog()
  }

  showWin(time: string): void {
    this.winTime.textContent = time
    this.win.hidden = false
    this.win.classList.add('visible')
    this.hud.hidden = true
    this.hideDialog()
  }

  hideWin(): void {
    this.win.hidden = true
    this.win.classList.remove('visible')
  }

  setObjective(text: string): void {
    if (this.objective.textContent !== text) this.objective.textContent = text
  }

  setPrompt(text: string | null): void {
    if (text === null) {
      if (!this.prompt.hidden) this.prompt.hidden = true
      return
    }
    if (this.prompt.textContent !== text) this.prompt.textContent = text
    if (this.prompt.hidden) this.prompt.hidden = false
  }

  /** Dialog NPC — sám zmizí po `seconds`. */
  showDialog(text: string, seconds = 3.8): void {
    this.dialog.textContent = text
    this.dialog.hidden = false
    this.dialogTimer = seconds
  }

  hideDialog(): void {
    this.dialog.hidden = true
    this.dialogTimer = 0
  }

  /** Odpočet dialogu; volá se každý snímek. */
  tick(dt: number): void {
    if (this.dialogTimer <= 0) return
    this.dialogTimer -= dt
    if (this.dialogTimer <= 0) this.dialog.hidden = true
  }

  setHint(text: string): void {
    this.hint.textContent = text
  }
}

function requireEl(id: string): HTMLElement {
  const el = document.getElementById(id)
  if (!el) throw new Error(`Chybí DOM element #${id}`)
  return el
}
