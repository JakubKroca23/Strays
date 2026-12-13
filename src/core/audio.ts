/**
 * Přehrávání vygenerovaných klipů z `public/audio/`.
 * Načtení a pool hlasů vzniknou v `start()` (gesto uživatele).
 * `AudioBufferSourceNode` je v WebAudio jednorázový, takže se zakládá
 * jen ve chvíli, kdy zvuk opravdu hraje — ne v každém snímku.
 */

import { AUDIO } from './config'

export type Surface = 'stone' | 'metal' | 'wood'

interface Voice {
  gain: GainNode
  src: AudioBufferSourceNode | null
}

const STEP_URL: Record<Surface, string> = {
  stone: 'audio/step-stone.mp3',
  metal: 'audio/step-metal.mp3',
  wood: 'audio/step-wood.mp3',
}

/** Gain a rate kroku z intenzity 0–1 (bez alokací, čistá funkce). */
export function stepPlayback(intensity: number, surface: Surface, rand = Math.random): {
  gain: number
  rate: number
} {
  const t = Math.min(1, Math.max(0, intensity))
  const k = AUDIO.stepIntensityMin + AUDIO.stepIntensitySpan * t
  const jitter = AUDIO.stepRateJitter
  return {
    gain: AUDIO.step[surface] * k,
    rate: 1 - jitter + rand() * jitter * 2,
  }
}

export class AudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private volume = 0.8
  private voiceCursor = 0
  private readonly voices: Voice[] = []
  private readonly steps: Record<Surface, AudioBuffer | null> = {
    stone: null,
    metal: null,
    wood: null,
  }
  private meowBuf: AudioBuffer | null = null
  private landBuf: AudioBuffer | null = null
  private scratchBuf: AudioBuffer | null = null
  private pushBuf: AudioBuffer | null = null
  private clickBuf: AudioBuffer | null = null
  private ambientSrc: AudioBufferSourceNode | null = null

  get ready(): boolean {
    return this.ctx !== null
  }

  /** Musí se zavolat z uživatelského gesta (klik na Hrát). */
  async start(): Promise<void> {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume()
      return
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return

    const ctx = new Ctor()
    const master = ctx.createGain()
    master.gain.value = this.volume
    master.connect(ctx.destination)
    this.ctx = ctx
    this.master = master

    for (let i = 0; i < AUDIO.voices; i++) {
      const gain = ctx.createGain()
      gain.connect(master)
      this.voices.push({ gain, src: null })
    }

    const [meow, stone, metal, wood, land, scratch, push, click, ambient] = await Promise.all([
      this.load(ctx, 'audio/meow.mp3'),
      this.load(ctx, STEP_URL.stone),
      this.load(ctx, STEP_URL.metal),
      this.load(ctx, STEP_URL.wood),
      this.load(ctx, 'audio/land.mp3'),
      this.load(ctx, 'audio/scratch.mp3'),
      this.load(ctx, 'audio/box-push.mp3'),
      this.load(ctx, 'audio/ui-click.mp3'),
      this.load(ctx, 'audio/ambient-dusk.mp3'),
    ])
    this.meowBuf = meow
    this.steps.stone = stone
    this.steps.metal = metal
    this.steps.wood = wood
    this.landBuf = land
    this.scratchBuf = scratch
    this.pushBuf = push
    this.clickBuf = click
    this.startAmbience(ambient)
    if (ctx.state === 'suspended') await ctx.resume()
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v))
    if (this.master) this.master.gain.value = this.volume
  }

  footstep(intensity: number, surface: Surface = 'stone'): void {
    const { gain, rate } = stepPlayback(intensity, surface)
    this.play(this.steps[surface], gain, rate, AUDIO.stepMaxDuration)
  }

  land(impact: number): void {
    const strength = Math.max(0.15, Math.min(1, impact))
    this.play(this.landBuf, AUDIO.land * strength, 1.08 - strength * 0.16)
  }

  meow(): void {
    this.play(this.meowBuf, AUDIO.meow, 1)
  }

  /** Drápky po plachtě. */
  scratch(): void {
    this.play(this.scratchBuf, AUDIO.scratch, 1)
  }

  /** Dřevěná bedna se rozjela. */
  pushBox(): void {
    this.play(this.pushBuf, AUDIO.push, 1)
  }

  /** Klik tlačítka v pauzovacím menu. */
  click(): void {
    this.play(this.clickBuf, AUDIO.click, 1)
  }

  stopAll(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend()
  }

  private startAmbience(buffer: AudioBuffer | null): void {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master || !buffer || this.ambientSrc) return
    const gain = ctx.createGain()
    gain.gain.value = AUDIO.ambient
    gain.connect(master)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    src.connect(gain)
    src.start()
    this.ambientSrc = src
  }

  private play(
    buffer: AudioBuffer | null,
    loudness: number,
    rate: number,
    maxDuration = 0,
  ): void {
    const ctx = this.ctx
    const count = this.voices.length
    if (!ctx || !buffer || count === 0) return
    const voice = this.voices[this.voiceCursor]
    this.voiceCursor += 1
    if (this.voiceCursor >= count) this.voiceCursor = 0
    const prev = voice.src
    if (prev) {
      try {
        prev.stop()
      } catch {
        /* zdroj už dohrál */
      }
      prev.disconnect()
    }
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = rate

    const now = ctx.currentTime
    const g = voice.gain.gain
    g.cancelScheduledValues(now)
    g.setValueAtTime(0, now)
    const attack = 0.008
    g.linearRampToValueAtTime(loudness, now + attack)

    const dur =
      maxDuration > 0 ? Math.min(buffer.duration / rate, maxDuration) : buffer.duration / rate
    const fade = Math.min(0.04, dur * 0.35)
    if (fade > 0 && dur > attack + fade) {
      g.setValueAtTime(loudness, now + dur - fade)
      g.linearRampToValueAtTime(0.0001, now + dur)
    }

    src.connect(voice.gain)
    src.start(now)
    if (maxDuration > 0) src.stop(now + dur)
    voice.src = src
  }

  private async load(ctx: AudioContext, path: string): Promise<AudioBuffer | null> {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}${path}`)
      if (!res.ok) return null
      return await ctx.decodeAudioData(await res.arrayBuffer())
    } catch {
      return null
    }
  }
}
