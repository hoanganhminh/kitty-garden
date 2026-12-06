import type { Connect, ViteDevServer } from 'vite';
import { defineConfig } from 'vite';
import { sanitizeMusicQuery, searchYoutubeMusic } from './src/systems/ytMusic.ts';

function ytmSearchMiddleware(): Connect.NextHandleFunction {
  return (req, res, next) => {
    const rawUrl = req.url ?? '';
    const path = rawUrl.split('?')[0] ?? '';
    if (path !== '/api/ytm/search') {
      next();
      return;
    }
    const query = sanitizeMusicQuery(new URL(rawUrl, 'http://localhost').searchParams.get('q') ?? '');
    void (async () => {
      try {
        const tracks = query ? await searchYoutubeMusic(query) : [];
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ tracks }));
      } catch {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ tracks: [], error: 'search_failed' }));
      }
    })();
  };
}

function ytmSearchPlugin() {
  const attach = (server: ViteDevServer) => {
    server.middlewares.use(ytmSearchMiddleware());
  };
  return {
    name: 'ytm-search',
    configureServer: attach,
    configurePreviewServer: attach,
  };
}

export default defineConfig({
  plugins: [ytmSearchPlugin()],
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
          if (normalized.includes('/src/v3/')) {
            return 'game-v3';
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
