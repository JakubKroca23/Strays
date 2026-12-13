import { PHYSICS } from './config'

export type FixedStepFn = (dt: number) => void
export type FrameFn = (alpha: number, frameDt: number) => void
export type BeginFn = () => void

/**
 * Herní smyčka s fixním krokem fyziky a interpolací pro render.
 * Render dostane `alpha` v rozsahu 0..1 mezi dvěma posledními fyzikálními stavy.
 * `begin` se volá jednou za snímek před fyzikálními kroky (čtení vstupu).
 */
export class Loop {
  private readonly begin: BeginFn
  private readonly fixed: FixedStepFn
  private readonly frame: FrameFn
  private accumulator = 0
  private lastTime = 0
  private running = false
  private rafId = 0

  constructor(begin: BeginFn, fixed: FixedStepFn, frame: FrameFn) {
    this.begin = begin
    this.fixed = fixed
    this.frame = frame
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.lastTime = performance.now()
    this.rafId = requestAnimationFrame(this.tick)
  }

  stop(): void {
    this.running = false
    cancelAnimationFrame(this.rafId)
  }

  private tick = (now: number): void => {
    if (!this.running) return
    this.rafId = requestAnimationFrame(this.tick)

    // clamp proti skokům při přepnutí tabu (a proti zápornému prvnímu snímku)
    const frameDt = Math.min(Math.max((now - this.lastTime) / 1000, 0), 0.1)
    this.lastTime = now
    this.accumulator += frameDt

    this.begin()

    let steps = 0
    while (this.accumulator >= PHYSICS.step && steps < PHYSICS.maxSubSteps) {
      this.fixed(PHYSICS.step)
      this.accumulator -= PHYSICS.step
      steps++
    }
    // pokud jsme nestíhali, zahodit zbytek (lepší než spirála smrti)
    if (steps === PHYSICS.maxSubSteps) this.accumulator = 0

    this.frame(this.accumulator / PHYSICS.step, frameDt)
  }
}
