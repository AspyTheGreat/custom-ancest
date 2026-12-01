import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { copyFileSync } from 'node:fs';

// Build once with `vite build`; serving committed `dist/` needs no bundler.
function emitSheetPage() {
  return {
    name: 'nat1-emit-sheet-page',
    closeBundle() {
      try {
        copyFileSync(
          fileURLToPath(new URL('./sheet.html', import.meta.url)),
          fileURLToPath(new URL('./dist/sheet.html', import.meta.url)),
        );
      } catch (e) { /* ignore */ }
      try {
        // vite5 emits `style.css`; expose as `nat1-sheet.css`
        copyFileSync(
          fileURLToPath(new URL('./dist/style.css', import.meta.url)),
          fileURLToPath(new URL('./dist/nat1-sheet.css', import.meta.url)),
        );
      } catch (e) { /* ignore */ }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [emitSheetPage()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    'process.env': '{}',
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: {
      entry: fileURLToPath(new URL('./src/nat1-sheet.jsx', import.meta.url)),
      name: 'Nat1Sheet',
      formats: ['es'],
      fileName: () => 'nat1-sheet.es.js',
      cssFileName: 'nat1-sheet',
    },
    rollupOptions: { external: [], output: { exports: 'named' } },
  },
});
