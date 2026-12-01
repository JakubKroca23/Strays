/**
 * Dotykové ovládání pro mobily: levý joystick, pravá zóna pro kameru,
 * tlačítka skok / běh / mňau. Aktivuje se jen na zařízeních s hrubým
 * ukazatelem, na desktopu se vůbec nevytvoří.
 */

export function isTouchDevice(): boolean {
  // ?touch=1 / ?touch=0 přebije detekci (testování na desktopu)
  const forced = new URLSearchParams(window.location.search).get('touch')
  if (forced === '1') return true
  if (forced === '0') return false
  return window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
}

const STICK_RADIUS = 54

export class TouchControls {
  forward = 0
  strafe = 0
  jumpHeld = false
  sprint = false
  meowHeld = false

  private lookDX = 0
  private lookDY = 0

  private stickPointer: number | null = null
  private stickOriginX = 0
  private stickOriginY = 0
  private lookPointer: number | null = null
  private lookX = 0
  private lookY = 0

  private readonly root: HTMLDivElement
  private readonly knob: HTMLDivElement
  private readonly base: HTMLDivElement

  constructor() {
    this.root = document.createElement('div')
    this.root.className = 'touch'

    this.base = document.createElement('div')
    this.base.className = 'touch-stick'
    this.knob = document.createElement('div')
    this.knob.className = 'touch-knob'
    this.base.appendChild(this.knob)

    const look = document.createElement('div')
    look.className = 'touch-look'

    const buttons = document.createElement('div')
    buttons.className = 'touch-buttons'
    const jump = button('Skok', 'jump')
    const sprint = button('Běh', 'sprint')
    const meow = button('Mňau', 'meow')
    buttons.append(jump, sprint, meow)

    this.root.append(this.base, look, buttons)
    document.body.appendChild(this.root)

    this.bindStick()
    this.bindLook(look)
    bindHold(jump, (v) => (this.jumpHeld = v))
    bindHold(sprint, (v) => (this.sprint = v))
    bindHold(meow, (v) => (this.meowHeld = v))
  }

  takeLook(): { x: number; y: number } {
    const out = { x: this.lookDX, y: this.lookDY }
    this.lookDX = 0
    this.lookDY = 0
    return out
  }

  private bindStick(): void {
    const el = this.base
    el.addEventListener('pointerdown', (e) => {
      if (this.stickPointer !== null) return
      this.stickPointer = e.pointerId
      el.setPointerCapture(e.pointerId)
      const rect = el.getBoundingClientRect()
      this.stickOriginX = rect.left + rect.width / 2
      this.stickOriginY = rect.top + rect.height / 2
      this.updateStick(e.clientX, e.clientY)
    })
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointer) return
      this.updateStick(e.clientX, e.clientY)
    })
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== this.stickPointer) return
      this.stickPointer = null
      this.forward = 0
      this.strafe = 0
      this.knob.style.transform = 'translate(-50%, -50%)'
    }
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
    el.addEventListener('pointerleave', end)
  }

  private updateStick(clientX: number, clientY: number): void {
    let dx = clientX - this.stickOriginX
    let dy = clientY - this.stickOriginY
    const len = Math.hypot(dx, dy)
    if (len > STICK_RADIUS) {
      dx = (dx / len) * STICK_RADIUS
      dy = (dy / len) * STICK_RADIUS
    }
    this.strafe = dx / STICK_RADIUS
    this.forward = -dy / STICK_RADIUS
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
  }

  private bindLook(zone: HTMLElement): void {
    zone.addEventListener('pointerdown', (e) => {
      if (this.lookPointer !== null) return
      this.lookPointer = e.pointerId
      zone.setPointerCapture(e.pointerId)
      this.lookX = e.clientX
      this.lookY = e.clientY
    })
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointer) return
      this.lookDX += e.clientX - this.lookX
      this.lookDY += e.clientY - this.lookY
      this.lookX = e.clientX
      this.lookY = e.clientY
    })
    const end = (e: PointerEvent): void => {
      if (e.pointerId === this.lookPointer) this.lookPointer = null
    }
    zone.addEventListener('pointerup', end)
    zone.addEventListener('pointercancel', end)
  }
}

function button(label: string, kind: string): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = `touch-btn touch-btn-${kind}`
  b.textContent = label
  return b
}

function bindHold(el: HTMLElement, set: (v: boolean) => void): void {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    el.classList.add('active')
    set(true)
  })
  const end = (): void => {
    el.classList.remove('active')
    set(false)
  }
  el.addEventListener('pointerup', end)
  el.addEventListener('pointercancel', end)
  el.addEventListener('pointerleave', end)
}
