import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  server: {
    host: true,
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    // Rapier compat má WASM inlinované v JS (~2 MB). Rozdělení/optimalizace v M6.
    chunkSizeWarningLimit: 6000,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
