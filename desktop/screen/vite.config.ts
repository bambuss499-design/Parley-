import { defineConfig } from 'vite';

// A static build of one screen, so a headless browser can photograph it.
export default defineConfig({
  root: __dirname,
  base: './',
  build: { outDir: 'dist', emptyOutDir: true },
});
