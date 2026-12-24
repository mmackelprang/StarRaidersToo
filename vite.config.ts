import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      // The game, and the player's guide next to it
      input: ['index.html', 'guide.html'].map((page) => resolve(__dirname, page)),
      output: {
        // Babylon.js in a file of its own: what our code imports from it, and with that everything those modules
        // need. What it loads only on demand, most of it shaders, stays out of it, and so does what reads model files
        manualChunks: (id, { getModuleInfo }) =>
          id.includes('@babylonjs') && getModuleInfo(id)?.importers.some((by) => !by.includes('node_modules') && !by.endsWith('readGlb.ts'))
            ? 'babylon' : undefined,
      },
    },
  },
});
