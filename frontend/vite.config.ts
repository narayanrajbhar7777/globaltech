import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';

/** Where `/api` and `/uploads` are forwarded during development. */
const PROXY_TARGET = process.env.VITE_PROXY_TARGET ?? 'http://127.0.0.1:8888';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 7777,
    strictPort: true,
    // Listen on every interface so the app is reachable at http://<LAN-IP>:7777.
    host: true,
    // Lets the app call `/api/...` in development without CORS or env juggling.
    proxy: {
      '/api': { target: PROXY_TARGET, changeOrigin: true },
      '/uploads': { target: PROXY_TARGET, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
