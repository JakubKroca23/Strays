import * as THREE from 'three'
import type { SkyDef } from '../game/level'

function skyColors(sky: SkyDef | undefined): {
  zenith: THREE.Color
  horizon: THREE.Color
  glow: THREE.Color
  ground: THREE.Color
} {
  return {
    zenith: new THREE.Color(sky?.zenith ?? 0x1a2740),
    horizon: new THREE.Color(sky?.horizon ?? 0x9a7d6a),
    glow: new THREE.Color(sky?.glow ?? 0xff6b32),
    ground: new THREE.Color(0x2a241c),
  }
}

/** Jednoduchá cube mapa bez PMREM — funguje i na SwiftShaderu. */
export function createTwilightCube(sky: SkyDef | undefined): THREE.CubeTexture {
  const { zenith, horizon, glow, ground } = skyColors(sky)
  const size = 32
  const faces: HTMLCanvasElement[] = []
  const dirs = [
    { u: [0, 0, -1], v: [0, -1, 0], w: [1, 0, 0] }, // +X
    { u: [0, 0, 1], v: [0, -1, 0], w: [-1, 0, 0] }, // -X
    { u: [1, 0, 0], v: [0, 0, 1], w: [0, 1, 0] }, // +Y
    { u: [1, 0, 0], v: [0, 0, -1], w: [0, -1, 0] }, // -Y
    { u: [1, 0, 0], v: [0, -1, 0], w: [0, 0, 1] }, // +Z
    { u: [-1, 0, 0], v: [0, -1, 0], w: [0, 0, -1] }, // -Z
  ]
  const tmp = new THREE.Color()
  for (const face of dirs) {
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      faces.push(canvas)
      continue
    }
    const img = ctx.createImageData(size, size)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const su = (x / (size - 1)) * 2 - 1
        const sv = (y / (size - 1)) * 2 - 1
        const dx = face.w[0] + face.u[0] * su + face.v[0] * sv
        const dy = face.w[1] + face.u[1] * su + face.v[1] * sv
        const dz = face.w[2] + face.u[2] * su + face.v[2] * sv
        const len = Math.hypot(dx, dy, dz) || 1
        const ny = dy / len
        const elev = Math.pow(Math.min(1, Math.max(0, ny * 0.5 + 0.5)), 1.1)
        tmp.copy(horizon).lerp(zenith, elev)
        if (ny < 0) tmp.lerp(ground, Math.min(1, -ny))
        const alongZ = dz / len
        const lobe = Math.pow(Math.max(0, -alongZ), 4) * Math.exp(-(((ny - 0.02) * 8) ** 2))
        tmp.r = Math.min(1, tmp.r + glow.r * lobe * 0.9)
        tmp.g = Math.min(1, tmp.g + glow.g * lobe * 0.9)
        tmp.b = Math.min(1, tmp.b + glow.b * lobe * 0.9)
        const i = (y * size + x) * 4
        img.data[i] = Math.min(255, Math.round(tmp.r * 255))
        img.data[i + 1] = Math.min(255, Math.round(tmp.g * 255))
        img.data[i + 2] = Math.min(255, Math.round(tmp.b * 255))
        img.data[i + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
    faces.push(canvas)
  }
  const cube = new THREE.CubeTexture(faces)
  cube.colorSpace = THREE.SRGBColorSpace
  cube.needsUpdate = true
  return cube
}

/**
 * Venkovní soumrakové IBL: PMREM z gradientu nebe. Softwarový GL dostane
 * levnější cube mapu (`createTwilightCube`) — PMREM by ho zasekl.
 */
export function createTwilightEnv(
  renderer: THREE.WebGLRenderer,
  sky: SkyDef | undefined,
): THREE.Texture {
  const { zenith, horizon, glow, ground } = skyColors(sky)
  const glowDir = new THREE.Vector3(sky?.glowX ?? -0.28, 0.04, sky?.glowZ ?? -1).normalize()

  const probe = new THREE.Scene()
  const skyGeo = new THREE.SphereGeometry(1, 32, 24)
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: zenith },
      uHorizon: { value: horizon },
      uGlow: { value: glow },
      uGlowDir: { value: glowDir },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGlow;
      uniform vec3 uGlowDir;
      void main() {
        vec3 dir = normalize(vDir);
        float elev = pow(clamp(dir.y * 0.5 + 0.5, 0.0, 1.0), 1.1);
        vec3 col = mix(uHorizon, uZenith, elev);
        float below = clamp(-dir.y, 0.0, 1.0);
        col = mix(col, uHorizon * 0.35, below);
        vec3 along = normalize(vec3(dir.x, 0.0, dir.z) + 1e-4);
        vec3 aim = normalize(vec3(uGlowDir.x, 0.0, uGlowDir.z) + 1e-4);
        float lobe = pow(max(dot(along, aim), 0.0), 5.0);
        float band = exp(-pow((dir.y - 0.02) * 8.0, 2.0));
        col += uGlow * lobe * band * 1.15;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
  probe.add(new THREE.Mesh(skyGeo, skyMat))

  const groundMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 24),
    new THREE.MeshBasicMaterial({ color: ground }),
  )
  groundMesh.rotation.x = -Math.PI / 2
  groundMesh.position.y = -0.02
  probe.add(groundMesh)

  const pmrem = new THREE.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const renderTarget = pmrem.fromScene(probe, 0.04)
  pmrem.dispose()

  skyGeo.dispose()
  skyMat.dispose()
  groundMesh.geometry.dispose()
  ;(groundMesh.material as THREE.Material).dispose()

  return renderTarget.texture
}
