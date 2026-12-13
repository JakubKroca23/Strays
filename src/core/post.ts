import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import type { Quality } from './quality'

/**
 * Post-processing pro `high` tier: jemný bloom na lucerny a okna, SMAA a výstup s tone mappingem.
 * Na `low` se nekomponuje vůbec — přímý render je nejrychlejší cesta.
 * `OutputPass` musí být poslední; tone mapping dělá on, ne materiály
 * (Three aplikuje tone mapping jen při kreslení přímo do plátna).
 */
export class PostFX {
  private readonly composer: EffectComposer | null

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    quality: Quality,
  ) {
    if (quality === 'low') {
      this.composer = null
      return
    }

    const composer = new EffectComposer(renderer)
    composer.setPixelRatio(renderer.getPixelRatio())
    composer.setSize(window.innerWidth, window.innerHeight)
    composer.addPass(new RenderPass(scene, camera))
    // Jemný bloom: lucerny a okna, ne celé nebe. Threshold drží sky mimo.
    composer.addPass(
      new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.26,
        0.52,
        0.88,
      ),
    )
    composer.addPass(new SMAAPass())
    composer.addPass(new OutputPass())
    this.composer = composer
  }

  get active(): boolean {
    return this.composer !== null
  }

  setSize(width: number, height: number): void {
    this.composer?.setSize(width, height)
  }

  render(): void {
    if (this.composer) this.composer.render()
    else this.renderer.render(this.scene, this.camera)
  }
}
