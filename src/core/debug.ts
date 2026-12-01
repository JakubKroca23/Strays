import type * as THREE from 'three'

/** Dev overlay: fps, draw calls, trojúhelníky, stav kočky. Zapíná se `?debug=1`. */
export class DebugOverlay {
  private readonly el: HTMLPreElement
  private frames = 0
  private acc = 0
  private fps = 0
  private lines: string[] = []

  constructor() {
    this.el = document.createElement('pre')
    this.el.style.cssText = [
      'position:fixed',
      'top:8px',
      'left:8px',
      'margin:0',
      'padding:6px 8px',
      'font:11px/1.45 ui-monospace,monospace',
      'color:#9ff',
      'background:rgba(0,0,0,.55)',
      'border:1px solid rgba(80,255,220,.18)',
      'border-radius:3px',
      'pointer-events:none',
      'white-space:pre',
      'z-index:99',
    ].join(';')
    document.body.appendChild(this.el)
  }

  update(dt: number, renderer: THREE.WebGLRenderer, info: string[]): void {
    this.frames++
    this.acc += dt
    if (this.acc >= 0.5) {
      this.fps = this.frames / this.acc
      this.frames = 0
      this.acc = 0
      const r = renderer.info.render
      this.lines = [
        `fps ${this.fps.toFixed(0)}  draw ${r.calls}  tri ${(r.triangles / 1000).toFixed(1)}k`,
        ...info,
      ]
      this.el.textContent = this.lines.join('\n')
    }
  }
}
