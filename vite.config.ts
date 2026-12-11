import { defineConfig } from 'vite'

// Когда появится index.html с интерфейсом, добавьте его в input.
export default defineConfig({
  base: './',
  build: { target: 'es2022', rollupOptions: { input: ['check.html', 'sound.html'] } },
})
