import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// Default deployment is a domain root, so history routing can use clean paths
// such as /play/terrain-generator/voronoi. GitHub Pages project sites override
// this with their repository prefix (see .github/workflows/pages.yml).
const base = process.env.VITE_BASE || '/'

export default defineConfig({
  base,
  plugins: [vue(), tailwindcss()],
})
