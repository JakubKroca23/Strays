import * as THREE from 'three'
import { COLORS } from '../../core/config'
import { wrapAngle } from '../../core/math'
import type { NpcDef } from '../level'
import type { Interactable } from '../interact/system'

export interface VendorTexts {
  /** repliky, mezi kterými interakce posouvá */
  lines: readonly string[]
  /** reakce na mňau */
  hearLine: string
  /** nápověda v HUD */
  prompt: string
  onLine: (text: string) => void
}

const HEARING = 9
const TALK_RADIUS = 2
const WAKE_DISTANCE = 16

/**
 * Robot u stánku na okraji města. Stojí u cesty, houpe se, otáčí se za kočkou,
 * na mňau zareaguje a na „E“ postupně odvypráví cestu domů.
 */
export class Vendor {
  readonly root: THREE.Group
  readonly item: Interactable

  private readonly head: THREE.Group
  private readonly eyeMaterial: THREE.MeshStandardMaterial
  private readonly texts: VendorTexts
  private readonly baseY: number
  private readonly homeYaw: number
  private readonly x: number
  private readonly z: number

  private lineIndex = 0
  private talkCooldown = 0
  private alert = 0
  private time = 0

  constructor(def: NpcDef, texts: VendorTexts) {
    this.texts = texts
    this.x = def.x
    this.z = def.z
    this.baseY = def.y ?? 0
    this.homeYaw = def.yaw

    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: COLORS.robotBody,
      roughness: 0.42,
      metalness: 0.8,
    })
    const darkMaterial = new THREE.MeshStandardMaterial({
      color: COLORS.robotDark,
      roughness: 0.7,
      metalness: 0.5,
    })
    this.eyeMaterial = new THREE.MeshStandardMaterial({
      color: COLORS.robotWarm,
      emissive: COLORS.robotEye,
      emissiveIntensity: 1.5,
    })
    const warmMaterial = new THREE.MeshStandardMaterial({
      color: COLORS.robotWarm,
      emissive: COLORS.warm,
      emissiveIntensity: 1.6,
    })

    const root = new THREE.Group()
    root.position.set(this.x, this.baseY, this.z)
    root.rotation.y = this.homeYaw

    // nohy
    root.add(box(0.12, 0.42, 0.16, bodyMaterial, -0.13, 0.21, 0))
    root.add(box(0.12, 0.42, 0.16, bodyMaterial, 0.13, 0.21, 0))
    root.add(box(0.46, 0.08, 0.3, darkMaterial, 0, 0.04, 0))

    // trup a ramena
    root.add(box(0.46, 0.56, 0.32, bodyMaterial, 0, 0.72, 0))
    root.add(box(0.2, 0.24, 0.02, this.eyeMaterial, 0, 0.76, 0.17))
    root.add(box(0.1, 0.46, 0.1, darkMaterial, -0.31, 0.7, 0))
    root.add(box(0.1, 0.46, 0.1, darkMaterial, 0.31, 0.7, 0))

    // hlava — samostatná skupina kvůli pohupování
    const head = new THREE.Group()
    head.position.set(0, 1.12, 0)
    head.add(box(0.4, 0.32, 0.36, bodyMaterial, 0, 0.16, 0))
    head.add(box(0.28, 0.07, 0.02, this.eyeMaterial, 0, 0.18, 0.185))
    head.add(box(0.3, 0.04, 0.03, darkMaterial, 0, 0.04, 0.18))

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 6), darkMaterial)
    antenna.position.set(0, 0.44, 0)
    head.add(antenna)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), warmMaterial)
    bulb.position.set(0, 0.57, 0)
    head.add(bulb)
    root.add(head)

    this.root = root
    this.head = head

    this.item = {
      id: def.id,
      x: this.x,
      y: this.baseY + 0.7,
      z: this.z,
      radius: TALK_RADIUS,
      height: 1.7,
      prompt: texts.prompt,
      enabled: true,
      hearing: HEARING,
      interact: () => this.talk(),
      onMeow: () => this.hear(),
    }
  }

  talk(): void {
    if (this.texts.lines.length === 0) return
    const line = this.texts.lines[this.lineIndex % this.texts.lines.length]
    this.lineIndex++
    this.alert = 2.5
    if (line !== undefined) this.texts.onLine(line)
  }

  private hear(): void {
    if (this.talkCooldown > 0) return
    this.talkCooldown = 6
    this.alert = 4
    this.texts.onLine(this.texts.hearLine)
  }

  /** Volá se každý snímek s polohou kočky. */
  update(dt: number, catX: number, catZ: number): void {
    this.time += dt
    this.alert = Math.max(0, this.alert - dt)
    this.talkCooldown = Math.max(0, this.talkCooldown - dt)

    const dx = catX - this.x
    const dz = catZ - this.z
    const interested = this.alert > 0 || dx * dx + dz * dz < WAKE_DISTANCE

    const targetYaw = interested ? Math.atan2(dx, dz) : this.homeYaw
    this.root.rotation.y += wrapAngle(targetYaw - this.root.rotation.y) * Math.min(1, dt * 4)

    this.root.position.y = this.baseY + Math.sin(this.time * 2.1) * 0.015
    this.head.rotation.y = interested ? 0 : Math.sin(this.time * 0.8) * 0.22

    const idle = 1.4 + Math.sin(this.time * 2.4) * 0.15
    this.eyeMaterial.emissiveIntensity = this.alert > 0 ? 2.6 + Math.sin(this.time * 14) * 0.7 : idle
  }
}

function box(
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}
