import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  publicDir: false,
  envDir: false,
  build: { outDir: 'dist', sourcemap: false }
})
