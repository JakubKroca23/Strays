import * as THREE from 'three'
import * as RAPIER from '@dimforge/rapier3d-compat'
import { MeshBVH } from 'three-mesh-bvh'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { COLORS } from '../core/config'

interface BoxSpec {
  w: number
  h: number
  d: number
  x: number
  y: number
  z: number
  color?: number
  emissive?: number
  rotY?: number
  shadows?: boolean
}

const GROUND: BoxSpec = { w: 60, h: 1, d: 60, x: 0, y: -0.5, z: 0, color: COLORS.ground }

export type Quality = 'low' | 'high'

/**
 * Greybox aréna pro ladění pohybu: schody, plošiny, bedny, zídky, rampa.
 * Slouží jako referenční level, dokud nepřijde noční trh.
 */
export class GreyboxWorld {
  readonly scene = new THREE.Scene()
  readonly spawn = { x: 0, y: 0.5, z: 5 }
  bvh: MeshBVH | null = null

  private readonly bodies: RAPIER.RigidBody[] = []
  private readonly colliderGeoms: THREE.BufferGeometry[] = []

  constructor(
    private readonly world: RAPIER.World,
    renderer: THREE.WebGLRenderer,
    private readonly quality: Quality = 'high',
  ) {
    this.scene.background = new THREE.Color(COLORS.background)
    this.scene.fog = new THREE.FogExp2(COLORS.fog, 0.032)

    if (this.quality === 'high') {
      const pmrem = new THREE.PMREMGenerator(renderer)
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.06).texture
      this.scene.environmentIntensity = 0.10
      pmrem.dispose()
    }

    this.setupLights()
    this.build()
    this.buildCollisionMesh()
  }

  private setupLights(): void {
    const ambient = new THREE.AmbientLight(0x3b3a63, 0.34)
    this.scene.add(ambient)

    const hemi = new THREE.HemisphereLight(0x8b93ff, 0x2a1c33, this.quality === 'low' ? 1.05 : 0.85)
    this.scene.add(hemi)

    const moon = new THREE.DirectionalLight(0xc9d4ff, 1.9)
    moon.position.set(-8, 14, 10)
    moon.castShadow = true
    const shadowSize = this.quality === 'low' ? 1024 : 2048
    const shadowExtent = this.quality === 'low' ? 13 : 18
    moon.shadow.mapSize.set(shadowSize, shadowSize)
    moon.shadow.camera.near = 1
    moon.shadow.camera.far = 45
    moon.shadow.camera.left = -shadowExtent
    moon.shadow.camera.right = shadowExtent
    moon.shadow.camera.top = shadowExtent
    moon.shadow.camera.bottom = -shadowExtent
    moon.shadow.bias = -0.0008
    moon.shadow.normalBias = 0.02
    this.scene.add(moon)

    const neon = new THREE.PointLight(COLORS.neon, 120, 26, 2)
    neon.position.set(6, 3.2, -6)
    this.scene.add(neon)

    const neon2 = new THREE.PointLight(COLORS.neonAlt, 90, 22, 2)
    neon2.position.set(-7, 2.6, 3)
    this.scene.add(neon2)

    const warm = new THREE.PointLight(COLORS.warm, 55, 16, 2)
    warm.position.set(2, 2.2, -12)
    this.scene.add(warm)
  }

  private build(): void {
    const boxes: BoxSpec[] = [
      GROUND,

      // schody
      { w: 3.2, h: 0.2, d: 0.6, x: -5, y: 0.1, z: 0 },
      { w: 3.2, h: 0.4, d: 0.6, x: -5, y: 0.2, z: -0.6 },
      { w: 3.2, h: 0.6, d: 0.6, x: -5, y: 0.3, z: -1.2 },
      { w: 3.2, h: 0.8, d: 0.6, x: -5, y: 0.4, z: -1.8 },
      { w: 3.2, h: 1.0, d: 0.6, x: -5, y: 0.5, z: -2.4 },

      // plošina
      { w: 4, h: 0.3, d: 4, x: -5, y: 1.15, z: -4.2 },
      // zídka na plošině
      { w: 4, h: 0.8, d: 0.25, x: -5, y: 1.7, z: -6 },

      // bedny
      { w: 0.6, h: 0.6, d: 0.6, x: 2, y: 0.3, z: 1 },
      { w: 0.6, h: 0.6, d: 0.6, x: 2.7, y: 0.3, z: 1.4, rotY: 0.4 },
      { w: 0.6, h: 0.6, d: 0.6, x: 2.2, y: 0.9, z: 1.2, rotY: -0.2 },
      { w: 0.6, h: 0.6, d: 0.6, x: 4.5, y: 0.3, z: -2 },

      // zvýšená plošina (test skoku)
      { w: 2.6, h: 0.4, d: 2.6, x: 5.5, y: 0.2, z: -5 },
      { w: 2.6, h: 1.6, d: 2.6, x: 5.5, y: 1.2, z: -7 },

      // zídky pro test kolize kamery
      { w: 0.4, h: 3, d: 8, x: -9, y: 1.5, z: 3 },
      { w: 8, h: 2.4, d: 0.4, x: 3, y: 1.2, z: 7.5 },

      // podlouhlá lavička / obrubník
      { w: 6, h: 0.25, d: 0.4, x: 0, y: 0.12, z: -1 },
    ]

    for (const b of boxes) this.addBox(b)

    // neonové pruhy (čistě vizuální)
    this.addNeonStrip(0x47f2d0, 0.12, 3.4, 0.12, 7.6, 2.1, -7.8)
    this.addNeonStrip(0xb06cff, 0.12, 2.6, 0.12, -8.6, 1.7, 4.4)
  }

  private addBox(spec: BoxSpec): void {
    const geo = new THREE.BoxGeometry(spec.w, spec.h, spec.d)
    const mat = new THREE.MeshStandardMaterial({
      color: spec.color ?? COLORS.groundWet,
      roughness: 0.72,
      metalness: 0.08,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(spec.x, spec.y, spec.z)
    if (spec.rotY) mesh.rotation.y = spec.rotY
    mesh.castShadow = spec.shadows !== false
    mesh.receiveShadow = true
    this.scene.add(mesh)

    // geometrie pro kolizi kamery (aplikovaná transformace do světa)
    mesh.updateMatrix()
    const camGeo = geo.clone().applyMatrix4(mesh.matrix)
    this.colliderGeoms.push(camGeo)

    // fyzika
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(spec.x, spec.y, spec.z)
    if (spec.rotY) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spec.rotY)
      bodyDesc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
    }
    const body = this.world.createRigidBody(bodyDesc)
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(spec.w / 2, spec.h / 2, spec.d / 2), body)
    this.bodies.push(body)
  }

  private addNeonStrip(
    color: number,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rotY = 0,
  ): void {
    const mat = new THREE.MeshBasicMaterial({ color })
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    mesh.position.set(x, y, z)
    mesh.rotation.y = rotY
    this.scene.add(mesh)
  }

  private buildCollisionMesh(): void {
    const merged = mergeGeometries(this.colliderGeoms, false)
    if (!merged) return
    merged.computeBoundingBox()
    this.bvh = new MeshBVH(merged)
    for (const g of this.colliderGeoms) g.dispose()
    this.colliderGeoms.length = 0
  }

  get staticBodyCount(): number {
    return this.bodies.length
  }
}
