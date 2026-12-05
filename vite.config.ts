import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/node_modules/phaser/')) {
            return 'phaser';
          }
          if (
            normalized.includes('/src/data/') ||
            normalized.includes('/src/systems/') ||
            normalized.includes('/src/audio/') ||
            normalized.includes('/src/platform/')
          ) {
            return 'game-data';
          }
          if (normalized.includes('/src/ui/') || normalized.includes('/src/fx/')) {
            return 'game-ui';
          }
          if (
            normalized.includes('/src/scenes/CottageScene') ||
            normalized.includes('/src/scenes/CavernScene') ||
            normalized.includes('/src/scenes/RegattaScene') ||
            normalized.includes('/src/scenes/BonsaiScene') ||
            normalized.includes('/src/scenes/LilyHopScene') ||
            normalized.includes('/src/scenes/GrillScene') ||
            normalized.includes('/src/scenes/FireflyScene')
          ) {
            return 'game-minigames';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
