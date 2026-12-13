import type { QualitySetting, Settings } from '../core/settings'

export interface MenuHandlers {
  onResume(): void
  onRestart(): void
  onVolume(value: number): void
  onSensitivity(value: number): void
  onQuality(value: QualitySetting): void
  /** Klik tlačítka v menu (ne tahání slideru). */
  onClick?(): void
}

/**
 * Pauza, nastavení a ovládání. Overlay je čisté DOM — herní smyčka běží dál,
 * ale `playing` je false, takže se nic nehýbe.
 */
export class PauseMenu {
  private readonly root: HTMLElement
  private readonly settingsPanel: HTMLElement
  private readonly controlsPanel: HTMLElement
  private readonly settingsButton: HTMLButtonElement
  private readonly controlsButton: HTMLButtonElement
  private readonly volume: HTMLInputElement
  private readonly sensitivity: HTMLInputElement
  private readonly quality: HTMLSelectElement

  constructor(
    settings: Settings,
    private readonly handlers: MenuHandlers,
  ) {
    this.root = requireEl('pause')
    this.settingsPanel = requireEl('settings-panel')
    this.controlsPanel = requireEl('controls-panel')
    this.settingsButton = requireEl('settings-toggle') as HTMLButtonElement
    this.controlsButton = requireEl('controls-toggle') as HTMLButtonElement
    this.volume = requireEl('volume') as HTMLInputElement
    this.sensitivity = requireEl('sensitivity') as HTMLInputElement
    this.quality = requireEl('quality') as HTMLSelectElement

    this.apply(settings)

    requireEl('resume').addEventListener('click', () => {
      this.handlers.onClick?.()
      this.handlers.onResume()
    })
    requireEl('restart').addEventListener('click', () => {
      this.handlers.onClick?.()
      this.handlers.onRestart()
    })
    this.settingsButton.addEventListener('click', () => {
      this.handlers.onClick?.()
      this.togglePanel(this.settingsPanel)
    })
    this.controlsButton.addEventListener('click', () => {
      this.handlers.onClick?.()
      this.togglePanel(this.controlsPanel)
    })
    this.volume.addEventListener('input', () => {
      this.handlers.onVolume(Number(this.volume.value) / 100)
    })
    this.sensitivity.addEventListener('input', () => {
      this.handlers.onSensitivity(Number(this.sensitivity.value) / 100)
    })
    this.quality.addEventListener('change', () => {
      const value = this.quality.value
      if (value === 'low' || value === 'high' || value === 'auto') this.handlers.onQuality(value)
    })
  }

  get visible(): boolean {
    return !this.root.hidden
  }

  show(): void {
    this.settingsPanel.hidden = true
    this.controlsPanel.hidden = true
    this.settingsButton.setAttribute('aria-expanded', 'false')
    this.controlsButton.setAttribute('aria-expanded', 'false')
    this.root.hidden = false
    this.root.classList.add('visible')
  }

  hide(): void {
    this.root.hidden = true
    this.root.classList.remove('visible')
  }

  apply(settings: Settings): void {
    this.volume.value = String(Math.round(settings.volume * 100))
    this.sensitivity.value = String(Math.round(settings.sensitivity * 100))
    this.quality.value = settings.quality
  }

  private togglePanel(panel: HTMLElement): void {
    const opening = panel.hidden
    this.settingsPanel.hidden = true
    this.controlsPanel.hidden = true
    this.settingsButton.setAttribute('aria-expanded', 'false')
    this.controlsButton.setAttribute('aria-expanded', 'false')
    if (!opening) return
    panel.hidden = false
    const button = panel === this.settingsPanel ? this.settingsButton : this.controlsButton
    button.setAttribute('aria-expanded', 'true')
  }
}

function requireEl(id: string): HTMLElement {
  const el = document.getElementById(id)
  if (!el) throw new Error(`Chybí DOM element #${id}`)
  return el
}
