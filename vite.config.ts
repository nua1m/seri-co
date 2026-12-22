import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [tailwindcss()],
  server: {
    host: '127.0.0.1',
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:4178', changeOrigin: true } },
  },
  build: {
    rolldownOptions: { input: { index: 'index.html', sales: 'sales.html' } },
    target: 'es2022',
    sourcemap: false,
  },
})
