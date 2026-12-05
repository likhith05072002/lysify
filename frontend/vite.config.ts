import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: mode === 'preview' ? { outDir: 'dist-preview', assetsInlineLimit: 100_000_000, cssCodeSplit: false, rolldownOptions: { output: { codeSplitting: false } } } : {},
  server: {
    // When VITE_USE_MOCKS=false, forward the API (including the voice WebSocket) to FastAPI.
    proxy: { '/api': { target: 'http://localhost:8000', ws: true } },
  },
}))
