/** Minimální HUD: cíl, kontextová nápověda, titulní obrazovka a konec hry. */

export class Hud {
  private readonly title: HTMLElement
  private readonly win: HTMLElement
  private readonly winTime: HTMLElement
  private readonly hud: HTMLElement
  private readonly objective: HTMLElement
  private readonly prompt: HTMLElement
  private readonly hint: HTMLElement
  private readonly playButton: HTMLButtonElement
  private readonly againButton: HTMLButtonElement

  constructor(onPlay: () => void, onRestart: () => void) {
    this.title = requireEl('title-screen')
    this.win = requireEl('win')
    this.winTime = requireEl('win-time')
    this.hud = requireEl('hud')
    this.objective = requireEl('objective')
    this.prompt = requireEl('prompt')
    this.hint = requireEl('hint')
    this.playButton = requireEl('play') as HTMLButtonElement
    this.againButton = requireEl('again') as HTMLButtonElement

    this.playButton.addEventListener('click', onPlay)
    this.againButton.addEventListener('click', onRestart)
  }

  hideTitle(): void {
    this.title.classList.add('hidden')
    this.hud.hidden = false
  }

  showTitle(): void {
    this.title.classList.remove('hidden')
    this.hud.hidden = true
    this.win.hidden = true
  }

  showWin(time: string): void {
    this.winTime.textContent = time
    this.win.hidden = false
    this.win.classList.add('visible')
    this.hud.hidden = true
  }

  hideWin(): void {
    this.win.hidden = true
    this.win.classList.remove('visible')
  }

  setObjective(text: string): void {
    if (this.objective.textContent !== text) this.objective.textContent = text
  }

  setPrompt(text: string | null): void {
    if (text) {
      this.prompt.textContent = text
      this.prompt.hidden = false
    } else {
      this.prompt.hidden = true
    }
  }

  setHint(text: string): void {
    this.hint.textContent = text
  }

  setPlayLabel(text: string): void {
    this.playButton.textContent = text
  }
}

function requireEl(id: string): HTMLElement {
  const el = document.getElementById(id)
  if (!el) throw new Error(`Chybí DOM element #${id}`)
  return el
}
