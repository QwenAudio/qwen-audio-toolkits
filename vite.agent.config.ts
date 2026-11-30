import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { bundleLicenses } from './scripts/lib/bundleLicenses.ts'

export default defineConfig({
  plugins: [react(), bundleLicenses('ui.LICENSE.txt')],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: fileURLToPath(new URL('./toolkits', import.meta.url)),
    emptyOutDir: false,
    copyPublicDir: false,
    cssCodeSplit: false,
    lib: {
      entry: fileURLToPath(new URL('./src/agent-ui/main.tsx', import.meta.url)),
      name: 'ToolkitsAgentUi',
      formats: ['iife'],
      fileName: () => 'ui.js',
      cssFileName: 'ui',
    },
  },
})
