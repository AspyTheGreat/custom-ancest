import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Build once with `vite build`; serving the static `dist/` needs no bundler.
export default defineConfig({
  base: './',
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    'process.env': '{}',
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: fileURLToPath(new URL('./sheet.html', import.meta.url)),
    },
  },
});
