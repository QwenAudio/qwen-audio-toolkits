import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { bundleLicenses } from './scripts/lib/bundleLicenses.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), bundleLicenses('THIRD_PARTY_LICENSES.txt')],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
})
