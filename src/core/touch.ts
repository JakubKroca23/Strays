/**
 * Dotykové ovládání pro mobily.
 *
 * Levý dolní palec drží plovoucí páčku (klidový kroužek ukazuje, kam ho
 * položit). Zbytek obrazovky táhne kameru. Pravý palec má vějíř ikon:
 * šipka = skok (držet), rámeček = použít, blesk = běh (přepínač), vlny = mňau.
 * Popisky jsou jen v aria-label, ať text nepřekáží palci.
 */

import { TOUCH } from './config'

export function isTouchDevice(): boolean {
  const forced = new URLSearchParams(window.location.search).get('touch')
  if (forced === '1') return true
  if (forced === '0') return false
  return window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
}

export interface TouchLabels {
  jump: string
  sprint: string
  interact: string
  meow: string
}

/** Sdílený výstup páčky — neukládat si referenci, další volání ji přepíše. */
const stickScratch = { x: 0, y: 0 }

/**
 * Osa páčky z pixelového posunu prstu.
 * `x` je strafe doprava, `y` je pohyb dopředu. Mrtvá zóna a ořez na poloměr.
 */
export function stickAxes(
  dx: number,
  dy: number,
  radius: number,
  deadzone: number,
): { x: number; y: number } {
  if (radius <= 0) {
    stickScratch.x = 0
    stickScratch.y = 0
    return stickScratch
  }
  let x = dx
  let y = dy
  const len = Math.hypot(x, y)
  if (len > radius) {
    const scale = radius / len
    x *= scale
    y *= scale
  }
  const nx = x / radius
  const ny = y / radius
  const mag = Math.hypot(nx, ny)
  const span = 1 - deadzone
  if (mag < deadzone || mag === 0 || span <= 0) {
    stickScratch.x = 0
    stickScratch.y = 0
    return stickScratch
  }
  const scaled = (mag - deadzone) / (span * mag)
  stickScratch.x = nx * scaled
  stickScratch.y = -ny * scaled
  return stickScratch
}

const SVG = 'http://www.w3.org/2000/svg'

export class TouchControls {
  forward = 0
  strafe = 0
  jumpHeld = false
  /** Běh je na dotyku přepínač — pravý palec zároveň táhne kameru. */
  sprint = false
  interactHeld = false
  meowHeld = false

  private lookDX = 0
  private lookDY = 0
  private readonly lookOut = { x: 0, y: 0 }

  private moveId: number | null = null
  private moveOriginX = 0
  private moveOriginY = 0
  private lookId: number | null = null
  private lookX = 0
  private lookY = 0

  private readonly root: HTMLDivElement
  private readonly base: HTMLDivElement
  private readonly knob: HTMLDivElement
  private readonly jumpBtn: HTMLButtonElement
  private readonly interactBtn: HTMLButtonElement
  private readonly meowBtn: HTMLButtonElement

  constructor(labels: TouchLabels) {
    const root = document.createElement('div')
    root.className = 'touch'
    root.style.setProperty('--touch-base', `${TOUCH.baseSize}px`)
    root.style.setProperty('--touch-knob', `${TOUCH.knobSize}px`)
    this.root = root

    const look = document.createElement('div')
    look.className = 'touch-look'

    const move = document.createElement('div')
    move.className = 'touch-move'

    const anchor = document.createElement('div')
    anchor.className = 'touch-anchor'
    anchor.setAttribute('aria-hidden', 'true')

    this.base = document.createElement('div')
    this.base.className = 'touch-base'
    this.knob = document.createElement('div')
    this.knob.className = 'touch-knob'
    this.base.appendChild(this.knob)

    const buttons = document.createElement('div')
    buttons.className = 'touch-buttons'
    this.jumpBtn = button(labels.jump, 'jump', iconJump())
    const sprintBtn = button(labels.sprint, 'sprint', iconSprint())
    this.interactBtn = button(labels.interact, 'interact', iconInteract())
    this.meowBtn = button(labels.meow, 'meow', iconMeow())
    buttons.append(this.jumpBtn, this.interactBtn, sprintBtn, this.meowBtn)

    root.append(look, move, anchor, this.base, buttons)
    document.body.appendChild(root)

    root.addEventListener('contextmenu', (e) => e.preventDefault())
    this.bindMove(move)
    this.bindLook(look)
    this.bindHold(this.jumpBtn, (v) => (this.jumpHeld = v))
    this.bindToggle(sprintBtn)
    this.bindHold(this.interactBtn, (v) => (this.interactHeld = v))
    this.bindHold(this.meowBtn, (v) => (this.meowHeld = v))

    window.addEventListener('blur', this.releaseMomentary)
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  takeLook(): { x: number; y: number } {
    this.lookOut.x = this.lookDX
    this.lookOut.y = this.lookDY
    this.lookDX = 0
    this.lookDY = 0
    return this.lookOut
  }

  private bindMove(zone: HTMLElement): void {
    zone.addEventListener('pointerdown', (e) => {
      if (this.moveId !== null || e.button !== 0) return
      this.moveId = e.pointerId
      capture(zone, e.pointerId)
      this.placeOrigin(e.clientX, e.clientY)
      this.base.classList.add('visible')
      this.root.classList.add('stick-on')
      this.updateStick(e.clientX, e.clientY)
      e.preventDefault()
    })

    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.moveId) return
      this.updateStick(e.clientX, e.clientY)
      e.preventDefault()
    })

    const end = (e: PointerEvent): void => {
      if (e.pointerId !== this.moveId) return
      this.moveId = null
      this.forward = 0
      this.strafe = 0
      this.base.classList.remove('visible')
      this.root.classList.remove('stick-on')
      this.knob.style.transform = 'translate(-50%, -50%)'
    }
    zone.addEventListener('pointerup', end)
    zone.addEventListener('pointercancel', end)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  /** Kroužek zůstane celý na obrazovce, i když prst začne u hrany. */
  private placeOrigin(clientX: number, clientY: number): void {
    const half = TOUCH.baseSize / 2
    const maxX = Math.max(half, window.innerWidth - half)
    const maxY = Math.max(half, window.innerHeight - half)
    this.moveOriginX = Math.min(maxX, Math.max(half, clientX))
    this.moveOriginY = Math.min(maxY, Math.max(half, clientY))
    this.base.style.left = `${this.moveOriginX}px`
    this.base.style.top = `${this.moveOriginY}px`
  }

  private updateStick(clientX: number, clientY: number): void {
    let dx = clientX - this.moveOriginX
    let dy = clientY - this.moveOriginY
    const len = Math.hypot(dx, dy)
    if (len > TOUCH.stickRadius && len > 0) {
      const scale = TOUCH.stickRadius / len
      dx *= scale
      dy *= scale
    }
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
    const axes = stickAxes(clientX - this.moveOriginX, clientY - this.moveOriginY, TOUCH.stickRadius, TOUCH.deadzone)
    this.strafe = axes.x
    this.forward = axes.y
  }

  private bindLook(zone: HTMLElement): void {
    zone.addEventListener('pointerdown', (e) => {
      if (this.lookId !== null || e.button !== 0) return
      this.lookId = e.pointerId
      capture(zone, e.pointerId)
      this.lookX = e.clientX
      this.lookY = e.clientY
      e.preventDefault()
    })

    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookId) return
      this.lookDX += e.clientX - this.lookX
      this.lookDY += e.clientY - this.lookY
      this.lookX = e.clientX
      this.lookY = e.clientY
      e.preventDefault()
    })

    const end = (e: PointerEvent): void => {
      if (e.pointerId === this.lookId) this.lookId = null
    }
    zone.addEventListener('pointerup', end)
    zone.addEventListener('pointercancel', end)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  private bindHold(el: HTMLButtonElement, set: (v: boolean) => void): void {
    let id: number | null = null
    const end = (e: PointerEvent): void => {
      if (id === null || e.pointerId !== id) return
      id = null
      el.classList.remove('active')
      set(false)
    }
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || id !== null) return
      e.preventDefault()
      id = e.pointerId
      capture(el, e.pointerId)
      el.classList.add('active')
      set(true)
    })
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  /** Klepnutí zapne běh a nechá ho, dokud se na blesk neklepne znovu. */
  private bindToggle(el: HTMLButtonElement): void {
    el.setAttribute('aria-pressed', 'false')
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      e.preventDefault()
      capture(el, e.pointerId)
      this.sprint = !this.sprint
      el.classList.toggle('active', this.sprint)
      el.setAttribute('aria-pressed', this.sprint ? 'true' : 'false')
    })
  }

  private releaseMomentary = (): void => {
    this.moveId = null
    this.lookId = null
    this.forward = 0
    this.strafe = 0
    this.jumpHeld = false
    this.interactHeld = false
    this.meowHeld = false
    this.lookDX = 0
    this.lookDY = 0
    this.base.classList.remove('visible')
    this.root.classList.remove('stick-on')
    this.knob.style.transform = 'translate(-50%, -50%)'
    this.jumpBtn.classList.remove('active')
    this.interactBtn.classList.remove('active')
    this.meowBtn.classList.remove('active')
  }

  private onVisibility = (): void => {
    if (document.hidden) this.releaseMomentary()
  }
}

/** Pointer capture není na některých prohlížečích dostupný — nesmí shodit ovládání. */
function capture(el: HTMLElement, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId)
  } catch {
    // bez capture to funguje taky, jen se události nedoručí mimo element
  }
}

function button(label: string, kind: string, icon: SVGSVGElement): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = `touch-btn touch-btn-${kind}`
  b.setAttribute('aria-label', label)
  b.appendChild(icon)
  return b
}

function svgRoot(): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  return svg
}

function addPath(svg: SVGSVGElement, d: string, fill: boolean): void {
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', d)
  if (fill) {
    path.setAttribute('fill', 'currentColor')
  } else {
    path.setAttribute('fill', 'none')
    path.setAttribute('stroke', 'currentColor')
    path.setAttribute('stroke-width', '1.8')
    path.setAttribute('stroke-linecap', 'round')
    path.setAttribute('stroke-linejoin', 'round')
  }
  svg.appendChild(path)
}

function iconJump(): SVGSVGElement {
  const svg = svgRoot()
  addPath(svg, 'M12 19V6.5', false)
  addPath(svg, 'M6.2 12.1 12 6.2l5.8 5.9', false)
  return svg
}

function iconSprint(): SVGSVGElement {
  const svg = svgRoot()
  addPath(svg, 'M13 2.2 6.4 13h5.1l-1.2 8.8L17.8 10h-5.2L13 2.2z', true)
  return svg
}

function iconInteract(): SVGSVGElement {
  const svg = svgRoot()
  addPath(svg, 'M9 4.8H6.4A1.6 1.6 0 0 0 4.8 6.4V9', false)
  addPath(svg, 'M15 4.8h2.6A1.6 1.6 0 0 1 19.2 6.4V9', false)
  addPath(svg, 'M9 19.2H6.4A1.6 1.6 0 0 1 4.8 17.6V15', false)
  addPath(svg, 'M15 19.2h2.6a1.6 1.6 0 0 0 1.6-1.6V15', false)
  const dot = document.createElementNS(SVG, 'circle')
  dot.setAttribute('cx', '12')
  dot.setAttribute('cy', '12')
  dot.setAttribute('r', '1.45')
  dot.setAttribute('fill', 'currentColor')
  svg.appendChild(dot)
  return svg
}

function iconMeow(): SVGSVGElement {
  const svg = svgRoot()
  const mouth = document.createElementNS(SVG, 'circle')
  mouth.setAttribute('cx', '5.6')
  mouth.setAttribute('cy', '12')
  mouth.setAttribute('r', '1.35')
  mouth.setAttribute('fill', 'currentColor')
  svg.appendChild(mouth)
  addPath(svg, 'M9.6 9.15a3.7 3.7 0 0 1 0 5.7', false)
  addPath(svg, 'M12.7 6.7a6.6 6.6 0 0 1 0 10.6', false)
  addPath(svg, 'M15.7 4.5a9.2 9.2 0 0 1 0 15', false)
  return svg
}
