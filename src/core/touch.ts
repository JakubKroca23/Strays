/**
 * Dotykové ovládání pro mobily.
 *
 * Levá polovina obrazovky je plovoucí joystick: kroužek se objeví tam, kam
 * položíš prst, takže se nemůže stát, že vyjedeš z malého terče a pohyb zmizí.
 * Pravá polovina je kamera, tlačítka jsou dole vpravo.
 */

export function isTouchDevice(): boolean {
  const forced = new URLSearchParams(window.location.search).get('touch')
  if (forced === '1') return true
  if (forced === '0') return false
  return window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
}

const STICK_RADIUS = 58
const DEADZONE = 0.14

export interface TouchLabels {
  jump: string
  sprint: string
  interact: string
  meow: string
}

export class TouchControls {
  forward = 0
  strafe = 0
  jumpHeld = false
  sprint = false
  interactHeld = false
  meowHeld = false

  private lookDX = 0
  private lookDY = 0

  private moveId: number | null = null
  private moveOriginX = 0
  private moveOriginY = 0
  private lookId: number | null = null
  private lookX = 0
  private lookY = 0

  private readonly base: HTMLDivElement
  private readonly knob: HTMLDivElement

  constructor(labels: TouchLabels) {
    const root = document.createElement('div')
    root.className = 'touch'

    const move = document.createElement('div')
    move.className = 'touch-move'

    const look = document.createElement('div')
    look.className = 'touch-look'

    this.base = document.createElement('div')
    this.base.className = 'touch-base'
    this.knob = document.createElement('div')
    this.knob.className = 'touch-knob'
    this.base.appendChild(this.knob)

    const buttons = document.createElement('div')
    buttons.className = 'touch-buttons'
    const jump = button(labels.jump, 'jump')
    const sprint = button(labels.sprint, 'sprint')
    const interact = button(labels.interact, 'interact')
    const meow = button(labels.meow, 'meow')
    buttons.append(jump, sprint, interact, meow)

    root.append(this.base, move, look, buttons)
    document.body.appendChild(root)

    this.bindMove(move)
    this.bindLook(look)
    bindHold(jump, (v) => (this.jumpHeld = v))
    bindHold(sprint, (v) => (this.sprint = v))
    bindHold(interact, (v) => (this.interactHeld = v))
    bindHold(meow, (v) => (this.meowHeld = v))
  }

  takeLook(): { x: number; y: number } {
    const out = { x: this.lookDX, y: this.lookDY }
    this.lookDX = 0
    this.lookDY = 0
    return out
  }

  private bindMove(zone: HTMLElement): void {
    zone.addEventListener('pointerdown', (e) => {
      if (this.moveId !== null) return
      this.moveId = e.pointerId
      capture(zone, e.pointerId)
      this.moveOriginX = e.clientX
      this.moveOriginY = e.clientY
      this.base.style.left = `${e.clientX}px`
      this.base.style.top = `${e.clientY}px`
      this.base.classList.add('visible')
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
      this.knob.style.transform = 'translate(-50%, -50%)'
    }
    zone.addEventListener('pointerup', end)
    zone.addEventListener('pointercancel', end)
  }

  private updateStick(clientX: number, clientY: number): void {
    let dx = clientX - this.moveOriginX
    let dy = clientY - this.moveOriginY
    const len = Math.hypot(dx, dy)
    if (len > STICK_RADIUS) {
      dx = (dx / len) * STICK_RADIUS
      dy = (dy / len) * STICK_RADIUS
    }
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`

    const nx = dx / STICK_RADIUS
    const ny = dy / STICK_RADIUS
    const mag = Math.hypot(nx, ny)
    if (mag < DEADZONE) {
      this.strafe = 0
      this.forward = 0
      return
    }
    // plynulý náběh za deadzone, ať to necuká
    const scaled = (mag - DEADZONE) / (1 - DEADZONE) / mag
    this.strafe = nx * scaled
    this.forward = -ny * scaled
  }

  private bindLook(zone: HTMLElement): void {
    zone.addEventListener('pointerdown', (e) => {
      if (this.lookId !== null) return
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
    capture(el, e.pointerId)
    el.classList.add('active')
    set(true)
  })
  const end = (): void => {
    el.classList.remove('active')
    set(false)
  }
  el.addEventListener('pointerup', end)
  el.addEventListener('pointercancel', end)
}
