/**
 * Procedurální zvuk. Žádné soubory — kroky, dopad a mňau se syntetizují
 * ve WebAudio, takže hra nemá žádné audio assety a váhu navíc.
 */

type Surface = 'stone' | 'metal' | 'wood'

interface SurfaceProfile {
  freq: number
  q: number
  decay: number
  body: number
}

const SURFACES: Record<Surface, SurfaceProfile> = {
  stone: { freq: 1500, q: 0.7, decay: 0.09, body: 95 },
  metal: { freq: 2600, q: 1.6, decay: 0.16, body: 150 },
  wood: { freq: 900, q: 0.9, decay: 0.11, body: 120 },
}

export class AudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noise: AudioBuffer | null = null
  private volume = 0.8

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

    // bílý šum pro kroky a dopady
    const len = Math.floor(ctx.sampleRate * 0.5)
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1

    this.ctx = ctx
    this.master = master
    this.noise = buffer
    this.startAmbience(ctx, master)
    if (ctx.state === 'suspended') await ctx.resume()
  }

  /**
   * Tichý podkres: hnědý šum (déšť/vítr) a nízký tón města.
   * Drží atmosféru i ve chvíli, kdy kočka stojí.
   */
  private startAmbience(ctx: AudioContext, master: GainNode): void {
    const seconds = 4
    const len = Math.floor(ctx.sampleRate * seconds)
    const ambience = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = ambience.getChannelData(0)
    let value = 0
    for (let i = 0; i < len; i++) {
      value = value * 0.985 + (Math.random() * 2 - 1) * 0.015
      data[i] = value * 5
    }
    // plynulý náběh a dojezd, aby smyčka necvakla
    const fade = Math.floor(ctx.sampleRate * 0.3)
    for (let i = 0; i < fade; i++) {
      const k = i / fade
      data[i] *= k
      data[len - 1 - i] *= k
    }

    const source = ctx.createBufferSource()
    source.buffer = ambience
    source.loop = true
    const lowpass = ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = 420
    lowpass.Q.value = 0.5
    const gain = ctx.createGain()
    gain.gain.value = 0.11
    source.connect(lowpass).connect(gain).connect(master)
    source.start()

    const hum = ctx.createOscillator()
    hum.type = 'sine'
    hum.frequency.value = 52
    const humGain = ctx.createGain()
    humGain.gain.value = 0.008
    hum.connect(humGain).connect(master)
    hum.start()
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v))
    if (this.master) this.master.gain.value = this.volume
  }

  footstep(intensity: number, surface: Surface = 'stone'): void {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master || !this.noise) return
    const p = SURFACES[surface]
    const t = ctx.currentTime
    const vol = 0.05 + 0.13 * Math.min(1, intensity)

    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.playbackRate.value = 0.9 + Math.random() * 0.25

    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = p.freq * (0.85 + Math.random() * 0.3)
    bp.Q.value = p.q

    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + p.decay)

    src.connect(bp).connect(g).connect(master)
    src.start(t)
    src.stop(t + p.decay + 0.05)

    // tiché tělo kroku
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(p.body * (0.95 + Math.random() * 0.1), t)
    osc.frequency.exponentialRampToValueAtTime(p.body * 0.6, t + 0.07)
    const og = ctx.createGain()
    og.gain.setValueAtTime(vol * 0.7, t)
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.08)
    osc.connect(og).connect(master)
    osc.start(t)
    osc.stop(t + 0.1)
  }

  land(impact: number): void {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master || !this.noise) return
    const t = ctx.currentTime
    const strength = Math.max(0.15, Math.min(1, impact))

    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.playbackRate.value = 0.7
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 700
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.22 * strength, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
    src.connect(lp).connect(g).connect(master)
    src.start(t)
    src.stop(t + 0.25)

    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(110 * strength + 40, t)
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.18)
    const og = ctx.createGain()
    og.gain.setValueAtTime(0.25 * strength, t)
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.24)
    osc.connect(og).connect(master)
    osc.start(t)
    osc.stop(t + 0.26)
  }

  meow(): void {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master) return
    const t = ctx.currentTime
    const dur = 0.55

    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(430, t)
    osc.frequency.linearRampToValueAtTime(760, t + 0.16)
    osc.frequency.exponentialRampToValueAtTime(500, t + dur)

    const vib = ctx.createOscillator()
    vib.frequency.value = 26
    const vibGain = ctx.createGain()
    vibGain.gain.value = 9
    vib.connect(vibGain).connect(osc.frequency)

    const f1 = ctx.createBiquadFilter()
    f1.type = 'bandpass'
    f1.frequency.value = 850
    f1.Q.value = 5

    const f2 = ctx.createBiquadFilter()
    f2.type = 'bandpass'
    f2.frequency.value = 2300
    f2.Q.value = 7

    const mix = ctx.createGain()
    mix.gain.value = 0.5
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.13, t + 0.05)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)

    osc.connect(f1).connect(mix)
    osc.connect(f2).connect(mix)
    mix.connect(g).connect(master)
    osc.start(t)
    vib.start(t)
    osc.stop(t + dur + 0.05)
    vib.stop(t + dur + 0.05)
  }

  /** Drápky po plachtě — krátký šum s filtrem stoupajícím nahoru. */
  scratch(): void {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master || !this.noise) return
    const t = ctx.currentTime
    const dur = 0.28

    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.playbackRate.value = 1.4

    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(900, t)
    bp.frequency.exponentialRampToValueAtTime(3200, t + dur)
    bp.Q.value = 3.5

    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)

    src.connect(bp).connect(g).connect(master)
    src.start(t)
    src.stop(t + dur + 0.02)
  }

  /** Krátké tiché "mf" při dopadu do vody/na plech — zatím nepoužité. */
  stopAll(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend()
  }
}
