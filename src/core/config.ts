/**
 * Veškeré konstanty hry na jednom místě.
 * Jednotky: metry, sekundy, radiány.
 */

export const PHYSICS = {
  gravity: -22,
  step: 1 / 60,
  maxSubSteps: 5,
} as const

export const CAT = {
  /** kolizní kapsle */
  radius: 0.12,
  height: 0.45,
  /** výška těžiště nad zemí při stání */
  pivotHeight: 0.26,

  speed: {
    walk: 1.2,
    trot: 2.8,
    run: 5.5,
    sprint: 7.0,
  },
  /** prahy pro přepínání animací */
  threshold: {
    walk: 0.15,
    trot: 2.0,
    run: 4.2,
  },

  accel: 16,
  decel: 22,
  airControl: 0.35,

  /** rychlost otáčení k cíli (rad/s) */
  turnRateSlow: 13,
  turnRateFast: 6.5,
  /** otočka na místě při prudké změně směru */
  turnInPlaceAngle: 2.4,
  turnInPlaceRate: 9,

  jumpHeight: 0.95,
  jumpCutMultiplier: 0.45,
  coyoteTime: 0.12,
  jumpBufferTime: 0.15,

  /** hmotnost pro odtlačování dynamických beden */
  mass: 4,

  stepHeight: 0.35,
  snapToGround: 0.45,
  maxSlope: (50 * Math.PI) / 180,
  minSlide: (32 * Math.PI) / 180,

  /** maximální výška hrany, na kterou kočka vyleze */
  ledgeGrab: 0.6,
} as const

/** Jen titulní obrazovka. Ve hře se yaw kočky ani rig kamery nemění. */
export const TITLE = {
  /** Přídavný yaw držáku modelu, dokud visí titulka: čumák míří ke kameře. */
  faceCameraYaw: Math.PI,
  /** Kamera titulky stojí před čumákem, ne v herní vzdálenosti za zády. */
  cameraDistance: 1.4,
  cameraHeight: 0.38,
  lookHeight: 0.16,
} as const

export const CAMERA = {
  distance: 2.1,
  height: 0.34,
  lookAhead: 0.3,
  minPitch: -0.95,
  maxPitch: 0.55,
  startPitch: -0.12,
  sensitivity: 0.0024,
  gamepadSensitivity: 2.4,

  /** vyhlazení */
  followLambda: 10,
  yawLambda: 14,
  collisionRadius: 0.18,
  collisionLambda: 12,

  fov: 55,
  fovRun: 63,
  fovLambda: 4,
} as const

/** Dotyková páčka. Velikosti tlačítek jsou v CSS (závisí na výšce obrazovky). */
export const TOUCH = {
  /** poloměr vychýlení páčky (px) */
  stickRadius: 46,
  /** pod tímhle dílem poloměru je vstup nula */
  deadzone: 0.14,
  /** průměr kroužku páčky (px) — stejná hodnota jde do CSS jako --touch-base */
  baseSize: 148,
  knobSize: 62,
} as const

export const COLORS = {
  /** Fallback barvy; level JSON má vlastní fog/background. */
  background: 0x7b6b6c,
  fog: 0x7b6b6c,
  neon: 0x47f2d0,
  neonAlt: 0xb06cff,
  warm: 0xff9d5c,
  ground: 0x3a3e46,
  groundWet: 0x2a3036,

  tarp: 0x7b3f4a,
  tarpSeam: 0x9c5a66,
  tear: 0x07060c,
  robotBody: 0x2a3140,
  robotDark: 0x141821,
  robotEye: 0x47f2d0,
  robotWarm: 0x1a1008,

  /** NPC srst — cílové RGB po remapování ginger albeda (0–1). */
  coatBlack: [0.09, 0.08, 0.085] as const,
  coatGrey: [0.52, 0.5, 0.5] as const,
  coatWhite: [0.92, 0.91, 0.9] as const,
  /** stříbrno-hnědý tabby — čitelně jiný než hráčova ginger */
  coatTabby: [0.42, 0.36, 0.32] as const,
  coatTabbyStripe: [0.22, 0.18, 0.16] as const,
  coatCalicoOrange: [0.72, 0.38, 0.14] as const,
  coatCalicoBlack: [0.1, 0.09, 0.09] as const,
  coatCalicoWhite: [0.9, 0.88, 0.86] as const,
} as const

/** NPC kočky: chůze a idle mimo cestu hráče. */
export const STRAY_CAT = {
  /** rychlost toulání (m/s) — pod prahem klusu */
  walkSpeed: 0.85,
  /** min/max klidu mezi krátkými procházkami (s) */
  idleMin: 2.4,
  idleMax: 6.5,
  /** výchozí poloměr toulání, když level neuvede `wander` (m) */
  wanderDefault: 1.8,
} as const

/**
 * Hlasitost klipů před master gainem.
 * One-shoty (mňau, dopad, …) ~ −10 dBFS; kroky ~ −16 dBFS a tišší gain,
 * ať pod meowem i ambientem neskládají do smyčky.
 */
export const AUDIO = {
  meow: 0.85,
  land: 0.8,
  scratch: 0.7,
  push: 0.7,
  click: 0.4,
  ambient: 0.9,
  step: {
    stone: 0.28,
    metal: 0.2,
    wood: 0.24,
  },
  /** intenzita kroku: min + span * clamp(speed/sprint) */
  stepIntensityMin: 0.35,
  stepIntensitySpan: 0.4,
  /** náhodný rozptyl playbackRate u kroku (méně strojový sampl) */
  stepRateJitter: 0.06,
  /** max délka přehrání kroku (s), zbytek klipu se ořízne fadeem */
  stepMaxDuration: 0.16,
  /** one-shot hlasy, založené jednou v AudioEngine.start() */
  voices: 8,
} as const

/** Dynamické bedny: práh rozjezdu a prodleva mezi zvuky. */
export const CRATE = {
  /** posun za snímek (m), od kterého se bedna počítá jako rozjetá */
  pushStep: 0.002,
  pushCooldown: 0.55,
  /** po startu hry ignorovat dosednutí těles (s) */
  pushQuiet: 0.75,
} as const
