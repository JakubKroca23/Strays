import * as THREE from 'three'

/**
 * Prach při dopadu: předalokovaný pool částic, žádné alokace za běhu
 * (kromě inicializace). Aditivní blend, takže v neonu vypadá jako jiskření.
 */
export class DustFX {
  private readonly points: THREE.Points
  private readonly positions: Float32Array
  private readonly velocities: Float32Array
  private readonly life: Float32Array
  private readonly sizes: Float32Array
  private readonly maxLife: Float32Array
  private readonly count: number
  private cursor = 0

  constructor(scene: THREE.Scene, count = 200) {
    this.count = count
    this.positions = new Float32Array(count * 3)
    this.velocities = new Float32Array(count * 3)
    this.life = new Float32Array(count)
    this.maxLife = new Float32Array(count)
    this.sizes = new Float32Array(count)

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    geo.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1))
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1))
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(0x9ff5e0) } },
      vertexShader: /* glsl */ `
        attribute float aLife;
        attribute float aSize;
        varying float vLife;
        void main() {
          vLife = aLife;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (520.0 / max(-mv.z, 0.15)) * (0.4 + aLife * 0.9);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vLife;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = dot(d, d);
          if (r > 0.25) discard;
          float a = smoothstep(0.25, 0.0, r) * vLife * 0.55;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    })

    this.points = new THREE.Points(geo, mat)
    this.points.frustumCulled = false
    scene.add(this.points)
  }

  /** Burst prachu v místě dopadu. */
  burst(x: number, y: number, z: number, amount: number, power: number): void {
    const n = Math.min(this.count, Math.max(6, Math.round(amount * 34)))
    for (let i = 0; i < n; i++) {
      const idx = this.cursor
      this.cursor = (this.cursor + 1) % this.count
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * 0.12
      const speed = (0.15 + Math.random() * 0.45) * power
      this.positions[idx * 3] = x + Math.cos(a) * r
      this.positions[idx * 3 + 1] = y + 0.02 + Math.random() * 0.04
      this.positions[idx * 3 + 2] = z + Math.sin(a) * r
      this.velocities[idx * 3] = Math.cos(a) * speed
      this.velocities[idx * 3 + 1] = 0.15 + Math.random() * 0.45 * power
      this.velocities[idx * 3 + 2] = Math.sin(a) * speed
      const life = 0.22 + Math.random() * 0.28
      this.life[idx] = 1
      this.maxLife[idx] = life
      this.sizes[idx] = 0.018 + Math.random() * 0.05
    }
  }

  update(dt: number): void {
    const p = this.positions
    const v = this.velocities
    let any = false
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue
      any = true
      this.life[i] -= dt / this.maxLife[i]
      if (this.life[i] < 0) this.life[i] = 0
      v[i * 3 + 1] -= 2.2 * dt
      p[i * 3] += v[i * 3] * dt
      p[i * 3 + 1] += v[i * 3 + 1] * dt
      p[i * 3 + 2] += v[i * 3 + 2] * dt
      v[i * 3] *= 0.94
      v[i * 3 + 2] *= 0.94
    }
    if (any) {
      const geo = this.points.geometry
      ;(geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
      ;(geo.getAttribute('aLife') as THREE.BufferAttribute).needsUpdate = true
      ;(geo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true
    }
  }
}
