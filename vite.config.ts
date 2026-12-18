import { spawnSync } from 'node:child_process'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  define: { 'import.meta.env.VITE_GAME_COMMIT': JSON.stringify(spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout?.trim() || 'локально') },
  build: { target: 'es2022', rollupOptions: { input: ['index.html', 'check.html', 'sound.html'] } },
})
