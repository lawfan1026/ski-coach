import { defineConfig } from 'vite';

// Relative paths, so the built page works from any folder or host.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
  worker: { format: 'es' },
});
