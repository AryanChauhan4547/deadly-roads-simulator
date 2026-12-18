import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { copyHavokWasm } from './scripts/copy-havok-wasm.mjs';

function havokWasmCopyPlugin(): Plugin {
  return {
    name: 'deadly-roads-havok-wasm-copy',
    buildStart() {
      copyHavokWasm();
    },
    configureServer() {
      copyHavokWasm();
    },
  };
}

export default defineConfig({
  plugins: [
    havokWasmCopyPlugin(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon-192.svg', 'icons/icon-512.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'wasm/HavokPhysics.wasm'],
      manifest: {
        name: 'DEADLY ROADS: World Truck & Bus Simulator',
        short_name: 'Deadly Roads',
        description: 'Extreme Himalayan single-lane off-road truck and mountain bus simulator with Havok physics and autonomous living-world AI.',
        theme_color: '#111317',
        background_color: '#0b0d10',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/icons/icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,png,wasm,webmanifest}'],
        // Fleet GLBs (150 models) are lazy-loaded per selection, never precached.
        globIgnores: ['**/models/**'],
      },
    }),
  ],
  optimizeDeps: {
    exclude: ['@babylonjs/havok'],
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 3500,
  },
});
