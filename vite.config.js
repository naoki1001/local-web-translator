import { defineConfig } from 'vite';

export default defineConfig({
  // Relative assets also work at /<repository>/ on GitHub Pages.
  base: './',
  build: { target: 'es2022' },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
});
