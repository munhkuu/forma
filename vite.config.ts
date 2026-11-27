import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // relative paths, so dist/ works from any folder, including a GitHub Pages project site (/<repo>/)
  base: './',
})
