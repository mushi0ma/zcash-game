import { spawnSync } from 'node:child_process'
import { defineConfig } from 'vite'

// Когда появится index.html с интерфейсом, добавьте его в input.
export default defineConfig({
  base: './',
  define: { 'import.meta.env.VITE_GAME_COMMIT': JSON.stringify(spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout?.trim() || 'локально') },
  build: { target: 'es2022', rollupOptions: { input: ['check.html', 'sound.html'] } },
})
