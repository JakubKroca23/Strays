import type * as THREE from 'three'

export type Quality = 'low' | 'high'

/**
 * Odhad kvality podle GPU. Integrované grafiky a softwarový raster dostanou
 * nižší tier (menší shadow mapa, žádné IBL, menší pixel ratio).
 * Pořadí priorit: `?quality=low|high` → uložené nastavení → odhad podle GPU.
 */
export function detectQuality(
  renderer: THREE.WebGLRenderer,
  setting: 'auto' | 'low' | 'high' = 'auto',
): Quality {
  const forced = new URLSearchParams(window.location.search).get('quality')
  if (forced === 'low' || forced === 'high') return forced
  if (setting === 'low' || setting === 'high') return setting

  const gl = renderer.getContext()
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''

  if (/swiftshader|software|llvmpipe|basic render/i.test(name)) return 'low'
  if (/intel|uhd|hd graphics|mali|adreno|powervr/i.test(name)) return 'low'
  return 'high'
}
