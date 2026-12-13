/**
 * Vstup: klávesnice, myš (pointer lock), gamepad.
 * Hodnoty se čtou ve `poll()` jednou za snímek, herní smyčka je pak jen konzumuje.
 */

import type { TouchControls } from './touch'

const MOVE_KEYS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
} as const

export class Input {
  /** −1..1, dopředu kladně */
  forward = 0
  /** −1..1, doprava kladně */
  strafe = 0

  /** pixelový posun myši za snímek */
  lookX = 0
  lookY = 0

  sprint = false
  walk = false
  jumpHeld = false
  jumpPressed = false
  interactPressed = false
  meowPressed = false
  pausePressed = false

  private keys = new Set<string>()
  private pendingLookX = 0
  private pendingLookY = 0
  private prevJump = false
  private prevInteract = false
  private prevMeow = false
  private prevPause = false

  private touch: TouchControls | null = null
  private canvas: HTMLCanvasElement | null = null
  private locked = false
  private padIndex: number | null = null

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
    document.addEventListener('pointerlockchange', this.onPointerLockChange)
    canvas.addEventListener('mousemove', this.onMouseMove)
    window.addEventListener('gamepadconnected', this.onGamepadConnected)
    window.addEventListener('gamepaddisconnected', this.onGamepadDisconnected)
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.onBlur)
    document.removeEventListener('pointerlockchange', this.onPointerLockChange)
    this.canvas?.removeEventListener('mousemove', this.onMouseMove)
    window.removeEventListener('gamepadconnected', this.onGamepadConnected)
    window.removeEventListener('gamepaddisconnected', this.onGamepadDisconnected)
  }

  attachTouch(touch: TouchControls): void {
    this.touch = touch
  }

  requestLock(): void {
    if (this.locked) return
    try {
      const result = this.canvas?.requestPointerLock() as unknown
      if (result instanceof Promise) result.catch(() => undefined)
    } catch {
      // mobil pointer lock nepodporuje — hra musí běžet dál
    }
  }

  releaseLock(): void {
    if (this.locked) document.exitPointerLock()
  }

  get isLocked(): boolean {
    return this.locked
  }

  /** Zavolá se jednou za snímek, před fixními kroky fyziky. */
  poll(): void {
    this.lookX = this.pendingLookX
    this.lookY = this.pendingLookY
    this.pendingLookX = 0
    this.pendingLookY = 0

    let fwd = 0
    let str = 0
    if (this.anyDown(MOVE_KEYS.forward)) fwd += 1
    if (this.anyDown(MOVE_KEYS.back)) fwd -= 1
    if (this.anyDown(MOVE_KEYS.right)) str += 1
    if (this.anyDown(MOVE_KEYS.left)) str -= 1

    if (this.touch) {
      const look = this.touch.takeLook()
      this.pendingLookX += look.x * 1.6
      this.pendingLookY += look.y * 1.6
      fwd += this.touch.forward
      str += this.touch.strafe
    }

    let jump = this.keys.has('Space')
    let interact = this.keys.has('KeyE')
    let meow = this.keys.has('KeyQ')
    let sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
    let walk = this.keys.has('ControlLeft') || this.keys.has('ControlRight')
    let pause = this.keys.has('Escape')

    if (this.touch) {
      if (this.touch.jumpHeld) jump = true
      if (this.touch.sprint) sprint = true
      if (this.touch.interactHeld) interact = true
      if (this.touch.meowHeld) meow = true
    }

    const pad = this.getPad()
    if (pad) {
      const dead = 0.18
      const ax = pad.axes[0] ?? 0
      const ay = pad.axes[1] ?? 0
      if (Math.abs(ax) > dead) str += ax
      if (Math.abs(ay) > dead) fwd -= ay
      const rx = pad.axes[2] ?? 0
      const ry = pad.axes[3] ?? 0
      if (Math.abs(rx) > dead) this.pendingLookX += rx * 16 * this.gamepadScale
      if (Math.abs(ry) > dead) this.pendingLookY += ry * 16 * this.gamepadScale

      const buttons = pad.buttons
      if (buttons[0]?.pressed) jump = true
      if (buttons[2]?.pressed) interact = true
      if (buttons[1]?.pressed) meow = true
      if (buttons[9]?.pressed) pause = true
      if ((buttons[7]?.value ?? 0) > 0.2) sprint = true
      if ((buttons[6]?.value ?? 0) > 0.2) walk = true
    }

    const len = Math.hypot(fwd, str)
    if (len > 1) {
      fwd /= len
      str /= len
    }
    this.forward = fwd
    this.strafe = str

    this.sprint = sprint
    this.walk = walk
    this.jumpHeld = jump
    this.jumpPressed = jump && !this.prevJump
    this.interactPressed = interact && !this.prevInteract
    this.meowPressed = meow && !this.prevMeow
    this.pausePressed = pause && !this.prevPause

    this.prevJump = jump
    this.prevInteract = interact
    this.prevMeow = meow
    this.prevPause = pause
  }

  /** Po konzumaci události (např. interakce) ji zneplatní, aby se nespustila víckrát. */
  consumeInteract(): boolean {
    const v = this.interactPressed
    this.interactPressed = false
    return v
  }

  consumeMeow(): boolean {
    const v = this.meowPressed
    this.meowPressed = false
    return v
  }

  private gamepadScale = 1

  private anyDown(codes: readonly string[]): boolean {
    for (const c of codes) if (this.keys.has(c)) return true
    return false
  }

  private getPad(): Gamepad | null {
    const pads = navigator.getGamepads()
    if (this.padIndex !== null) return pads[this.padIndex] ?? null
    for (const p of pads) {
      if (p) {
        this.padIndex = p.index
        return p
      }
    }
    return null
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space') e.preventDefault()
    this.keys.add(e.code)
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code)
  }

  private onBlur = (): void => {
    this.keys.clear()
  }

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.locked) return
    this.pendingLookX += e.movementX
    this.pendingLookY += e.movementY
  }

  private onPointerLockChange = (): void => {
    this.locked = document.pointerLockElement === this.canvas
  }

  private onGamepadConnected = (e: GamepadEvent): void => {
    this.padIndex = e.gamepad.index
  }

  private onGamepadDisconnected = (e: GamepadEvent): void => {
    if (this.padIndex === e.gamepad.index) this.padIndex = null
  }
}
