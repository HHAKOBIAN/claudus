import { defineConfig } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  main: { build: { rollupOptions: { external: ['node-pty'] } } },
  // A sandboxed preload has to be a single CommonJS file.
  preload: { build: { rollupOptions: { output: { format: 'cjs', entryFileNames: 'index.cjs' } } } },
  renderer: { plugins: [vue()], build: { chunkSizeWarningLimit: 6000 } }
})
