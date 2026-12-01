/** Minimální HUD: cíl, kontextová nápověda, titulní obrazovka. */

export class Hud {
  private readonly title: HTMLElement
  private readonly hud: HTMLElement
  private readonly objective: HTMLElement
  private readonly prompt: HTMLElement
  private readonly hint: HTMLElement
  private readonly playButton: HTMLButtonElement

  constructor(onPlay: () => void) {
    this.title = requireEl('title-screen')
    this.hud = requireEl('hud')
    this.objective = requireEl('objective')
    this.prompt = requireEl('prompt')
    this.hint = requireEl('hint')
    this.playButton = requireEl('play') as HTMLButtonElement

    this.playButton.addEventListener('click', onPlay)
  }

  hideTitle(): void {
    this.title.classList.add('hidden')
    this.hud.hidden = false
  }

  showTitle(): void {
    this.title.classList.remove('hidden')
    this.hud.hidden = true
  }

  setObjective(text: string): void {
    this.objective.textContent = text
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
