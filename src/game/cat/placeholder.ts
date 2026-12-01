import * as THREE from 'three'
import { COLORS } from '../../core/config'

/**
 * Náhradní kočka pro vývoj, když ještě není exportovaný `cat.glb`.
 * Slouží jen k ověření pohybu a kamery — finální model ji nahradí.
 */
export function createDebugCat(): THREE.Group {
  const group = new THREE.Group()

  const fur = new THREE.MeshStandardMaterial({ color: 0x2a2438, roughness: 0.85 })
  const accent = new THREE.MeshBasicMaterial({ color: COLORS.neon })

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.22, 6, 12), fur)
  body.rotation.x = Math.PI / 2
  body.position.y = 0.2
  body.castShadow = true
  group.add(body)

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.15), fur)
  head.position.set(0, 0.28, -0.22)
  head.castShadow = true
  group.add(head)

  const earGeo = new THREE.ConeGeometry(0.035, 0.07, 4)
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, fur)
    ear.position.set(side * 0.055, 0.36, -0.21)
    ear.castShadow = true
    group.add(ear)
  }

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), accent)
    eye.position.set(side * 0.05, 0.29, -0.29)
    group.add(eye)
  }

  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.012, 0.36, 8), fur)
  tail.position.set(0, 0.3, 0.28)
  tail.rotation.x = -0.9
  tail.castShadow = true
  group.add(tail)

  for (const [x, z] of [
    [-0.06, -0.13],
    [0.06, -0.13],
    [-0.06, 0.13],
    [0.06, 0.13],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.2, 6), fur)
    leg.position.set(x, 0.1, z)
    leg.castShadow = true
    group.add(leg)
  }

  return group
}
