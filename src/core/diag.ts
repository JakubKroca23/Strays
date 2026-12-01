/**
 * Diagnostika pro mobil: `?diag=1` vypíše stav hry přímo na obrazovku.
 * Slouží k ladění na zařízeních, kde není přístupná konzole.
 */

export interface DiagState {
  [key: string]: string | number | boolean
}

export class Diag {
  private readonly el: HTMLPreElement
  private readonly getState: () => DiagState
  private timer = 0

  constructor(getState: () => DiagState) {
    this.getState = getState
    this.el = document.createElement('pre')
    this.el.style.cssText = [
      'position:fixed',
      'left:6px',
      'top:6px',
      'right:6px',
      'margin:0',
      'padding:8px',
      'font:11px/1.4 ui-monospace,monospace',
      'color:#9ff',
      'background:rgba(0,0,0,.72)',
      'border:1px solid rgba(80,255,220,.25)',
      'border-radius:4px',
      'white-space:pre-wrap',
      'word-break:break-word',
      'z-index:9999',
      'pointer-events:none',
      'max-height:60vh',
      'overflow:hidden',
    ].join(';')
    document.body.appendChild(this.el)
    this.timer = window.setInterval(() => this.render(), 250)
  }

  private render(): void {
    const state = this.getState()
    this.el.textContent = Object.entries(state)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n')
  }

  dispose(): void {
    clearInterval(this.timer)
    this.el.remove()
  }
}

/** Chytí chyby, které by jinak skončily jen v konzoli. */
export function installErrorOverlay(): void {
  const show = (text: string): void => {
    let el = document.getElementById('fatal-error')
    if (!el) {
      el = document.createElement('pre')
      el.id = 'fatal-error'
      el.style.cssText = [
        'position:fixed',
        'left:6px',
        'right:6px',
        'bottom:6px',
        'margin:0',
        'padding:8px',
        'font:11px/1.4 ui-monospace,monospace',
        'color:#ffb3b3',
        'background:rgba(40,0,0,.85)',
        'border:1px solid rgba(255,80,80,.5)',
        'border-radius:4px',
        'white-space:pre-wrap',
        'word-break:break-word',
        'z-index:9999',
        'max-height:40vh',
        'overflow:auto',
      ].join(';')
      document.body.appendChild(el)
    }
    el.textContent = `CHYBA\n${text}`
  }

  window.addEventListener('error', (e) => {
    show(`${e.message}\n${e.filename}:${e.lineno}:${e.colno}`)
  })
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason
    show(r instanceof Error ? `${r.name}: ${r.message}` : String(r))
  })
}
