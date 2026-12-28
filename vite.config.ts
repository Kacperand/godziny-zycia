import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react()],
  // Na GitHub Pages strona leży w podfolderze o nazwie repozytorium.
  base: command === 'build' ? '/godziny-zycia/' : '/',
}))
