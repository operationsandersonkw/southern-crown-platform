import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/** Demo and emulator builds only: the sample photo for the storage proof of concept (D60). */
function labAssets(enabled: boolean): Plugin {
  const file = new URL('./lab-assets/website-sample.jpg', import.meta.url);
  return {
    name: 'sce-lab-assets',
    configureServer(server) {
      if (enabled) server.middlewares.use('/lab/website-sample.jpg', (_req, res) => { res.setHeader('Content-Type', 'image/jpeg'); res.end(readFileSync(file)); });
    },
    generateBundle() {
      if (enabled) this.emitFile({ type: 'asset', fileName: 'lab/website-sample.jpg', source: readFileSync(file) });
    },
  };
}

const MODES = ['business', 'demo', 'emulator'];

export default defineConfig(({ mode }) => {
  // Every build must name its Firebase environment; there is no default (D41).
  if (!MODES.includes(mode)) throw new Error(`Refused: unknown or missing environment "${mode}". Use business, demo or emulator.`);
  const demo = mode === 'demo';
  return {
    plugins: [
      react(),
      labAssets(mode !== 'business'),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: {
          name: demo ? 'Southern Crown (Demo)' : 'Southern Crown',
          short_name: demo ? 'SC Demo' : 'Southern Crown',
          description: 'Southern Crown Equestrian business platform',
          theme_color: '#191919',
          background_color: '#F7F3EA',
          display: 'standalone',
          start_url: '/',
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // App shell only. Business data is never cached by the service worker (D37).
          globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
          // Not installed up front (saves ~400 KB of mobile data on first visit): the PDF libraries
          // (loaded only when a PDF is made) and non-Latin font subsets. Both still load on demand.
          globIgnores: ['**/jspdf*', '**/html2canvas*', '**/purify*', '**/index.es-*', '**/*-{cyrillic,cyrillic-ext,greek,vietnamese,latin-ext}-*.woff2'],
          navigateFallback: '/index.html',
          // Firebase reserved URLs (sign-in handler, init.json) must always reach the network.
          navigateFallbackDenylist: [/^\/__\//],
          runtimeCaching: [],
        },
      }),
    ],
    define: { __SCE_ENV__: JSON.stringify(mode) },
    server: { port: 5173, strictPort: true },
    build: { sourcemap: false },
  };
});
