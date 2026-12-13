import * as THREE from 'three'
import { COLORS } from '../../core/config'

/** Srst NPC kočky. Ginger je hráč — tady jen ostatní varianty. */
export type CoatId = 'black' | 'grey' | 'white' | 'calico' | 'tabby'

export const COAT_IDS: readonly CoatId[] = ['black', 'grey', 'white', 'calico', 'tabby']

export function isCoatId(value: unknown): value is CoatId {
  return typeof value === 'string' && (COAT_IDS as readonly string[]).includes(value)
}

/**
 * Remapuje jeden pixel ginger albeda na cílovou srst.
 * Zachová luminanci (kresbu srsti), mění jen barvu. Čisté, testovatelné.
 */
export function remapCoatPixel(
  r: number,
  g: number,
  b: number,
  x: number,
  y: number,
  coat: CoatId,
  out: { r: number; g: number; b: number },
): void {
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  const detail = 0.35 + lum * 0.9

  if (coat === 'black') {
    out.r = clampByte(COLORS.coatBlack[0] * detail * 255)
    out.g = clampByte(COLORS.coatBlack[1] * detail * 255)
    out.b = clampByte(COLORS.coatBlack[2] * detail * 255)
    return
  }

  if (coat === 'grey') {
    out.r = clampByte(COLORS.coatGrey[0] * detail * 255)
    out.g = clampByte(COLORS.coatGrey[1] * detail * 255)
    out.b = clampByte(COLORS.coatGrey[2] * detail * 255)
    return
  }

  if (coat === 'white') {
    const lift = 0.55 + lum * 0.45
    out.r = clampByte(COLORS.coatWhite[0] * lift * 255)
    out.g = clampByte(COLORS.coatWhite[1] * lift * 255)
    out.b = clampByte(COLORS.coatWhite[2] * lift * 255)
    return
  }

  if (coat === 'tabby') {
    // Stříbrno-hnědá s tmavšími pruhy z luminance — ne ginger.
    const stripe = lum < 0.42
    const target = stripe ? COLORS.coatTabbyStripe : COLORS.coatTabby
    out.r = clampByte(target[0] * detail * 255)
    out.g = clampByte(target[1] * detail * 255)
    out.b = clampByte(target[2] * detail * 255)
    return
  }

  // calico: nepravidelné skvrny oranžová / černá / bílá
  const patch = calicoPatch(x, y)
  const target =
    patch === 0
      ? COLORS.coatCalicoOrange
      : patch === 1
        ? COLORS.coatCalicoBlack
        : COLORS.coatCalicoWhite
  const lift = patch === 2 ? 0.55 + lum * 0.45 : detail
  out.r = clampByte(target[0] * lift * 255)
  out.g = clampByte(target[1] * lift * 255)
  out.b = clampByte(target[2] * lift * 255)
}

/** Remapuje celé RGBA pole (ImageData.data). Mutuje `data` na místě. */
export function remapCoatImageData(data: Uint8ClampedArray, width: number, coat: CoatId): void {
  const pixel = { r: 0, g: 0, b: 0 }
  for (let i = 0; i < data.length; i += 4) {
    const idx = i / 4
    const x = idx % width
    const y = (idx / width) | 0
    remapCoatPixel(data[i]!, data[i + 1]!, data[i + 2]!, x, y, coat, pixel)
    data[i] = pixel.r
    data[i + 1] = pixel.g
    data[i + 2] = pixel.b
  }
}

/**
 * Cache přebarvených albed: jedna CanvasTexture na srst, sdílená mezi NPC.
 * Normály a oči se nemění.
 */
export class CoatTextureCache {
  private readonly maps = new Map<CoatId, THREE.CanvasTexture>()

  textureFor(source: THREE.Texture, coat: CoatId): THREE.CanvasTexture | null {
    const cached = this.maps.get(coat)
    if (cached) return cached

    const image = source.image as CanvasImageSource | undefined
    if (!image || typeof document === 'undefined') return null

    const width = 'width' in image ? Number(image.width) : 0
    const height = 'height' in image ? Number(image.height) : 0
    if (!width || !height) return null

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    ctx.drawImage(image, 0, 0)
    const imageData = ctx.getImageData(0, 0, width, height)
    remapCoatImageData(imageData.data, width, coat)
    ctx.putImageData(imageData, 0, 0)

    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = source.colorSpace
    tex.flipY = source.flipY
    tex.wrapS = source.wrapS
    tex.wrapT = source.wrapT
    tex.magFilter = source.magFilter
    tex.minFilter = source.minFilter
    tex.needsUpdate = true
    this.maps.set(coat, tex)
    return tex
  }
}

/**
 * Naklonuje materiály na klonu modelu a nasadí srst.
 * Hráčova ginger instance zůstane beze změny.
 */
export function applyCoat(root: THREE.Object3D, coat: CoatId, cache: CoatTextureCache): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material]
    const next: THREE.Material[] = []
    for (const mat of materials) {
      next.push(tintMaterial(mat, coat, cache))
    }
    obj.material = Array.isArray(obj.material) ? next : next[0]!
  })
}

function tintMaterial(
  material: THREE.Material,
  coat: CoatId,
  cache: CoatTextureCache,
): THREE.Material {
  const cloned = material.clone()
  if (!(cloned instanceof THREE.MeshStandardMaterial) && !(cloned instanceof THREE.MeshPhysicalMaterial)) {
    return cloned
  }

  const name = (cloned.name || material.name || '').toLowerCase()
  const isHair = name.includes('hair') || name.includes('fur') || name.includes('body')
  const isEye = name.includes('eye')
  if (isEye) return cloned

  if (isHair || cloned.map) {
    const sourceMap = cloned.map
    let recolored: THREE.CanvasTexture | null = null
    if (sourceMap) recolored = cache.textureFor(sourceMap, coat)
    if (recolored) {
      cloned.map = recolored
      cloned.color.setRGB(1, 1, 1)
    } else {
      // fallback bez canvasu (test / chybějící image): plná barva srsti
      cloned.map = null
      const rgb = solidCoatRgb(coat)
      cloned.color.setRGB(rgb[0], rgb[1], rgb[2])
    }
    cloned.roughness = coat === 'white' ? 0.82 : 0.9
    cloned.needsUpdate = true
  }
  return cloned
}

function solidCoatRgb(coat: CoatId): readonly [number, number, number] {
  if (coat === 'black') return COLORS.coatBlack
  if (coat === 'grey') return COLORS.coatGrey
  if (coat === 'white') return COLORS.coatWhite
  if (coat === 'tabby') return COLORS.coatTabby
  return COLORS.coatCalicoOrange
}

function calicoPatch(x: number, y: number): 0 | 1 | 2 {
  // Levný hash bez alokací — skvrny ~32 px.
  const cellX = (x / 32) | 0
  const cellY = (y / 32) | 0
  const n = (cellX * 73856093) ^ (cellY * 19349663)
  const v = (n >>> 0) % 100
  if (v < 38) return 0
  if (v < 68) return 1
  return 2
}

function clampByte(value: number): number {
  if (value < 0) return 0
  if (value > 255) return 255
  return value | 0
}
